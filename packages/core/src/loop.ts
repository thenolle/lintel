/** A function the scheduler calls on the next frame. */
export type FrameCallback = (time: number) => void

/**
 * Decides when the next frame runs.
 *
 * The default scheduler uses `requestAnimationFrame`. Provide your own to
 * drive the loop from another source, such as a test or a headless process.
 */
export interface FrameScheduler {
	/**
	 * Requests a single call of `callback` on the next frame.
	 *
	 * @param callback - Receives a timestamp in milliseconds.
	 * @returns A handle that can be passed to {@link FrameScheduler.cancel}.
	 */
	request(callback: FrameCallback): number

	/**
	 * Cancels a pending request.
	 *
	 * @param handle - A value returned by {@link FrameScheduler.request}.
	 */
	cancel(handle: number): void
}

/**
 * A scheduler backed by `requestAnimationFrame`. Outside a browser it falls
 * back to a 60 Hz timer.
 */
export const animationFrameScheduler: FrameScheduler = {
	request(callback) {
		if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback)
		return setTimeout(() => callback(performance.now()), 1000 / 60) as unknown as number
	},
	cancel(handle) {
		if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle)
		else clearTimeout(handle)
	}
}

/** Options for {@link GameLoop}. */
export interface GameLoopOptions {
	/**
	 * Advances the simulation by one fixed step. Called zero or more times per
	 * rendered frame.
	 *
	 * @param step - The step length in seconds. Always equal to `fixedStep`.
	 */
	update: (step: number) => void

	/**
	 * Draws a frame. Called once per frame after all pending updates.
	 *
	 * @param alpha - How far the simulation is between two steps, from 0 up to
	 * but not including 1. Use it to interpolate between the previous and
	 * current state.
	 * @param frameTime - The real time since the previous frame in seconds,
	 * after capping.
	 */
	render?: (alpha: number, frameTime: number) => void

	/** The simulation step in seconds. Defaults to `1 / 60`. */
	fixedStep?: number

	/**
	 * The longest frame time the loop will account for, in seconds. Longer
	 * frames are treated as this long. Defaults to `0.25`.
	 */
	maxFrameTime?: number

	/** The simulation speed. `1` is real time, `0.5` is half speed. Defaults to `1`. */
	timeScale?: number

	/** Decides when frames run. Defaults to {@link animationFrameScheduler}. */
	scheduler?: FrameScheduler
}

const TOLERANCE = 1e-9

/**
 * A fixed-timestep game loop with variable-rate rendering.
 *
 * The simulation always advances in equal steps, which keeps physics and
 * gameplay deterministic regardless of the display's refresh rate. Rendering
 * runs once per frame and receives an interpolation factor.
 *
 * If `update` or `render` throws, the loop stops and the error is rethrown.
 *
 * @example
 * ```ts
 * const loop = new GameLoop({
 *   update(step) {
 *     previous = current
 *     current += velocity * step
 *   },
 *   render(alpha) {
 *     draw(previous + (current - previous) * alpha)
 *   }
 * })
 *
 * loop.start()
 * ```
 */
export class GameLoop {
	/** The simulation step in seconds. */
	readonly fixedStep: number

	/** The longest frame time accounted for, in seconds. */
	readonly maxFrameTime: number

	/**
	 * The simulation speed. Change it at any time. Negative values are treated
	 * as `0`.
	 */
	timeScale: number

	/**
	 * While `true`, the simulation does not advance but frames are still
	 * rendered. Set it at any time, including from inside `update`.
	 */
	paused = false

	readonly #update: (step: number) => void
	readonly #render: ((alpha: number, frameTime: number) => void) | undefined
	readonly #scheduler: FrameScheduler

	#running = false
	#handle = 0
	#last: number | undefined
	#accumulator = 0
	#elapsed = 0
	#ticks = 0
	#frames = 0
	#fps = 0

	/**
	 * @param options - The callbacks and timing settings.
	 * @throws {RangeError} If `fixedStep` or `maxFrameTime` is not a positive number.
	 */
	constructor(options: GameLoopOptions) {
		const fixedStep = options.fixedStep ?? 1 / 60
		const maxFrameTime = options.maxFrameTime ?? 0.25
		if (!(fixedStep > 0)) throw new RangeError('fixedStep must be greater than 0')
		if (!(maxFrameTime > 0)) throw new RangeError('maxFrameTime must be greater than 0')

		this.fixedStep = fixedStep
		this.maxFrameTime = maxFrameTime
		this.timeScale = options.timeScale ?? 1
		this.#update = options.update
		this.#render = options.render
		this.#scheduler = options.scheduler ?? animationFrameScheduler
	}

	/** Whether the loop is currently scheduling frames. */
	get running(): boolean {
		return this.#running
	}

	/** Simulated time in seconds. Grows by `fixedStep` for every update. */
	get elapsed(): number {
		return this.#elapsed
	}

	/** The number of simulation steps run so far. */
	get ticks(): number {
		return this.#ticks
	}

	/** The number of frames rendered so far. */
	get frames(): number {
		return this.#frames
	}

	/** A smoothed estimate of frames per second, measured from real time. */
	get fps(): number {
		return this.#fps
	}

	/** Starts the loop. Does nothing if it is already running. */
	start(): void {
		if (this.#running) return
		this.#running = true
		this.#last = undefined
		this.#handle = this.#scheduler.request(this.#onFrame)
	}

	/**
	 * Stops the loop. The simulation state is kept, so {@link GameLoop.start}
	 * continues where it left off without a time jump.
	 */
	stop(): void {
		if (!this.#running) return
		this.#running = false
		this.#scheduler.cancel(this.#handle)
	}

	/**
	 * Runs one frame of a given length, without waiting for the scheduler.
	 *
	 * Use it for headless simulation, replays and tests, where you control
	 * time yourself.
	 *
	 * @param frameTime - The real time that passed, in seconds.
	 * @example
	 * ```ts
	 * for (let i = 0; i < 600; i++) loop.advance(1 / 60) // simulate ten seconds
	 * ```
	 */
	advance(frameTime: number): void {
		const dt = Math.min(Math.max(frameTime, 0), this.maxFrameTime)

		if (!this.paused) {
			this.#accumulator += dt * Math.max(this.timeScale, 0)
			while (!this.paused && this.#accumulator + TOLERANCE >= this.fixedStep) {
				this.#update(this.fixedStep)
				this.#elapsed += this.fixedStep
				this.#ticks++
				this.#accumulator -= this.fixedStep
			}
			if (this.#accumulator < 0) this.#accumulator = 0
		}

		this.#frames++
		this.#render?.(this.#accumulator / this.fixedStep, dt)
	}

	readonly #onFrame = (now: number): void => {
		if (!this.#running) return

		const last = this.#last
		this.#last = now
		const raw = last === undefined ? 0 : Math.max(now - last, 0) / 1000

		if (raw > 0) {
			const instant = 1 / raw
			this.#fps = this.#fps === 0 ? instant : this.#fps + (instant - this.#fps) * 0.1
		}

		try {
			this.advance(raw)
		} catch (error) {
			this.stop()
			throw error
		}

		if (this.#running) this.#handle = this.#scheduler.request(this.#onFrame)
	}
}
