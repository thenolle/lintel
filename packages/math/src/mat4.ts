import type { QuatLike } from './quat.ts'
import type { Vec3Like } from './vec3.ts'

const scratch = new Float32Array(16)

/**
 * A 4×4 matrix stored in column-major order.
 *
 * The layout matches WGSL `mat4x4<f32>`, so {@link Mat4.elements} can be
 * written directly into a GPU buffer. Projections use WebGPU's clip space,
 * where depth runs from 0 at the near plane to 1 at the far plane. The
 * coordinate system is right-handed, and the camera looks down the negative z
 * axis.
 *
 * Methods that change the matrix modify it in place and return it. Transform
 * methods such as {@link Mat4.translate} and {@link Mat4.rotateY} apply
 * *before* the existing transform, in the local space of the matrix.
 *
 * A new matrix is the identity.
 *
 * @example
 * ```ts
 * const model = new Mat4().translate(2, 0, 0).rotateY(Math.PI / 4)
 * const view = new Mat4().setLookAt(eye, target, { x: 0, y: 1, z: 0 })
 * const proj = new Mat4().setPerspective(Math.PI / 3, width / height, 0.1, 100)
 * const mvp = new Mat4().multiplyMatrices(proj, new Mat4().multiplyMatrices(view, model))
 * ```
 */
export class Mat4 {
  /** The 16 matrix values in column-major order. */
  readonly elements = new Float32Array(16)

  constructor() {
    this.identity()
  }

  /** Resets the matrix to the identity. */
  identity(): this {
    const e = this.elements
    e.fill(0)
    e[0] = 1
    e[5] = 1
    e[10] = 1
    e[15] = 1
    return this
  }

  /**
   * Copies another matrix.
   *
   * @param m - The matrix to copy.
   */
  copy(m: Mat4): this {
    this.elements.set(m.elements)
    return this
  }

  /** Returns a new matrix with the same values. */
  clone(): Mat4 {
    return new Mat4().copy(this)
  }

  /**
   * Replaces this matrix with the product `a × b`. The result transforms a
   * point by `b` first, then by `a`. Either operand may be this matrix.
   *
   * @param a - The left matrix, applied second.
   * @param b - The right matrix, applied first.
   */
  multiplyMatrices(a: Mat4, b: Mat4): this {
    const ae = a.elements
    const be = b.elements
    for (let c = 0; c < 4; c++) {
      const b0 = be[c * 4] as number
      const b1 = be[c * 4 + 1] as number
      const b2 = be[c * 4 + 2] as number
      const b3 = be[c * 4 + 3] as number
      for (let r = 0; r < 4; r++) {
        scratch[c * 4 + r] =
          (ae[r] as number) * b0 +
          (ae[4 + r] as number) * b1 +
          (ae[8 + r] as number) * b2 +
          (ae[12 + r] as number) * b3
      }
    }
    this.elements.set(scratch)
    return this
  }

  /**
   * Multiplies this matrix by another on the right, so `m` is applied first.
   *
   * @param m - The matrix to apply before this one.
   */
  multiply(m: Mat4): this {
    return this.multiplyMatrices(this, m)
  }

  /**
   * Multiplies this matrix by another on the left, so `m` is applied last.
   *
   * @param m - The matrix to apply after this one.
   */
  premultiply(m: Mat4): this {
    return this.multiplyMatrices(m, this)
  }

  /**
   * Adds a translation.
   *
   * @param x - The offset along x.
   * @param y - The offset along y.
   * @param z - The offset along z.
   */
  translate(x: number, y: number, z: number): this {
    const e = this.elements
    for (let r = 0; r < 4; r++) {
      e[12 + r] =
        (e[r] as number) * x + (e[4 + r] as number) * y + (e[8 + r] as number) * z + (e[12 + r] as number)
    }
    return this
  }

  /**
   * Adds a scale.
   *
   * @param x - The scale along x.
   * @param y - The scale along y.
   * @param z - The scale along z.
   */
  scale(x: number, y: number, z: number): this {
    const e = this.elements
    for (let r = 0; r < 4; r++) {
      e[r] = (e[r] as number) * x
      e[4 + r] = (e[4 + r] as number) * y
      e[8 + r] = (e[8 + r] as number) * z
    }
    return this
  }

