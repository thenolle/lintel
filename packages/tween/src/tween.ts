import { easings } from './easing.ts'
import type { EasingFunction, EasingName } from './easing.ts'

type NumericKeys<T> = { [K in keyof T]-?: T[K] extends number ? K : never }[keyof T]

/** The numeric properties of `T` that a tween can animate, with their end values. */
export type TweenTargets<T> = { [K in NumericKeys<T>]?: number }

/** Options for a {@link Tween}. */
export interface TweenOptions<T> {
  /** How long one run takes, in seconds. `0` jumps straight to the end. */
  duration: number
  /** Seconds to wait before starting. Defaults to `0`. */
  delay?: number
  /** A curve from {@link easings}, or your own function. Defaults to `'quadOut'`. */
  easing?: EasingName | EasingFunction
  /** How many extra times to run. `Infinity` never stops. Defaults to `0`. */
  repeat?: number
  /** Play every other run backwards. Defaults to `false`. */
  yoyo?: boolean
  /**
   * Called after each update.
   *
   * @param target - The animated object.
   * @param progress - How far along the current run is, from 0 to 1 (backwards on yoyo runs).
   */
  onUpdate?: (target: T, progress: number) => void
  /** Called once when the tween finishes. It is not called when the tween is killed. */
  onComplete?: () => void
}

interface Entry {
  readonly key: string
  from: number
  readonly to: number
}

/**
 * Moves numeric properties of an object toward target values over time.
 *
 * The start values are read when the delay ends, so a tween can follow
 * another one. Drive it by calling {@link Tween.update} every frame, or let
 * {@link Tweens} do that for you.
 *
 * @typeParam T - The type of the animated object.
 * @example
 * ```ts
 * const sprite = { x: 0, alpha: 0 }
 * const tween = new Tween(sprite, { x: 100, alpha: 1 }, { duration: 0.5, easing: 'cubicOut' })
 *
 * tween.update(0.25)
 * await tween.done // after enough updates
 * ```
 */
export class Tween<T extends object> {
  /** The animated object. */
  readonly target: T
  /** Resolves `true` when the tween completes, or `false` if it was killed. */
  readonly done: Promise<boolean>
  /** Set to `true` to freeze the tween. */
  paused = false

  readonly #entries: Entry[] = []
  readonly #duration: number
  readonly #repeat: number
  readonly #yoyo: boolean
  readonly #easing: EasingFunction
  readonly #onUpdate: ((target: T, progress: number) => void) | undefined
  readonly #onComplete: (() => void) | undefined
  readonly #resolve: (completed: boolean) => void

  #delay: number
  #elapsed = 0
  #started = false
  #state: 'running' | 'completing' | 'completed' | 'killed' = 'running'

  /**
   * @param target - The object to animate.
   * @param to - The end values of its numeric properties.
   * @param options - Duration, easing and other settings.
   * @throws {RangeError} For a negative duration or delay, a bad repeat count, or an unknown easing name.
   */
  constructor(target: T, to: TweenTargets<T>, options: TweenOptions<T>) {
    const delay = options.delay ?? 0
    const repeat = options.repeat ?? 0
    if (!(options.duration >= 0) || !Number.isFinite(options.duration)) {
      throw new RangeError('A tween duration must be 0 or more')
    }
    if (!(delay >= 0) || !Number.isFinite(delay)) throw new RangeError('A tween delay must be 0 or more')
    if (!(Number.isInteger(repeat) || repeat === Number.POSITIVE_INFINITY) || repeat < 0) {
      throw new RangeError('A tween repeat must be a whole number or Infinity')
    }

    const easing = options.easing ?? 'quadOut'
    const resolved = typeof easing === 'string' ? easings[easing] : easing
    if (typeof resolved !== 'function') throw new RangeError(`Unknown easing "${String(easing)}"`)

    this.target = target
    this.#duration = options.duration
    this.#delay = delay
    this.#repeat = repeat
    this.#yoyo = options.yoyo ?? false
    this.#easing = resolved
    this.#onUpdate = options.onUpdate
    this.#onComplete = options.onComplete

    for (const [key, value] of Object.entries(to)) {
      if (typeof value === 'number') this.#entries.push({ key, from: 0, to: value })
    }

    let resolve: (completed: boolean) => void = () => undefined
    this.done = new Promise<boolean>((r) => {
      resolve = r
    })
    this.#resolve = resolve
  }

  /** Whether the tween has completed or been killed. */
  get finished(): boolean {
    return this.#state !== 'running'
  }

