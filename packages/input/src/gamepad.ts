import { Vec2 } from '@lintel/math'

/**
 * Button numbers of the standard gamepad layout, named by position so they
 * match every brand: `South` is A on Xbox and Cross on PlayStation.
 */
export const GamepadButton = {
  South: 0,
  East: 1,
  West: 2,
  North: 3,
  LeftBumper: 4,
  RightBumper: 5,
  LeftTrigger: 6,
  RightTrigger: 7,
  Select: 8,
  Start: 9,
  LeftStick: 10,
  RightStick: 11,
  DPadUp: 12,
  DPadDown: 13,
  DPadLeft: 14,
  DPadRight: 15,
  Home: 16
} as const

/** Axis numbers of the standard gamepad layout. */
export const GamepadAxis = {
  LeftX: 0,
  LeftY: 1,
  RightX: 2,
  RightY: 3
} as const

/** One button of a {@link GamepadSnapshot}. */
export interface GamepadButtonSnapshot {
  readonly pressed: boolean
  readonly value: number
}

/**
 * The raw state of one gamepad at one moment. The browser's `Gamepad` object
 * already has this shape.
 */
export interface GamepadSnapshot {
  readonly index: number
  readonly id: string
  readonly connected: boolean
  readonly buttons: readonly GamepadButtonSnapshot[]
  readonly axes: readonly number[]
}

/**
 * A function that returns the current gamepad snapshots. The default reads
 * `navigator.getGamepads()`. Provide your own to feed virtual or recorded pads.
 */
export type GamepadSource = () => ArrayLike<GamepadSnapshot | null | undefined>

/** Reads gamepads from the browser, or returns none outside a browser. */
export const browserGamepadSource: GamepadSource = () =>
  typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
    ? navigator.getGamepads()
    : []

function stickWithDeadzone(x: number, y: number, deadzone: number): [number, number] {
  const magnitude = Math.hypot(x, y)
  if (magnitude <= deadzone) return [0, 0]
  const scale = Math.min(1, (magnitude - deadzone) / (1 - deadzone)) / magnitude
  return [x * scale, y * scale]
}

function axisWithDeadzone(value: number, deadzone: number): number {
  const magnitude = Math.abs(value)
  if (magnitude <= deadzone) return 0
  return Math.sign(value) * Math.min(1, (magnitude - deadzone) / (1 - deadzone))
}

/**
 * The state of one connected gamepad.
 *
 * Sticks have a radial dead zone applied: small drift reads as 0 and full
 * deflection reads as 1. Vertical stick axes follow the browser convention,
 * where negative `y` means up.
 *
 * @example
 * ```ts
 * const pad = input.gamepads.first
 * if (pad?.wasPressed(GamepadButton.South)) jump()
 * const move = pad?.stick('left')
 * ```
 */
export class GamepadState {
  /** The slot the browser assigned to this pad. */
  readonly index: number
  /** The device's identifier string, which includes its make and model. */
  id: string
  /** `false` once the pad has been unplugged. */
  connected = true
  /** Axis values after dead zones, from -1 to 1. */
  readonly axes: number[] = []
  /** Analog button values from 0 to 1. Triggers report partial pressure here. */
  readonly values: number[] = []

  readonly #down: boolean[] = []
  readonly #pressed = new Set<number>()
  readonly #released = new Set<number>()

  /**
   * @param index - The slot number.
   * @param id - The device identifier.
   */
  constructor(index: number, id: string) {
    this.index = index
    this.id = id
  }

  /**
   * Whether a button is currently held.
   *
   * @param button - A button number, see {@link GamepadButton}.
   */
  isDown(button: number): boolean {
    return this.#down[button] === true
  }

  /**
   * Whether a button went down since the last tick ended.
   *
   * @param button - A button number, see {@link GamepadButton}.
   */
  wasPressed(button: number): boolean {
    return this.#pressed.has(button)
  }

  /**
   * Whether a button was let go since the last tick ended.
   *
   * @param button - A button number, see {@link GamepadButton}.
   */
  wasReleased(button: number): boolean {
    return this.#released.has(button)
  }

  /**
   * Returns how far an analog button is pressed.
   *
   * @param button - A button number, see {@link GamepadButton}.
   * @returns A value from 0 to 1.
   */
  value(button: number): number {
    return this.values[button] ?? 0
  }

  /**
   * Returns an axis value after dead zones.
   *
   * @param axis - An axis number, see {@link GamepadAxis}.
   * @returns A value from -1 to 1.
   */
  axis(axis: number): number {
    return this.axes[axis] ?? 0
  }

