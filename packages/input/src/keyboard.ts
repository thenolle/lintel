/**
 * Tracks which keyboard keys are held, and which changed this tick.
 *
 * Keys are identified by their physical position using
 * [`KeyboardEvent.code`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/code)
 * values such as `'KeyW'`, `'Space'` or `'ArrowLeft'`. Physical codes keep
 * WASD controls in the same place on every keyboard layout.
 *
 * @example
 * ```ts
 * if (input.keyboard.wasPressed('Space')) jump()
 * if (input.keyboard.isDown('ShiftLeft')) sprint()
 * ```
 */
export class Keyboard {
  readonly #down = new Set<string>()
  readonly #pressed = new Set<string>()
  readonly #released = new Set<string>()

  /**
   * Whether a key is currently held.
   *
   * @param code - The key's `KeyboardEvent.code`.
   */
  isDown(code: string): boolean {
    return this.#down.has(code)
  }

  /**
   * Whether a key went down since the last {@link Keyboard.endTick}.
   *
   * @param code - The key's `KeyboardEvent.code`.
   */
  wasPressed(code: string): boolean {
    return this.#pressed.has(code)
  }

  /**
   * Whether a key was let go since the last {@link Keyboard.endTick}.
   *
   * @param code - The key's `KeyboardEvent.code`.
   */
  wasReleased(code: string): boolean {
    return this.#released.has(code)
  }

  /** The codes of every key currently held. */
  get downCodes(): string[] {
    return [...this.#down]
  }

  /** The codes of every key that went down since the last {@link Keyboard.endTick}. */
  get pressedCodes(): string[] {
    return [...this.#pressed]
  }

  /**
   * Records a key going down. Repeats while the key is held are ignored.
   * Call it to feed keys from another source, such as on-screen buttons.
   *
   * @param code - The key's `KeyboardEvent.code`.
   */
  press(code: string): void {
    if (this.#down.has(code)) return
    this.#down.add(code)
    this.#pressed.add(code)
  }

  /**
   * Records a key being let go. Does nothing if it was not held.
   *
   * @param code - The key's `KeyboardEvent.code`.
   */
  release(code: string): void {
    if (!this.#down.delete(code)) return
    this.#released.add(code)
  }

  /** Releases every held key, for example when the window loses focus. */
  releaseAll(): void {
    for (const code of [...this.#down]) this.release(code)
  }

  /** Clears the pressed and released flags. Held keys stay held. */
  endTick(): void {
    this.#pressed.clear()
    this.#released.clear()
  }
}
