import { Vec2 } from '@lintel/math'
import type { Input } from './input.ts'

/** A keyboard key, identified by its `KeyboardEvent.code`. */
export interface KeyBinding {
  readonly type: 'key'
  readonly code: string
}

/** A mouse button. 0 is primary, 1 is middle, 2 is secondary. */
export interface MouseButtonBinding {
  readonly type: 'mouseButton'
  readonly button: number
}

/** A gamepad button. Without `pad`, any connected pad triggers it. */
export interface GamepadButtonBinding {
  readonly type: 'gamepadButton'
  readonly button: number
  readonly pad?: number
}

/**
 * One direction of a gamepad axis. The action's value is how far the axis is
 * pushed that way, from 0 to 1.
 */
export interface GamepadAxisBinding {
  readonly type: 'gamepadAxis'
  readonly axis: number
  readonly direction: 1 | -1
  readonly pad?: number
}

/**
 * A control from {@link VirtualControls}. With `direction` -1 or 1 only that
 * half of the control's range counts.
 */
export interface VirtualBinding {
  readonly type: 'virtual'
  readonly name: string
  readonly direction: 1 | -1
}

/** Anything that can drive an action. Bindings are plain JSON. */
export type Binding =
  | KeyBinding
  | MouseButtonBinding
  | GamepadButtonBinding
  | GamepadAxisBinding
  | VirtualBinding

/**
 * Creates a keyboard binding.
 *
 * @param code - A `KeyboardEvent.code` such as `'Space'` or `'KeyW'`.
 */
export function key(code: string): KeyBinding {
  return { type: 'key', code }
}

/**
 * Creates a mouse button binding.
 *
 * @param button - 0 for primary, 1 for middle, 2 for secondary.
 */
export function mouseButton(button: number): MouseButtonBinding {
  return { type: 'mouseButton', button }
}

/**
 * Creates a gamepad button binding.
 *
 * @param button - A button number, see `GamepadButton`.
 * @param pad - Restrict the binding to one pad slot. Omit it to accept any pad.
 */
export function padButton(button: number, pad?: number): GamepadButtonBinding {
  return pad === undefined ? { type: 'gamepadButton', button } : { type: 'gamepadButton', button, pad }
}

/**
 * Creates a gamepad axis binding for one direction.
 *
 * @param axis - An axis number, see `GamepadAxis`.
 * @param direction - `1` for the positive side, `-1` for the negative side.
 * @param pad - Restrict the binding to one pad slot. Omit it to accept any pad.
 * @example
 * ```ts
 * left: [key('KeyA'), padAxis(GamepadAxis.LeftX, -1)]
 * ```
 */
export function padAxis(axis: number, direction: 1 | -1, pad?: number): GamepadAxisBinding {
  return pad === undefined
    ? { type: 'gamepadAxis', axis, direction }
    : { type: 'gamepadAxis', axis, direction, pad }
}

/**
 * Creates a binding to a virtual control.
 *
 * @param name - The name used with `input.virtual`.
 * @param direction - Which half of the control's range counts. Defaults to `1`.
 */
export function virtual(name: string, direction: 1 | -1 = 1): VirtualBinding {
  return { type: 'virtual', name, direction }
}

/**
 * Checks whether two bindings are the same.
 *
 * @param a - The first binding.
 * @param b - The second binding.
 */
export function sameBinding(a: Binding, b: Binding): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Returns the first input the player pressed this tick as a binding, or
 * `undefined` if nothing was pressed. Use it for "press a key to rebind"
 * screens.
 *
 * Call it after {@link Input.poll} and before {@link Input.endTick}.
 *
 * @param input - The input to inspect.
 * @example
 * ```ts
 * const pressed = captureBinding(input)
 * if (pressed) actions.setBindings('jump', [pressed])
 * ```
 */
export function captureBinding(input: Input): Binding | undefined {
  const code = input.keyboard.pressedCodes[0]
  if (code !== undefined) return key(code)

  for (let button = 0; button < 5; button++) {
    if (input.mouse.wasPressed(button)) return mouseButton(button)
  }

  for (const pad of input.gamepads.all) {
    for (let button = 0; button < pad.values.length; button++) {
      if (pad.wasPressed(button)) return padButton(button)
    }
    for (let axis = 0; axis < pad.axes.length; axis++) {
      const value = pad.axis(axis)
      if (Math.abs(value) >= 0.8) return padAxis(axis, value > 0 ? 1 : -1)
    }
  }
  return undefined
}

