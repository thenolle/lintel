import { SaveError } from './errors.ts'

/**
 * Where saves are kept. Implement these four methods to store saves
 * anywhere: IndexedDB, a file, a server.
 */
export interface StorageBackend {
  /**
   * Reads a value.
   *
   * @param key - The key to read.
   * @returns The stored text, or `null` if the key does not exist.
   */
  get(key: string): Promise<string | null>

  /**
   * Writes a value, replacing any existing one.
   *
   * @param key - The key to write.
   * @param value - The text to store.
   */
  set(key: string, value: string): Promise<void>

  /**
   * Deletes a value. Does nothing if the key does not exist.
   *
   * @param key - The key to delete.
   */
  remove(key: string): Promise<void>

  /**
   * Lists keys that start with a prefix.
   *
   * @param prefix - The prefix to match.
   */
  keys(prefix: string): Promise<string[]>
}

/**
 * Keeps saves in memory. Nothing survives a reload, which suits tests,
 * previews and games without persistence.
 *
 * @example
 * ```ts
 * const saves = new SaveManager({ storage: new MemoryStorage(), namespace: 'demo' })
 * ```
 */
export class MemoryStorage implements StorageBackend {
  readonly #values = new Map<string, string>()

  /**
   * @param initial - Values to start with.
   */
  constructor(initial: Readonly<Record<string, string>> = {}) {
    for (const [key, value] of Object.entries(initial)) this.#values.set(key, value)
  }

  /** The number of stored values. */
  get size(): number {
    return this.#values.size
  }

  async get(key: string): Promise<string | null> {
    return this.#values.get(key) ?? null
  }

  async set(key: string, value: string): Promise<void> {
    this.#values.set(key, value)
  }

  async remove(key: string): Promise<void> {
    this.#values.delete(key)
  }

  async keys(prefix: string): Promise<string[]> {
    return [...this.#values.keys()].filter((key) => key.startsWith(prefix))
  }
}

/** The parts of the browser's `Storage` that {@link LocalStorageBackend} uses. */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

/**
 * Keeps saves in the browser's `localStorage`. Browsers allow about 5 MB per
 * site.
 *
 * Errors, such as a full quota, are reported as {@link SaveError}s with the
 * code `'storage-failed'`.
 */
export class LocalStorageBackend implements StorageBackend {
  readonly #storage: StorageLike

  /**
   * @param storage - The storage to use. Defaults to `localStorage`.
   * @throws {SaveError} If `localStorage` is not available, for example in private modes that block it.
   */
  constructor(storage?: StorageLike) {
    if (storage) {
      this.#storage = storage
      return
    }
    try {
      this.#storage = globalThis.localStorage
    } catch (error) {
      throw new SaveError('storage-unavailable', 'localStorage is not available', error)
    }
    if (!this.#storage) throw new SaveError('storage-unavailable', 'localStorage is not available')
  }

  async get(key: string): Promise<string | null> {
    try {
      return this.#storage.getItem(key)
    } catch (error) {
      throw new SaveError('storage-failed', `Could not read "${key}"`, error)
    }
  }

  async set(key: string, value: string): Promise<void> {
    try {
      this.#storage.setItem(key, value)
    } catch (error) {
      throw new SaveError('storage-failed', `Could not write "${key}". The storage may be full.`, error)
    }
  }

  async remove(key: string): Promise<void> {
    try {
      this.#storage.removeItem(key)
    } catch (error) {
      throw new SaveError('storage-failed', `Could not delete "${key}"`, error)
    }
  }

  async keys(prefix: string): Promise<string[]> {
    const result: string[] = []
    try {
      for (let i = 0; i < this.#storage.length; i++) {
        const key = this.#storage.key(i)
        if (key !== null && key.startsWith(prefix)) result.push(key)
      }
    } catch (error) {
      throw new SaveError('storage-failed', 'Could not list saves', error)
    }
    return result
  }
}