  /**
   * Reads a stick as a vector with length at most 1.
   *
   * @param side - Which stick to read.
   * @param out - A vector to fill. A new one is created when omitted.
   */
  stick(side: 'left' | 'right', out: Vec2 = new Vec2()): Vec2 {
    const offset = side === 'left' ? 0 : 2
    return out.set(this.axis(offset), this.axis(offset + 1))
  }

  /**
   * Applies a new snapshot and records the button edges. Called by
   * {@link Gamepads.poll}.
   *
   * @param snapshot - The latest raw state.
   * @param deadzone - The dead zone for sticks and axes, 0 to 1.
   */
  update(snapshot: GamepadSnapshot, deadzone: number): void {
    this.id = snapshot.id
    this.connected = true

    this.axes.length = snapshot.axes.length
    for (let i = 0; i + 1 < snapshot.axes.length; i += 2) {
      const [x, y] = stickWithDeadzone(snapshot.axes[i] as number, snapshot.axes[i + 1] as number, deadzone)
      this.axes[i] = x
      this.axes[i + 1] = y
    }
    if (snapshot.axes.length % 2 === 1) {
      const last = snapshot.axes.length - 1
      this.axes[last] = axisWithDeadzone(snapshot.axes[last] as number, deadzone)
    }

    for (let i = 0; i < snapshot.buttons.length; i++) {
      const button = snapshot.buttons[i] as GamepadButtonSnapshot
      this.values[i] = button.value
      this.#setDown(i, button.pressed || button.value > 0.5)
    }
  }

  /** Marks the pad as unplugged and releases its held buttons. Called by {@link Gamepads.poll}. */
  disconnect(): void {
    this.connected = false
    for (let i = 0; i < this.#down.length; i++) this.#setDown(i, false)
    this.axes.fill(0)
    this.values.fill(0)
  }

  /** Clears the pressed and released flags. Called by {@link Gamepads.endTick}. */
  endTick(): void {
    this.#pressed.clear()
    this.#released.clear()
  }

  #setDown(button: number, down: boolean): void {
    const was = this.#down[button] === true
    this.#down[button] = down
    if (down && !was) this.#pressed.add(button)
    else if (!down && was) this.#released.add(button)
  }
}

/** Options for {@link Gamepads}. */
export interface GamepadsOptions {
  /** Where to read pads from. Defaults to {@link browserGamepadSource}. */
  source?: GamepadSource
  /** The dead zone for sticks, 0 to 1. Defaults to `0.15`. */
  deadzone?: number
}

/**
 * Tracks every connected gamepad.
 *
 * Browsers expose gamepads by polling, so call {@link Gamepads.poll} at the
 * start of each simulation step. Pads that connect or disconnect are picked up
 * automatically.
 *
 * @example
 * ```ts
 * input.poll()
 * for (const pad of input.gamepads.all) {
 *   if (pad.wasPressed(GamepadButton.Start)) togglePause()
 * }
 * input.endTick()
 * ```
 */
export class Gamepads {
  readonly #states = new Map<number, GamepadState>()
  readonly #source: GamepadSource
  readonly #deadzone: number

  /**
   * @param options - The pad source and dead zone.
   */
  constructor(options: GamepadsOptions = {}) {
    this.#source = options.source ?? browserGamepadSource
    this.#deadzone = options.deadzone ?? 0.15
  }

  /** Every connected pad. */
  get all(): GamepadState[] {
    return [...this.#states.values()].filter((state) => state.connected)
  }

  /** The first connected pad, or `undefined` when none is plugged in. */
  get first(): GamepadState | undefined {
    for (const state of this.#states.values()) if (state.connected) return state
    return undefined
  }

  /**
   * Looks up a pad by slot.
   *
   * @param index - The slot number.
   * @returns The pad, or `undefined` if that slot is empty.
   */
  get(index: number): GamepadState | undefined {
    const state = this.#states.get(index)
    return state?.connected ? state : undefined
  }

  /** Reads the current state of every pad and records button changes. */
  poll(): void {
    const snapshots = this.#source()
    const seen = new Set<number>()

    for (let i = 0; i < snapshots.length; i++) {
      const snapshot = snapshots[i]
      if (!snapshot || !snapshot.connected) continue
      seen.add(snapshot.index)
      let state = this.#states.get(snapshot.index)
      if (!state || !state.connected) {
        state = new GamepadState(snapshot.index, snapshot.id)
        this.#states.set(snapshot.index, state)
      }
      state.update(snapshot, this.#deadzone)
    }

    for (const [index, state] of this.#states) {
      if (state.connected && !seen.has(index)) state.disconnect()
    }
  }

  /** Clears button edges and forgets pads that were unplugged. */
  endTick(): void {
    for (const [index, state] of this.#states) {
      state.endTick()
      if (!state.connected) this.#states.delete(index)
    }
  }
}
