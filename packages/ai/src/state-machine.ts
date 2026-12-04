/**
 * One state of a {@link StateMachine}. Every method is optional.
 *
 * @typeParam C - The type of the context the machine works on, such as your NPC.
 * @typeParam N - The names of the machine's states.
 */
export interface State<C, N extends string = string> {
  /**
   * Called when the machine enters the state.
   *
   * @param context - The machine's context.
   * @param previous - The state it came from, or `undefined` for the first state.
   */
  enter?(context: C, previous: N | undefined): void

  /**
   * Called on every update while the machine is in the state.
   *
   * @param context - The machine's context.
   * @param dt - The time step in seconds.
   * @returns The name of a state to switch to, or nothing to stay.
   */
  update?(context: C, dt: number): N | void

  /**
   * Called when the machine leaves the state.
   *
   * @param context - The machine's context.
   * @param next - The state it is going to.
   */
  exit?(context: C, next: N): void
}

const MAX_CHAIN = 50

/**
 * A small state machine for game logic such as NPC behaviour.
 *
 * Each state is an object with `enter`, `update` and `exit` methods. An
 * `update` can return the name of the next state, which keeps the rules for
 * leaving a state next to the state itself.
 *
 * @typeParam C - The type of the context the machine works on.
 * @typeParam N - The names of the states.
 * @example
 * ```ts
 * type Mode = 'patrol' | 'chase' | 'search'
 *
 * const brain: StateMachine<Guard, Mode> = new StateMachine(guard, {
 *   patrol: { update: (g) => (g.seesPlayer ? 'chase' : undefined) },
 *   chase: { update: (g) => (g.seesPlayer ? undefined : 'search') },
 *   search: { update: (g) => (g.seesPlayer ? 'chase' : brain.time > 3 ? 'patrol' : undefined) }
 * }, 'patrol')
 *
 * // in your update step
 * brain.update(step)
 * ```
 */
export class StateMachine<C, N extends string = string> {
  /** The object the states work on. */
  readonly context: C

  readonly #states: Readonly<Record<N, State<C, N>>>
  #current: N
  #previous: N | undefined
  #time = 0
  #depth = 0

  /**
   * Creates the machine and enters the first state.
   *
   * @param context - The object the states work on.
   * @param states - The states by name.
   * @param initial - The name of the first state.
   * @throws {RangeError} If the initial state does not exist.
   */
  constructor(context: C, states: Readonly<Record<N, State<C, N>>>, initial: N) {
    if (!Object.hasOwn(states, initial)) throw new RangeError(`Unknown state "${initial}"`)
    this.context = context
    this.#states = states
    this.#current = initial
    states[initial].enter?.(context, undefined)
  }

  /** The name of the current state. */
  get current(): N {
    return this.#current
  }

  /** The name of the state before the current one, or `undefined` at the start. */
  get previous(): N | undefined {
    return this.#previous
  }

  /** Seconds spent in the current state. */
  get time(): number {
    return this.#time
  }

  /**
   * Tells whether the machine is in a state.
   *
   * @param name - The state's name.
   */
  is(name: N): boolean {
    return this.#current === name
  }

  /**
   * Runs the current state's `update` and follows the transition it asks for.
   *
   * @param dt - The time step in seconds.
   */
  update(dt: number): void {
    this.#time += dt
    const next = this.#states[this.#current].update?.(this.context, dt)
    if (typeof next === 'string') this.transition(next)
  }

  /**
   * Switches to a state: leaves the current one, then enters the new one.
   * Switching to the current state leaves and enters it again.
   *
   * @param next - The name of the state to enter.
   * @throws {RangeError} If the state does not exist.
   * @throws {Error} If states keep switching to each other without end.
   */
  transition(next: N): void {
    if (!Object.hasOwn(this.#states, next)) throw new RangeError(`Unknown state "${next}"`)
    if (this.#depth >= MAX_CHAIN) throw new Error(`More than ${MAX_CHAIN} transitions in a row: there is an endless chain of transitions`)

    this.#depth++
    try {
      const previous = this.#current
      this.#states[previous].exit?.(this.context, next)
      this.#previous = previous
      this.#current = next
      this.#time = 0
      this.#states[next].enter?.(this.context, previous)
    } finally {
      this.#depth--
    }
  }
}
