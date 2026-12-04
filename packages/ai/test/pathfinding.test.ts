import { describe, expect, test } from 'bun:test'
import { findPath, lineOfSight, pathLength, smoothPath } from '../src/index.ts'
import type { PathGrid } from '../src/index.ts'

function gridFrom(rows: string[]): PathGrid {
  return {
    width: (rows[0] as string).length,
    height: rows.length,
    isBlocked: (x, y) => rows[y]?.[x] === '#',
    cost: (x, y) => (rows[y]?.[x] === '~' ? 5 : 1)
  }
}

const p = (x: number, y: number) => ({ x, y })

describe('findPath', () => {
  test('walks a straight line', () => {
    const path = findPath(gridFrom(['.....']), p(0, 0), p(4, 0))
    expect(path).toEqual([p(0, 0), p(1, 0), p(2, 0), p(3, 0), p(4, 0)])
  })

  test('a path to where you stand is just that cell', () => {
    expect(findPath(gridFrom(['...']), p(1, 0), p(1, 0))).toEqual([p(1, 0)])
  })

  test('uses diagonals when allowed', () => {
    const open = gridFrom(['...', '...', '...'])
    const diagonal = findPath(open, p(0, 0), p(2, 2))
    expect(diagonal?.length).toBe(3)
    expect(pathLength(diagonal ?? [])).toBeCloseTo(2 * Math.SQRT2, 9)

    const straight = findPath(open, p(0, 0), p(2, 2), { diagonal: false })
    expect(straight?.length).toBe(5)
    expect(pathLength(straight ?? [])).toBe(4)
  })

  test('goes around walls without grazing corners', () => {
    const grid = gridFrom(['.....', '.###.', '.....'])
    const path = findPath(grid, p(0, 1), p(4, 1))
    expect(path?.length).toBe(7)
    expect(pathLength(path ?? [])).toBeCloseTo(6, 9)
  })

  test('can cut corners when asked', () => {
    const grid = gridFrom(['.....', '.###.', '.....'])
    const path = findPath(grid, p(0, 1), p(4, 1), { cutCorners: true })
    expect(path?.length).toBe(5)
    expect(pathLength(path ?? [])).toBeCloseTo(2 + 2 * Math.SQRT2, 9)
  })

  test('never squeezes between two blocked cells', () => {
    const grid = gridFrom(['.#', '#.'])
    expect(findPath(grid, p(0, 0), p(1, 1))).toBeUndefined()
    expect(findPath(grid, p(0, 0), p(1, 1), { cutCorners: true })).toBeUndefined()
  })

  test('prefers cheap ground', () => {
    const grid = gridFrom(['.~.', '...'])
    const path = findPath(grid, p(0, 0), p(2, 0), { diagonal: false })
    expect(path).toEqual([p(0, 0), p(0, 1), p(1, 1), p(2, 1), p(2, 0)])
  })

  test('reports unreachable and blocked goals', () => {
    expect(findPath(gridFrom(['.#.']), p(0, 0), p(2, 0))).toBeUndefined()
    expect(findPath(gridFrom(['.#']), p(0, 0), p(1, 0))).toBeUndefined()
  })

  test('gives up after the node limit', () => {
    const rows = Array.from({ length: 50 }, () => '.'.repeat(50))
    const grid = gridFrom(rows)
    expect(findPath(grid, p(0, 0), p(49, 49), { maxNodes: 10 })).toBeUndefined()
    expect(findPath(grid, p(0, 0), p(49, 49))?.length).toBe(50)
  })

  test('rejects cells outside the grid', () => {
    const grid = gridFrom(['...'])
    expect(() => findPath(grid, p(-1, 0), p(0, 0))).toThrow(RangeError)
    expect(() => findPath(grid, p(0, 0), p(3, 0))).toThrow(RangeError)
    expect(() => findPath(grid, p(0, 0.5), p(1, 0))).toThrow(RangeError)
  })

  test('paths always start and end where asked and move one cell at a time', () => {
    const grid = gridFrom(['..........', '.####.###.', '.#........', '.#.#####..', '...#......'])
    const path = findPath(grid, p(0, 0), p(9, 4)) ?? []
    expect(path[0]).toEqual(p(0, 0))
    expect(path[path.length - 1]).toEqual(p(9, 4))
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1] as { x: number; y: number }
      const b = path[i] as { x: number; y: number }
      expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBe(1)
      expect(grid.isBlocked(b.x, b.y)).toBe(false)
    }
  })
})

describe('lineOfSight', () => {
  const grid = gridFrom(['.....', '..#..', '.....'])

  test('sees across open ground', () => {
    expect(lineOfSight(grid, p(0, 0), p(4, 0))).toBe(true)
    expect(lineOfSight(grid, p(0, 2), p(4, 2))).toBe(true)
    expect(lineOfSight(grid, p(1, 1), p(1, 1))).toBe(true)
  })

  test('is blocked by walls', () => {
    expect(lineOfSight(grid, p(0, 1), p(4, 1))).toBe(false)
    expect(lineOfSight(grid, p(0, 0), p(4, 2))).toBe(false)
  })

  test('cannot slip between two diagonal walls', () => {
    expect(lineOfSight(gridFrom(['.#', '#.']), p(0, 0), p(1, 1))).toBe(false)
  })

  test('cannot start inside a wall', () => {
    expect(lineOfSight(grid, p(2, 1), p(4, 1))).toBe(false)
  })
})

describe('smoothPath', () => {
  test('removes unneeded waypoints and never lengthens the route', () => {
    const grid = gridFrom(['.....', '.###.', '.....'])
    const path = findPath(grid, p(0, 1), p(4, 1)) ?? []
    const smooth = smoothPath(grid, path)

    expect(smooth.length).toBeLessThan(path.length)
    expect(smooth[0]).toEqual(path[0])
    expect(smooth[smooth.length - 1]).toEqual(path[path.length - 1])
    expect(pathLength(smooth)).toBeLessThanOrEqual(pathLength(path) + 1e-9)
    for (let i = 1; i < smooth.length; i++) {
      expect(lineOfSight(grid, smooth[i - 1] as { x: number; y: number }, smooth[i] as { x: number; y: number })).toBe(true)
    }
  })

  test('straightens a staircase on open ground', () => {
    const open = gridFrom(['......', '......', '......', '......'])
    const staircase = findPath(open, p(0, 0), p(5, 3), { diagonal: false }) ?? []
    expect(smoothPath(open, staircase)).toEqual([p(0, 0), p(5, 3)])
  })

  test('leaves short paths alone and returns a copy', () => {
    const open = gridFrom(['...'])
    const short = [p(0, 0), p(1, 0)]
    const copy = smoothPath(open, short)
    expect(copy).toEqual(short)
    expect(copy).not.toBe(short)
  })
})

describe('pathLength', () => {
  test('adds up the distances', () => {
    expect(pathLength([])).toBe(0)
    expect(pathLength([p(0, 0)])).toBe(0)
    expect(pathLength([p(0, 0), p(3, 4)])).toBe(5)
    expect(pathLength([p(0, 0), p(1, 0), p(1, 1)])).toBe(2)
  })
})
