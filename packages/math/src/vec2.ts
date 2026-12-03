/** Any object with numeric `x` and `y` fields. */
export interface Vec2Like {
  x: number
  y: number
}

/**
 * A two-dimensional vector.
 *
 * Methods that change the vector modify it in place and return it, so calls
 * can be chained without allocating. Use {@link Vec2.clone} when you need a
 * copy.
 *
 * @example
 * ```ts
 * const velocity = new Vec2(1, 0).rotate(Math.PI / 2).scale(120)
 * position.add(velocity.clone().scale(dt))
 * ```
 */
export class Vec2 implements Vec2Like {
  /** The horizontal component. */
  x: number
  /** The vertical component. */
  y: number

  /**
   * @param x - The horizontal component. Defaults to 0.
   * @param y - The vertical component. Defaults to 0.
   */
  constructor(x = 0, y = 0) {
    this.x = x
    this.y = y
  }

  /**
   * Creates a unit vector pointing along an angle.
   *
   * @param angle - The angle in radians, measured from the positive x axis.
   */
  static fromAngle(angle: number): Vec2 {
    return new Vec2(Math.cos(angle), Math.sin(angle))
  }

  /**
   * Creates a vector from any object with `x` and `y` fields.
   *
   * @param v - The source object.
   */
  static from(v: Vec2Like): Vec2 {
    return new Vec2(v.x, v.y)
  }

  /**
   * Sets both components.
   *
   * @param x - The new horizontal component.
   * @param y - The new vertical component.
   */
  set(x: number, y: number): this {
    this.x = x
    this.y = y
    return this
  }

  /**
   * Copies the components of another vector.
   *
   * @param v - The vector to copy.
   */
  copy(v: Vec2Like): this {
    this.x = v.x
    this.y = v.y
    return this
  }

  /** Returns a new vector with the same components. */
  clone(): Vec2 {
    return new Vec2(this.x, this.y)
  }

  /**
   * Adds a vector.
   *
   * @param v - The vector to add.
   */
  add(v: Vec2Like): this {
    this.x += v.x
    this.y += v.y
    return this
  }

  /**
   * Subtracts a vector.
   *
   * @param v - The vector to subtract.
   */
  sub(v: Vec2Like): this {
    this.x -= v.x
    this.y -= v.y
    return this
  }

  /**
   * Multiplies both components by a number.
   *
   * @param factor - The scale factor.
   */
  scale(factor: number): this {
    this.x *= factor
    this.y *= factor
    return this
  }

  /** Flips the direction of the vector. */
  negate(): this {
    this.x = -this.x
    this.y = -this.y
    return this
  }

  /**
   * Returns the dot product with another vector.
   *
   * @param v - The other vector.
   */
  dot(v: Vec2Like): number {
    return this.x * v.x + this.y * v.y
  }

  /**
   * Returns the z component of the 3D cross product. It is positive when `v`
   * lies counter-clockwise from this vector.
   *
   * @param v - The other vector.
   */
  cross(v: Vec2Like): number {
    return this.x * v.y - this.y * v.x
  }

  /** The squared length. Cheaper than {@link Vec2.length} for comparisons. */
  lengthSq(): number {
    return this.x * this.x + this.y * this.y
  }

  /** The length of the vector. */
  length(): number {
    return Math.hypot(this.x, this.y)
  }

  /**
   * Returns the distance to another point.
   *
   * @param v - The other point.
   */
  distanceTo(v: Vec2Like): number {
    return Math.hypot(this.x - v.x, this.y - v.y)
  }

  /**
   * Returns the squared distance to another point.
   *
   * @param v - The other point.
   */
  distanceSqTo(v: Vec2Like): number {
    const dx = this.x - v.x
    const dy = this.y - v.y
    return dx * dx + dy * dy
  }

  /** Scales the vector to length 1. A zero vector stays zero. */
  normalize(): this {
    const length = this.length()
    return length === 0 ? this : this.scale(1 / length)
  }

  /**
   * Shortens the vector so its length is at most `max`.
   *
   * @param max - The largest allowed length.
   */
  clampLength(max: number): this {
    const lengthSq = this.lengthSq()
    return lengthSq > max * max ? this.scale(max / Math.sqrt(lengthSq)) : this
  }

  /**
   * Moves the vector toward a target.
   *
   * @param target - The vector to move toward.
   * @param t - The interpolation factor, 0 to 1.
   */
  lerp(target: Vec2Like, t: number): this {
    this.x += (target.x - this.x) * t
    this.y += (target.y - this.y) * t
    return this
  }

  /**
   * Rotates the vector around the origin.
   *
   * @param angle - The rotation in radians, counter-clockwise.
   */
  rotate(angle: number): this {
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const x = this.x * cos - this.y * sin
    this.y = this.x * sin + this.y * cos
    this.x = x
    return this
  }

  /** Rotates the vector a quarter turn counter-clockwise. */
  perp(): this {
    const x = this.x
    this.x = -this.y
    this.y = x
    return this
  }

  /** Returns the angle of the vector in radians, from the positive x axis. */
  angle(): number {
    return Math.atan2(this.y, this.x)
  }

  /**
   * Checks whether another vector has the same components, within a tolerance.
   *
   * @param v - The vector to compare with.
   * @param epsilon - The largest allowed difference per component.
   */
  equals(v: Vec2Like, epsilon = 1e-6): boolean {
    return Math.abs(this.x - v.x) <= epsilon && Math.abs(this.y - v.y) <= epsilon
  }
}
