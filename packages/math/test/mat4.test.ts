import { describe, expect, test } from 'bun:test'
import { Mat4, Vec3 } from '../src/index.ts'

const up = { x: 0, y: 1, z: 0 }

describe('Mat4', () => {
  test('starts as the identity', () => {
    expect(new Mat4().elements[0]).toBe(1)
    expect(new Mat4().elements[12]).toBe(0)
  })

  test('translate and scale compose in local space', () => {
    const m = new Mat4().translate(10, 0, 0).scale(2, 2, 2)
    expect(new Vec3(1, 0, 0).applyMat4(m).equals({ x: 12, y: 0, z: 0 })).toBe(true)
  })

  test('multiply applies the right operand first', () => {
    const t = new Mat4().translate(5, 0, 0)
    const s = new Mat4().scale(2, 2, 2)
    const ts = t.clone().multiply(s)
    const st = s.clone().multiply(t)
    expect(new Vec3(1, 0, 0).applyMat4(ts).x).toBeCloseTo(7, 5)
    expect(new Vec3(1, 0, 0).applyMat4(st).x).toBeCloseTo(12, 5)
    expect(t.clone().premultiply(s).equals(st)).toBe(true)
  })

  test('rotations are counter-clockwise around their axis', () => {
    const quarter = Math.PI / 2
    expect(new Vec3(1, 0, 0).applyMat4(new Mat4().rotateZ(quarter)).equals({ x: 0, y: 1, z: 0 }, 1e-5)).toBe(true)
    expect(new Vec3(0, 1, 0).applyMat4(new Mat4().rotateX(quarter)).equals({ x: 0, y: 0, z: 1 }, 1e-5)).toBe(true)
    expect(new Vec3(0, 0, 1).applyMat4(new Mat4().rotateY(quarter)).equals({ x: 1, y: 0, z: 0 }, 1e-5)).toBe(true)
  })

  test('invert produces the inverse', () => {
    const m = new Mat4().translate(1, 2, 3).rotateY(0.7).scale(2, 3, 4)
    const inv = m.clone()
    expect(inv.invert()).toBe(true)
    expect(new Mat4().multiplyMatrices(m, inv).equals(new Mat4(), 1e-5)).toBe(true)
  })

  test('invert reports singular matrices and leaves them unchanged', () => {
    const m = new Mat4().scale(0, 1, 1)
    const before = m.clone()
    expect(m.invert()).toBe(false)
    expect(m.equals(before)).toBe(true)
  })

  test('transpose twice returns the original', () => {
    const m = new Mat4().translate(1, 2, 3).rotateX(0.4)
    expect(m.clone().transpose().transpose().equals(m)).toBe(true)
  })

  test('perspective maps the near plane to depth 0 and the far plane to depth 1', () => {
    const m = new Mat4().setPerspective(Math.PI / 3, 16 / 9, 0.1, 100)
    expect(new Vec3(0, 0, -0.1).applyMat4(m).z).toBeCloseTo(0, 5)
    expect(new Vec3(0, 0, -100).applyMat4(m).z).toBeCloseTo(1, 5)
  })

  test('orthographic maps the view volume to clip space', () => {
    const m = new Mat4().setOrthographic(0, 100, 0, 50, 0, 10)
    expect(new Vec3(0, 0, 0).applyMat4(m).equals({ x: -1, y: -1, z: 0 })).toBe(true)
    expect(new Vec3(100, 50, -10).applyMat4(m).equals({ x: 1, y: 1, z: 1 })).toBe(true)
  })

  test('lookAt moves the eye to the origin and the target onto -z', () => {
    const eye = { x: 1, y: 2, z: 3 }
    const target = { x: 1, y: 2, z: 0 }
    const m = new Mat4().setLookAt(eye, target, up)
    expect(Vec3.from(eye).applyMat4(m).equals({ x: 0, y: 0, z: 0 }, 1e-5)).toBe(true)
    expect(Vec3.from(target).applyMat4(m).equals({ x: 0, y: 0, z: -3 }, 1e-5)).toBe(true)
  })

  test('lookAt tolerates a view direction parallel to up', () => {
    const m = new Mat4().setLookAt({ x: 0, y: 5, z: 0 }, { x: 0, y: 0, z: 0 }, up)
    expect(Number.isFinite(m.elements[0] as number)).toBe(true)
    expect(new Vec3(0, 0, 0).applyMat4(m).z).toBeCloseTo(-5, 5)
  })
})
