import { Vec2 } from '@lintel/math'

/**
 * Tracks the mouse, or a pen, in one coordinate space.
 *
 * Buttons use the numbering of `MouseEvent.button`: 0 is the primary button
 * (left), 1 is the middle button, 2 is the secondary button (right).
 *
 * @example
 * ```ts
 * if (input.mouse.wasPressed(0)) shoot(input.mouse.x, input.mouse.y)
 * camera.zoom -= input.mouse.wheel.y * 0.001
 * ```
 */
export class Mouse {
  /** The horizontal position. */
  x = 0
  /** The vertical position. */
  y = 0
  /** The horizontal movement since the last {@link Mouse.endTick}. */
  dx = 0
  /** The vertical movement since the last {@link Mouse.endTick}. */
  dy = 0
  /**
   * The scroll amount since the last {@link Mouse.endTick}, in pixels.
   * Positive `y` means scrolling down.
   */
  readonly wheel = new Vec2()

  #down = 0
  #pressed = 0
  #released = 0

  /**
   * Whether a button is currently held.
   *
   * @param button - The button number. Defaults to 0, the primary button.
   */
  isDown(button = 0): boolean {
    return (this.#down & (1 << button)) !== 0
  }

  /**
   * Whether a button went down since the last {@link Mouse.endTick}.
   *
   * @param button - The button number. Defaults to 0, the primary button.
   */
  wasPressed(button = 0): boolean {
    return (this.#pressed & (1 << button)) !== 0
  }

  /**
   * Whether a button was let go since the last {@link Mouse.endTick}.
   *
   * @param button - The button number. Defaults to 0, the primary button.
   */
  wasReleased(button = 0): boolean {
    return (this.#released & (1 << button)) !== 0
  }

  /**
   * Records a pointer move.
   *
   * @param x - The new horizontal position.
   * @param y - The new vertical position.
   * @param movementX - The horizontal movement. Defaults to the change in `x`.
   * @param movementY - The vertical movement. Defaults to the change in `y`.
   */
  move(x: number, y: number, movementX: number = x - this.x, movementY: number = y - this.y): void {
    this.x = x
    this.y = y
    this.dx += movementX
    this.dy += movementY
  }

  /**
   * Records a button going down. Does nothing if it is already held.
   *
   * @param button - The button number.
   */
  press(button: number): void {
    const bit = 1 << button
    if (this.#down & bit) return
    this.#down |= bit
    this.#pressed |= bit
  }

  /**
   * Records a button being let go. Does nothing if it was not held.
   *
   * @param button - The button number.
   */
  release(button: number): void {
    const bit = 1 << button
    if (!(this.#down & bit)) return
    this.#down &= ~bit
    this.#released |= bit
  }

  /**
   * Records scrolling.
   *
   * @param deltaX - The horizontal scroll in pixels.
   * @param deltaY - The vertical scroll in pixels.
   */
  scroll(deltaX: number, deltaY: number): void {
    this.wheel.x += deltaX
    this.wheel.y += deltaY
  }

  /** Releases every held button, for example when the window loses focus. */
  releaseAll(): void {
    for (let button = 0; button < 31; button++) this.release(button)
  }

  /** Clears movement, scrolling and the pressed and released flags. */
  endTick(): void {
    this.dx = 0
    this.dy = 0
    this.wheel.set(0, 0)
    this.#pressed = 0
    this.#released = 0
  }
}
