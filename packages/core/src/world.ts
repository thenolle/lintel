import type { Component, ComponentValues } from './component.ts'
import { SparseStore } from './store.ts'

/**
 * A handle to an entity. It is a plain number that combines a slot index and
 * a generation, so a handle to a despawned entity never matches a later
 * entity that reuses the same slot.
 */
export type Entity = number

const INDEX_RANGE = 2 ** 20

/**
 * A container of entities and their components.
 *
 * Entities are created with {@link World.spawn} and carry no data of their
 * own. Attach data with {@link World.add} and process it with
 * {@link World.each}.
 *
 * While {@link World.each} is running, {@link World.remove},
 * {@link World.despawn} and {@link World.clear} are deferred until the
 * outermost iteration finishes, so it is always safe to remove things from
 * inside the callback. Until then the entity still reports as alive.
 *
 * @example
 * ```ts
 * const Position = defineComponent<{ x: number; y: number }>('Position')
 * const Velocity = defineComponent<{ x: number; y: number }>('Velocity')
 *
 * const world = new World()
 * const ship = world.spawn()
 * world.add(ship, Position, { x: 0, y: 0 })
 * world.add(ship, Velocity, { x: 10, y: 0 })
 *
 * world.each([Position, Velocity], (entity, position, velocity) => {
 *   position.x += velocity.x * dt
 *   position.y += velocity.y * dt
 * })
 * ```
 */
export class World {
  readonly #generations: number[] = []
  readonly #alive: boolean[] = []
  readonly #free: number[] = []
  readonly #stores = new Map<number, SparseStore<unknown>>()
  readonly #deferred: Array<() => void> = []
  #count = 0
  #iterating = 0

  /** The number of entities currently alive. */
  get entityCount(): number {
    return this.#count
  }

