import type { SpriteColor, SpriteOptions, Texture } from '@lintel/render'
import type { BitmapFont } from './font.ts'
import { layoutText } from './layout.ts'
import type { LayoutOptions, TextLayout } from './layout.ts'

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
   * @param x - The x position of the sprite's top-left corner.
   * @param y - The y position of the sprite's top-left corner.
   * @param options - Frame, size, pivot and tint.
   */
  draw(texture: Texture, x: number, y: number, options?: SpriteOptions): unknown
}

/** A drop shadow behind text. */
export interface TextShadow {
  /** How far right of the text the shadow falls. */
  x: number
  /** How far below the text the shadow falls. */
  y: number
  /** The shadow's color. */
  color: SpriteColor
}

/** Options for {@link drawText}. */
export interface DrawTextOptions extends LayoutOptions {
  /** Tints the text. Defaults to the font's own colors. */
  color?: SpriteColor
  /** Which point of the text block sits at the position: 0 is the left edge, 0.5 the middle, 1 the right edge. Defaults to `0`. */
  anchorX?: number
  /** Which point of the text block sits at the position: 0 is the top edge, 0.5 the middle, 1 the bottom edge. Defaults to `0`. */
  anchorY?: number
  /** Round every character's position to a whole number, which keeps pixel fonts sharp. Defaults to `false`. */
  snap?: boolean
  /** Only draw characters before this position. Pass `Typewriter.visibleCount` for a typewriter effect. */
  visibleCount?: number
  /** Draws a copy of the text behind it. */
  shadow?: TextShadow
}

/**
 * Draws text.
 *
 * @param sink - Where sprites go, usually a `SpriteBatch`.
 * @param font - The font.
 * @param textures - One texture per font page, in the order of `font.pages`.
 * @param text - The text. It may contain new lines.
 * @param x - The x position, see `anchorX`.
 * @param y - The y position, see `anchorY`.
 * @param options - Layout, tint, anchor and effects.
 * @returns The layout, which tells you the text's size.
 * @example
 * ```ts
 * batch.begin(camera.viewProjection(matrix))
 * drawText(batch, font, [fontTexture], 'Score: 120', 8, 8, { snap: true })
 * drawText(batch, font, [fontTexture], 'PAUSED', screen.width / 2, 40, {
 *   anchorX: 0.5,
 *   scale: 2,
 *   shadow: { x: 1, y: 1, color: { r: 0, g: 0, b: 0, a: 0.5 } }
 * })
 * ```
 */
export function drawText(
  sink: SpriteSink,
  font: BitmapFont,
  textures: readonly Texture[],
  text: string,
  x: number,
  y: number,
  options: DrawTextOptions = {}
): TextLayout {
  const layout = layoutText(font, text, options)
  const originX = x - (options.anchorX ?? 0) * layout.width
  const originY = y - (options.anchorY ?? 0) * layout.height
  const visible = options.visibleCount ?? Number.POSITIVE_INFINITY
  const sprite: SpriteOptions = { pivotX: 0, pivotY: 0 }

  const paint = (offsetX: number, offsetY: number, color: SpriteColor | undefined): void => {
    for (const quad of layout.quads) {
      if (quad.index >= visible) continue
      const texture = textures[quad.glyph.page]
      if (!texture) continue

      let drawX = originX + offsetX + quad.x
      let drawY = originY + offsetY + quad.y
      if (options.snap) {
        drawX = Math.round(drawX)
        drawY = Math.round(drawY)
      }
      sprite.frame = quad.glyph.frame
      sprite.width = quad.width
      sprite.height = quad.height
      if (color) sprite.color = color
      else delete sprite.color
      sink.draw(texture, drawX, drawY, sprite)
    }
  }

  if (options.shadow) paint(options.shadow.x, options.shadow.y, options.shadow.color)
  paint(0, 0, options.color)
  return layout
}