interface ActionState {
  value: number
  down: boolean
  pressed: boolean
  released: boolean
}

/** Options for {@link ActionMap}. */
export interface ActionMapOptions {
  /** The value at which an action counts as held. Defaults to `0.5`. */
  threshold?: number
}

/**
 * Maps named actions to the inputs that trigger them.
 *
 * Game code asks about actions such as `'jump'` and `'moveLeft'` instead of
 * physical keys, so keyboard, mouse, gamepad and on-screen controls all work
 * through one path, and players can rebind controls.
 *
 * An action's value is the strongest value among its bindings, from 0 to 1.
 * It counts as held once the value reaches the threshold, so thumbsticks and
 * triggers work as both buttons and analog controls.
 *
 * Call {@link ActionMap.update} once per simulation step, after
 * {@link Input.poll} and before reading actions.
 *
 * @typeParam A - The union of action names.
 * @example
 * ```ts
 * const actions = new ActionMap(input, {
 *   jump: [key('Space'), padButton(GamepadButton.South)],
 *   left: [key('KeyA'), key('ArrowLeft'), padAxis(GamepadAxis.LeftX, -1)],
 *   right: [key('KeyD'), key('ArrowRight'), padAxis(GamepadAxis.LeftX, 1)],
 *   up: [key('KeyW'), key('ArrowUp'), padAxis(GamepadAxis.LeftY, -1)],
 *   down: [key('KeyS'), key('ArrowDown'), padAxis(GamepadAxis.LeftY, 1)]
 * })
 *
 * // each simulation step
 * input.poll()
 * actions.update()
 * if (actions.wasPressed('jump')) jump()
 * const move = actions.vector('left', 'right', 'up', 'down')
 * input.endTick()
 * ```
 */
export class ActionMap<A extends string> {
  readonly #input: Input
  readonly #threshold: number
  readonly #bindings = new Map<A, Binding[]>()
  readonly #states = new Map<A, ActionState>()
  readonly #sample = { value: 0, pressed: false, released: false }

  /**
   * @param input - The input to read from.
   * @param bindings - Each action name with its bindings.
   * @param options - The hold threshold.
   */
  constructor(input: Input, bindings: Record<A, readonly Binding[]>, options: ActionMapOptions = {}) {
    this.#input = input
    this.#threshold = options.threshold ?? 0.5
    for (const action of Object.keys(bindings) as A[]) {
      this.#bindings.set(action, [...bindings[action]])
      this.#states.set(action, { value: 0, down: false, pressed: false, released: false })
    }
  }

