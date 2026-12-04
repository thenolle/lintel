/** A cell position on a grid. */
export interface PathPoint {
  readonly x: number
  readonly y: number
}

/**
 * The grid that paths are found on. A `TileMap` layer, a procedural level or
 * any array of cells can provide this in a few lines.
 *
 * @example
 * ```ts
 * const solid = map.grid('ground')
 * const grid: PathGrid = {
 *   width: map.width,
 *   height: map.height,
 *   isBlocked: (x, y) => solid.isSolid(x, y)
 * }
 * ```
 */
export interface PathGrid {
  /** The number of columns. */
  readonly width: number
  /** The number of rows. */
  readonly height: number
  /**
   * Tells whether a cell cannot be walked on. Only called for cells inside the grid.
   *
   * @param x - The column.
   * @param y - The row.
   */
  isBlocked(x: number, y: number): boolean
  /**
   * The cost of walking onto a cell. `1` is normal ground, `3` could be mud.
   * Costs below `1` can make paths slightly suboptimal. Defaults to `1`.
   *
   * @param x - The column.
   * @param y - The row.
   */
  cost?(x: number, y: number): number
}

/** Options for {@link findPath}. */
export interface PathOptions {
  /** Allow diagonal steps. Defaults to `true`. */
  diagonal?: boolean
  /**
   * By default a diagonal step needs both cells beside it to be free, so
   * paths never graze corners. With `true`, one free cell is enough. A step
   * between two blocked cells is never allowed.
   */
  cutCorners?: boolean
  /** Give up after looking at this many cells. Defaults to the size of the grid. */
  maxNodes?: number
}

class MinHeap {
  readonly #primary: number[] = []
  readonly #secondary: number[] = []
  readonly #values: number[] = []

  get size(): number {
    return this.#values.length
  }

  push(primary: number, secondary: number, value: number): void {
    let index = this.#values.length
    this.#primary.push(primary)
    this.#secondary.push(secondary)
    this.#values.push(value)
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (!this.#less(index, parent)) break
      this.#swap(index, parent)
      index = parent
    }
  }

