import type { AudioClip } from './clip.ts'
import { AudioError } from './errors.ts'
import { spatialize } from './spatial.ts'
import type { Point2 } from './spatial.ts'

const SMOOTHING = 0.015
const STOP_MARGIN = 0.02

/** Makes a sound louder and more centered the closer it is to the listener. */
export interface SpatialOptions {
  /** Where the sound comes from. */
  position: Point2
  /** The distance at which the sound becomes silent. */
  maxDistance: number
  /** How fast the volume falls off. `1` is linear. Defaults to `1`. */
  rolloff?: number
}

/**
 * What a {@link Sound} is built from.
 *
 * @internal Sounds are created by `AudioEngine.play`.
 */
export interface SoundInit {
  readonly context: AudioContext
  readonly clip: AudioClip
  readonly bus: string
  readonly destination: AudioNode
  readonly volume: number
  readonly pitch: number
  readonly pan: number
  readonly loop: boolean
  readonly delay: number
  readonly spatial: SpatialOptions | undefined
  readonly listener: Point2
  readonly onEnded: (() => void) | undefined
  readonly release: (sound: Sound) => void
}

function clampPan(value: number): number {
  return Math.min(Math.max(value, -1), 1)
}

/**
 * One playing instance of a clip.
 *
 * Get one from `AudioEngine.play`, keep it to change the sound while it
 * plays, and let it go when you do not care. Sounds clean themselves up when
 * they finish.
 *
 * @example
 * ```ts
 * const engine = sound.play('engine', { loop: true, volume: 0.4 })
 * engine.pitch = 1 + speed * 0.5
 * engine.stop(0.5)
 * ```
 */
export class Sound {
  /** The clip being played. */
  readonly clip: AudioClip
  /** The name of the bus the sound plays on. */
  readonly bus: string

  readonly #context: AudioContext
  readonly #source: AudioBufferSourceNode
  readonly #gain: GainNode
  readonly #panner: StereoPannerNode
  readonly #onEnded: (() => void) | undefined
  readonly #release: (sound: Sound) => void
  readonly #maxDistance: number
  readonly #rolloff: number
  readonly #position: { x: number; y: number } | undefined

  #volume: number
  #pitch: number
  #pan: number
  #attenuation = 1
  #effectivePan: number
  #stopped = false
  #ended = false

