/** Any object with numeric `x`, `y`, `z` and `w` fields. */
export interface QuatLike {
  x: number
  y: number
  z: number
  w: number
}

/**
 * A rotation stored as a quaternion.
 *
 * Quaternions compose without gimbal lock and interpolate smoothly. A new
 * quaternion is the identity, meaning no rotation. Methods that change the
 * quaternion modify it in place and return it.
 *
 * Rotate a vector with {@link Vec3.applyQuat}, or build a transform matrix
 * with {@link Mat4.setCompose}.
 *
 * @example
 * ```ts
 * const turn = new Quat().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
 * const facing = new Vec3(0, 0, 1).applyQuat(turn) // (1, 0, 0)
 * ```
 */
export class Quat implements QuatLike {
  /** The x component of the vector part. */
  x: number
  /** The y component of the vector part. */
  y: number
  /** The z component of the vector part. */
  z: number
  /** The scalar part. */
  w: number

  /**
   * @param x - The x component. Defaults to 0.
   * @param y - The y component. Defaults to 0.
   * @param z - The z component. Defaults to 0.
   * @param w - The scalar part. Defaults to 1.
   */
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x
    this.y = y
    this.z = z
    this.w = w
  }

  /**
   * Creates a quaternion from any object with `x`, `y`, `z` and `w` fields.
   *
   * @param q - The source object.
   */
  static from(q: QuatLike): Quat {
    return new Quat(q.x, q.y, q.z, q.w)
  }

  /**
   * Sets all four components.
   *
   * @param x - The x component.
   * @param y - The y component.
   * @param z - The z component.
   * @param w - The scalar part.
   */
  set(x: number, y: number, z: number, w: number): this {
    this.x = x
    this.y = y
    this.z = z
    this.w = w
    return this
  }

  /**
   * Copies another quaternion.
   *
   * @param q - The quaternion to copy.
   */
  copy(q: QuatLike): this {
    return this.set(q.x, q.y, q.z, q.w)
  }

  /** Returns a new quaternion with the same components. */
  clone(): Quat {
    return new Quat(this.x, this.y, this.z, this.w)
  }

  /** Resets to the identity rotation. */
  identity(): this {
    return this.set(0, 0, 0, 1)
  }

  /**
   * Sets the rotation around an axis.
   *
   * @param axis - The axis to rotate around. It must have length 1.
   * @param angle - The rotation in radians, counter-clockwise looking down the axis.
   */
  setFromAxisAngle(axis: { x: number; y: number; z: number }, angle: number): this {
    const half = angle / 2
    const s = Math.sin(half)
    return this.set(axis.x * s, axis.y * s, axis.z * s, Math.cos(half))
  }

  /**
   * Sets the rotation from Euler angles. The rotation is applied around x,
   * then y, then z, each in the already rotated frame, which equals the
   * matrix product `Rx × Ry × Rz`.
   *
   * @param x - The rotation around x in radians.
   * @param y - The rotation around y in radians.
   * @param z - The rotation around z in radians.
   */
  setFromEuler(x: number, y: number, z: number): this {
    const c1 = Math.cos(x / 2)
    const c2 = Math.cos(y / 2)
    const c3 = Math.cos(z / 2)
    const s1 = Math.sin(x / 2)
    const s2 = Math.sin(y / 2)
    const s3 = Math.sin(z / 2)
    return this.set(
      s1 * c2 * c3 + c1 * s2 * s3,
      c1 * s2 * c3 - s1 * c2 * s3,
      c1 * c2 * s3 + s1 * s2 * c3,
      c1 * c2 * c3 - s1 * s2 * s3
    )
  }

  /**
   * Replaces this quaternion with the product `this × q`. The result applies
   * `q` first, then this rotation.
   *
   * @param q - The rotation to apply first.
   */
  multiply(q: QuatLike): this {
    return this.#multiplyQuats(this, q)
  }

  /**
   * Replaces this quaternion with the product `q × this`. The result applies
   * this rotation first, then `q`.
   *
   * @param q - The rotation to apply last.
   */
  premultiply(q: QuatLike): this {
    return this.#multiplyQuats(q, this)
  }

  #multiplyQuats(a: QuatLike, b: QuatLike): this {
    return this.set(
      a.x * b.w + a.w * b.x + a.y * b.z - a.z * b.y,
      a.y * b.w + a.w * b.y + a.z * b.x - a.x * b.z,
      a.z * b.w + a.w * b.z + a.x * b.y - a.y * b.x,
      a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
    )
  }

  /** Negates the vector part, which reverses a unit rotation. */
  conjugate(): this {
    this.x = -this.x
    this.y = -this.y
    this.z = -this.z
    return this
  }

  /** Inverts the rotation. A zero quaternion stays zero. */
  invert(): this {
    const lengthSq = this.lengthSq()
    this.conjugate()
    return lengthSq === 0 ? this : this.set(this.x / lengthSq, this.y / lengthSq, this.z / lengthSq, this.w / lengthSq)
  }

  /**
   * Returns the dot product with another quaternion.
   *
   * @param q - The other quaternion.
   */
  dot(q: QuatLike): number {
    return this.x * q.x + this.y * q.y + this.z * q.z + this.w * q.w
  }

  /** The squared length. */
  lengthSq(): number {
    return this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w
  }

  /** The length. A valid rotation has length 1. */
  length(): number {
    return Math.sqrt(this.lengthSq())
  }

  /**
   * Scales to length 1. Call it after many multiplications to remove drift.
   * A zero quaternion becomes the identity.
   */
  normalize(): this {
    const length = this.length()
    if (length === 0) return this.identity()
    return this.set(this.x / length, this.y / length, this.z / length, this.w / length)
  }

  /**
   * Interpolates toward another rotation along the shortest arc, at constant
   * angular speed.
   *
   * @param target - The rotation at `t = 1`.
   * @param t - The interpolation factor, 0 to 1.
   */
  slerp(target: QuatLike, t: number): this {
    let bx = target.x
    let by = target.y
    let bz = target.z
    let bw = target.w
    let cos = this.dot(target)

    if (cos < 0) {
      cos = -cos
      bx = -bx
      by = -by
      bz = -bz
      bw = -bw
    }

    let ra: number
    let rb: number
    if (cos >= 0.9995) {
      ra = 1 - t
      rb = t
    } else {
      const half = Math.acos(cos)
      const sinHalf = Math.sin(half)
      ra = Math.sin((1 - t) * half) / sinHalf
      rb = Math.sin(t * half) / sinHalf
    }

    this.set(
      this.x * ra + bx * rb,
      this.y * ra + by * rb,
      this.z * ra + bz * rb,
      this.w * ra + bw * rb
    )
    return cos >= 0.9995 ? this.normalize() : this
  }

  /**
   * Checks whether another quaternion has the same components, within a
   * tolerance. Note that `q` and `-q` describe the same rotation but are not
   * equal here.
   *
   * @param q - The quaternion to compare with.
   * @param epsilon - The largest allowed difference per component.
   */
  equals(q: QuatLike, epsilon = 1e-6): boolean {
    return (
      Math.abs(this.x - q.x) <= epsilon &&
      Math.abs(this.y - q.y) <= epsilon &&
      Math.abs(this.z - q.z) <= epsilon &&
      Math.abs(this.w - q.w) <= epsilon
    )
  }
}