  pop(): number {
    const top = this.#values[0] as number
    const lastPrimary = this.#primary.pop() as number
    const lastSecondary = this.#secondary.pop() as number
    const lastValue = this.#values.pop() as number
    const size = this.#values.length
    if (size > 0) {
      this.#primary[0] = lastPrimary
      this.#secondary[0] = lastSecondary
      this.#values[0] = lastValue
      let index = 0
      for (;;) {
        const left = index * 2 + 1
        const right = left + 1
        let smallest = index
        if (left < size && this.#less(left, smallest)) smallest = left
        if (right < size && this.#less(right, smallest)) smallest = right
        if (smallest === index) break
        this.#swap(index, smallest)
        index = smallest
      }
    }
    return top
  }

  #less(a: number, b: number): boolean {
    const pa = this.#primary[a] as number
    const pb = this.#primary[b] as number
    return pa < pb || (pa === pb && (this.#secondary[a] as number) < (this.#secondary[b] as number))
  }

  #swap(a: number, b: number): void {
    ;[this.#primary[a], this.#primary[b]] = [this.#primary[b] as number, this.#primary[a] as number]
    ;[this.#secondary[a], this.#secondary[b]] = [this.#secondary[b] as number, this.#secondary[a] as number]
    ;[this.#values[a], this.#values[b]] = [this.#values[b] as number, this.#values[a] as number]
  }
}

const STRAIGHT: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
]
const DIAGONAL: ReadonlyArray<readonly [number, number]> = [
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1]
]

function check(grid: PathGrid, point: PathPoint, name: string): void {
  if (!Number.isInteger(point.x) || !Number.isInteger(point.y) || point.x < 0 || point.y < 0 || point.x >= grid.width || point.y >= grid.height) {
    throw new RangeError(`The ${name} (${point.x}, ${point.y}) is outside the ${grid.width}×${grid.height} grid`)
  }
}

/**
 * Finds the cheapest walkable route between two cells with the A* algorithm.
 *
 * Diagonal steps cost √2 times the cost of the cell they enter. The result
 * lists every cell from the start to the goal, so it can be walked one cell
 * at a time or passed through {@link smoothPath}.
 *
 * @param grid - The grid to search.
 * @param start - Where to start. It does not have to be walkable.
 * @param goal - Where to end.
 * @param options - Diagonals, corners and a search limit.
 * @returns The cells from start to goal, or `undefined` if the goal is blocked, unreachable, or the search limit was reached.
 * @throws {RangeError} If the start or goal is outside the grid.
 * @example
 * ```ts
 * const path = findPath(grid, { x: 1, y: 1 }, { x: 18, y: 9 })
 * if (path) follow(smoothPath(grid, path))
 * ```
 */
export function findPath(grid: PathGrid, start: PathPoint, goal: PathPoint, options: PathOptions = {}): PathPoint[] | undefined {
  check(grid, start, 'start')
  check(grid, goal, 'goal')
  if (grid.isBlocked(goal.x, goal.y)) return undefined

  const { width, height } = grid
  const startIndex = start.y * width + start.x
  const goalIndex = goal.y * width + goal.x
  if (startIndex === goalIndex) return [{ x: start.x, y: start.y }]

  const diagonal = options.diagonal ?? true
  const cutCorners = options.cutCorners ?? false
  const maxNodes = options.maxNodes ?? width * height
  const directions = diagonal ? [...STRAIGHT, ...DIAGONAL] : STRAIGHT

  const total = width * height
  const cost = new Float64Array(total).fill(Number.POSITIVE_INFINITY)
  const parent = new Int32Array(total).fill(-1)
  const closed = new Uint8Array(total)

  const estimate = (x: number, y: number): number => {
    const dx = Math.abs(x - goal.x)
    const dy = Math.abs(y - goal.y)
    return diagonal ? dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy) : dx + dy
  }

  const open = new MinHeap()
  cost[startIndex] = 0
  const first = estimate(start.x, start.y)
  open.push(first, first, startIndex)

  let expanded = 0
  while (open.size > 0) {
    const index = open.pop()
    if (closed[index]) continue
    closed[index] = 1

    if (index === goalIndex) {
      const path: PathPoint[] = []
      for (let at = goalIndex; at !== -1; at = parent[at] as number) {
        const x = at % width
        path.push({ x, y: (at - x) / width })
      }
      return path.reverse()
    }
    if (++expanded > maxNodes) return undefined

    const x = index % width
    const y = (index - x) / width
    for (const [dx, dy] of directions) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      if (grid.isBlocked(nx, ny)) continue

      if (dx !== 0 && dy !== 0) {
        const sideA = grid.isBlocked(x + dx, y)
        const sideB = grid.isBlocked(x, y + dy)
        if (cutCorners ? sideA && sideB : sideA || sideB) continue
      }

      const next = ny * width + nx
      if (closed[next]) continue
      const step = (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1) * (grid.cost?.(nx, ny) ?? 1)
      const through = (cost[index] as number) + step
      if (through < (cost[next] as number)) {
        cost[next] = through
        parent[next] = index
        const remaining = estimate(nx, ny)
        open.push(through + remaining, remaining, next)
      }
    }
  }
  return undefined
}

/**
 * Tells whether a straight line between two cells passes only through free
 * cells. A diagonal step between two blocked cells counts as blocked.
 *
 * Use it to remove waypoints from a path, or to ask whether an NPC can see
 * a target.
 *
 * @param grid - The grid to look across.
 * @param from - The first cell.
 * @param to - The second cell.
 */
export function lineOfSight(grid: PathGrid, from: PathPoint, to: PathPoint): boolean {
  let x = from.x
  let y = from.y
  if (grid.isBlocked(x, y)) return false

  const dx = Math.abs(to.x - x)
  const dy = Math.abs(to.y - y)
  const sx = x < to.x ? 1 : -1
  const sy = y < to.y ? 1 : -1
  let error = dx - dy

  while (x !== to.x || y !== to.y) {
    const doubled = error * 2
    let movedX = false
    let movedY = false
    if (doubled > -dy) {
      error -= dy
      x += sx
      movedX = true
    }
    if (doubled < dx) {
      error += dx
      y += sy
      movedY = true
    }
    if (movedX && movedY && (grid.isBlocked(x - sx, y) || grid.isBlocked(x, y - sy))) return false
    if (grid.isBlocked(x, y)) return false
  }
  return true
}

/**
 * Removes waypoints that are not needed, so walkers move in straight lines
 * instead of grid staircases. The smoothed path is never longer than the
 * original.
 *
 * @param grid - The grid the path was found on.
 * @param path - A path from {@link findPath}.
 * @returns A new, shorter list of waypoints with the same start and end.
 */
export function smoothPath(grid: PathGrid, path: readonly PathPoint[]): PathPoint[] {
  if (path.length <= 2) return [...path]
  const result: PathPoint[] = [path[0] as PathPoint]
  let anchor = 0
  while (anchor < path.length - 1) {
    let next = anchor + 1
    for (let candidate = path.length - 1; candidate > anchor + 1; candidate--) {
      if (lineOfSight(grid, path[anchor] as PathPoint, path[candidate] as PathPoint)) {
        next = candidate
        break
      }
    }
    result.push(path[next] as PathPoint)
    anchor = next
  }
  return result
}

/**
 * Measures how far a path is, following its points in order.
 *
 * @param path - The points to measure.
 * @returns The total distance in cells.
 */
export function pathLength(path: readonly PathPoint[]): number {
  let length = 0
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1] as PathPoint
    const b = path[i] as PathPoint
    length += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return length
}
