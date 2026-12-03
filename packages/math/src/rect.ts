/**
 * An axis-aligned rectangle, defined by its top-left corner and size.
 *
 * The y axis is not assumed to point in either direction: `top` is simply the
 * smaller y value and `bottom` the larger.
 *
 * @example
 * ```ts
 * const hitbox = new Rect(10, 10, 16, 16)
 * if (hitbox.overlaps(enemyBox)) takeDamage()
 * ```
 */
export class Rect {
  /** The x coordinate of the left edge. */
  x: number
  /** The y coordinate of the top edge. */
  y: number
  /** The horizontal size. */
  width: number
  /** The vertical size. */
  height: number

  /**
   * @param x - The x coordinate of the left edge. Defaults to 0.
   * @param y - The y coordinate of the top edge. Defaults to 0.
   * @param width - The horizontal size. Defaults to 0.
   * @param height - The vertical size. Defaults to 0.
   */
  constructor(x = 0, y = 0, width = 0, height = 0) {
    this.x = x
    this.y = y
    this.width = width
    this.height = height
  }

  /** The x coordinate of the right edge. */
  get right(): number {
    return this.x + this.width
  }

  /** The y coordinate of the bottom edge. */
  get bottom(): number {
    return this.y + this.height
  }

  /** The x coordinate of the center. */
  get centerX(): number {
    return this.x + this.width / 2
  }

  /** The y coordinate of the center. */
  get centerY(): number {
    return this.y + this.height / 2
  }

  /**
   * Sets all four values.
   *
   * @param x - The x coordinate of the left edge.
   * @param y - The y coordinate of the top edge.
   * @param width - The horizontal size.
   * @param height - The vertical size.
   */
  set(x: number, y: number, width: number, height: number): this {
    this.x = x
    this.y = y
    this.width = width
    this.height = height
    return this
  }

  /**
   * Copies another rectangle.
   *
   * @param r - The rectangle to copy.
   */
  copy(r: Rect): this {
    return this.set(r.x, r.y, r.width, r.height)
  }

  /** Returns a new rectangle with the same values. */
  clone(): Rect {
    return new Rect(this.x, this.y, this.width, this.height)
  }

  /**
   * Checks whether a point lies inside the rectangle. The left and top edges
   * are inside, the right and bottom edges are not.
   *
   * @param px - The x coordinate of the point.
   * @param py - The y coordinate of the point.
   */
  contains(px: number, py: number): boolean {
    return px >= this.x && px < this.right && py >= this.y && py < this.bottom
  }

  /**
   * Checks whether two rectangles overlap. Rectangles that only touch along
   * an edge do not overlap.
   *
   * @param r - The other rectangle.
   */
  overlaps(r: Rect): boolean {
    return this.x < r.right && this.right > r.x && this.y < r.bottom && this.bottom > r.y
  }
}
