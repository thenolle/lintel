/** One finger on the screen. */
export interface TouchPoint {
  /** A number that identifies this finger until it lifts. */
  readonly id: number
  /** The current horizontal position. */
  readonly x: number
  /** The current vertical position. */
  readonly y: number
  /** The horizontal position where the finger first touched. */
  readonly startX: number
  /** The vertical position where the finger first touched. */
  readonly startY: number
  /** The horizontal movement since the last {@link Touches.endTick}. */
  readonly dx: number
  /** The vertical movement since the last {@link Touches.endTick}. */
  readonly dy: number
  /** `true` while the finger is on the screen. */
  readonly down: boolean
  /** `true` during the tick in which the finger touched down. */
  readonly pressed: boolean
  /** `true` during the tick in which the finger lifted. */
  readonly released: boolean
}

interface MutableTouchPoint {
  id: number
  x: number
  y: number
  startX: number
  startY: number
  dx: number
  dy: number
  down: boolean
  pressed: boolean
  released: boolean
}

/**
 * Tracks every finger on a touch screen.
 *
 * A finger that lifts stays in {@link Touches.points} for the rest of the
 * tick with `released` set, so code that reads input once per tick never
 * misses a tap.
 *
 * @example
 * ```ts
 * for (const touch of input.touches.points) {
 *   if (touch.pressed) startDrag(touch.id, touch.x, touch.y)
 *   if (touch.released) endDrag(touch.id)
 * }
 * ```
 */
export class Touches {
  readonly #points = new Map<number, MutableTouchPoint>()

  /** Every finger that is down, or that lifted during this tick. */
  get points(): readonly TouchPoint[] {
    return [...this.#points.values()]
  }

  /** The number of fingers currently on the screen. */
  get count(): number {
    let count = 0
    for (const point of this.#points.values()) if (point.down) count++
    return count
  }

  /**
   * Looks up a finger.
   *
   * @param id - The id from {@link TouchPoint.id}.
   * @returns The finger, or `undefined` if it is not down and did not lift this tick.
   */
  get(id: number): TouchPoint | undefined {
    return this.#points.get(id)
  }

  /**
   * Records a finger touching down.
   *
   * @param id - A number identifying the finger.
   * @param x - The horizontal position.
   * @param y - The vertical position.
   */
  start(id: number, x: number, y: number): void {
    this.#points.set(id, {
      id,
      x,
      y,
      startX: x,
      startY: y,
      dx: 0,
      dy: 0,
      down: true,
      pressed: true,
      released: false
    })
  }

  /**
   * Records a finger moving. Does nothing for unknown or lifted fingers.
   *
   * @param id - The finger's id.
   * @param x - The new horizontal position.
   * @param y - The new vertical position.
   */
  move(id: number, x: number, y: number): void {
    const point = this.#points.get(id)
    if (!point || !point.down) return
    point.dx += x - point.x
    point.dy += y - point.y
    point.x = x
    point.y = y
  }

  /**
   * Records a finger lifting. Does nothing for unknown or lifted fingers.
   *
   * @param id - The finger's id.
   */
  end(id: number): void {
    const point = this.#points.get(id)
    if (!point || !point.down) return
    point.down = false
    point.released = true
  }

  /** Lifts every finger, for example when the window loses focus. */
  releaseAll(): void {
    for (const id of [...this.#points.keys()]) this.end(id)
  }

  /** Forgets fingers that lifted and clears per-tick movement and flags. */
  endTick(): void {
    for (const [id, point] of this.#points) {
      if (!point.down) {
        this.#points.delete(id)
        continue
      }
      point.pressed = false
      point.dx = 0
      point.dy = 0
    }
  }
}
