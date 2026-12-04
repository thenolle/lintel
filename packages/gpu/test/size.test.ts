import { describe, expect, test } from 'bun:test'
import { computeBackbufferSize } from '../src/index.ts'

describe('computeBackbufferSize', () => {
  test('multiplies the CSS size by the pixel ratio', () => {
    expect(computeBackbufferSize(400, 300, 2, 2, 8192)).toEqual({ width: 800, height: 600 })
  })

  test('caps the pixel ratio', () => {
    expect(computeBackbufferSize(400, 300, 3, 2, 8192)).toEqual({ width: 800, height: 600 })
  })

  test('rounds fractional sizes', () => {
    expect(computeBackbufferSize(333.4, 100.6, 1.5, 2, 8192)).toEqual({ width: 500, height: 151 })
  })

  test('never returns less than one pixel', () => {
    expect(computeBackbufferSize(0, 0.1, 1, 2, 8192)).toEqual({ width: 1, height: 1 })
  })

  test('never exceeds the device limit', () => {
    expect(computeBackbufferSize(10000, 200, 1, 2, 4096)).toEqual({ width: 4096, height: 200 })
  })

  test('treats an invalid pixel ratio as 1', () => {
    expect(computeBackbufferSize(100, 50, 0, 2, 8192)).toEqual({ width: 100, height: 50 })
    expect(computeBackbufferSize(100, 50, Number.NaN, 2, 8192)).toEqual({ width: 100, height: 50 })
  })
})
