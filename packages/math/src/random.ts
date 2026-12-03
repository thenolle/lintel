function hashSeed(seed: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/**
 * A fast seedable pseudo-random number generator.
 *
 * The same seed always produces the same sequence, on every device. Use it
 * for anything that must be reproducible, such as procedural worlds, replays
 * and shared challenges. The generator state is a single integer, so it can be
 * stored in a save file and restored later.
 *
 * It is not suitable for cryptography.
 *
 * @example
 * ```ts
 * const rng = new Random('daily-2026-12-04')
 * const roll = rng.int(1, 6)
 * const loot = rng.pick(['sword', 'shield', 'potion'])
 * ```
 */
export class Random {
  #state: number

  /**
   * @param seed - A number or string that selects the sequence. When omitted,
   * the current time is used, so the sequence differs on every run.
   */
  constructor(seed: number | string = Date.now()) {
    this.#state = (typeof seed === 'string' ? hashSeed(seed) : seed) >>> 0
  }

  /**
   * The internal state. Read it to save the generator, assign it to restore
   * the exact position in the sequence.
   */
  get state(): number {
    return this.#state
  }

  set state(value: number) {
    this.#state = value >>> 0
  }

  /**
   * Returns the next number in the sequence.
   *
   * @returns A number from 0 (inclusive) to 1 (exclusive).
   */
  next(): number {
    this.#state = (this.#state + 0x6d2b79f5) >>> 0
    let t = this.#state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  /**
   * Returns a random number in a range.
   *
   * @param min - The inclusive lower bound.
   * @param max - The exclusive upper bound.
   */
  float(min = 0, max = 1): number {
    return min + this.next() * (max - min)
  }

  /**
   * Returns a random integer in a range.
   *
   * @param min - The inclusive lower bound.
   * @param max - The inclusive upper bound.
   * @example
   * ```ts
   * rng.int(1, 6) // a six-sided die
   * ```
   */
  int(min: number, max: number): number {
    const low = Math.ceil(min)
    const high = Math.floor(max)
    return low + Math.floor(this.next() * (high - low + 1))
  }

  /**
   * Returns `true` with the given probability.
   *
   * @param chance - A probability from 0 to 1. Defaults to 0.5.
   */
  bool(chance = 0.5): boolean {
    return this.next() < chance
  }

  /**
   * Returns a random element of an array.
   *
   * @param items - The array to choose from.
   * @throws {RangeError} If the array is empty.
   */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError('Cannot pick from an empty array')
    return items[Math.floor(this.next() * items.length)] as T
  }

  /**
   * Shuffles an array in place.
   *
   * @param items - The array to shuffle.
   * @returns The same array.
   */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1))
      const tmp = items[i] as T
      items[i] = items[j] as T
      items[j] = tmp
    }
    return items
  }

  /**
   * Creates an independent generator that continues from the current state.
   * Advancing one does not affect the other.
   */
  fork(): Random {
    return new Random(this.#state)
  }
}
