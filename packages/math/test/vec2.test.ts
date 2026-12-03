import { describe, expect, test } from 'bun:test'
import { Vec2 } from '../src/index.ts'

describe('Vec2', () => {
  test('arithmetic modifies in place and chains', () => {
    const v = new Vec2(1, 2).add({ x: 2, y: 2 }).sub({ x: 1, y: 0 }).scale(2)
    expect(v.x).toBe(4)
    expect(v.y).toBe(8)
  })

  test('clone is independent', () => {
    const a = new Vec2(1, 1)
    const b = a.clone().scale(3)
    expect(a.x).toBe(1)
    expect(b.x).toBe(3)
  })

  test('length, distance and normalize', () => {
    expect(new Vec2(3, 4).length()).toBe(5)
    expect(new Vec2(0, 0).distanceTo({ x: 3, y: 4 })).toBe(5)
    expect(new Vec2(3, 4).normalize().length()).toBeCloseTo(1, 6)
    expect(new Vec2().normalize().length()).toBe(0)
  })

  test('dot and cross', () => {
    expect(new Vec2(1, 0).dot({ x: 0, y: 1 })).toBe(0)
    expect(new Vec2(1, 0).cross({ x: 0, y: 1 })).toBe(1)
  })

  test('rotate and perp turn counter-clockwise', () => {
    expect(new Vec2(1, 0).rotate(Math.PI / 2).equals({ x: 0, y: 1 })).toBe(true)
    expect(new Vec2(1, 0).perp().equals({ x: 0, y: 1 })).toBe(true)
  })

  test('fromAngle and angle round trip', () => {
    expect(Vec2.fromAngle(1).angle()).toBeCloseTo(1, 6)
  })

  test('clampLength only shortens', () => {
    expect(new Vec2(6, 8).clampLength(5).length()).toBeCloseTo(5, 6)
    expect(new Vec2(3, 4).clampLength(10).length()).toBe(5)
  })

  test('lerp moves toward the target', () => {
    const v = new Vec2(0, 0).lerp({ x: 10, y: 20 }, 0.5)
    expect(v.x).toBe(5)
    expect(v.y).toBe(10)
  })
})