  /**
   * @param init - Everything the sound needs. Use `AudioEngine.play` instead of calling this directly.
   * @throws {RangeError} If a spatial `maxDistance` is not greater than 0.
   */
  constructor(init: SoundInit) {
    const context = init.context
    this.clip = init.clip
    this.bus = init.bus
    this.#context = context
    this.#onEnded = init.onEnded
    this.#release = init.release
    this.#volume = Math.max(0, init.volume)
    this.#pitch = init.pitch
    this.#pan = clampPan(init.pan)
    this.#effectivePan = this.#pan

    if (init.spatial) {
      if (!(init.spatial.maxDistance > 0)) throw new RangeError('maxDistance must be greater than 0')
      this.#position = { x: init.spatial.position.x, y: init.spatial.position.y }
      this.#maxDistance = init.spatial.maxDistance
      this.#rolloff = init.spatial.rolloff ?? 1
      const result = spatialize(init.listener, this.#position, this.#maxDistance, this.#rolloff)
      this.#attenuation = result.gain
      this.#effectivePan = result.pan
    } else {
      this.#maxDistance = 0
      this.#rolloff = 1
    }

    this.#source = context.createBufferSource()
    this.#source.buffer = init.clip.buffer
    this.#source.loop = init.loop
    this.#source.playbackRate.value = this.#pitch

    this.#gain = context.createGain()
    this.#gain.gain.value = this.#volume * this.#attenuation
    this.#panner = context.createStereoPanner()
    this.#panner.pan.value = this.#effectivePan

    this.#source.connect(this.#gain)
    this.#gain.connect(this.#panner)
    this.#panner.connect(init.destination)

    this.#source.onended = () => this.#handleEnded()
    this.#source.start(context.currentTime + init.delay)
  }

  /** Whether the sound is still playing or waiting to start. */
  get playing(): boolean {
    return !this.#ended && !this.#stopped
  }

  /** The volume, where `1` is the clip's own level. */
  get volume(): number {
    return this.#volume
  }

  set volume(value: number) {
    this.#volume = Math.max(0, value)
    this.#applyGain()
  }

  /** The playback speed, where `1` is normal and `2` is an octave higher and twice as fast. */
  get pitch(): number {
    return this.#pitch
  }

  set pitch(value: number) {
    this.#pitch = Math.max(0, value)
    this.#source.playbackRate.setTargetAtTime(this.#pitch, this.#context.currentTime, SMOOTHING)
  }

  /** The stereo position from -1 (left) to 1 (right). Positional sounds set it themselves. */
  get pan(): number {
    return this.#pan
  }

  set pan(value: number) {
    this.#pan = clampPan(value)
    if (!this.#position) {
      this.#effectivePan = this.#pan
      this.#applyPan()
    }
  }

  /** Where a positional sound comes from, or `undefined` for other sounds. */
  get position(): Point2 | undefined {
    return this.#position
  }

  /**
   * Moves a positional sound. The change is heard after the next
   * `AudioEngine.update`.
   *
   * @param x - The new x position.
   * @param y - The new y position.
   * @throws {AudioError} If the sound was not started with `spatial` options.
   */
  setPosition(x: number, y: number): void {
    if (!this.#position) throw new AudioError('not-spatial', 'This sound was not started with spatial options')
    this.#position.x = x
    this.#position.y = y
  }

  /**
   * Recomputes volume and panning for a positional sound. `AudioEngine.update`
   * calls this for you.
   *
   * @param listener - Where the listener is.
   */
  updateSpatial(listener: Point2): void {
    if (!this.#position || !this.playing) return
    const result = spatialize(listener, this.#position, this.#maxDistance, this.#rolloff)
    this.#attenuation = result.gain
    this.#effectivePan = result.pan
    this.#applyGain()
    this.#applyPan()
  }

  /**
   * Gradually changes the volume.
   *
   * @param volume - The volume to reach.
   * @param seconds - How long the change takes.
   */
  fadeTo(volume: number, seconds: number): void {
    if (!this.playing) return
    const now = this.#context.currentTime
    const gain = this.#gain.gain
    this.#volume = Math.max(0, volume)
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(gain.value, now)
    gain.linearRampToValueAtTime(this.#volume * this.#attenuation, now + Math.max(seconds, 0))
  }

  /**
   * Stops the sound.
   *
   * @param fade - Seconds to fade out first. Defaults to stopping at once.
   */
  stop(fade = 0): void {
    if (!this.playing) return
    this.#stopped = true
    this.#release(this)

    if (fade > 0) {
      const now = this.#context.currentTime
      const gain = this.#gain.gain
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(gain.value, now)
      gain.linearRampToValueAtTime(0, now + fade)
      this.#source.stop(now + fade + STOP_MARGIN)
    } else {
      this.#source.stop()
    }
  }

  #applyGain(): void {
    if (!this.playing) return
    this.#gain.gain.setTargetAtTime(this.#volume * this.#attenuation, this.#context.currentTime, SMOOTHING)
  }

  #applyPan(): void {
    if (!this.playing) return
    this.#panner.pan.setTargetAtTime(this.#effectivePan, this.#context.currentTime, SMOOTHING)
  }

  #handleEnded(): void {
    if (this.#ended) return
    this.#ended = true
    if (!this.#stopped) {
      this.#stopped = true
      this.#release(this)
    }
    this.#source.disconnect()
    this.#gain.disconnect()
    this.#panner.disconnect()
    this.#onEnded?.()
  }
}