  /**
   * Advances time.
   *
   * @param dt - The time step in seconds.
   * @returns `true` while the tween is still running.
   */
  update(dt: number): boolean {
    if (this.#state !== 'running') return false
    if (this.paused || !(dt > 0)) return true

    if (this.#delay > 0) {
      if (dt < this.#delay) {
        this.#delay -= dt
        return true
      }
      dt -= this.#delay
      this.#delay = 0
    }
    this.#begin()
    this.#elapsed += dt
    this.#step()
    return this.#state === 'running'
  }

  /**
  * Jumps to the end values and completes the tween. Does nothing if the
  * tween is already finishing, so it is safe to call from `onUpdate`.
   *
   * @throws {RangeError} If the tween repeats forever.
   */
  complete(): void {
    if (this.#state !== 'running') return
    if (this.#repeat === Number.POSITIVE_INFINITY) {
      throw new RangeError('A tween that repeats forever cannot be completed')
    }
    this.#begin()
    this.#delay = 0
    this.#elapsed = this.#total()
    this.#step()
  }

  /**
   * Stops the tween where it is, without calling `onComplete`. Killing a
   * tween from its own `onUpdate` on the final frame also prevents completion.
   */
  kill(): void {
    if (this.#state === 'completed' || this.#state === 'killed') return
    this.#state = 'killed'
    this.#resolve(false)
  }

  #total(): number {
    return this.#duration === 0 ? 0 : this.#duration * (this.#repeat + 1)
  }

  #begin(): void {
    if (this.#started) return
    this.#started = true
    const values = this.target as unknown as Record<string, number>
    for (const entry of this.#entries) entry.from = values[entry.key] as number
  }

  #position(): number {
    const duration = this.#duration
    if (duration === 0) return 1
    const iteration = Math.min(Math.floor(this.#elapsed / duration), this.#repeat)
    const local = Math.min(this.#elapsed - iteration * duration, duration) / duration
    return this.#yoyo && iteration % 2 === 1 ? 1 - local : local
  }

  #step(): void {
    const position = this.#position()
    const eased = position <= 0 ? 0 : position >= 1 ? 1 : this.#easing(position)
    const values = this.target as unknown as Record<string, number>
    for (const entry of this.#entries) {
      values[entry.key] = eased === 0 ? entry.from : eased === 1 ? entry.to : entry.from + (entry.to - entry.from) * eased
    }

    const reachedEnd = this.#elapsed >= this.#total()
    if (reachedEnd) this.#state = 'completing'

    try {
      this.#onUpdate?.(this.target, position)
    } catch (error) {
      if (reachedEnd && this.#state === 'completing') {
        this.#state = 'completed'
        this.#resolve(true)
      }
      throw error
    }

    if (!reachedEnd || this.#state !== 'completing') return
    this.#state = 'completed'
    try {
      this.#onComplete?.()
    } finally {
      this.#resolve(true)
    }
  }
}

interface ActiveTween {
  readonly target: object
  readonly finished: boolean
  update(dt: number): boolean
  kill(): void
}

/**
 * Runs many tweens from one update call.
 *
 * @example
 * ```ts
 * const tweens = new Tweens()
 *
 * tweens.to(menu.position, { x: 0 }, { duration: 0.4, easing: 'backOut' })
 * await tweens.to(menu, { alpha: 1 }, { duration: 0.2 }).done
 *
 * // in your update step
 * tweens.update(step)
 * ```
 */
export class Tweens {
  /** Speeds up or slows down every tween. `1` is normal. */
  timeScale = 1

  #active: ActiveTween[] = []

  /** How many tweens are running. */
  get count(): number {
    return this.#active.length
  }

  /**
   * Starts a tween.
   *
   * @param target - The object to animate.
   * @param to - The end values of its numeric properties.
   * @param options - Duration, easing and other settings.
   */
  to<T extends object>(target: T, to: TweenTargets<T>, options: TweenOptions<T>): Tween<T> {
    return this.add(new Tween(target, to, options))
  }

  /**
   * Adds a tween you created yourself.
   *
   * @param tween - The tween to run.
   */
  add<T extends object>(tween: Tween<T>): Tween<T> {
    this.#active.push(tween)
    return tween
  }

  /**
   * Advances every tween. Tweens started by callbacks begin on the next update.
   *
   * @param dt - The time step in seconds.
   */
  update(dt: number): void {
    const step = dt * this.timeScale
    for (const tween of [...this.#active]) tween.update(step)
    this.#active = this.#active.filter((tween) => !tween.finished)
  }

  /**
   * Stops tweens without finishing them.
   *
   * @param target - Only stop tweens of this object. Omit to stop all.
   * @returns How many tweens were stopped.
   */
  cancel(target?: object): number {
    let stopped = 0
    for (const tween of this.#active) {
      if (target === undefined || tween.target === target) {
        tween.kill()
        stopped++
      }
    }
    this.#active = this.#active.filter((tween) => !tween.finished)
    return stopped
  }
}
