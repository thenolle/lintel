import type { SaveInfo, SaveManager, SlotMeta } from './manager.ts'

/** Options for {@link Autosaver}. */
export interface AutosaverOptions {
  /** Seconds between saves. Defaults to `60`. */
  interval?: number
  /** How many rotating slots to use. Defaults to `3`. */
  slots?: number
  /** The start of each slot's name, followed by its number. Defaults to `'auto'`. */
  prefix?: string
  /** Supplies metadata for menus, such as a title or play time. */
  meta?: () => SlotMeta
  /**
   * Called when a save fails. Errors never propagate out of
   * {@link Autosaver.update}, so a full disk cannot crash the game.
   *
   * @param error - What went wrong.
   */
  onError?: (error: unknown) => void
}

/**
 * Saves the game on a timer into a few rotating slots.
 *
 * Each save overwrites the oldest slot, so a bad save never destroys the last
 * good ones. The rotation survives restarts because the oldest slot is
 * worked out from the stored save times. Saves never overlap: if one is still
 * running when the next is due, the new one is skipped.
 *
 * @typeParam T - The type of your game state.
 * @example
 * ```ts
 * const autosaver = new Autosaver(saves, () => game.state, {
 *   interval: 120,
 *   meta: () => ({ title: game.levelName })
 * })
 *
 * // in your update step
 * autosaver.update(step)
 *
 * // when the player quits
 * await autosaver.saveNow()
 * ```
 */
export class Autosaver<T> {
  /** Set to `false` to pause autosaving, for example in a cutscene. */
  enabled = true
  /** The latest save failure, or `undefined` after a successful save. */
  lastError: unknown = undefined

  readonly #manager: SaveManager<T>
  readonly #getState: () => T
  readonly #interval: number
  readonly #names: string[]
  readonly #meta: (() => SlotMeta) | undefined
  readonly #onError: ((error: unknown) => void) | undefined

  #elapsed = 0
  #pending: Promise<SaveInfo | undefined> | undefined

  /**
   * @param manager - Where to save.
   * @param getState - Returns the game state to save. It is called at the moment of saving.
   * @param options - Interval, slots and callbacks.
   * @throws {RangeError} If the interval or slot count is not positive.
   */
  constructor(manager: SaveManager<T>, getState: () => T, options: AutosaverOptions = {}) {
    const interval = options.interval ?? 60
    const slots = options.slots ?? 3
    if (!(interval > 0)) throw new RangeError('The autosave interval must be greater than 0')
    if (!Number.isInteger(slots) || slots < 1) throw new RangeError('Autosave needs at least one slot')

    this.#manager = manager
    this.#getState = getState
    this.#interval = interval
    this.#meta = options.meta
    this.#onError = options.onError
    const prefix = options.prefix ?? 'auto'
    this.#names = Array.from({ length: slots }, (_, i) => `${prefix}-${i + 1}`)
  }

  /**
   * Advances the timer and saves when the interval has passed.
   *
   * @param dt - The time step in seconds.
   */
  update(dt: number): void {
    if (!this.enabled) return
    this.#elapsed += dt
    if (this.#elapsed >= this.#interval) {
      this.#elapsed = 0
      void this.saveNow()
    }
  }

  /**
   * Saves right now, for example when the player leaves.
   *
   * @returns The save's summary, or `undefined` if a save was already running or this one failed.
   */
  async saveNow(): Promise<SaveInfo | undefined> {
    if (this.#pending) return undefined
    const run = this.#run()
    this.#pending = run
    try {
      const info = await run
      this.lastError = undefined
      return info
    } catch (error) {
      this.lastError = error
      this.#onError?.(error)
      return undefined
    } finally {
      this.#pending = undefined
    }
  }

  /** Resolves when no save is running. */
  async idle(): Promise<void> {
    await this.#pending?.then(
      () => undefined,
      () => undefined
    )
  }

  /**
   * Returns the slot name of the newest autosave.
   *
   * @returns The slot name, or `undefined` if there are no autosaves.
   */
  async latestSlot(): Promise<string | undefined> {
    const infos = await this.#manager.list()
    return infos.find((info) => !info.corrupt && this.#names.includes(info.slot))?.slot
  }

  /**
   * Loads the newest autosave.
   *
   * @returns The game state, or `undefined` if there are no autosaves.
   */
  async loadLatest(): Promise<T | undefined> {
    const slot = await this.latestSlot()
    return slot === undefined ? undefined : this.#manager.load(slot)
  }

  async #run(): Promise<SaveInfo> {
    const slot = await this.#chooseSlot()
    return this.#manager.save(slot, this.#getState(), this.#meta?.() ?? {})
  }

  async #chooseSlot(): Promise<string> {
    const infos = new Map((await this.#manager.list()).map((info) => [info.slot, info]))
    for (const name of this.#names) {
      if (!infos.has(name)) return name
    }
    let oldest = this.#names[0] as string
    let oldestTime = Number.POSITIVE_INFINITY
    for (const name of this.#names) {
      const info = infos.get(name)
      const time = !info || info.corrupt ? Number.NEGATIVE_INFINITY : info.savedAt.getTime()
      if (time < oldestTime) {
        oldest = name
        oldestTime = time
      }
    }
    return oldest
  }
}
