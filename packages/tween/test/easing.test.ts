import { describe, expect, test } from 'bun:test'
import { cubicBezier, easings, steps } from '../src/index.ts'

describe('easings', () => {
  test('every curve starts at 0 and ends at 1', () => {
    for (const [name, ease] of Object.entries(easings)) {
      expect(ease(0), `${name}(0)`).toBeCloseTo(0, 9)
      expect(ease(1), `${name}(1)`).toBeCloseTo(1, 9)
    }
  })

  test('every InOut curve passes through the middle', () => {
    for (const [name, ease] of Object.entries(easings)) {
      if (name.endsWith('InOut')) expect(ease(0.5), `${name}(0.5)`).toBeCloseTo(0.5, 9)
    }
  })

  test('smooth curves never go backwards', () => {
    const families = ['linear', 'quad', 'cubic', 'quart', 'quint', 'sine', 'expo', 'circ']
    for (const [name, ease] of Object.entries(easings)) {
      if (!families.some((family) => name.startsWith(family))) continue
      let previous = ease(0)
      for (let i = 1; i <= 100; i++) {
        const value = ease(i / 100)
        expect(value, `${name} at ${i / 100}`).toBeGreaterThanOrEqual(previous - 1e-12)
        previous = value
      }
    }
  })

  test('has known values', () => {
    expect(easings.quadIn(0.5)).toBeCloseTo(0.25, 9)
    expect(easings.quadOut(0.5)).toBeCloseTo(0.75, 9)
    expect(easings.cubicInOut(0.25)).toBeCloseTo(0.0625, 9)
    expect(easings.cubicOut(0.5)).toBeCloseTo(0.875, 9)
    expect(easings.bounceOut(0.5)).toBeCloseTo(0.765625, 6)
  })

  test('back and elastic curves overshoot', () => {
    expect(easings.backIn(0.2)).toBeLessThan(0)
    expect(easings.backOut(0.8)).toBeGreaterThan(1)
    expect(easings.elasticOut(0.2)).toBeGreaterThan(1)
  })
})

describe('cubicBezier', () => {
  test('the diagonal is a straight line', () => {
    const line = cubicBezier(0, 0, 1, 1)
    expect(line(0.3)).toBeCloseTo(0.3, 5)
    expect(line(0.8)).toBeCloseTo(0.8, 5)
  })

  test('matches the CSS "ease" curve', () => {
    const ease = cubicBezier(0.25, 0.1, 0.25, 1)
    expect(ease(0)).toBe(0)
    expect(ease(1)).toBe(1)
    expect(ease(0.5)).toBeCloseTo(0.8024, 2)
  })

  test('rejects x values outside 0 to 1', () => {
    expect(() => cubicBezier(-0.1, 0, 0.5, 1)).toThrow(RangeError)
    expect(() => cubicBezier(0.5, 0, 1.5, 1)).toThrow(RangeError)
  })
})

describe('steps', () => {
  test('moves in equal jumps', () => {
    const quarter = steps(4)
    expect(quarter(0)).toBe(0)
    expect(quarter(0.24)).toBe(0)
    expect(quarter(0.25)).toBe(0.25)
    expect(quarter(0.99)).toBe(0.75)
    expect(quarter(1)).toBe(1)
  })

  test('needs a whole number of at least 1', () => {
    expect(() => steps(0)).toThrow(RangeError)
    expect(() => steps(2.5)).toThrow(RangeError)
  })
})
