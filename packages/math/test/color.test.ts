import { describe, expect, test } from 'bun:test'
import { Color } from '../src/index.ts'

describe('Color', () => {
  test('parses hex strings of every length', () => {
    expect(Color.fromHex('#ff8800').toHex()).toBe('#ff8800')
    expect(Color.fromHex('ff8800').toHex()).toBe('#ff8800')
    expect(Color.fromHex('#f80').toHex()).toBe('#ff8800')
    expect(Color.fromHex('#ff880080').a).toBeCloseTo(128 / 255, 6)
    expect(Color.fromHex('#f808').toHex(true)).toBe('#ff880088')
  })

  test('parses numbers as opaque RRGGBB', () => {
    const c = Color.fromHex(0x336699)
    expect(c.toHex()).toBe('#336699')
    expect(c.a).toBe(1)
  })

  test('rejects invalid strings', () => {
    expect(() => Color.fromHex('#12')).toThrow(TypeError)
    expect(() => Color.fromHex('nothex')).toThrow(TypeError)
  })

  test('toHex clamps out-of-range components', () => {
    expect(new Color(2, -1, 0.5).toHex()).toBe('#ff0080')
  })

  test('lerp blends every component', () => {
    const c = new Color(0, 0, 0, 0).lerp(new Color(1, 0.5, 1, 1), 0.5)
    expect(c.equals(new Color(0.5, 0.25, 0.5, 0.5))).toBe(true)
  })

  test('linear and sRGB conversions round trip and leave alpha alone', () => {
    const c = new Color(0.2, 0.5, 0.9, 0.3)
    expect(c.toLinear().toSrgb().equals(c, 1e-6)).toBe(true)
    expect(c.toLinear().a).toBe(0.3)
    expect(new Color(0.5, 0.5, 0.5).toLinear().r).toBeCloseTo(0.2140, 3)
    expect(new Color(0, 0, 0).toLinear().r).toBe(0)
    expect(new Color(1, 1, 1).toLinear().r).toBeCloseTo(1, 6)
  })

  test('writes components into arrays at an offset', () => {
    const target = new Float32Array(8)
    new Color(0.25, 0.5, 0.75, 1).writeTo(target, 4)
    expect(Array.from(target)).toEqual([0, 0, 0, 0, 0.25, 0.5, 0.75, 1])
    expect(Array.from(new Color(1, 0, 0, 1).toFloat32Array())).toEqual([1, 0, 0, 1])
  })
})
