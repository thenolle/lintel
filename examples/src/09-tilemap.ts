/**
 * Tile maps, objects and tile collision.
 *
 * A map exported from Tiled as JSON becomes a `TileMap`. This example embeds a
 * tiny one, so it runs without files or a GPU. In a page you would fetch the
 * JSON, load each tileset's image with `Texture.load`, and draw with a
 * `SpriteBatch`.
 *
 * Run it with `bun run tilemap` from the repository root.
 */
import assert from 'node:assert/strict'
import { Rect } from '@lintel/math'
import {
  FLIP_HORIZONTAL,
  TileMap,
  createMoveResult,
  drawTileLayer,
  moveAndCollide
} from '@lintel/tilemap'
import type { SpriteSink } from '@lintel/tilemap'

// Tiles marked `solid` in Tiled block movement. Object layers hold spawn
// points, doors, NPC positions and anything else you place by hand.
const map = TileMap.fromTiled({
  width: 8,
  height: 4,
  tilewidth: 16,
  tileheight: 16,
  tilesets: [
    {
      firstgid: 1,
      name: 'terrain',
      image: 'terrain.png',
      imagewidth: 64,
      imageheight: 16,
      tilewidth: 16,
      tileheight: 16,
      columns: 4,
      tilecount: 4,
      tiles: [{ id: 0, properties: [{ name: 'solid', type: 'bool', value: true }] }]
    }
  ],
  layers: [
    {
      type: 'tilelayer',
      name: 'ground',
      width: 8,
      height: 4,
      data: [
        0, 0, 0, 0, 0, 0, 0, 0, //
        0, 0, 0, 0, 0, 0, 0, 0, //
        1, 0, 0, 0, 0, 0, 0, 1, //
        1, 1, 1, 1, 1, 1, 1, 1
      ]
    },
    {
      type: 'objectgroup',
      name: 'objects',
      objects: [{ id: 1, name: 'spawn', type: 'player', x: 48, y: 32, properties: [{ name: 'health', value: 3 }] }]
    }
  ]
})

const spawn = map.object('spawn')
assert.equal(spawn?.properties['health'], 3)
console.log(`Player spawns at (${spawn?.x}, ${spawn?.y})`)

// --- Collision: a 10×14 player falling onto the floor ------------------------

const grid = map.grid('ground', { outsideSolid: true }) // the map edge is a wall too
const result = createMoveResult()
let x = spawn?.x ?? 0
let y = (spawn?.y ?? 0) - 14
let velocityY = 0

for (let tick = 0; tick < 120; tick++) {
  velocityY += 600 / 60 // gravity
  moveAndCollide(grid, x, y, 10, 14, 0, velocityY / 60, result)
  x = result.x
  y = result.y
  if (result.hitBottom) {
    velocityY = 0
    break
  }
}
assert.equal(y, 48 - 14) // resting on top of the floor row at y = 48
console.log(`Landed at y=${y}`)

// Walking right stops at the wall on the right-hand side of the map.
moveAndCollide(grid, x, y, 10, 14, 500, 0, result)
assert.equal(result.hitRight, true)
assert.equal(result.x, 7 * 16 - 10)

// --- Drawing -----------------------------------------------------------------

// Any object with a `draw` method works as a sink. A `SpriteBatch` is the real
// one, and this stand-in just counts.
let sprites = 0
const counter: SpriteSink = { draw: () => sprites++ }
const texture = {} as never // a loaded `Texture` in a real game

// Only tiles inside the view are drawn, so large maps stay cheap.
const everything = drawTileLayer(counter, map, map.layer('ground'), [texture])
const nearTheLeft = drawTileLayer(counter, map, map.layer('ground'), [texture], new Rect(0, 0, 40, 64))
assert.ok(nearTheLeft < everything)
console.log(`Drew ${everything} tiles, or ${nearTheLeft} with a narrow view`)

// Tiled stores mirroring in the top bits of a tile id. The map handles it.
map.layer('ground').set(1, 2, 1 | FLIP_HORIZONTAL)
assert.equal(map.layer('ground').at(1, 2), 1)
