import { DialogueError } from './errors.ts'
import { compile, evaluate, interpolate, isTruthy } from './expression.ts'
import type { EvalContext, Value } from './expression.ts'
import { validateScript } from './script.ts'
import type { ChoiceOption, DialogueScript } from './script.ts'

/** A line of dialogue to show. */
export interface LineStep {
  readonly type: 'line'
  /** Who is speaking, or `undefined` for narration. */
  readonly speaker: string | undefined
  /** The text, with expressions filled in. */
  readonly text: string
  /** The labels written after the line, such as an emotion. */
  readonly tags: readonly string[]
}

/** One option the player can pick. */
export interface ChoiceView {
  /** The number to give to {@link DialogueRunner.choose}. */
  readonly index: number
  /** The text, with expressions filled in. */
  readonly text: string
}

/** Choices to show. Call {@link DialogueRunner.choose} with the player's pick. */
export interface ChoiceStep {
  readonly type: 'choices'
  /** The options that are currently available. */
  readonly options: readonly ChoiceView[]
}

/** The dialogue is over. */
export interface EndStep {
  readonly type: 'end'
}

/** What a dialogue shows next. */
export type DialogueStep = LineStep | ChoiceStep | EndStep

/** The state of a dialogue, safe to store as JSON. */
export interface DialogueSnapshot {
  /** The scene that was playing, or `undefined` if the dialogue was not running. */
  readonly scene?: string
  /** The position in the scene. */
  readonly pc: number
  /** Every variable. */
  readonly variables: Readonly<Record<string, Value>>
  /** How many times each scene was entered. */
  readonly visited: Readonly<Record<string, number>>
  /** The `once` choices that were already picked. */
  readonly once: readonly string[]
}

/** Options for {@link DialogueRunner}. */
export interface DialogueRunnerOptions {
  /** Starting values of variables. */
  variables?: Readonly<Record<string, Value>>
  /**
   * Functions that scripts can call, such as `has("key")`. They can replace
   * the built-in `visited`, `random`, `min`, `max`, `abs`, `floor`, `ceil` and `round`.
   */
  functions?: Readonly<Record<string, (...args: Value[]) => Value>>
  /** Throw on unknown variables instead of treating them as `0`. Defaults to `false`. */
  strict?: boolean
  /** Supplies random numbers from 0 up to but not including 1. Defaults to `Math.random`. */
  random?: () => number
  /**
   * Called for each `@emit` command.
   *
   * @param name - The command's name.
   * @param args - The arguments, with expressions filled in.
   */
  onCommand?: (name: string, args: string[]) => void
  /** Called when the dialogue ends. */
  onEnd?: () => void
}

const MAX_INSTRUCTIONS = 10_000

/**
 * Plays a dialogue script.
 *
 * Call {@link DialogueRunner.start}, show the returned step, and call
 * {@link DialogueRunner.advance} for the next one. When the step is a list of
 * choices, call {@link DialogueRunner.choose} instead. Commands, variable
 * changes and jumps happen by themselves between steps.
 *
 * @example
 * ```ts
 * const runner = new DialogueRunner(parseScript(text), {
 *   variables: { name: 'Ada', gold: 12 },
 *   functions: { has: (item) => inventory.has(String(item)) },
 *   onCommand: (name, args) => game.handleCommand(name, args)
 * })
 *
 * let step = runner.start('start')
 * while (step.type !== 'end') {
 *   if (step.type === 'line') {
 *     ui.say(step.speaker, step.text)
 *     await ui.waitForConfirm()
 *     step = runner.advance()
 *   } else {
 *     step = runner.choose(await ui.pick(step.options))
 *   }
 * }
 * ```
 */
export class DialogueRunner {
  readonly #script: DialogueScript
  readonly #variables = new Map<string, Value>()
  readonly #visited = new Map<string, number>()
  readonly #once = new Set<string>()
  readonly #functions: Readonly<Record<string, (...args: Value[]) => Value>>
  readonly #strict: boolean
  readonly #random: () => number
  readonly #onCommand: ((name: string, args: string[]) => void) | undefined
  readonly #onEnd: (() => void) | undefined
  readonly #context: EvalContext

