import { describe, expect, test } from 'bun:test'
import { TileMap, createMoveResult, moveAndCollide } from '../src/index.ts'
import type { TileGrid } from '../src/index.ts'

function gridFrom(rows: string[], size = 16): TileGrid {
  return {
    tileWidth: size,
    tileHeight: size,
    isSolid: (tx, ty) => rows[ty]?.[tx] === '#'
  }
}

// a wall on the left, a floor along the bottom, and air in between
const room = gridFrom(['#....', '#....', '#####'])

describe('moveAndCollide', () => {
  test('free movement is unchanged', () => {
    const result = moveAndCollide(room, 30, 10, 10, 10, 5, 3)
    expect(result.x).toBe(35)
    expect(result.y).toBe(13)
    expect([result.hitLeft, result.hitRight, result.hitTop, result.hitBottom]).toEqual([false, false, false, false])
  })

  test('landing on a floor stops at its surface', () => {
    const result = moveAndCollide(room, 20, 20, 10, 10, 0, 10)
    expect(result.y).toBe(22)
    expect(result.hitBottom).toBe(true)
  })

  test('walking into a wall stops against it', () => {
    const result = moveAndCollide(room, 20, 20, 10, 10, -10, 0)
    expect(result.x).toBe(16)
    expect(result.hitLeft).toBe(true)
  })

  test('walking into a wall on the right stops against it', () => {
    const grid = gridFrom(['....#', '....#', '#####'])
    const result = moveAndCollide(grid, 40, 10, 10, 10, 30, 0)
    expect(result.x).toBe(54)
    expect(result.hitRight).toBe(true)
  })

  test('hitting a ceiling stops under it', () => {
    const grid = gridFrom(['#####', '.....', '.....'])
    const result = moveAndCollide(grid, 20, 20, 10, 10, 0, -10)
    expect(result.y).toBe(16)
    expect(result.hitTop).toBe(true)
  })

  test('fast movement does not tunnel through thin walls', () => {
    const result = moveAndCollide(room, 20, 20, 10, 10, 0, 1000)
    expect(result.y).toBe(22)
    expect(result.hitBottom).toBe(true)
    const wall = moveAndCollide(room, 60, 20, 10, 10, -1000, 0)
    expect(wall.x).toBe(16)
  })

  test('slides along a surface while moving diagonally', () => {
    const result = moveAndCollide(room, 20, 20, 10, 10, 8, 10)
    expect(result.x).toBe(28)
    expect(result.y).toBe(22)
    expect(result.hitBottom).toBe(true)
    expect(result.hitRight).toBe(false)
  })

  test('resting on a floor does not block sideways movement', () => {
    const result = moveAndCollide(room, 20, 22, 10, 10, 20, 0)
    expect(result.x).toBe(40)
    expect(result.hitRight).toBe(false)
    expect(result.hitBottom).toBe(false)
  })

  test('gravity on a resting box keeps reporting the ground', () => {
    const result = moveAndCollide(room, 20, 22, 10, 10, 0, 0.5)
    expect(result.y).toBe(22)
    expect(result.hitBottom).toBe(true)
  })

  test('a box wider than a tile collides on every column it covers', () => {
    const grid = gridFrom(['.....', '.....', '..#..'])
    const result = moveAndCollide(grid, 20, 10, 40, 10, 0, 20)
    expect(result.y).toBe(22)
    expect(result.hitBottom).toBe(true)
  })

  test('reuses the result object', () => {
    const out = createMoveResult()
    const result = moveAndCollide(room, 20, 20, 10, 10, 0, 10, out)
    expect(result).toBe(out)
    moveAndCollide(room, 30, 10, 10, 10, 1, 1, out)
    expect(out.hitBottom).toBe(false)
  })

  test('the edge of a map can be solid', () => {
    const map = new TileMap({ width: 3, height: 2, tileWidth: 16, tileHeight: 16 })
    const sealed: TileGrid = {
      tileWidth: 16,
      tileHeight: 16,
      isSolid: (tx, ty) => tx < 0 || ty < 0 || tx >= map.width || ty >= map.height
    }
    const result = moveAndCollide(sealed, 30, 10, 10, 10, 100, 0)
    expect(result.x).toBe(38)
    expect(result.hitRight).toBe(true)
  })
})
