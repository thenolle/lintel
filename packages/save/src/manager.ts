import { SaveError } from './errors.ts'
import { checksum, decode, encode } from './serialize.ts'
import type { StorageBackend } from './storage.ts'

/** Extra information stored next to a save, for example for a load-game menu. */
export type SlotMeta = Readonly<Record<string, unknown>>

/** A save slot's summary, available without loading the game state. */
export interface SaveInfo {
  /** The slot name. */
  readonly slot: string
  /** The game's data version when the save was written. */
  readonly version: number
  /** When the save was written. */
  readonly savedAt: Date
  /** The metadata stored with the save, such as a title or play time. */
  readonly meta: SlotMeta
  /** `true` when the save is damaged. Its other fields are then placeholders. */
  readonly corrupt: boolean
}

/**
 * Upgrades saved data by one version.
 *
 * @param data - The data as written by the older version.
 * @returns The data in the shape of the next version.
 */
export type Migration = (data: unknown) => unknown

/** Options for {@link SaveManager}. */
export interface SaveManagerOptions {
  /** Where saves are kept. */
  storage: StorageBackend
  /** A name for your game, which keeps its saves apart from other data in the same storage. */
  namespace: string
  /**
   * The current version of your save data. Raise it whenever the shape of
   * your state changes. Defaults to `1`.
   */
  version?: number
  /**
   * Upgrades from older versions. The entry at key `n` converts data from
   * version `n` to version `n + 1`. Saves are upgraded step by step.
   */
  migrations?: Readonly<Record<number, Migration>>
  /** Supplies the current time. Defaults to `new Date()`. */
  now?: () => Date
  /**
   * Called when a damaged save was replaced by its backup while loading.
   *
   * @param slot - The slot that was recovered.
   * @param error - Why the main save was rejected.
   */
  onRecover?: (slot: string, error: SaveError) => void
}

interface Envelope {
  lintel: 1
  version: number
  savedAt: string
  meta: unknown
  checksum: string
  data: unknown
}

const SLOT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

/**
 * Saves and loads game state in named slots.
 *
 * Each save is wrapped with its version, time and checksum. Saving keeps the
 * previous good save as a backup, and loading falls back to it if the main
 * file is damaged. Saves written by older versions of your game are upgraded
 * with your migrations, and saves from newer versions are refused.
 *
 * @typeParam T - The type of your game state.
 * @example
 * ```ts
 * interface State { level: number; inventory: Map<string, number> }
 *
 * const saves = new SaveManager<State>({
 *   storage: new LocalStorageBackend(),
 *   namespace: 'my-game',
 *   version: 2,
 *   migrations: { 1: (old) => ({ ...(old as object), inventory: new Map() }) }
 * })
 *
 * await saves.save('slot-1', state, { title: 'Level 3', playTime: 5400 })
 * const loaded = await saves.load('slot-1')
 * ```
 */
export class SaveManager<T> {
  /** The current data version. */
  readonly version: number

  readonly #storage: StorageBackend
  readonly #savePrefix: string
  readonly #backupPrefix: string
  readonly #migrations: Readonly<Record<number, Migration>>
  readonly #now: () => Date
  readonly #onRecover: ((slot: string, error: SaveError) => void) | undefined

  /**
   * @param options - The storage, namespace, version and migrations.
   */
  constructor(options: SaveManagerOptions) {
    this.version = options.version ?? 1
    this.#storage = options.storage
    this.#savePrefix = `${options.namespace}/save/`
    this.#backupPrefix = `${options.namespace}/backup/`
    this.#migrations = options.migrations ?? {}
    this.#now = options.now ?? (() => new Date())
    this.#onRecover = options.onRecover
  }

  /**
   * Writes a save, keeping the previous one as a backup.
   *
   * The state is captured immediately, before the first wait, so changes made
   * to it afterwards do not leak into the save.
   *
   * @param slot - The slot name: letters, digits, dots, dashes and underscores, up to 64 characters.
   * @param data - The game state. See `encode` for what is supported.
   * @param meta - Information for menus, such as a title or play time.
   * @throws {SaveError} If the slot name is invalid or the storage fails.
   * @throws {TypeError} If the state contains a function, a symbol, or itself.
   */
  async save(slot: string, data: T, meta: SlotMeta = {}): Promise<SaveInfo> {
    this.#checkSlot(slot)
    const savedAt = this.#now()
    const encodedData = encode(data)
    const envelope: Envelope = {
      lintel: 1,
      version: this.version,
      savedAt: savedAt.toISOString(),
      meta: encode(meta),
      checksum: checksum(JSON.stringify(encodedData)),
      data: encodedData
    }
    const text = JSON.stringify(envelope)

    const key = this.#savePrefix + slot
    const previous = await this.#storage.get(key)
    if (previous !== null && this.#isIntact(previous)) {
      await this.#storage.set(this.#backupPrefix + slot, previous)
    }
    await this.#storage.set(key, text)
    return { slot, version: this.version, savedAt, meta, corrupt: false }
  }