  /**
   * Creates an entity.
   *
   * @returns The new entity's handle.
   * @throws {RangeError} If more than about one million entities are alive.
   */
  spawn(): Entity {
    let index = this.#free.pop()
    if (index === undefined) {
      index = this.#generations.length
      if (index >= INDEX_RANGE) throw new RangeError('Too many entities')
      this.#generations.push(0)
      this.#alive.push(false)
    }
    this.#alive[index] = true
    this.#count++
    return index + (this.#generations[index] as number) * INDEX_RANGE
  }

  /**
   * Checks whether an entity exists. Handles to despawned entities return
   * `false`, even if their slot has been reused.
   *
   * @param entity - The entity to check.
   */
  isAlive(entity: Entity): boolean {
    const index = entity % INDEX_RANGE
    return (
      this.#alive[index] === true &&
      this.#generations[index] === Math.floor(entity / INDEX_RANGE)
    )
  }

  /**
   * Destroys an entity and all of its components. Does nothing if the entity
   * is already gone. Deferred while {@link World.each} is running.
   *
   * @param entity - The entity to destroy.
   */
  despawn(entity: Entity): void {
    if (this.#iterating > 0) {
      this.#deferred.push(() => this.despawn(entity))
      return
    }
    if (!this.isAlive(entity)) return
    const index = entity % INDEX_RANGE
    for (const store of this.#stores.values()) store.delete(index)
    this.#alive[index] = false
    this.#generations[index] = (this.#generations[index] as number) + 1
    this.#free.push(index)
    this.#count--
  }

  /**
   * Attaches a component to an entity, replacing any existing value.
   *
   * @param entity - The entity to attach to.
   * @param component - The component type.
   * @param value - The value to store.
   * @returns The stored value, for convenience.
   * @throws {Error} If the entity is not alive.
   */
  add<T>(entity: Entity, component: Component<T>, value: T): T {
    if (!this.isAlive(entity)) {
      throw new Error(`Cannot add ${component.name}: entity ${entity} is not alive`)
    }
    let store = this.#stores.get(component.id)
    if (!store) {
      store = new SparseStore<unknown>()
      this.#stores.set(component.id, store)
    }
    store.set(entity % INDEX_RANGE, value)
    return value
  }

  /**
   * Detaches a component from an entity. Does nothing if it is not attached.
   * Deferred while {@link World.each} is running.
   *
   * @param entity - The entity to detach from.
   * @param component - The component type.
   */
  remove(entity: Entity, component: Component<unknown>): void {
    if (this.#iterating > 0) {
      this.#deferred.push(() => this.remove(entity, component))
      return
    }
    if (!this.isAlive(entity)) return
    this.#stores.get(component.id)?.delete(entity % INDEX_RANGE)
  }

  /**
   * Reads a component value.
   *
   * @param entity - The entity to read from.
   * @param component - The component type.
   * @returns The value, or `undefined` if the entity is gone or does not have it.
   */
  get<T>(entity: Entity, component: Component<T>): T | undefined {
    if (!this.isAlive(entity)) return undefined
    return this.#stores.get(component.id)?.get(entity % INDEX_RANGE) as T | undefined
  }

  /**
   * Checks whether an entity has a component.
   *
   * @param entity - The entity to check.
   * @param component - The component type.
   */
  has(entity: Entity, component: Component<unknown>): boolean {
    if (!this.isAlive(entity)) return false
    return this.#stores.get(component.id)?.has(entity % INDEX_RANGE) ?? false
  }

  /**
   * Calls a function for every entity that has all of the given components.
   *
   * The callback receives the entity followed by its component values, in the
   * order the components were listed. Objects stored as components can be
   * changed in place. Entities added during the iteration are not visited
   * until the next call.
   *
   * @param components - The components an entity must have.
   * @param fn - Called once per matching entity.
   * @example
   * ```ts
   * world.each([Position, Health], (entity, position, health) => {
   *   if (health <= 0) world.despawn(entity)
   * })
   * ```
   */
  each<C extends [Component<unknown>, ...Component<unknown>[]]>(
    components: C,
    fn: (entity: Entity, ...values: ComponentValues<C>) => void
  ): void {
    const stores: SparseStore<unknown>[] = []
    for (const component of components) {
      const store = this.#stores.get(component.id)
      if (!store || store.size === 0) return
      stores.push(store)
    }

    let driver = stores[0] as SparseStore<unknown>
    for (const store of stores) if (store.size < driver.size) driver = store

    const call = fn as (entity: Entity, ...values: unknown[]) => void
    const count = stores.length
    const values: unknown[] = new Array(count)
    const length = driver.size

    this.#iterating++
    try {
      outer: for (let i = 0; i < length; i++) {
        const index = driver.dense[i] as number
        for (let k = 0; k < count; k++) {
          const store = stores[k] as SparseStore<unknown>
          const position = store.position(index)
          if (position < 0) continue outer
          values[k] = store.data[position]
        }
        const entity = index + (this.#generations[index] as number) * INDEX_RANGE
        if (count === 1) call(entity, values[0])
        else if (count === 2) call(entity, values[0], values[1])
        else if (count === 3) call(entity, values[0], values[1], values[2])
        else call(entity, ...values)
      }
    } finally {
      this.#iterating--
      if (this.#iterating === 0) this.#flush()
    }
  }

  /**
   * Returns every entity that has all of the given components.
   *
   * @param components - The components an entity must have.
   */
  query(...components: Component<unknown>[]): Entity[] {
    const result: Entity[] = []
    if (components.length === 0) return result
    this.each(components as [Component<unknown>, ...Component<unknown>[]], (entity) => {
      result.push(entity)
    })
    return result
  }

  /**
   * Destroys every entity. Handles from before the call stay invalid.
   * Deferred while {@link World.each} is running.
   */
  clear(): void {
    if (this.#iterating > 0) {
      this.#deferred.push(() => this.clear())
      return
    }
    for (const store of this.#stores.values()) store.clear()
    this.#free.length = 0
    for (let index = 0; index < this.#generations.length; index++) {
      this.#alive[index] = false
      this.#generations[index] = (this.#generations[index] as number) + 1
      this.#free.push(index)
    }
    this.#count = 0
  }

  #flush(): void {
    const queue = this.#deferred.splice(0)
    for (const operation of queue) operation()
  }
}
