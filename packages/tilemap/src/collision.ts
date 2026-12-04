/**
 * A grid of tiles that can be solid or empty.
 *
 * {@link TileMap.grid} creates one from a map layer. You can also write your
 * own, for example for a procedurally generated level.
 */
export interface TileGrid {
  /** The width of one tile in world units. */
  readonly tileWidth: number
  /** The height of one tile in world units. */
  readonly tileHeight: number
  /**
   * Whether a tile blocks movement.
   *
   * @param tx - The tile column.
   * @param ty - The tile row.
   */
  isSolid(tx: number, ty: number): boolean
}

/** What {@link moveAndCollide} reports. */
export interface MoveResult {
  /** The box's left edge after moving. */
  x: number
  /** The box's top edge after moving. */
  y: number
  /** The box stopped against a solid tile on its left. */
  hitLeft: boolean
  /** The box stopped against a solid tile on its right. */
  hitRight: boolean
  /** The box stopped against a solid tile above it. */
  hitTop: boolean
  /** The box stopped against a solid tile below it. This is your "on the ground". */
  hitBottom: boolean
}

/** Creates an empty {@link MoveResult}. */
export function createMoveResult(): MoveResult {
  return { x: 0, y: 0, hitLeft: false, hitRight: false, hitTop: false, hitBottom: false }
}

const EPSILON = 1e-6

function overlapsSolid(grid: TileGrid, x: number, y: number, width: number, height: number): boolean {
  const tx0 = Math.floor(x / grid.tileWidth)
  const tx1 = Math.floor((x + width - EPSILON) / grid.tileWidth)
  const ty0 = Math.floor(y / grid.tileHeight)
  const ty1 = Math.floor((y + height - EPSILON) / grid.tileHeight)
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (grid.isSolid(tx, ty)) return true
    }
  }
  return false
}

/**
 * Moves a box through a tile grid, stopping it at solid tiles.
 *
 * The horizontal move is resolved first and then the vertical one, so a box
 * that hits a wall while falling keeps sliding down it, and one that lands on
 * a floor keeps moving sideways. Movement is split into steps of at most half
 * a tile, so fast boxes cannot pass through thin walls.
 *
 * A box that only touches a tile edge is not colliding. The box should start
 * in free space.
 *
 * @param grid - The tiles to collide with.
 * @param x - The box's left edge.
 * @param y - The box's top edge.
 * @param width - The box's width.
 * @param height - The box's height.
 * @param dx - How far to move horizontally.
 * @param dy - How far to move vertically. Positive is down.
 * @param out - The result to fill. A new one is created when omitted.
 * @example
 * ```ts
 * velocity.y += gravity * step
 * moveAndCollide(grid, player.x, player.y, 12, 16, velocity.x * step, velocity.y * step, result)
 * player.x = result.x
 * player.y = result.y
 * if (result.hitBottom) velocity.y = 0
 * ```
 */
export function moveAndCollide(
  grid: TileGrid,
  x: number,
  y: number,
  width: number,
  height: number,
  dx: number,
  dy: number,
  out: MoveResult = createMoveResult()
): MoveResult {
  out.hitLeft = false
  out.hitRight = false
  out.hitTop = false
  out.hitBottom = false

  const maxStep = Math.min(grid.tileWidth, grid.tileHeight) / 2

  let remaining = dx
  while (remaining !== 0) {
    const step = Math.abs(remaining) > maxStep ? Math.sign(remaining) * maxStep : remaining
    remaining -= step
    x += step
    if (overlapsSolid(grid, x, y, width, height)) {
      if (step > 0) {
        x = Math.floor((x + width - EPSILON) / grid.tileWidth) * grid.tileWidth - width
        out.hitRight = true
      } else {
        x = (Math.floor(x / grid.tileWidth) + 1) * grid.tileWidth
        out.hitLeft = true
      }
      break
    }
  }

  remaining = dy
  while (remaining !== 0) {
    const step = Math.abs(remaining) > maxStep ? Math.sign(remaining) * maxStep : remaining
    remaining -= step
    y += step
    if (overlapsSolid(grid, x, y, width, height)) {
      if (step > 0) {
        y = Math.floor((y + height - EPSILON) / grid.tileHeight) * grid.tileHeight - height
        out.hitBottom = true
      } else {
        y = (Math.floor(y / grid.tileHeight) + 1) * grid.tileHeight
        out.hitTop = true
      }
      break
    }
  }

  out.x = x
  out.y = y
  return out
}