  /**
   * Reads a save.
   *
   * @param slot - The slot name.
   * @returns The game state, or `undefined` if the slot is empty.
   * @throws {SaveError} With code `'corrupt'` if the save and its backup are both damaged,
   * `'newer-version'` if it was written by a newer game, or `'migration-failed'`
   * if it cannot be upgraded.
   */
  async load(slot: string): Promise<T | undefined> {
    this.#checkSlot(slot)
    const raw = await this.#storage.get(this.#savePrefix + slot)
    if (raw === null) return undefined

    try {
      return this.#read(raw)
    } catch (error) {
      if (!(error instanceof SaveError) || error.code !== 'corrupt') throw error
      const backup = await this.#storage.get(this.#backupPrefix + slot)
      if (backup !== null) {
        try {
          const recovered = this.#read(backup)
          this.#onRecover?.(slot, error)
          return recovered
        } catch {
          // the backup is damaged too, so report the original problem
        }
      }
      throw error
    }
  }

  /**
   * Reads a slot's summary without loading the game state.
   *
   * @param slot - The slot name.
   * @returns The summary, or `undefined` if the slot is empty.
   */
  async info(slot: string): Promise<SaveInfo | undefined> {
    this.#checkSlot(slot)
    const raw = await this.#storage.get(this.#savePrefix + slot)
    return raw === null ? undefined : this.#summarize(slot, raw)
  }

  /**
   * Checks whether a slot has a save.
   *
   * @param slot - The slot name.
   */
  async exists(slot: string): Promise<boolean> {
    this.#checkSlot(slot)
    return (await this.#storage.get(this.#savePrefix + slot)) !== null
  }

  /**
   * Lists every save, newest first. Damaged saves come last with
   * `corrupt: true`, so a menu can show them as unusable.
   */
  async list(): Promise<SaveInfo[]> {
    const keys = await this.#storage.keys(this.#savePrefix)
    const infos: SaveInfo[] = []
    for (const key of keys) {
      const raw = await this.#storage.get(key)
      if (raw !== null) infos.push(this.#summarize(key.slice(this.#savePrefix.length), raw))
    }
    return infos.sort(
      (a, b) => Number(a.corrupt) - Number(b.corrupt) || b.savedAt.getTime() - a.savedAt.getTime()
    )
  }

  /**
   * Deletes a slot and its backup. Does nothing if the slot is empty.
   *
   * @param slot - The slot name.
   */
  async delete(slot: string): Promise<void> {
    this.#checkSlot(slot)
    await this.#storage.remove(this.#savePrefix + slot)
    await this.#storage.remove(this.#backupPrefix + slot)
  }

  /**
   * Copies a save to another slot, replacing it.
   *
   * @param from - The slot to copy.
   * @param to - The slot to write.
   * @returns `false` if the source slot is empty.
   */
  async copy(from: string, to: string): Promise<boolean> {
    this.#checkSlot(from)
    this.#checkSlot(to)
    const raw = await this.#storage.get(this.#savePrefix + from)
    if (raw === null) return false
    await this.#storage.set(this.#savePrefix + to, raw)
    return true
  }

  #checkSlot(slot: string): void {
    if (!SLOT_PATTERN.test(slot)) {
      throw new SaveError(
        'invalid-slot',
        `Invalid slot name "${slot}". Use letters, digits, dots, dashes and underscores, up to 64 characters.`
      )
    }
  }

  #parse(raw: string): Envelope {
    let envelope: Envelope
    try {
      envelope = JSON.parse(raw) as Envelope
    } catch (error) {
      throw new SaveError('corrupt', 'The save is not valid data', error)
    }
    if (
      typeof envelope !== 'object' ||
      envelope === null ||
      envelope.lintel !== 1 ||
      typeof envelope.version !== 'number' ||
      typeof envelope.savedAt !== 'string' ||
      typeof envelope.checksum !== 'string'
    ) {
      throw new SaveError('corrupt', 'The save is not in a recognized format')
    }
    if (checksum(JSON.stringify(envelope.data)) !== envelope.checksum) {
      throw new SaveError('corrupt', 'The save failed its integrity check')
    }
    return envelope
  }

  #isIntact(raw: string): boolean {
    try {
      this.#parse(raw)
      return true
    } catch {
      return false
    }
  }

  #read(raw: string): T {
    const envelope = this.#parse(raw)
    if (envelope.version > this.version) {
      throw new SaveError(
        'newer-version',
        `The save has data version ${envelope.version}, but this game understands up to ${this.version}`
      )
    }

    let data: unknown
    try {
      data = decode(envelope.data)
    } catch (error) {
      throw new SaveError('corrupt', 'The save contents could not be read', error)
    }

    for (let version = envelope.version; version < this.version; version++) {
      const migration = this.#migrations[version]
      if (!migration) {
        throw new SaveError('migration-failed', `There is no migration from data version ${version}`)
      }
      try {
        data = migration(data)
      } catch (error) {
        throw new SaveError('migration-failed', `The migration from data version ${version} failed`, error)
      }
    }
    return data as T
  }

  #summarize(slot: string, raw: string): SaveInfo {
    try {
      const envelope = this.#parse(raw)
      return {
        slot,
        version: envelope.version,
        savedAt: new Date(envelope.savedAt),
        meta: decode(envelope.meta) as SlotMeta,
        corrupt: false
      }
    } catch {
      return { slot, version: 0, savedAt: new Date(0), meta: {}, corrupt: true }
    }
  }
}
