import type { AudioClip } from './clip.ts'
import type { AudioEngine } from './engine.ts'
import type { Sound } from './sound.ts'

/** Options for {@link MusicPlayer.play}. */
export interface MusicOptions {
  /** Seconds to crossfade from the current track. Defaults to `1`. */
  fade?: number
  /** The track's volume. Defaults to `1`. */
  volume?: number
  /** Whether the track repeats. Defaults to `true`. */
  loop?: boolean
}

/**
 * Plays one music track at a time, crossfading between tracks.
 *
 * Use it through `engine.music`. Music plays on the `music` bus, so the
 * player's music volume setting controls it.
 *
 * @example
 * ```ts
 * engine.music.play('forest')
 * // later, entering a fight
 * engine.music.play('battle', { fade: 0.5 })
 * // and when leaving
 * engine.music.stop(2)
 * ```
 */
export class MusicPlayer {
  readonly #engine: AudioEngine
  #sound: Sound | undefined
  #name: string | undefined

  /**
   * @param engine - The engine to play on. `AudioEngine` creates one for you.
   */
  constructor(engine: AudioEngine) {
    this.#engine = engine
  }

  /** The name of the track that is playing, or `undefined`. */
  get current(): string | undefined {
    return this.#sound?.playing ? this.#name : undefined
  }

  /** The playing track's `Sound`, or `undefined`. */
  get sound(): Sound | undefined {
    return this.#sound?.playing ? this.#sound : undefined
  }

  /**
   * Starts a track. If it is already playing it keeps going, and only its
   * volume changes.
   *
   * @param clip - A clip or the name of a loaded clip.
   * @param options - Fade, volume and looping.
   * @returns The playing sound.
   */
  play(clip: string | AudioClip, options: MusicOptions = {}): Sound {
    const resolved = typeof clip === 'string' ? this.#engine.get(clip) : clip
    const volume = options.volume ?? 1
    const fade = options.fade ?? 1

    const existing = this.#sound
    if (existing?.playing && this.#name === resolved.name) {
      existing.fadeTo(volume, fade)
      return existing
    }
    existing?.stop(fade)

    const sound = this.#engine.play(resolved, {
      bus: 'music',
      loop: options.loop ?? true,
      volume: fade > 0 ? 0 : volume,
      maxInstances: Number.POSITIVE_INFINITY
    })
    if (fade > 0) sound.fadeTo(volume, fade)
    this.#sound = sound
    this.#name = resolved.name
    return sound
  }

  /**
   * Fades the music out and stops it.
   *
   * @param fade - Seconds to fade. Defaults to `1`.
   */
  stop(fade = 1): void {
    this.#sound?.stop(fade)
    this.#sound = undefined
    this.#name = undefined
  }

  /**
   * Gradually changes the music's volume.
   *
   * @param volume - The volume to reach.
   * @param seconds - How long the change takes.
   */
  fadeTo(volume: number, seconds: number): void {
    this.#sound?.fadeTo(volume, seconds)
  }
}
