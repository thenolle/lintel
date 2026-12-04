import { decode, encode } from './serialize.ts'
import type { StorageBackend } from './storage.ts'

/**
 * Player preferences such as volume, key bindings and graphics options.
 *
 * Stored values are merged over your defaults, so a new option appears for
 * players who saved before it existed, and a damaged file falls back to the
 * defaults instead of failing.
 *
 * @typeParam T - The shape of your settings.
 * @example
 * ```ts
 * const settings = new Settings(storage, 'my-game', { volume: 0.8, fullscreen: false })
 * await settings.load()
 *
 * await settings.update({ volume: 0.5 })
 * settings.value.volume // 0.5
 * ```
 */
export class Settings<T extends object> {
  readonly #storage: StorageBackend
  readonly #key: string
  readonly #defaults: T
  #value: T

  /**
   * @param storage - Where to keep the settings.
   * @param namespace - Your game's name, matching the one used for saves.
   * @param defaults - The values used for anything not yet stored.
   */
  constructor(storage: StorageBackend, namespace: string, defaults: T) {
    this.#storage = storage
    this.#key = `${namespace}/settings`
    this.#defaults = defaults
    this.#value = { ...defaults }
  }

  /** The current settings. Call {@link Settings.load} first to read stored values. */
  get value(): Readonly<T> {
    return this.#value
  }

  /**
   * Reads the stored settings, merged over the defaults.
   *
   * @returns The resulting settings.
   */
  async load(): Promise<Readonly<T>> {
    let stored: object = {}
    try {
      const raw = await this.#storage.get(this.#key)
      if (raw !== null) {
        const parsed = decode(JSON.parse(raw))
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) stored = parsed
      }
    } catch {
      stored = {}
    }
    this.#value = { ...this.#defaults, ...stored }
    return this.#value
  }

  /**
   * Changes some settings and saves them.
   *
   * @param patch - The values to change.
   * @returns The resulting settings.
   */
  async update(patch: Partial<T>): Promise<Readonly<T>> {
    this.#value = { ...this.#value, ...patch }
    await this.#storage.set(this.#key, JSON.stringify(encode(this.#value)))
    return this.#value
  }

  /** Restores the defaults and deletes the stored settings. */
  async reset(): Promise<Readonly<T>> {
    this.#value = { ...this.#defaults }
    await this.#storage.remove(this.#key)
    return this.#value
  }
}
