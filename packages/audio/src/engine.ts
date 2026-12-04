import type { AudioClip } from './clip.ts'
import { AudioError } from './errors.ts'
import { MusicPlayer } from './music.ts'
import { Sound } from './sound.ts'
import type { SpatialOptions } from './sound.ts'

const SMOOTHING = 0.015
const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'touchend']

interface Bus {
  readonly gain: GainNode
  volume: number
  muted: boolean
}

/** Options for {@link AudioEngine}. */
export interface AudioEngineOptions {
  /** An existing audio context to use. By default the engine creates its own. */
  context?: AudioContext
  /** Starting volumes by bus name, from 0 to 1. Unlisted buses start at `1`. */
  volumes?: Readonly<Record<string, number>>
  /** Supplies random numbers for pitch variation. Defaults to `Math.random`. */
  random?: () => number
  /** Pause audio while the page is hidden. Defaults to `true`. */
  suspendWhenHidden?: boolean
  /** How many copies of one clip may play at once before the oldest is stopped. Defaults to `8`. */
  maxInstances?: number
}

/** Options for {@link AudioEngine.play}. */
export interface PlayOptions {
  /** The bus to play on, for example `'music'` or `'voice'`. Defaults to `'sfx'`. */
  bus?: string
  /** The volume. Defaults to `1`. */
  volume?: number
  /** The playback speed. Defaults to `1`. */
  pitch?: number
  /**
   * Random change to the pitch, as a fraction. `0.1` plays between 90% and
   * 110% of the pitch. Defaults to `0`.
   */
  pitchVariation?: number
  /** Stereo position from -1 (left) to 1 (right). Ignored for positional sounds. Defaults to `0`. */
  pan?: number
  /** Repeat until stopped. Defaults to `false`. */
  loop?: boolean
  /** Seconds to wait before starting. Defaults to `0`. */
  delay?: number
  /** Overrides the engine's limit of copies of this clip playing at once. */
  maxInstances?: number
  /** Makes the sound louder and more centered the closer it is to the listener. */
  spatial?: SpatialOptions
  /** Called when the sound ends for any reason. */
  onEnded?: () => void
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1)
}

/**
 * Plays sounds and music through Web Audio.
 *
 * Sounds go through named buses such as `music` and `sfx`, which feed a master
 * volume. Browsers keep audio locked until the player interacts with the
 * page, so call {@link AudioEngine.unlockOnInteraction} once at startup.
 *
 * @example
 * ```ts
 * const audio = new AudioEngine()
 * audio.unlockOnInteraction()
 *
 * await audio.loadAll({ jump: '/jump.ogg', coin: '/coin.ogg', forest: '/forest.ogg' })
 *
 * audio.music.play('forest')
 * audio.play('coin', { pitchVariation: 0.1 })
 * audio.setVolume('music', 0.5)
 * ```
 */
export class AudioEngine {
  /** The underlying Web Audio context. */
  readonly context: AudioContext
  /** Where the listener is, for positional sounds. Move it with the camera or the player. */
  readonly listener: { x: number; y: number } = { x: 0, y: 0 }
  /** The music player. */
  readonly music: MusicPlayer

  readonly #ownsContext: boolean
  readonly #random: () => number
  readonly #maxInstances: number
  readonly #initialVolumes: Readonly<Record<string, number>>
  readonly #master: Bus
  readonly #buses = new Map<string, Bus>()
  readonly #clips = new Map<string, AudioClip>()
  readonly #loading = new Map<string, Promise<AudioClip>>()
  readonly #active = new Set<Sound>()
  readonly #byClip = new Map<string, Sound[]>()
  #removeVisibility: (() => void) | undefined

