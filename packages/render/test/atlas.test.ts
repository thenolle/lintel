import { describe, expect, test } from 'bun:test'
import { Atlas } from '../src/index.ts'

describe('Atlas', () => {
  test('computes texture coordinates', () => {
    const atlas = new Atlas(100, 50, { tree: { x: 10, y: 5, width: 20, height: 40 } })
    const frame = atlas.get('tree')
    expect(frame.u0).toBeCloseTo(0.1, 9)
    expect(frame.v0).toBeCloseTo(0.1, 9)
    expect(frame.u1).toBeCloseTo(0.3, 9)
    expect(frame.v1).toBeCloseTo(0.9, 9)
    expect(frame.pivotX).toBe(0.5)
    expect(frame.pivotY).toBe(0.5)
  })

  test('inset shrinks the coordinates by whole pixels', () => {
    const atlas = new Atlas(100, 100, { a: { x: 0, y: 0, width: 10, height: 10 } }, { inset: 0.5 })
    expect(atlas.get('a').u0).toBeCloseTo(0.005, 9)
    expect(atlas.get('a').u1).toBeCloseTo(0.095, 9)
  })

  test('looks frames up by name and index', () => {
    const atlas = new Atlas(64, 64, {
      a: { x: 0, y: 0, width: 8, height: 8 },
      b: { x: 8, y: 0, width: 8, height: 8 }
    })
    expect(atlas.size).toBe(2)
    expect(atlas.get(1)).toBe(atlas.get('b'))
    expect(atlas.get('b').index).toBe(1)
    expect(atlas.has('a')).toBe(true)
    expect(atlas.has(2)).toBe(false)
    expect(() => atlas.get('missing')).toThrow('Unknown atlas frame')
    expect(() => atlas.get(9)).toThrow('Unknown atlas frame')
  })

  test('rejects frames that are empty or outside the texture', () => {
    expect(() => new Atlas(10, 10, { a: { x: 0, y: 0, width: 0, height: 5 } })).toThrow(RangeError)
    expect(() => new Atlas(10, 10, { a: { x: 8, y: 0, width: 5, height: 5 } })).toThrow('outside')
    expect(() => new Atlas(0, 10, {})).toThrow(RangeError)
  })
})

describe('Atlas.fromGrid', () => {
  test('numbers cells row by row', () => {
    const atlas = Atlas.fromGrid(128, 64, 32, 32, { prefix: 'hero-' })
    expect(atlas.size).toBe(8)
    const frame = atlas.get('hero-5')
    expect(frame.x).toBe(32)
    expect(frame.y).toBe(32)
    expect(atlas.get(5)).toBe(frame)
  })

  test('supports margin and spacing', () => {
    const atlas = Atlas.fromGrid(74, 38, 16, 16, { margin: 2, spacing: 2 })
    expect(atlas.size).toBe(8)
    expect(atlas.get(0).x).toBe(2)
    expect(atlas.get(1).x).toBe(20)
    expect(atlas.get(4).y).toBe(20)
  })

  test('rejects cells that do not fit', () => {
    expect(() => Atlas.fromGrid(16, 16, 32, 32)).toThrow('do not fit')
    expect(() => Atlas.fromGrid(16, 16, 0, 8)).toThrow(RangeError)
  })
})

describe('Atlas.fromJSON', () => {
  test('reads the hash format with pivots', () => {
    const atlas = Atlas.fromJSON({
      frames: {
        'tree.png': { frame: { x: 0, y: 0, w: 16, h: 32 }, pivot: { x: 0.5, y: 1 } },
        'rock.png': { frame: { x: 16, y: 0, w: 16, h: 16 } }
      },
      meta: { size: { w: 64, h: 64 } }
    })
    expect(atlas.size).toBe(2)
    expect(atlas.get('tree.png').pivotY).toBe(1)
    expect(atlas.get('rock.png').pivotY).toBe(0.5)
    expect(atlas.get('rock.png').u0).toBe(0.25)
  })

  test('reads the array format, naming frames by filename', () => {
    const atlas = Atlas.fromJSON({
      frames: [
        { filename: 'idle 0', frame: { x: 0, y: 0, w: 8, h: 8 } },
        { frame: { x: 8, y: 0, w: 8, h: 8 } }
      ],
      meta: { size: { w: 16, h: 8 } }
    })
    expect(atlas.has('idle 0')).toBe(true)
    expect(atlas.has('1')).toBe(true)
  })

  test('rejects documents in other shapes', () => {
    expect(() => Atlas.fromJSON(null)).toThrow(TypeError)
    expect(() => Atlas.fromJSON({ frames: {} })).toThrow('Unrecognized atlas JSON')
    expect(() =>
      Atlas.fromJSON({ frames: { a: { frame: { x: 0 } } }, meta: { size: { w: 8, h: 8 } } })
    ).toThrow('Unrecognized atlas JSON')
  })
})
