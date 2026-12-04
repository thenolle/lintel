import { describe, expect, test } from 'bun:test'
import { Atlas, SPRITE_FLOATS, SPRITE_STRIDE, SpriteBuffer, packColor } from '../src/index.ts'

function sprite(buffer: SpriteBuffer, index: number): number[] {
  return Array.from(buffer.data.subarray(index * SPRITE_FLOATS, (index + 1) * SPRITE_FLOATS))
}

describe('packColor', () => {
  test('packs opaque colors as bytes in r, g, b, a order', () => {
    const packed = packColor(1, 0.5, 0, 1)
    expect(packed & 255).toBe(255)
    expect((packed >>> 8) & 255).toBe(128)
    expect((packed >>> 16) & 255).toBe(0)
    expect(packed >>> 24).toBe(255)
  })

  test('premultiplies by alpha', () => {
    const packed = packColor(1, 1, 1, 0.5)
    expect(packed & 255).toBe(128)
    expect(packed >>> 24).toBe(128)
  })

  test('clamps out-of-range components', () => {
    expect(packColor(5, -1, 0, 1) & 0xffffff).toBe(0x0000ff)
    expect(packColor(1, 1, 1, 9) >>> 24).toBe(255)
  })

  test('white is all ones', () => {
    expect(packColor(1, 1, 1, 1)).toBe(0xffffffff)
  })
})

describe('SpriteBuffer', () => {
  test('a sprite occupies 48 bytes', () => {
    expect(SPRITE_FLOATS).toBe(12)
    expect(SPRITE_STRIDE).toBe(48)
  })

  test('stores position, default size and the whole texture', () => {
    const buffer = new SpriteBuffer(4)
    buffer.add(32, 16, 10, 20)
    expect(sprite(buffer, 0).slice(0, 11)).toEqual([10, 20, 32, 16, 0, 0.5, 0.5, 0, 0, 1, 1])
    expect(buffer.u32[11]).toBe(0xffffffff)
    expect(buffer.count).toBe(1)
  })

  test('takes size, pivot and coordinates from an atlas frame', () => {
    const atlas = new Atlas(64, 64, { tree: { x: 16, y: 0, width: 16, height: 32, pivotX: 0.5, pivotY: 1 } })
    const buffer = new SpriteBuffer()
    buffer.add(64, 64, 0, 0, { frame: atlas.get('tree') })
    const [, , width, height, , pivotX, pivotY, u0, v0, u1, v1] = sprite(buffer, 0)
    expect([width, height, pivotX, pivotY]).toEqual([16, 32, 0.5, 1])
    expect([u0, v0, u1, v1]).toEqual([0.25, 0, 0.5, 0.5])
  })

  test('explicit options override the frame', () => {
    const atlas = new Atlas(64, 64, { a: { x: 0, y: 0, width: 16, height: 16, pivotX: 1, pivotY: 1 } })
    const buffer = new SpriteBuffer()
    buffer.add(64, 64, 0, 0, { frame: atlas.get('a'), width: 40, height: 10, pivotX: 0, pivotY: 0, rotation: 1.5 })
    const values = sprite(buffer, 0)
    expect(values.slice(2, 7)).toEqual([40, 10, 1.5, 0, 0])
  })

  test('scale multiplies the size', () => {
    const buffer = new SpriteBuffer()
    buffer.add(16, 8, 0, 0, { scaleX: 2, scaleY: 3 })
    expect(sprite(buffer, 0).slice(2, 4)).toEqual([32, 24])
    buffer.add(16, 8, 0, 0, { width: 10, scaleX: -1 })
    expect(sprite(buffer, 1)[2]).toBe(-10)
  })

  test('flipping swaps the texture coordinates', () => {
    const buffer = new SpriteBuffer()
    buffer.add(16, 16, 0, 0, { flipX: true })
    buffer.add(16, 16, 0, 0, { flipY: true })
    buffer.add(16, 16, 0, 0, { flipX: true, flipY: true })
    expect(sprite(buffer, 0).slice(7, 11)).toEqual([1, 0, 0, 1])
    expect(sprite(buffer, 1).slice(7, 11)).toEqual([0, 1, 1, 0])
    expect(sprite(buffer, 2).slice(7, 11)).toEqual([1, 1, 0, 0])
  })

  test('a tint is packed with premultiplied alpha', () => {
    const buffer = new SpriteBuffer()
    buffer.add(8, 8, 0, 0, { color: { r: 1, g: 0, b: 0, a: 0.5 } })
    expect(buffer.u32[11]).toBe(packColor(1, 0, 0, 0.5))
  })

  test('grows when full and keeps earlier sprites', () => {
    const buffer = new SpriteBuffer(2)
    expect(buffer.capacity).toBe(2)
    for (let i = 0; i < 5; i++) buffer.add(8, 8, i, i * 2, { color: { r: 1, g: 1, b: 1, a: 1 } })
    expect(buffer.count).toBe(5)
    expect(buffer.capacity).toBe(8)
    expect(sprite(buffer, 0).slice(0, 2)).toEqual([0, 0])
    expect(sprite(buffer, 4).slice(0, 2)).toEqual([4, 8])
    expect(buffer.u32[4 * SPRITE_FLOATS + 11]).toBe(0xffffffff)
  })

  test('clear keeps the memory', () => {
    const buffer = new SpriteBuffer(4)
    buffer.add(8, 8, 0, 0)
    buffer.clear()
    expect(buffer.count).toBe(0)
    expect(buffer.capacity).toBe(4)
  })
})
