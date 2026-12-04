/** How an animation behaves when it reaches its last frame. */
export type AnimationMode = 'loop' | 'once' | 'pingpong'

/** A sequence of frames played at a fixed speed. */
export interface AnimationClip {
  /** The frames to show, in order. Use atlas names or indices. */
  readonly frames: readonly (string | number)[]
  /** Frames per second. Must be greater than 0. */
  readonly fps: number
  /**
   * `'loop'` starts over, `'once'` stays on the last frame, `'pingpong'`
   * plays forward then backward. Defaults to `'loop'`.
   */
  readonly mode?: AnimationMode
}

const EPSILON = 1e-9

/**
 * Plays an {@link AnimationClip}, tracking which frame to show.
 *
 * Call {@link Animator.update} every simulation step, then ask for the
 * current {@link Animator.frame} and look it up in an atlas.
 *
 * @example
 * ```ts
 * const run = { frames:, fps: 10 }[0][1][2][3]
 * const idle = { frames:, fps: 2 }[4][5]
 *
 * const animator = new Animator(idle)
 * animator.play(moving ? run : idle) // keeps its place if the clip is unchanged
 * animator.update(dt)
 * const frame = atlas.get(animator.frame)
 * ```
 */
export class Animator {
  /** Playback speed. `1` is normal, `2` is twice as fast, `0` pauses. */
  speed = 1

  #clip: AnimationClip | undefined
  #time = 0

  /**
   * @param clip - The clip to start with.
   */
  constructor(clip?: AnimationClip) {
    if (clip) this.play(clip, true)
  }

  /** The clip that is playing, if any. */
  get clip(): AnimationClip | undefined {
    return this.#clip
  }

  /** Seconds since the clip started, scaled by speed. */
  get time(): number {
    return this.#time
  }

  /** Whether a `'once'` clip has played through. Always `false` for other modes. */
  get finished(): boolean {
    const clip = this.#clip
    return clip !== undefined && clip.mode === 'once' && this.#position(clip) >= clip.frames.length
  }

  /** The index into the clip's frame list that is showing. */
  get frameIndex(): number {
    const clip = this.#clip
    if (!clip) return 0
    const count = clip.frames.length
    const position = this.#position(clip)
    if (clip.mode === 'once') return Math.min(position, count - 1)
    if (clip.mode === 'pingpong') {
      if (count === 1) return 0
      const cycle = count * 2 - 2
      const step = position % cycle
      return step < count ? step : cycle - step
    }
    return position % count
  }

  /** The frame that is showing: an atlas name or index. `undefined` without a clip. */
  get frame(): string | number | undefined {
    return this.#clip?.frames[this.frameIndex]
  }

  /**
   * Starts a clip.
   *
   * Playing the clip that is already playing does nothing, so you can call
   * this every frame with the clip that matches the current state.
   *
   * @param clip - The clip to play.
   * @param restart - Start from the first frame even if this clip is already playing.
   * @throws {RangeError} If the clip has no frames or its fps is not greater than 0.
   */
  play(clip: AnimationClip, restart = false): this {
    if (clip.frames.length === 0) throw new RangeError('A clip needs at least one frame')
    if (!(clip.fps > 0)) throw new RangeError('A clip needs an fps greater than 0')
    if (clip !== this.#clip || restart) {
      this.#clip = clip
      this.#time = 0
    }
    return this
  }

  /** Starts the current clip again from its first frame. */
  restart(): this {
    this.#time = 0
    return this
  }

  /**
   * Advances time.
   *
   * @param dt - The time step in seconds.
   */
  update(dt: number): this {
    if (this.#clip && dt > 0) this.#time += dt * Math.max(this.speed, 0)
    return this
  }

  #position(clip: AnimationClip): number {
    return Math.floor(this.#time * clip.fps + EPSILON)
  }
}
