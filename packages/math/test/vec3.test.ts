import { describe, expect, test } from 'bun:test'
import { Mat4, Vec3 } from '../src/index.ts'

describe('Vec3', () => {
  test('arithmetic modifies in place and chains', () => {
    const v = new Vec3(1, 2, 3).add({ x: 1, y: 1, z: 1 }).sub({ x: 0, y: 1, z: 0 }).scale(2)
    expect(v.equals({ x: 4, y: 4, z: 8 })).toBe(true)
  })

  test('cross follows the right-hand rule', () => {
    const v = new Vec3(1, 0, 0).cross({ x: 0, y: 1, z: 0 })
    expect(v.equals({ x: 0, y: 0, z: 1 })).toBe(true)
  })

  test('dot, length and distance', () => {
    expect(new Vec3(1, 2, 3).dot({ x: 4, y: 5, z: 6 })).toBe(32)
    expect(new Vec3(2, 3, 6).length()).toBe(7)
    expect(new Vec3(0, 0, 0).distanceTo({ x: 2, y: 3, z: 6 })).toBe(7)
  })

  test('normalize leaves a zero vector alone', () => {
    expect(new Vec3(0, 3, 4).normalize().length()).toBeCloseTo(1, 6)
    expect(new Vec3().normalize().length()).toBe(0)
  })

  test('lerp moves toward the target', () => {
    const v = new Vec3(0, 0, 0).lerp({ x: 2, y: 4, z: 6 }, 0.5)
    expect(v.equals({ x: 1, y: 2, z: 3 })).toBe(true)
  })

  test('applyMat4 transforms points but applyMat4Direction ignores translation', () => {
    const m = new Mat4().translate(1, 2, 3)
    expect(new Vec3(1, 1, 1).applyMat4(m).equals({ x: 2, y: 3, z: 4 })).toBe(true)
    expect(new Vec3(1, 1, 1).applyMat4Direction(m).equals({ x: 1, y: 1, z: 1 })).toBe(true)
  })
})
