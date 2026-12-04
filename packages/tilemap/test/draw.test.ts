import { describe, expect, test } from 'bun:test'
import { Rect } from '@lintel/math'
import type { SpriteOptions, Texture } from '@lintel/render'
import {
  FLIP_DIAGONAL,
  FLIP_HORIZONTAL,
  FLIP_VERTICAL,
  TileLayer,
  TileMap,
  drawTileLayer
} from '../src/index.ts'
import type { SpriteSink } from '../src/index.ts'

interface Call {
  texture: Texture
  x: number
  y: number
  options: SpriteOptions
}

function recorder(): { sink: SpriteSink; calls: Call[] } {
  const calls: Call[] = []
  return {
    calls,
    sink: {
      draw(texture, x, y, options) {
        calls.push({ texture, x, y, options: { ...options } })
      }
    }
  }
}

function makeMap(data: number[], width = 2, height = 2): { map: TileMap; layer: TileLayer; texture: Texture } {
  const map = TileMap.fromTiled({
    width,
    height,
    tilewidth: 16,
    tileheight: 16,
    tilesets: [
      { firstgid: 1, name: 'a', image: 'a.png', imagewidth: 32, imageheight: 16, tilewidth: 16, tileheight: 16, columns: 2, tilecount: 2 }
    ],
    layers: [{ type: 'tilelayer', name: 'l', width, height, data }]
  })
  return { map, layer: map.layer('l'), texture: { name: 'tex' } as unknown as Texture }
}

describe('drawTileLayer', () => {
  test('draws non-empty tiles at their centers', () => {
    const { map, layer, texture } = makeMap([1, 0, 0, 2])
    const { sink, calls } = recorder()
    const drawn = drawTileLayer(sink, map, layer, [texture])

    expect(drawn).toBe(2)
    expect(calls.map((c) => [c.x, c.y])).toEqual([
      [8, 8],
      [24, 24]
    ])
    expect(calls[0]?.texture).toBe(texture)
    expect(calls[0]?.options.frame?.index).toBe(0)
    expect(calls[1]?.options.frame?.index).toBe(1)
    expect(calls[0]?.options).toMatchObject({ width: 16, height: 16, pivotX: 0.5, pivotY: 0.5 })
  })

  test('maps flip flags to flips and rotation', () => {
    const cases: Array<[number, { rotation: number; flipX: boolean; flipY: boolean }]> = [
      [1, { rotation: 0, flipX: false, flipY: false }],
      [(1 | FLIP_HORIZONTAL) >>> 0, { rotation: 0, flipX: true, flipY: false }],
      [(1 | FLIP_VERTICAL) >>> 0, { rotation: 0, flipX: false, flipY: true }],
      [(1 | FLIP_DIAGONAL) >>> 0, { rotation: Math.PI / 2, flipX: false, flipY: true }],
      [(1 | FLIP_DIAGONAL | FLIP_HORIZONTAL) >>> 0, { rotation: Math.PI / 2, flipX: false, flipY: false }],
      [(1 | FLIP_DIAGONAL | FLIP_VERTICAL) >>> 0, { rotation: Math.PI / 2, flipX: true, flipY: true }],
      [(1 | FLIP_DIAGONAL | FLIP_HORIZONTAL | FLIP_VERTICAL) >>> 0, { rotation: Math.PI / 2, flipX: true, flipY: false }]
    ]
    for (const [id, expected] of cases) {
      const { map, layer, texture } = makeMap([id, 0, 0, 0])
      const { sink, calls } = recorder()
      drawTileLayer(sink, map, layer, [texture])
      expect(calls[0]?.options).toMatchObject(expected)
    }
  })

  test('draws only the tiles inside the view', () => {
    const { map, layer, texture } = makeMap([1, 1, 1, 1, 1, 1, 1, 1, 1], 3, 3)
    const { sink, calls } = recorder()
    const drawn = drawTileLayer(sink, map, layer, [texture], new Rect(17, 0, 10, 10))
    expect(drawn).toBe(1)
    expect(calls[0]?.x).toBe(24)
    expect(calls[0]?.y).toBe(8)
  })

  test('draws nothing for a view outside the map', () => {
    const { map, layer, texture } = makeMap([1, 1, 1, 1])
    const { sink } = recorder()
    expect(drawTileLayer(sink, map, layer, [texture], new Rect(500, 500, 10, 10))).toBe(0)
  })

  test('skips hidden and fully transparent layers', () => {
    const { map, layer, texture } = makeMap([1, 1, 1, 1])
    const { sink, calls } = recorder()
    layer.visible = false
    expect(drawTileLayer(sink, map, layer, [texture])).toBe(0)
    layer.visible = true
    layer.opacity = 0
    expect(drawTileLayer(sink, map, layer, [texture])).toBe(0)
    expect(calls.length).toBe(0)
  })

  test('opacity becomes a tint, and full opacity removes it', () => {
    const { map, layer, texture } = makeMap([1, 0, 0, 0])
    const { sink, calls } = recorder()
    layer.opacity = 0.5
    drawTileLayer(sink, map, layer, [texture])
    expect(calls[0]?.options.color).toEqual({ r: 1, g: 1, b: 1, a: 0.5 })
    layer.opacity = 1
    drawTileLayer(sink, map, layer, [texture])
    expect(calls[1]?.options.color).toBeUndefined()
  })

  test('applies layer offsets', () => {
    const { map, layer, texture } = makeMap([1, 0, 0, 0])
    const { sink, calls } = recorder()
    layer.offsetX = 100
    layer.offsetY = -4
    drawTileLayer(sink, map, layer, [texture])
    expect([calls[0]?.x, calls[0]?.y]).toEqual([108, 4])
  })

  test('skips ids that belong to no tileset or have no texture', () => {
    const { map, layer, texture } = makeMap([1, 99, 2, 0])
    const { sink, calls } = recorder()
    expect(drawTileLayer(sink, map, layer, [texture])).toBe(2)
    expect(calls.length).toBe(2)
    const none = recorder()
    expect(drawTileLayer(none.sink, map, layer, [])).toBe(0)
  })

  test('uses the matching texture for each tileset', () => {
    const map = TileMap.fromTiled({
      width: 2,
      height: 1,
      tilewidth: 16,
      tileheight: 16,
      tilesets: [
        { firstgid: 1, name: 'a', image: 'a.png', imagewidth: 16, imageheight: 16, tilewidth: 16, tileheight: 16, columns: 1, tilecount: 1 },
        { firstgid: 2, name: 'b', image: 'b.png', imagewidth: 16, imageheight: 16, tilewidth: 16, tileheight: 16, columns: 1, tilecount: 1 }
      ],
      layers: [{ type: 'tilelayer', name: 'l', width: 2, height: 1, data: [1, 2] }]
    })
    const a = { name: 'a' } as unknown as Texture
    const b = { name: 'b' } as unknown as Texture
    const { sink, calls } = recorder()
    drawTileLayer(sink, map, map.layer('l'), [a, b])
    expect(calls.map((c) => c.texture)).toEqual([a, b])
  })
})
