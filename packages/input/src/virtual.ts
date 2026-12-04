import { clamp } from '@lintel/math'

/**
 * Named controls driven by code instead of hardware, such as on-screen
 * buttons and thumbsticks on a phone.
 *
 * A control has a value from -1 to 1 and counts as held once its magnitude
 * reaches 0.5. Bind them to actions with the `virtual` binding.
 *
 * @example
 * ```ts
 * // an on-screen jump button
 * button.onpointerdown = () => input.virtual.press('jump')
 * button.onpointerup = () => input.virtual.release('jump')
 *
 * // a thumbstick reporting a position from -1 to 1
 * input.virtual.set('stick.x', 0.8)
 * ```
 */
export class VirtualControls {
  readonly #values = new Map<string, number>()
  readonly #pressed = new Set<string>()
  readonly #released = new Set<string>()

  /**
   * Sets a control's value.
   *
   * @param name - The control's name.
   * @param value - A number from -1 to 1. Values outside the range are clamped.
   */
  set(name: string, value: number): void {
    const was = this.isDown(name)
    this.#values.set(name, clamp(value, -1, 1))
    const now = this.isDown(name)
    if (now && !was) this.#pressed.add(name)
    else if (!now && was) this.#released.add(name)
  }

  /**
   * Presses a button-like control, setting its value to 1.
   *
   * @param name - The control's name.
   */
  press(name: string): void {
    this.set(name, 1)
  }

  /**
   * Releases a control, setting its value to 0.
   *
   * @param name - The control's name.
   */
  release(name: string): void {
    this.set(name, 0)
  }

  /**
   * Returns a control's value.
   *
   * @param name - The control's name.
   * @returns A number from -1 to 1, or 0 for unknown controls.
   */
  value(name: string): number {
    return this.#values.get(name) ?? 0
  }

  /**
   * Whether a control is currently held.
   *
   * @param name - The control's name.
   */
  isDown(name: string): boolean {
    return Math.abs(this.value(name)) >= 0.5
  }

  /**
   * Whether a control went down since the last {@link VirtualControls.endTick}.
   *
   * @param name - The control's name.
   */
  wasPressed(name: string): boolean {
    return this.#pressed.has(name)
  }

  /**
   * Whether a control was let go since the last {@link VirtualControls.endTick}.
   *
   * @param name - The control's name.
   */
  wasReleased(name: string): boolean {
    return this.#released.has(name)
  }

  /** Releases every control. */
  releaseAll(): void {
    for (const name of [...this.#values.keys()]) this.release(name)
  }

  /** Clears the pressed and released flags. */
  endTick(): void {
    this.#pressed.clear()
    this.#released.clear()
  }
}