  /** The names of all actions. */
  get names(): A[] {
    return [...this.#bindings.keys()]
  }

  /**
   * Reads every binding and refreshes all actions. Call it once per
   * simulation step, after {@link Input.poll}.
   */
  update(): void {
    for (const [action, list] of this.#bindings) {
      const state = this.#states.get(action) as ActionState
      let value = 0
      let anyPressed = false
      let anyReleased = false

      for (const binding of list) {
        this.#read(binding)
        if (this.#sample.value > value) value = this.#sample.value
        anyPressed ||= this.#sample.pressed
        anyReleased ||= this.#sample.released
      }

      const was = state.down
      const down = value >= this.#threshold
      state.value = value
      state.down = down
      state.pressed = !was && (down || anyPressed)
      state.released = !down && (was || anyReleased)
    }
  }

  /**
   * Returns how strongly an action is active.
   *
   * @param action - The action name.
   * @returns A number from 0 to 1.
   * @throws {Error} If the action does not exist.
   */
  value(action: A): number {
    return this.#state(action).value
  }

  /**
   * Whether an action is currently held.
   *
   * @param action - The action name.
   * @throws {Error} If the action does not exist.
   */
  isDown(action: A): boolean {
    return this.#state(action).down
  }

  /**
   * Whether an action became active during the latest {@link ActionMap.update}.
   *
   * @param action - The action name.
   * @throws {Error} If the action does not exist.
   */
  wasPressed(action: A): boolean {
    return this.#state(action).pressed
  }

  /**
   * Whether an action stopped being active during the latest
   * {@link ActionMap.update}.
   *
   * @param action - The action name.
   * @throws {Error} If the action does not exist.
   */
  wasReleased(action: A): boolean {
    return this.#state(action).released
  }

  /**
   * Combines four actions into a movement vector with length at most 1. The
   * y axis points down, like screen coordinates.
   *
   * @param left - The action that moves toward negative x.
   * @param right - The action that moves toward positive x.
   * @param up - The action that moves toward negative y.
   * @param down - The action that moves toward positive y.
   * @param out - A vector to fill. A new one is created when omitted.
   */
  vector(left: A, right: A, up: A, down: A, out: Vec2 = new Vec2()): Vec2 {
    return out
      .set(this.value(right) - this.value(left), this.value(down) - this.value(up))
      .clampLength(1)
  }

  /**
   * Returns the bindings of an action.
   *
   * @param action - The action name.
   * @throws {Error} If the action does not exist.
   */
  bindings(action: A): readonly Binding[] {
    return this.#list(action)
  }

  /**
   * Adds a binding to an action. Does nothing if it is already there.
   *
   * @param action - The action name.
   * @param binding - The binding to add.
   * @throws {Error} If the action does not exist.
   */
  bind(action: A, binding: Binding): void {
    const list = this.#list(action)
    if (!list.some((existing) => sameBinding(existing, binding))) list.push(binding)
  }

  /**
   * Removes a binding from an action, or all of its bindings.
   *
   * @param action - The action name.
   * @param binding - The binding to remove. When omitted, every binding is removed.
   * @throws {Error} If the action does not exist.
   */
  unbind(action: A, binding?: Binding): void {
    const list = this.#list(action)
    if (binding === undefined) list.length = 0
    else {
      const index = list.findIndex((existing) => sameBinding(existing, binding))
      if (index >= 0) list.splice(index, 1)
    }
  }

  /**
   * Replaces all bindings of an action.
   *
   * @param action - The action name.
   * @param bindings - The new bindings.
   * @throws {Error} If the action does not exist.
   */
  setBindings(action: A, bindings: readonly Binding[]): void {
    const list = this.#list(action)
    list.length = 0
    list.push(...bindings)
  }

  /**
   * Returns every action's bindings as plain data, ready to store in a save
   * file or settings.
   */
  toJSON(): Record<A, Binding[]> {
    const result = {} as Record<A, Binding[]>
    for (const [action, list] of this.#bindings) result[action] = [...list]
    return result
  }

  /**
   * Restores bindings saved by {@link ActionMap.toJSON}. Actions that are
   * missing from the data keep their current bindings, and unknown actions
   * in the data are ignored, so old saves keep working.
   *
   * @param bindings - The saved bindings.
   */
  load(bindings: Partial<Record<A, readonly Binding[]>>): void {
    for (const action of this.#bindings.keys()) {
      const saved = bindings[action]
      if (saved) this.setBindings(action, saved)
    }
  }

  #list(action: A): Binding[] {
    const list = this.#bindings.get(action)
    if (!list) throw new Error(`Unknown action: ${action}`)
    return list
  }

  #state(action: A): ActionState {
    const state = this.#states.get(action)
    if (!state) throw new Error(`Unknown action: ${action}`)
    return state
  }

  #read(binding: Binding): void {
    const sample = this.#sample
    sample.value = 0
    sample.pressed = false
    sample.released = false
    const { keyboard, mouse, gamepads, virtual: controls } = this.#input

    switch (binding.type) {
      case 'key':
        sample.value = keyboard.isDown(binding.code) ? 1 : 0
        sample.pressed = keyboard.wasPressed(binding.code)
        sample.released = keyboard.wasReleased(binding.code)
        return
      case 'mouseButton':
        sample.value = mouse.isDown(binding.button) ? 1 : 0
        sample.pressed = mouse.wasPressed(binding.button)
        sample.released = mouse.wasReleased(binding.button)
        return
      case 'gamepadButton': {
        for (const pad of binding.pad === undefined ? gamepads.all : [gamepads.get(binding.pad)]) {
          if (!pad) continue
          const analog = pad.value(binding.button)
          const value = analog > 0 ? analog : pad.isDown(binding.button) ? 1 : 0
          if (value > sample.value) sample.value = value
          sample.pressed ||= pad.wasPressed(binding.button)
          sample.released ||= pad.wasReleased(binding.button)
        }
        return
      }
      case 'gamepadAxis': {
        for (const pad of binding.pad === undefined ? gamepads.all : [gamepads.get(binding.pad)]) {
          if (!pad) continue
          const value = Math.max(0, pad.axis(binding.axis) * binding.direction)
          if (value > sample.value) sample.value = value
        }
        return
      }
      case 'virtual':
        sample.value = Math.max(0, controls.value(binding.name) * binding.direction)
        sample.pressed = controls.wasPressed(binding.name) && sample.value > 0
        sample.released = controls.wasReleased(binding.name)
        return
    }
  }
}