  /**
   * @param options - Context, starting volumes and limits.
   * @throws {AudioError} If Web Audio is not available and no context was given.
   */
  constructor(options: AudioEngineOptions = {}) {
    if (options.context) {
      this.context = options.context
      this.#ownsContext = false
    } else {
      const Constructor = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext
      if (!Constructor) throw new AudioError('unsupported', 'Web Audio is not available in this environment')
      this.context = new Constructor({ latencyHint: 'interactive' })
      this.#ownsContext = true
    }

    this.#random = options.random ?? Math.random
    this.#maxInstances = Math.max(1, options.maxInstances ?? 8)
    this.#initialVolumes = options.volumes ?? {}

    const masterGain = this.context.createGain()
    masterGain.gain.value = clamp01(this.#initialVolumes['master'] ?? 1)
    masterGain.connect(this.context.destination)
    this.#master = { gain: masterGain, volume: masterGain.gain.value, muted: false }
    this.#buses.set('master', this.#master)

    this.music = new MusicPlayer(this)

    if (options.suspendWhenHidden !== false && typeof document !== 'undefined') {
      const handler = (): void => {
        const action = document.hidden ? this.context.suspend() : this.context.resume()
        action.catch(() => undefined)
      }
      document.addEventListener('visibilitychange', handler)
      this.#removeVisibility = () => document.removeEventListener('visibilitychange', handler)
    }
  }

  /** The state of the context: `'suspended'` until the player has interacted with the page. */
  get state(): AudioContextState {
    return this.context.state
  }

  /** How many sounds are playing or waiting to start. */
  get playingCount(): number {
    return this.#active.size
  }

  /**
   * Starts the context. Browsers only allow this after the player has
   * interacted with the page.
   */
  async resume(): Promise<void> {
    await this.context.resume()
  }

  /**
   * Unlocks audio on the player's first click, key press or touch, then stops
   * listening.
   *
   * @param target - Where to listen for interaction. Defaults to the page.
   * @returns A function that stops listening early.
   */
  unlockOnInteraction(target: EventTarget = globalThis as unknown as EventTarget): () => void {
    const remove = (): void => {
      for (const name of INTERACTION_EVENTS) target.removeEventListener(name, handler)
    }
    const handler = (): void => {
      this.resume().then(
        () => {
          if (this.context.state === 'running') remove()
        },
        () => undefined
      )
    }
    for (const name of INTERACTION_EVENTS) target.addEventListener(name, handler)
    return remove
  }

  /**
   * Reads a bus's volume.
   *
   * @param bus - The bus name. Defaults to `'master'`.
   */
  getVolume(bus = 'master'): number {
    return this.#bus(bus).volume
  }

  /**
   * Sets a bus's volume.
   *
   * @param bus - The bus name, such as `'master'`, `'music'` or `'sfx'`.
   * @param volume - From 0 to 1. Values outside the range are clamped.
   */
  setVolume(bus: string, volume: number): void {
    const target = this.#bus(bus)
    target.volume = clamp01(volume)
    this.#applyBus(target)
  }

  /**
   * Mutes or unmutes a bus without losing its volume.
   *
   * @param bus - The bus name.
   * @param muted - Whether the bus is silent.
   */
  setMuted(bus: string, muted: boolean): void {
    const target = this.#bus(bus)
    target.muted = muted
    this.#applyBus(target)
  }

  /**
   * Tells whether a bus is muted.
   *
   * @param bus - The bus name.
   */
  isMuted(bus: string): boolean {
    return this.#bus(bus).muted
  }

  /** The volume of every bus, ready to store in your settings. */
  get volumes(): Record<string, number> {
    return Object.fromEntries([...this.#buses].map(([name, bus]) => [name, bus.volume]))
  }

  /**
   * Sets several bus volumes at once, for example when loading settings.
   *
   * @param volumes - Volumes by bus name.
   */
  setVolumes(volumes: Readonly<Record<string, number>>): void {
    for (const [bus, volume] of Object.entries(volumes)) this.setVolume(bus, volume)
  }

  /**
   * Registers a clip you decoded or generated yourself.
   *
   * @param name - The name to play it by.
   * @param buffer - The audio.
   */
  add(name: string, buffer: AudioBuffer): AudioClip {
    const clip: AudioClip = { name, buffer, duration: buffer.duration }
    this.#clips.set(name, clip)
    return clip
  }

  /**
   * Tells whether a clip is loaded.
   *
   * @param name - The clip's name.
   */
  has(name: string): boolean {
    return this.#clips.has(name)
  }

  /**
   * Finds a loaded clip.
   *
   * @param name - The clip's name.
   * @throws {AudioError} If no clip has that name.
   */
  get(name: string): AudioClip {
    const clip = this.#clips.get(name)
    if (!clip) throw new AudioError('unknown-clip', `No audio clip named "${name}" is loaded`)
    return clip
  }

  /**
   * Downloads and decodes a sound file. Loading a name twice returns the same
   * clip, and requests made at the same time share one download.
   *
   * @param name - The name to play it by.
   * @param url - Where the file is.
   * @throws {AudioError} With code `'load-failed'` or `'decode-failed'`.
   */
  async load(name: string, url: string | URL): Promise<AudioClip> {
    const existing = this.#clips.get(name)
    if (existing) return existing

    let pending = this.#loading.get(name)
    if (!pending) {
      pending = this.#fetchClip(name, url).finally(() => this.#loading.delete(name))
      this.#loading.set(name, pending)
    }
    return pending
  }

  /**
   * Loads many sounds at once.
   *
   * @param manifest - File URLs by clip name.
   * @param onProgress - Called after each clip finishes, for a loading bar.
   */
  async loadAll(
    manifest: Readonly<Record<string, string>>,
    onProgress?: (loaded: number, total: number) => void
  ): Promise<void> {
    const entries = Object.entries(manifest)
    let loaded = 0
    await Promise.all(
      entries.map(async ([name, url]) => {
        await this.load(name, url)
        loaded++
        onProgress?.(loaded, entries.length)
      })
    )
  }

  /**
   * Plays a clip.
   *
   * @param clip - A clip or the name of a loaded clip.
   * @param options - Volume, pitch, bus, position and more.
   * @returns A handle to change or stop the sound.
   * @throws {AudioError} If a named clip is not loaded.
   */
  play(clip: string | AudioClip, options: PlayOptions = {}): Sound {
    const resolved = typeof clip === 'string' ? this.get(clip) : clip
    const busName = options.bus ?? 'sfx'
    const bus = this.#bus(busName)

    const variation = options.pitchVariation ?? 0
    const pitch = (options.pitch ?? 1) * (1 + (this.#random() * 2 - 1) * variation)

    const limit = Math.max(1, options.maxInstances ?? this.#maxInstances)
    let playing = this.#byClip.get(resolved.name)
    if (!playing) {
      playing = []
      this.#byClip.set(resolved.name, playing)
    }
    while (playing.length >= limit) playing.shift()?.stop()

    const sound = new Sound({
      context: this.context,
      clip: resolved,
      bus: busName,
      destination: bus.gain,
      volume: options.volume ?? 1,
      pitch,
      pan: options.pan ?? 0,
      loop: options.loop ?? false,
      delay: options.delay ?? 0,
      spatial: options.spatial,
      listener: this.listener,
      onEnded: options.onEnded,
      release: (finished) => this.#release(finished)
    })
    this.#active.add(sound)
    playing.push(sound)

    if (this.context.state === 'suspended') this.context.resume().catch(() => undefined)
    return sound
  }

  /**
   * Updates positional sounds after the listener or a sound has moved. Call it
   * once per frame.
   */
  update(): void {
    for (const sound of this.#active) sound.updateSpatial(this.listener)
  }

  /**
   * Stops every sound, including music.
   *
   * @param fade - Seconds to fade out first. Defaults to stopping at once.
   */
  stopAll(fade = 0): void {
    for (const sound of [...this.#active]) sound.stop(fade)
  }

  /** Stops everything and releases the audio context if the engine created it. */
  destroy(): void {
    this.#removeVisibility?.()
    this.#removeVisibility = undefined
    this.stopAll()
    for (const bus of this.#buses.values()) bus.gain.disconnect()
    if (this.#ownsContext) this.context.close().catch(() => undefined)
  }

  #bus(name: string): Bus {
    let bus = this.#buses.get(name)
    if (!bus) {
      const gain = this.context.createGain()
      const volume = clamp01(this.#initialVolumes[name] ?? 1)
      gain.gain.value = volume
      gain.connect(this.#master.gain)
      bus = { gain, volume, muted: false }
      this.#buses.set(name, bus)
    }
    return bus
  }

  #applyBus(bus: Bus): void {
    bus.gain.gain.setTargetAtTime(bus.muted ? 0 : bus.volume, this.context.currentTime, SMOOTHING)
  }

  #release(sound: Sound): void {
    this.#active.delete(sound)
    const list = this.#byClip.get(sound.clip.name)
    const index = list ? list.indexOf(sound) : -1
    if (list && index >= 0) list.splice(index, 1)
  }

  async #fetchClip(name: string, url: string | URL): Promise<AudioClip> {
    let response: Response
    try {
      response = await fetch(url)
    } catch (error) {
      throw new AudioError('load-failed', `Could not load "${name}" from ${String(url)}`, error)
    }
    if (!response.ok) {
      throw new AudioError(
        'load-failed',
        `Could not load "${name}" from ${String(url)}: ${response.status} ${response.statusText}`
      )
    }
    let buffer: AudioBuffer
    try {
      buffer = await this.context.decodeAudioData(await response.arrayBuffer())
    } catch (error) {
      throw new AudioError('decode-failed', `Could not decode "${name}" from ${String(url)}`, error)
    }
    return this.add(name, buffer)
  }
}