  /**
   * Adds a rotation around the x axis.
   *
   * @param angle - The rotation in radians, counter-clockwise looking down the axis.
   */
  rotateX(angle: number): this {
    return this.#rotate(1, 2, angle)
  }

  /**
   * Adds a rotation around the y axis.
   *
   * @param angle - The rotation in radians, counter-clockwise looking down the axis.
   */
  rotateY(angle: number): this {
    return this.#rotate(2, 0, angle)
  }

  /**
   * Adds a rotation around the z axis.
   *
   * @param angle - The rotation in radians, counter-clockwise looking down the axis.
   */
  rotateZ(angle: number): this {
    return this.#rotate(0, 1, angle)
  }

  #rotate(i: number, j: number, angle: number): this {
    const e = this.elements
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    for (let r = 0; r < 4; r++) {
      const ci = e[i * 4 + r] as number
      const cj = e[j * 4 + r] as number
      e[i * 4 + r] = ci * c + cj * s
      e[j * 4 + r] = cj * c - ci * s
    }
    return this
  }

  /** Flips the matrix over its diagonal. */
  transpose(): this {
    const e = this.elements
    for (let c = 0; c < 4; c++) {
      for (let r = c + 1; r < 4; r++) {
        const a = e[c * 4 + r] as number
        e[c * 4 + r] = e[r * 4 + c] as number
        e[r * 4 + c] = a
      }
    }
    return this
  }

  /**
   * Inverts the matrix in place.
   *
   * @returns `true` on success. When the matrix is singular it is left
   * unchanged and `false` is returned.
   */
  invert(): boolean {
    const a = this.elements
    const a00 = a[0] as number, a01 = a[1] as number, a02 = a[2] as number, a03 = a[3] as number
    const a10 = a[4] as number, a11 = a[5] as number, a12 = a[6] as number, a13 = a[7] as number
    const a20 = a[8] as number, a21 = a[9] as number, a22 = a[10] as number, a23 = a[11] as number
    const a30 = a[12] as number, a31 = a[13] as number, a32 = a[14] as number, a33 = a[15] as number

    const b00 = a00 * a11 - a01 * a10
    const b01 = a00 * a12 - a02 * a10
    const b02 = a00 * a13 - a03 * a10
    const b03 = a01 * a12 - a02 * a11
    const b04 = a01 * a13 - a03 * a11
    const b05 = a02 * a13 - a03 * a12
    const b06 = a20 * a31 - a21 * a30
    const b07 = a20 * a32 - a22 * a30
    const b08 = a20 * a33 - a23 * a30
    const b09 = a21 * a32 - a22 * a31
    const b10 = a21 * a33 - a23 * a31
    const b11 = a22 * a33 - a23 * a32

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06
    if (det === 0) return false
    det = 1 / det

    a[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det
    a[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det
    a[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det
    a[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det
    a[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det
    a[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det
    a[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det
    a[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det
    a[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det
    a[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det
    a[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det
    a[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det
    a[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det
    a[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det
    a[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det
    a[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det
    return true
  }

  /**
   * Overwrites the matrix with a perspective projection.
   *
   * @param fovY - The vertical field of view in radians.
   * @param aspect - The viewport width divided by its height.
   * @param near - The distance to the near plane. Must be positive.
   * @param far - The distance to the far plane. Must be greater than `near`.
   */
  setPerspective(fovY: number, aspect: number, near: number, far: number): this {
    const e = this.elements
    const f = 1 / Math.tan(fovY / 2)
    const nf = 1 / (near - far)
    e.fill(0)
    e[0] = f / aspect
    e[5] = f
    e[10] = far * nf
    e[11] = -1
    e[14] = near * far * nf
    return this
  }

  /**
   * Overwrites the matrix with an orthographic projection.
   *
   * @param left - The left edge of the view volume.
   * @param right - The right edge.
   * @param bottom - The bottom edge.
   * @param top - The top edge.
   * @param near - The distance to the near plane.
   * @param far - The distance to the far plane.
   */
  setOrthographic(
    left: number,
    right: number,
    bottom: number,
    top: number,
    near: number,
    far: number
  ): this {
    const e = this.elements
    e.fill(0)
    e[0] = 2 / (right - left)
    e[5] = 2 / (top - bottom)
    e[10] = 1 / (near - far)
    e[12] = -(right + left) / (right - left)
    e[13] = -(top + bottom) / (top - bottom)
    e[14] = near / (near - far)
    e[15] = 1
    return this
  }

  /**
   * Overwrites the matrix with a view transform that places a camera at `eye`
   * looking at `target`.
   *
   * @param eye - The camera position.
   * @param target - The point the camera looks at.
   * @param up - The direction considered up, usually `{ x: 0, y: 1, z: 0 }`.
   */
  setLookAt(eye: Vec3Like, target: Vec3Like, up: Vec3Like): this {
    let zx = eye.x - target.x
    let zy = eye.y - target.y
    let zz = eye.z - target.z
    let zl = Math.hypot(zx, zy, zz)
    if (zl === 0) {
      zx = 0
      zy = 0
      zz = 1
      zl = 1
    }
    zx /= zl
    zy /= zl
    zz /= zl

    let xx = up.y * zz - up.z * zy
    let xy = up.z * zx - up.x * zz
    let xz = up.x * zy - up.y * zx
    let xl = Math.hypot(xx, xy, xz)
    if (xl === 0) {
      xx = 1
      xy = 0
      xz = 0
      xl = 1
    }
    xx /= xl
    xy /= xl
    xz /= xl

    const yx = zy * xz - zz * xy
    const yy = zz * xx - zx * xz
    const yz = zx * xy - zy * xx

    const e = this.elements
    e[0] = xx
    e[1] = yx
    e[2] = zx
    e[3] = 0
    e[4] = xy
    e[5] = yy
    e[6] = zy
    e[7] = 0
    e[8] = xz
    e[9] = yz
    e[10] = zz
    e[11] = 0
    e[12] = -(xx * eye.x + xy * eye.y + xz * eye.z)
    e[13] = -(yx * eye.x + yy * eye.y + yz * eye.z)
    e[14] = -(zx * eye.x + zy * eye.y + zz * eye.z)
    e[15] = 1
    return this
  }

  /**
   * Overwrites the matrix with a transform built from a position, a rotation
   * and a scale. The scale applies first, then the rotation, then the
   * translation.
   *
   * @param position - Where the transformed origin ends up.
   * @param rotation - A unit quaternion.
   * @param scale - The scale along each axis.
   * @example
   * ```ts
   * const model = new Mat4().setCompose(
   *   { x: 2, y: 0, z: 0 },
   *   new Quat().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2),
   *   { x: 1, y: 1, z: 1 }
   * )
   * ```
   */
  setCompose(position: Vec3Like, rotation: QuatLike, scale: Vec3Like): this {
    const { x, y, z, w } = rotation
    const x2 = x + x
    const y2 = y + y
    const z2 = z + z
    const xx = x * x2
    const xy = x * y2
    const xz = x * z2
    const yy = y * y2
    const yz = y * z2
    const zz = z * z2
    const wx = w * x2
    const wy = w * y2
    const wz = w * z2

    const e = this.elements
    e[0] = (1 - (yy + zz)) * scale.x
    e[1] = (xy + wz) * scale.x
    e[2] = (xz - wy) * scale.x
    e[3] = 0
    e[4] = (xy - wz) * scale.y
    e[5] = (1 - (xx + zz)) * scale.y
    e[6] = (yz + wx) * scale.y
    e[7] = 0
    e[8] = (xz + wy) * scale.z
    e[9] = (yz - wx) * scale.z
    e[10] = (1 - (xx + yy)) * scale.z
    e[11] = 0
    e[12] = position.x
    e[13] = position.y
    e[14] = position.z
    e[15] = 1
    return this
  }

  /**
   * Checks whether another matrix has the same values, within a tolerance.
   *
   * @param m - The matrix to compare with.
   * @param epsilon - The largest allowed difference per element.
   */
  equals(m: Mat4, epsilon = 1e-6): boolean {
    for (let i = 0; i < 16; i++) {
      if (Math.abs((this.elements[i] as number) - (m.elements[i] as number)) > epsilon) return false
    }
    return true
  }
}