  #scene: string | undefined
  #pc = 0
  #current: DialogueStep | undefined
  #visible: Array<{ option: ChoiceOption; key: string }> = []
  #active = false

  /**
   * @param script - The dialogue to play.
   * @param options - Variables, functions and callbacks.
   * @throws {DialogueError} If the script has mistakes, such as jumps to scenes that do not exist.
   */
  constructor(script: DialogueScript, options: DialogueRunnerOptions = {}) {
    const problems = validateScript(script)
    if (problems.length > 0) {
      throw new DialogueError(`The script has ${problems.length} problem(s):\n${problems.join('\n')}`)
    }

    this.#script = script
    this.#functions = options.functions ?? {}
    this.#strict = options.strict ?? false
    this.#random = options.random ?? Math.random
    this.#onCommand = options.onCommand
    this.#onEnd = options.onEnd
    for (const [name, value] of Object.entries(options.variables ?? {})) this.#variables.set(name, value)

    this.#context = {
      get: (name) => this.#variables.get(name) ?? (this.#strict ? undefined : 0),
      call: (name, args) => this.#call(name, args)
    }
  }

  /** The step that is showing now, or `undefined` before {@link DialogueRunner.start}. */
  get current(): DialogueStep | undefined {
    return this.#current
  }

  /** Whether a dialogue is in progress. */
  get running(): boolean {
    return this.#active
  }

  /**
   * Reads a variable.
   *
   * @param name - The variable's name.
   * @returns The value, or `undefined` if it was never set.
   */
  get(name: string): Value | undefined {
    return this.#variables.get(name)
  }

  /**
   * Sets a variable.
   *
   * @param name - The variable's name.
   * @param value - The new value.
   */
  set(name: string, value: Value): void {
    this.#variables.set(name, value)
  }

  /** A copy of every variable. */
  get variables(): Readonly<Record<string, Value>> {
    return Object.fromEntries(this.#variables)
  }

  /**
   * Starts a scene.
   *
   * @param scene - The scene's name.
   * @returns The first step.
   * @throws {DialogueError} If the scene does not exist.
   */
  start(scene: string): DialogueStep {
    this.#enter(scene)
    this.#active = true
    return this.#run()
  }

  /**
   * Moves on after a line.
   *
   * @returns The next step.
   * @throws {DialogueError} If the dialogue has not started, or if choices are waiting for an answer.
   */
  advance(): DialogueStep {
    const current = this.#current
    if (!current) throw new DialogueError('The dialogue has not started. Call start() first.')
    if (current.type === 'end') return current
    if (current.type === 'choices') throw new DialogueError('Pick an option with choose() before advancing')
    this.#pc++
    return this.#run()
  }

  /**
   * Picks one of the offered options.
   *
   * @param index - The `index` of an option from the choices step.
   * @returns The next step.
   * @throws {DialogueError} If no choices are being shown.
   * @throws {RangeError} If the index is not one of the offered options.
   */
  choose(index: number): DialogueStep {
    if (this.#current?.type !== 'choices') throw new DialogueError('There are no choices to pick from')
    const chosen = this.#visible[index]
    if (!chosen) throw new RangeError(`There is no option ${index}`)
    if (chosen.option.once) this.#once.add(chosen.key)
    this.#enter(chosen.option.target)
    return this.#run()
  }

  /** Captures the dialogue state, for saving. */
  snapshot(): DialogueSnapshot {
    return {
      ...(this.#scene !== undefined ? { scene: this.#scene } : {}),
      pc: this.#pc,
      variables: Object.fromEntries(this.#variables),
      visited: Object.fromEntries(this.#visited),
      once: [...this.#once]
    }
  }

  /**
   * Returns to a captured state.
   *
   * @param snapshot - A value from {@link DialogueRunner.snapshot}, possibly after a trip through JSON.
   * @returns The step that was showing when the snapshot was taken.
   * @throws {DialogueError} If the snapshot refers to a scene that no longer exists.
   */
  restore(snapshot: DialogueSnapshot): DialogueStep {
    if (snapshot.scene !== undefined && !Object.hasOwn(this.#script, snapshot.scene)) {
      throw new DialogueError(`The saved dialogue is in the scene "${snapshot.scene}", which no longer exists`)
    }
    this.#variables.clear()
    for (const [name, value] of Object.entries(snapshot.variables)) this.#variables.set(name, value)
    this.#visited.clear()
    for (const [name, count] of Object.entries(snapshot.visited)) this.#visited.set(name, count)
    this.#once.clear()
    for (const key of snapshot.once) this.#once.add(key)

    this.#scene = snapshot.scene
    this.#pc = snapshot.pc
    this.#active = snapshot.scene !== undefined
    if (snapshot.scene === undefined) {
      this.#current = { type: 'end' }
      return this.#current
    }
    return this.#run()
  }

  #enter(scene: string): void {
    if (!Object.hasOwn(this.#script, scene)) throw new DialogueError(`Unknown scene "${scene}"`)
    this.#scene = scene
    this.#pc = 0
    this.#visited.set(scene, (this.#visited.get(scene) ?? 0) + 1)
  }

  #finish(): DialogueStep {
    this.#scene = undefined
    this.#current = { type: 'end' }
    if (this.#active) {
      this.#active = false
      this.#onEnd?.()
    }
    return this.#current
  }

  #run(): DialogueStep {
    for (let steps = 0; steps < MAX_INSTRUCTIONS; steps++) {
      const scene = this.#scene
      if (scene === undefined) return this.#finish()
      const instruction = this.#script[scene]?.[this.#pc]
      if (!instruction) return this.#finish()

      switch (instruction.type) {
        case 'line':
          this.#current = {
            type: 'line',
            speaker: instruction.speaker,
            text: interpolate(instruction.text, this.#context),
            tags: instruction.tags ?? []
          }
          return this.#current

        case 'choice': {
          this.#visible = []
          const views: ChoiceView[] = []
          instruction.options.forEach((option, optionIndex) => {
            const key = `${scene}#${this.#pc}#${optionIndex}`
            if (option.once && this.#once.has(key)) return
            if (option.condition !== undefined && !isTruthy(evaluate(compile(option.condition), this.#context))) return
            views.push({ index: views.length, text: interpolate(option.text, this.#context) })
            this.#visible.push({ option, key })
          })
          if (views.length === 0) {
            this.#pc++
            break
          }
          this.#current = { type: 'choices', options: views }
          return this.#current
        }

        case 'set': {
          const value =
            typeof instruction.value === 'string'
              ? evaluate(compile(instruction.value), this.#context)
              : instruction.value
          this.#variables.set(instruction.name, value)
          this.#pc++
          break
        }

        case 'jump':
          this.#enter(instruction.target)
          break

        case 'if':
          if (isTruthy(evaluate(compile(instruction.condition), this.#context))) this.#enter(instruction.target)
          else this.#pc++
          break

        case 'command':
          this.#onCommand?.(
            instruction.name,
            (instruction.args ?? []).map((arg) => interpolate(arg, this.#context))
          )
          this.#pc++
          break

        case 'end':
          return this.#finish()
      }
    }
    throw new DialogueError(
      `The dialogue ran ${MAX_INSTRUCTIONS} instructions without showing anything. There may be an endless loop.`
    )
  }

  #call(name: string, args: readonly Value[]): Value {
    const custom = this.#functions[name]
    if (custom) return custom(...args)

    const numbers = (): number[] =>
      args.map((arg) => {
        if (typeof arg !== 'number') throw new DialogueError(`"${name}" needs numbers`)
        return arg
      })

    switch (name) {
      case 'visited':
        return this.#visited.get(String(args[0])) ?? 0
      case 'random': {
        const [min, max] = numbers()
        if (min === undefined || max === undefined) throw new DialogueError('"random" needs a minimum and a maximum')
        return Math.floor(this.#random() * (max - min + 1)) + min
      }
      case 'min':
        return Math.min(...numbers())
      case 'max':
        return Math.max(...numbers())
      case 'abs':
        return Math.abs(numbers()[0] ?? 0)
      case 'floor':
        return Math.floor(numbers()[0] ?? 0)
      case 'ceil':
        return Math.ceil(numbers()[0] ?? 0)
      case 'round':
        return Math.round(numbers()[0] ?? 0)
    }
    throw new DialogueError(`Unknown function "${name}"`)
  }
}
