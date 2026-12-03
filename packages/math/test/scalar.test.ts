import { describe, expect, test } from 'bun:test'
import {
  approxEqual,
  clamp,
  damp,
  inverseLerp,
  lerp,
  lerpAngle,
  moveToward,
  remap,
  shortestAngle,
  smoothstep,
  wrap
} from '../src/index.ts'

describe('scalar helpers', () => {
  test('clamp restricts to the range', () => {
    expect(clamp(12, 0, 10)).toBe(10)
    expect(clamp(-1, 0, 10)).toBe(0)
    expect(clamp(5, 0, 10)).toBe(5)
  })

  test('lerp and inverseLerp are inverses', () => {
    expect(lerp(10, 20, 0.25)).toBe(12.5)
    expect(inverseLerp(10, 20, 12.5)).toBe(0.25)
    expect(inverseLerp(3, 3, 9)).toBe(0)
  })

  test('remap maps between ranges', () => {
    expect(remap(5, 0, 10, 100, 200)).toBe(150)
  })

  test('smoothstep eases between edges', () => {
    expect(smoothstep(0, 1, -1)).toBe(0)
    expect(smoothstep(0, 1, 2)).toBe(1)
    expect(smoothstep(0, 1, 0.5)).toBe(0.5)
  })

  test('damp approaches the target without overshooting', () => {
    const next = damp(0, 10, 5, 0.1)
    expect(next).toBeGreaterThan(0)
    expect(next).toBeLessThan(10)
    expect(damp(0, 10, 5, 0)).toBe(0)
  })

  test('moveToward stops at the target', () => {
    expect(moveToward(0, 10, 3)).toBe(3)
    expect(moveToward(9, 10, 3)).toBe(10)
    expect(moveToward(0, -10, 4)).toBe(-4)
  })

  test('wrap handles negative and large values', () => {
    expect(wrap(370, 0, 360)).toBe(10)
    expect(wrap(-10, 0, 360)).toBe(350)
  })

  test('angles take the shortest path', () => {
    expect(shortestAngle(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(-0.2, 6)
    expect(lerpAngle(0.1, Math.PI * 2 - 0.1, 0.5)).toBeCloseTo(0, 6)
  })

  test('approxEqual respects the tolerance', () => {
    expect(approxEqual(1, 1 + 1e-7)).toBe(true)
    expect(approxEqual(1, 1.1)).toBe(false)
    expect(approxEqual(1, 1.1, 0.2)).toBe(true)
  })
})
