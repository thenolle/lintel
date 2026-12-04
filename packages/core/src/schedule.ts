import type { Unsubscribe } from './emitter.ts'
import type { World } from './world.ts'

/**
 * A function that processes a world once per run of its stage.
 *
 * @param world - The world to process.
 * @param dt - The time step in seconds passed to {@link Schedule.run}.
 */
export type System = (world: World, dt: number) => void

interface Entry {
  readonly system: System
  readonly priority: number
  readonly order: number
}

/**
 * Organizes systems into named stages and runs them in a predictable order.
 *
 * Within a stage, systems run from the lowest priority number to the
 * highest. Systems with the same priority run in the order they were added.
 *
 * @example
 * ```ts
 * const schedule = new Schedule()
 * schedule.add('update', movement)
 * schedule.add('update', collisions, 10)
 * schedule.add('render', draw)
 *
 * // inside the game loop
 * schedule.run('update', world, step)
 * ```
 */
export class Schedule {
  readonly #stages = new Map<string, Entry[]>()
  #counter = 0

  /**
   * Adds a system to a stage.
   *
   * @param stage - The stage name. Stages are created on first use.
   * @param system - The system to run.
   * @param priority - Lower numbers run first. Defaults to 0.
   * @returns A function that removes the system.
   */
  add(stage: string, system: System, priority = 0): Unsubscribe {
    let entries = this.#stages.get(stage)
    if (!entries) {
      entries = []
      this.#stages.set(stage, entries)
    }
    const entry: Entry = { system, priority, order: this.#counter++ }
    entries.push(entry)
    entries.sort((a, b) => a.priority - b.priority || a.order - b.order)
    return () => {
      const list = this.#stages.get(stage)
      const position = list?.indexOf(entry) ?? -1
      if (position >= 0) list?.splice(position, 1)
    }
  }

  /**
   * Runs every system in a stage. Running an unknown stage does nothing.
   *
   * @param stage - The stage name.
   * @param world - The world passed to each system.
   * @param dt - The time step in seconds passed to each system.
   */
  run(stage: string, world: World, dt: number): void {
    const entries = this.#stages.get(stage)
    if (!entries) return
    for (const entry of [...entries]) entry.system(world, dt)
  }

  /**
   * Returns how many systems are registered in a stage.
   *
   * @param stage - The stage name.
   */
  count(stage: string): number {
    return this.#stages.get(stage)?.length ?? 0
  }
}
