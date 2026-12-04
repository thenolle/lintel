import type { Mat4 } from './mat4.ts'
import type { QuatLike } from './quat.ts'

/** Any object with numeric `x`, `y` and `z` fields. */
export interface Vec3Like {
  x: number
  y: number
  z: number
}

/**
 * A three-dimensional vector.
 *
 * Methods that change the vector modify it in place and return it, so calls
 * can be chained without allocating. Use {@link Vec3.clone} when you need a
 * copy. The coordinate system is right-handed with y pointing up.
 *
 * @example
 * ```ts
 * const forward = new Vec3(0, 0, -1)
 * position.add(forward.clone().scale(speed * dt))
 * ```
 */
export class Vec3 implements Vec3Like {
  /** The x component. */
  x: number
  /** The y component. */
  y: number
  /** The z component. */
  z: number

  /**
   * @param x - The x component. Defaults to 0.
   * @param y - The y component. Defaults to 0.
   * @param z - The z component. Defaults to 0.
   */
  constructor(x = 0, y = 0, z = 0) {
    this.x = x
    this.y = y
    this.z = z
  }

  /**
   * Creates a vector from any object with `x`, `y` and `z` fields.
   *
   * @param v - The source object.
   */
  static from(v: Vec3Like): Vec3 {
    return new Vec3(v.x, v.y, v.z)
  }

  /**
   * Sets all components.
   *
   * @param x - The new x component.
   * @param y - The new y component.
   * @param z - The new z component.
   */
  set(x: number, y: number, z: number): this {
    this.x = x
    this.y = y
    this.z = z
    return this
  }

  /**
   * Copies the components of another vector.
   *
   * @param v - The vector to copy.
   */
  copy(v: Vec3Like): this {
    this.x = v.x
    this.y = v.y
    this.z = v.z
    return this
  }

  /** Returns a new vector with the same components. */
  clone(): Vec3 {
    return new Vec3(this.x, this.y, this.z)
  }

  /**
   * Adds a vector.
   *
   * @param v - The vector to add.
   */
  add(v: Vec3Like): this {
    this.x += v.x
    this.y += v.y
    this.z += v.z
    return this
  }

  /**
   * Subtracts a vector.
   *
   * @param v - The vector to subtract.
   */
  sub(v: Vec3Like): this {
    this.x -= v.x
    this.y -= v.y
    this.z -= v.z
    return this
  }

  /**
   * Multiplies every component by a number.
   *
   * @param factor - The scale factor.
   */
  scale(factor: number): this {
    this.x *= factor
    this.y *= factor
    this.z *= factor
    return this
  }

  /** Flips the direction of the vector. */
  negate(): this {
    this.x = -this.x
    this.y = -this.y
    this.z = -this.z
    return this
  }

  /**
   * Returns the dot product with another vector.
   *
   * @param v - The other vector.
   */
  dot(v: Vec3Like): number {
    return this.x * v.x + this.y * v.y + this.z * v.z
  }

  /**
   * Replaces this vector with its cross product with another vector. The
   * result is perpendicular to both, following the right-hand rule.
   *
   * @param v - The right-hand operand.
   * @example
   * ```ts
   * new Vec3(1, 0, 0).cross({ x: 0, y: 1, z: 0 }) // (0, 0, 1)
   * ```
   */
  cross(v: Vec3Like): this {
    const x = this.y * v.z - this.z * v.y
    const y = this.z * v.x - this.x * v.z
    const z = this.x * v.y - this.y * v.x
    this.x = x
    this.y = y
    this.z = z
    return this
  }

  /** The squared length. Cheaper than {@link Vec3.length} for comparisons. */
  lengthSq(): number {
    return this.x * this.x + this.y * this.y + this.z * this.z
  }

  /** The length of the vector. */
  length(): number {
    return Math.sqrt(this.lengthSq())
  }

  /**
   * Returns the distance to another point.
   *
   * @param v - The other point.
   */
  distanceTo(v: Vec3Like): number {
    return Math.sqrt(this.distanceSqTo(v))
  }

  /**
   * Returns the squared distance to another point.
   *
   * @param v - The other point.
   */
  distanceSqTo(v: Vec3Like): number {
    const dx = this.x - v.x
    const dy = this.y - v.y
    const dz = this.z - v.z
    return dx * dx + dy * dy + dz * dz
  }

  /** Scales the vector to length 1. A zero vector stays zero. */
  normalize(): this {
    const length = this.length()
    return length === 0 ? this : this.scale(1 / length)
  }

  /**
   * Moves the vector toward a target.
   *
   * @param target - The vector to move toward.
   * @param t - The interpolation factor, 0 to 1.
   */
  lerp(target: Vec3Like, t: number): this {
    this.x += (target.x - this.x) * t
    this.y += (target.y - this.y) * t
    this.z += (target.z - this.z) * t
    return this
  }

  /**
   * Transforms the vector as a point, including translation and perspective
   * division.
   *
   * @param m - The transformation matrix.
   */
  applyMat4(m: Mat4): this {
    const e = m.elements
    const { x, y, z } = this
    const w = 1 / ((e[3] as number) * x + (e[7] as number) * y + (e[11] as number) * z + (e[15] as number))
    this.x = ((e[0] as number) * x + (e[4] as number) * y + (e[8] as number) * z + (e[12] as number)) * w
    this.y = ((e[1] as number) * x + (e[5] as number) * y + (e[9] as number) * z + (e[13] as number)) * w
    this.z = ((e[2] as number) * x + (e[6] as number) * y + (e[10] as number) * z + (e[14] as number)) * w
    return this
  }

  /**
   * Transforms the vector as a direction. Translation is ignored, so the
   * vector keeps its meaning as an offset rather than a position.
   *
   * @param m - The transformation matrix.
   */
  applyMat4Direction(m: Mat4): this {
    const e = m.elements
    const { x, y, z } = this
    this.x = (e[0] as number) * x + (e[4] as number) * y + (e[8] as number) * z
    this.y = (e[1] as number) * x + (e[5] as number) * y + (e[9] as number) * z
    this.z = (e[2] as number) * x + (e[6] as number) * y + (e[10] as number) * z
    return this
  }

  /**
   * Rotates the vector by a quaternion.
   *
   * @param q - A unit quaternion.
   * @example
   * ```ts
   * const turn = new Quat().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
   * new Vec3(0, 0, 1).applyQuat(turn) // (1, 0, 0)
   * ```
   */
  applyQuat(q: QuatLike): this {
    const { x, y, z } = this
    const ix = q.w * x + q.y * z - q.z * y
    const iy = q.w * y + q.z * x - q.x * z
    const iz = q.w * z + q.x * y - q.y * x
    const iw = -q.x * x - q.y * y - q.z * z
    this.x = ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y
    this.y = iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z
    this.z = iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x
    return this
  }

  /**
   * Checks whether another vector has the same components, within a tolerance.
   *
   * @param v - The vector to compare with.
   * @param epsilon - The largest allowed difference per component.
   */
  equals(v: Vec3Like, epsilon = 1e-6): boolean {
    return (
      Math.abs(this.x - v.x) <= epsilon &&
      Math.abs(this.y - v.y) <= epsilon &&
      Math.abs(this.z - v.z) <= epsilon
    )
  }
}
