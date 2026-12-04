/** A handle to a scheduled timer. */
export interface TimerHandle {
  /** Whether the timer will still fire. */
  readonly active: boolean
  /** Stops the timer. */
  cancel(): void
}

interface Entry {
  remaining: number
  readonly interval: number | undefined
  readonly callback: (count: number) => void
  count: number
  active: boolean
}

/** Options for {@link Timers.every}. */
export interface EveryOptions {
  /** Fire on the next update instead of waiting a full interval. Defaults to `false`. */
  immediate?: boolean
}

/**
 * Runs code after a delay or on a repeating schedule, using game time.
 *
 * Because you drive it with {@link Timers.update}, timers pause when your
 * game pauses and speed up or slow down with it.
 *
 * @example
 * ```ts
 * const timers = new Timers()
 *
 * timers.after(2, () => spawnBoss())
 * const spawner = timers.every(5, (count) => spawnEnemy(count))
 * spawner.cancel()
 *
 * await timers.wait(1.5)
 *
 * // in your update step
 * timers.update(step)
 * ```
 */
export class Timers {
  #entries: Entry[] = []

  /** How many timers are waiting. */
  get count(): number {
    return this.#entries.filter((entry) => entry.active).length
  }

  /**
   * Runs a function once after a delay.
   *
   * @param seconds - How long to wait. Must be 0 or more.
   * @param callback - The function to run.
   * @throws {RangeError} If the delay is negative or not a number.
   */
  after(seconds: number, callback: () => void): TimerHandle {
    if (!(seconds >= 0) || !Number.isFinite(seconds)) throw new RangeError('A timer delay must be 0 or more')
    return this.#add({ remaining: seconds, interval: undefined, callback: () => callback(), count: 0, active: true })
  }

  /**
   * Runs a function again and again. If a long frame skips several
   * intervals, the function runs once for each.
   *
   * @param seconds - The time between runs. Must be greater than 0.
   * @param callback - The function to run. It receives how many times it has run, starting at 1.
   * @param options - Whether to run right away.
   * @throws {RangeError} If the interval is not greater than 0.
   */
  every(seconds: number, callback: (count: number) => void, options: EveryOptions = {}): TimerHandle {
    if (!(seconds > 0) || !Number.isFinite(seconds)) throw new RangeError('A timer interval must be greater than 0')
    return this.#add({
      remaining: options.immediate ? 0 : seconds,
      interval: seconds,
      callback,
      count: 0,
      active: true
    })
  }

  /**
   * Waits for some game time.
   *
   * @param seconds - How long to wait.
   */
  wait(seconds: number): Promise<void> {
    return new Promise((resolve) => {
      this.after(seconds, resolve)
    })
  }

  /**
   * Advances time and runs timers that are due. Timers created by callbacks
   * start counting on the next update.
   *
   * @param dt - The time step in seconds.
   */
  update(dt: number): void {
    if (!(dt > 0)) return
    for (const entry of [...this.#entries]) {
      if (!entry.active) continue
      entry.remaining -= dt
      let guard = 0
      while (entry.active && entry.remaining <= 0) {
        entry.count++
        if (entry.interval === undefined) {
          entry.active = false
          entry.callback(entry.count)
          break
        }
        entry.remaining += entry.interval
        entry.callback(entry.count)
        if (++guard >= 10_000) {
          entry.remaining = entry.interval
          break
        }
      }
    }
    this.#entries = this.#entries.filter((entry) => entry.active)
  }

  /** Cancels every timer. */
  clear(): void {
    for (const entry of this.#entries) entry.active = false
    this.#entries = []
  }

  #add(entry: Entry): TimerHandle {
    this.#entries.push(entry)
    return {
      get active() {
        return entry.active
      },
      cancel() {
        entry.active = false
      }
    }
  }
}
