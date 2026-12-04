/**
 * Stores one component type for many entities in a sparse set: values are
 * kept in a packed array for fast iteration, and a lookup table maps entity
 * indices to positions.
 *
 * @internal
 */
export class SparseStore<T> {
  /** Entity indices, packed. */
  readonly dense: number[] = []
  /** Values, in the same order as {@link SparseStore.dense}. */
  readonly data: T[] = []
  readonly #sparse: number[] = []

  get size(): number {
    return this.dense.length
  }

  position(index: number): number {
    return this.#sparse[index] ?? -1
  }

  has(index: number): boolean {
    return this.position(index) >= 0
  }

  get(index: number): T | undefined {
    const position = this.position(index)
    return position < 0 ? undefined : this.data[position]
  }

  set(index: number, value: T): void {
    const position = this.position(index)
    if (position >= 0) {
      this.data[position] = value
      return
    }
    this.#sparse[index] = this.dense.length
    this.dense.push(index)
    this.data.push(value)
  }

  delete(index: number): boolean {
    const position = this.position(index)
    if (position < 0) return false
    const last = this.dense.length - 1
    if (position !== last) {
      const movedIndex = this.dense[last] as number
      this.dense[position] = movedIndex
      this.data[position] = this.data[last] as T
      this.#sparse[movedIndex] = position
    }
    this.dense.pop()
    this.data.pop()
    this.#sparse[index] = -1
    return true
  }

  clear(): void {
    this.dense.length = 0
    this.data.length = 0
    this.#sparse.length = 0
  }
}
