import type { Rect } from '@lintel/math'
import type { SpriteOptions, Texture } from '@lintel/render'
import { FLIP_DIAGONAL, FLIP_HORIZONTAL, FLIP_VERTICAL, TILE_ID_MASK } from './tilemap.ts'
import type { TileLayer, TileMap, TilesetInfo } from './tilemap.ts'

/**
 * Anything that can draw a sprite, usually a `SpriteBatch`.
 *
 * The options object is reused between calls, so an implementation must read
 * it immediately and not keep it.
 */
export interface SpriteSink {
  /**
   * Draws one sprite.
   *
   * @param texture - The image to draw from.
   * @param x - The x position of the sprite's center.
   * @param y - The y position of the sprite's center.
   * @param options - Frame, size, rotation, flips and tint.
   */
  draw(texture: Texture, x: number, y: number, options?: SpriteOptions): unknown
}

/**
 * Draws a tile layer.
 *
 * Only tiles inside `view` are drawn, so huge maps cost no more than what is
 * on screen. Tiles are mirrored and rotated according to the flip flags that
 * Tiled stores in the ids. Layers that are not visible are skipped, and layer
 * opacity becomes a tint.
 *
 * @param sink - Where sprites go, usually a `SpriteBatch`.
 * @param map - The map the layer belongs to.
 * @param layer - The layer to draw.
 * @param textures - One texture per tileset, in the order of `map.tilesets`.
 * @param view - The visible world area, for example `camera.bounds()`. Without it the whole layer is drawn.
 * @returns How many tiles were drawn.
 * @example
 * ```ts
 * batch.begin(camera.viewProjection(matrix))
 * drawTileLayer(batch, map, map.layer('ground'), [groundTexture], camera.bounds(view))
 * ```
 */
export function drawTileLayer(
  sink: SpriteSink,
  map: TileMap,
  layer: TileLayer,
  textures: readonly Texture[],
  view?: Rect
): number {
  if (!layer.visible || layer.opacity <= 0) return 0

  const { tileWidth, tileHeight } = map
  let firstColumn = 0
  let lastColumn = layer.width - 1
  let firstRow = 0
  let lastRow = layer.height - 1
  if (view) {
    firstColumn = Math.max(0, Math.floor((view.x - layer.offsetX) / tileWidth))
    lastColumn = Math.min(layer.width - 1, Math.floor((view.right - layer.offsetX) / tileWidth))
    firstRow = Math.max(0, Math.floor((view.y - layer.offsetY) / tileHeight))
    lastRow = Math.min(layer.height - 1, Math.floor((view.bottom - layer.offsetY) / tileHeight))
  }

  const tint = layer.opacity < 1 ? { r: 1, g: 1, b: 1, a: layer.opacity } : undefined
  const options: SpriteOptions = { width: tileWidth, height: tileHeight, pivotX: 0.5, pivotY: 0.5 }
  const halfWidth = tileWidth / 2
  const halfHeight = tileHeight / 2

  let tileset: TilesetInfo | undefined
  let texture: Texture | undefined
  let drawn = 0

  for (let ty = firstRow; ty <= lastRow; ty++) {
    for (let tx = firstColumn; tx <= lastColumn; tx++) {
      const raw = layer.data[ty * layer.width + tx] as number
      if (raw === 0) continue

      const id = raw & TILE_ID_MASK
      if (id === 0) continue
      if (!tileset || id < tileset.firstGid || id >= tileset.firstGid + tileset.tileCount) {
        tileset = map.tilesetFor(id)
        texture = tileset ? textures[map.tilesets.indexOf(tileset)] : undefined
      }
      if (!tileset || !texture) continue
      const frame = tileset.atlas.frames[id - tileset.firstGid]
      if (!frame) continue

      const horizontal = (raw & FLIP_HORIZONTAL) !== 0
      const vertical = (raw & FLIP_VERTICAL) !== 0
      options.frame = frame
      if ((raw & FLIP_DIAGONAL) !== 0) {
        options.rotation = Math.PI / 2
        options.flipX = vertical
        options.flipY = !horizontal
      } else {
        options.rotation = 0
        options.flipX = horizontal
        options.flipY = vertical
      }
      if (tint) options.color = tint
      else delete options.color

      sink.draw(
        texture,
        layer.offsetX + tx * tileWidth + halfWidth,
        layer.offsetY + ty * tileHeight + halfHeight,
        options
      )
      drawn++
    }
  }
  return drawn
}
