/**
 * A typed key that identifies one kind of data attached to entities.
 *
 * Create components with {@link defineComponent}.
 *
 * @typeParam T - The type of the value stored for each entity.
 */
export interface Component<T> {
  /** A unique number for this component. */
  readonly id: number
  /** The name given when the component was defined. Useful for debugging. */
  readonly name: string
  /** Type information only. Never set at runtime. */
  readonly __value?: T
}

/**
 * Maps a list of components to the tuple of their value types.
 *
 * @typeParam C - A list of components.
 */
export type ComponentValues<C extends readonly Component<unknown>[]> = {
  -readonly [K in keyof C]: C[K] extends Component<infer T> ? T : never
}

let nextId = 0

/**
 * Defines a component.
 *
 * Define components once, at module level, and share them between systems.
 *
 * @typeParam T - The type of the value stored for each entity.
 * @param name - A readable name, used in error messages.
 * @example
 * ```ts
 * const Position = defineComponent<{ x: number; y: number }>('Position')
 * const Health = defineComponent<number>('Health')
 *
 * world.add(player, Position, { x: 0, y: 0 })
 * ```
 */
export function defineComponent<T>(name: string): Component<T> {
  return { id: nextId++, name }
}
