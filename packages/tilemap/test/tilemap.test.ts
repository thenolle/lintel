import { describe, expect, test } from 'bun:test'
import { FLIP_HORIZONTAL, TileLayer, TileMap } from '../src/index.ts'

const tiled = {
  width: 4,
  height: 3,
  tilewidth: 16,
  tileheight: 16,
  infinite: false,
  properties: [{ name: 'music', type: 'string', value: 'forest' }],
  tilesets: [
    {
      firstgid: 1,
      name: 'ground',
      image: 'ground.png',
      imagewidth: 64,
      imageheight: 32,
      tilewidth: 16,
      tileheight: 16,
      columns: 4,
      tilecount: 8,
      tiles: [{ id: 0, properties: [{ name: 'solid', type: 'bool', value: true }] }]
    }
  ],
  layers: [
    {
      type: 'tilelayer',
      name: 'ground',
      width: 4,
      height: 3,
      data: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2],
      opacity: 0.5,
      offsetx: 4,
      visible: true
    },
    { type: 'imagelayer', name: 'ignored' },
    {
      type: 'objectgroup',
      name: 'objects',
      objects: [
        {
          id: 1,
          name: 'spawn',
          class: 'player',
          x: 20,
          y: 30,
          width: 0,
          height: 0,
          point: true,
          properties: [{ name: 'facing', type: 'string', value: 'right' }]
        },
        { id: 2, name: 'door', type: 'trigger', x: 48, y: 16, width: 16, height: 32, rotation: 90 }
      ]
    }
  ]
}

describe('TileMap.fromTiled', () => {
  const map = TileMap.fromTiled(tiled)

  test('reads the map and its layers', () => {
    expect(map.width).toBe(4)
    expect(map.worldWidth).toBe(64)
    expect(map.worldHeight).toBe(48)
    expect(map.layers.length).toBe(1)
    expect(map.properties['music']).toBe('forest')
    const ground = map.layer('ground')
    expect(ground.at(0, 2)).toBe(1)
    expect(ground.at(3, 2)).toBe(2)
    expect(ground.opacity).toBe(0.5)
    expect(ground.offsetX).toBe(4)
    expect(map.layer(0)).toBe(ground)
  })

  test('reads tilesets and builds their atlas', () => {
    const tileset = map.tilesets[0]
    expect(tileset?.firstGid).toBe(1)
    expect(tileset?.atlas.size).toBe(8)
    expect(tileset?.atlas.get(5).x).toBe(16)
    expect(map.tilesetFor(8)?.name).toBe('ground')
    expect(map.tilesetFor(9)).toBeUndefined()
    expect(map.tilesetFor(0)).toBeUndefined()
  })

  test('reads tile properties in the current and legacy formats', () => {
    expect(map.tileProperties(1)?.['solid']).toBe(true)
    expect(map.tileProperties(2)).toBeUndefined()

    const legacy = TileMap.fromTiled({
      ...tiled,
      tilesets: [{ ...tiled.tilesets[0], tiles: undefined, tileproperties: { '1': { solid: true } } }]
    })
    expect(legacy.tileProperties(2)?.['solid']).toBe(true)
  })

  test('reads objects from object layers', () => {
    expect(map.objects('objects').length).toBe(2)
    const spawn = map.object('spawn')
    expect(spawn?.type).toBe('player')
    expect(spawn?.x).toBe(20)
    expect(spawn?.properties['facing']).toBe('right')
    expect(map.object('door')?.type).toBe('trigger')
    expect(map.object('door')?.rotation).toBe(90)
    expect(map.object('missing')).toBeUndefined()
    expect(map.objects('missing')).toEqual([])
  })

  test('rejects unsupported or malformed maps', () => {
    expect(() => TileMap.fromTiled(null)).toThrow(TypeError)
    expect(() => TileMap.fromTiled({ ...tiled, infinite: true })).toThrow('infinite')
    expect(() => TileMap.fromTiled({ ...tiled, width: 'wide' })).toThrow('"width"')
    expect(() =>
      TileMap.fromTiled({ ...tiled, tilesets: [{ firstgid: 1, source: 'ground.tsx' }] })
    ).toThrow('external tilesets')
    expect(() =>
      TileMap.fromTiled({
        ...tiled,
        layers: [{ type: 'tilelayer', name: 'x', data: 'AAAA', encoding: 'base64' }]
      })
    ).toThrow('base64')
    expect(() =>
      TileMap.fromTiled({
        ...tiled,
        layers: [{ type: 'tilelayer', name: 'x', width: 2, height: 2, data: [1, 2, 3] }]
      })
    ).toThrow(RangeError)
  })

  test('an unknown layer is an error', () => {
    expect(() => map.layer('missing')).toThrow('Unknown tile layer')
    expect(() => map.layer(9)).toThrow('Unknown tile layer')
  })
})

describe('TileLayer', () => {
  test('strips flip flags from ids but keeps them in the raw value', () => {
    const layer = new TileLayer('a', 2, 2)
    layer.set(1, 0, 5 | FLIP_HORIZONTAL)
    expect(layer.at(1, 0)).toBe(5)
    expect(layer.rawAt(1, 0)).toBe((5 | FLIP_HORIZONTAL) >>> 0)
  })

  test('positions outside the layer read as empty and ignore writes', () => {
    const layer = new TileLayer('a', 2, 2)
    layer.set(5, 5, 9)
    expect(layer.at(5, 5)).toBe(0)
    expect(layer.at(-1, 0)).toBe(0)
    expect(layer.inBounds(1, 1)).toBe(true)
    expect(layer.inBounds(2, 0)).toBe(false)
  })
})

describe('TileMap.grid', () => {
  const map = TileMap.fromTiled(tiled)

  test('marks tiles with a solid property as solid', () => {
    const grid = map.grid('ground')
    expect(grid.tileWidth).toBe(16)
    expect(grid.isSolid(0, 2)).toBe(true)
    expect(grid.isSolid(3, 2)).toBe(false)
    expect(grid.isSolid(0, 0)).toBe(false)
  })

  test('treats outside positions as empty unless asked', () => {
    expect(map.grid('ground').isSolid(-1, 0)).toBe(false)
    expect(map.grid('ground', { outsideSolid: true }).isSolid(-1, 0)).toBe(true)
    expect(map.grid('ground', { outsideSolid: true }).isSolid(0, 0)).toBe(false)
  })

  test('accepts a custom solidity rule', () => {
    const grid = map.grid('ground', { isSolid: (id) => id === 2 })
    expect(grid.isSolid(3, 2)).toBe(true)
    expect(grid.isSolid(0, 2)).toBe(false)
  })
})
