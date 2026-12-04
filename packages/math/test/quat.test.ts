import { describe, expect, test } from 'bun:test'
import { Mat4, Quat, Vec3 } from '../src/index.ts'

const X = { x: 1, y: 0, z: 0 }
const Y = { x: 0, y: 1, z: 0 }
const Z = { x: 0, y: 0, z: 1 }
const quarter = Math.PI / 2

describe('Quat', () => {
  test('starts as the identity', () => {
    expect(new Quat().equals({ x: 0, y: 0, z: 0, w: 1 })).toBe(true)
    expect(new Vec3(1, 2, 3).applyQuat(new Quat()).equals({ x: 1, y: 2, z: 3 })).toBe(true)
  })

  test('axis-angle rotations are counter-clockwise', () => {
    const z = new Quat().setFromAxisAngle(Z, quarter)
    expect(new Vec3(1, 0, 0).applyQuat(z).equals({ x: 0, y: 1, z: 0 }, 1e-5)).toBe(true)
    const y = new Quat().setFromAxisAngle(Y, quarter)
    expect(new Vec3(0, 0, 1).applyQuat(y).equals({ x: 1, y: 0, z: 0 }, 1e-5)).toBe(true)
  })

  test('multiply applies the right operand first', () => {
    const rx = new Quat().setFromAxisAngle(X, quarter)
    const rz = new Quat().setFromAxisAngle(Z, quarter)
    const v = new Vec3(0, 1, 0)

    const a = v.clone().applyQuat(rx.clone().multiply(rz))
    const b = v.clone().applyQuat(rx).applyQuat(new Vec3(0, 0, 0).copy(new Vec3(0, 0, 0)) && rz)
    expect(a.equals(new Vec3(0, 1, 0).applyQuat(rz).applyQuat(rx), 1e-5)).toBe(true)
    expect(b.length()).toBeCloseTo(1, 5)
    expect(rx.clone().premultiply(rz).equals(rz.clone().multiply(rx))).toBe(true)
  })

  test('Euler angles equal the product Rx × Ry × Rz', () => {
    const [x, y, z] = [0.3, 0.5, 0.9] as const
    const product = new Quat()
      .setFromAxisAngle(X, x)
      .multiply(new Quat().setFromAxisAngle(Y, y))
      .multiply(new Quat().setFromAxisAngle(Z, z))
    expect(new Quat().setFromEuler(x, y, z).equals(product, 1e-6)).toBe(true)
  })

  test('invert undoes a rotation', () => {
    const q = new Quat().setFromEuler(0.4, 1.1, -0.7)
    const product = q.clone().multiply(q.clone().invert())
    expect(product.equals({ x: 0, y: 0, z: 0, w: 1 }, 1e-6)).toBe(true)
  })

  test('normalize restores unit length and handles zero', () => {
    expect(new Quat(1, 2, 3, 4).normalize().length()).toBeCloseTo(1, 6)
    expect(new Quat(0, 0, 0, 0).normalize().equals({ x: 0, y: 0, z: 0, w: 1 })).toBe(true)
  })

  test('slerp halfway gives half the angle', () => {
    const target = new Quat().setFromAxisAngle(Z, quarter)
    const half = new Quat().slerp(target, 0.5)
    expect(half.equals(new Quat().setFromAxisAngle(Z, quarter / 2), 1e-6)).toBe(true)
    expect(new Quat().slerp(target, 0).equals(new Quat())).toBe(true)
    expect(new Quat().slerp(target, 1).equals(target, 1e-6)).toBe(true)
  })

  test('slerp takes the shortest arc', () => {
    const target = new Quat().setFromAxisAngle(Z, 0.2)
    const flipped = new Quat(-target.x, -target.y, -target.z, -target.w)
    const result = new Quat().slerp(flipped, 0.5)
    expect(result.equals(new Quat().setFromAxisAngle(Z, 0.1), 1e-6)).toBe(true)
  })

  test('setCompose matches the quaternion rotation, scale and position', () => {
    const q = new Quat().setFromEuler(0.3, 0.5, 0.9)
    const m = new Mat4().setCompose({ x: 1, y: 2, z: 3 }, q, { x: 2, y: 2, z: 2 })
    const viaMatrix = new Vec3(1, 1, 1).applyMat4(m)
    const viaQuat = new Vec3(1, 1, 1).scale(2).applyQuat(q).add({ x: 1, y: 2, z: 3 })
    expect(viaMatrix.equals(viaQuat, 1e-5)).toBe(true)
  })
})
