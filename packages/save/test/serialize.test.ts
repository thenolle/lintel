import { describe, expect, test } from 'bun:test'
import { checksum, deserialize, serialize } from '../src/index.ts'

function roundTrip<T>(value: T): T {
  return deserialize(serialize(value)) as T
}

describe('serialize', () => {
  test('keeps plain JSON values', () => {
    const value = { a: 1, b: 'text', c: [true, null, { d: 2.5 }] }
    expect(roundTrip(value)).toEqual(value)
  })

  test('keeps Map, Set and Date', () => {
    const value = {
      map: new Map<unknown, unknown>([
        ['sword', 1],
        [{ id: 2 }, new Set([1, 2, 3])]
      ]),
      date: new Date('2026-12-04T10:00:00.000Z')
    }
    const result = roundTrip(value)
    expect(result.map).toBeInstanceOf(Map)
    expect(result.map.get('sword')).toBe(1)
    expect([...result.map.values()][1]).toEqual(new Set([1, 2, 3]))
    expect(result.date).toBeInstanceOf(Date)
    expect(result.date.getTime()).toBe(value.date.getTime())
  })

  test('keeps invalid dates', () => {
    const result = roundTrip(new Date(Number.NaN))
    expect(Number.isNaN(result.getTime())).toBe(true)
  })

  test('keeps numbers that JSON cannot hold', () => {
    const result = roundTrip([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0, 0])
    expect(Number.isNaN(result[0])).toBe(true)
    expect(result[1]).toBe(Infinity)
    expect(result[2]).toBe(-Infinity)
    expect(Object.is(result[3], -0)).toBe(true)
    expect(Object.is(result[4], 0)).toBe(true)
  })

  test('keeps bigint and undefined', () => {
    const result = roundTrip({ big: 123456789012345678901234567890n, nothing: undefined, list: [undefined, 1] })
    expect(result.big).toBe(123456789012345678901234567890n)
    expect('nothing' in result).toBe(true)
    expect(result.nothing).toBeUndefined()
    expect(result.list).toEqual([undefined, 1])
  })

  test('keeps typed arrays and array buffers', () => {
    const floats = new Float32Array([1.5, -2.25, 3])
    const bytes = new Uint8Array([0, 255, 7])
    const view = new Int16Array(new Int16Array([1, 2, 3, 4]).buffer, 2, 2)
    const result = roundTrip({ floats, bytes, view, buffer: new Uint8Array([9, 8]).buffer })

    expect(result.floats).toBeInstanceOf(Float32Array)
    expect(Array.from(result.floats)).toEqual([1.5, -2.25, 3])
    expect(Array.from(result.bytes)).toEqual([0, 255, 7])
    expect(result.view).toBeInstanceOf(Int16Array)
    expect(Array.from(result.view)).toEqual([2, 3])
    expect(Array.from(new Uint8Array(result.buffer))).toEqual([9, 8])
  })

  test('keeps large typed arrays', () => {
    const big = new Uint8Array(100_000).map((_, i) => i % 251)
    expect(Array.from(roundTrip(big).subarray(99_990))).toEqual(Array.from(big.subarray(99_990)))
  })

  test('keeps objects that happen to use the $type key', () => {
    const value = { $type: 'Map', v: [1, 2], nested: { $type: 'Date' } }
    expect(roundTrip(value)).toEqual(value)
  })

  test('saves class instances as plain objects', () => {
    class Point {
      constructor(
        public x: number,
        public y: number
      ) {}
    }
    const result = roundTrip(new Point(1, 2))
    expect(result).toEqual({ x: 1, y: 2 })
    expect(result).not.toBeInstanceOf(Point)
  })

  test('shared references are fine, cycles are not', () => {
    const shared = { n: 1 }
    expect(roundTrip({ a: shared, b: shared })).toEqual({ a: { n: 1 }, b: { n: 1 } })

    const loop: Record<string, unknown> = {}
    loop['self'] = loop
    expect(() => serialize(loop)).toThrow('contains itself')
  })

  test('rejects functions and symbols', () => {
    expect(() => serialize({ f: () => 1 })).toThrow(TypeError)
    expect(() => serialize(Symbol('x'))).toThrow(TypeError)
  })

  test('a __proto__ key in an edited save cannot change prototypes', () => {
    const result = deserialize('{"__proto__":{"admin":true},"safe":1}') as Record<string, unknown>
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype)
    expect(({} as Record<string, unknown>)['admin']).toBeUndefined()
    expect(Object.keys(result)).toEqual(['__proto__', 'safe'])
  })

  test('unknown type tags are rejected', () => {
    expect(() => deserialize('{"$type":"Banana","v":1}')).toThrow('Unknown saved type')
  })
})

describe('checksum', () => {
  test('is stable and sensitive to changes', () => {
    expect(checksum('hello')).toBe(checksum('hello'))
    expect(checksum('hello')).not.toBe(checksum('hellp'))
    expect(checksum('')).toBe('811c9dc5')
    expect(checksum('hello')).toHaveLength(8)
  })
})
