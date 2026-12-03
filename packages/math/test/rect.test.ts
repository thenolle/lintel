import { describe, expect, test } from 'bun:test'
import { Rect } from '../src/index.ts'

describe('Rect', () => {
  test('edges and center', () => {
    const r = new Rect(10, 20, 30, 40)
    expect(r.right).toBe(40)
    expect(r.bottom).toBe(60)
    expect(r.centerX).toBe(25)
    expect(r.centerY).toBe(40)
  })

  test('contains includes the top-left edge and excludes the bottom-right', () => {
    const r = new Rect(0, 0, 10, 10)
    expect(r.contains(0, 0)).toBe(true)
    expect(r.contains(9.9, 9.9)).toBe(true)
    expect(r.contains(10, 5)).toBe(false)
    expect(r.contains(-1, 5)).toBe(false)
  })

  test('overlaps ignores rectangles that only touch', () => {
    const r = new Rect(0, 0, 10, 10)
    expect(r.overlaps(new Rect(5, 5, 10, 10))).toBe(true)
    expect(r.overlaps(new Rect(10, 0, 10, 10))).toBe(false)
    expect(r.overlaps(new Rect(20, 20, 5, 5))).toBe(false)
  })

  test('clone is independent', () => {
    const a = new Rect(1, 2, 3, 4)
    const b = a.clone().set(9, 9, 9, 9)
    expect(a.x).toBe(1)
    expect(b.x).toBe(9)
  })
})
