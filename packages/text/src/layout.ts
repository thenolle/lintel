import type { BitmapFont, Glyph } from './font.ts'

/** How lines sit relative to each other. */
export type TextAlign = 'left' | 'center' | 'right'

/** Options for {@link layoutText}. */
export interface LayoutOptions {
  /** Wrap lines that would be wider than this. Without it, only new lines break. */
  maxWidth?: number
  /** How lines line up. Defaults to `'left'`. Center and right use `maxWidth`, or the widest line without it. */
  align?: TextAlign
  /** Multiplies every size and distance. Defaults to `1`. */
  scale?: number
  /** Extra space between lines, in world units. Defaults to `0`. */
  lineSpacing?: number
}

/** One character, placed. */
export interface GlyphQuad {
  /** The character's glyph. */
  readonly glyph: Glyph
  /** The left edge, relative to the top-left of the text. */
  readonly x: number
  /** The top edge, relative to the top-left of the text. */
  readonly y: number
  /** The width, with the scale applied. */
  readonly width: number
  /** The height, with the scale applied. */
  readonly height: number
  /** The line the character is on, starting at 0. */
  readonly line: number
  /**
   * The position of the character in the text, counting every character
   * including spaces and new lines. It matches `Typewriter.visibleCount`.
   */
  readonly index: number
}

/** The result of {@link layoutText}. */
export interface TextLayout {
  /** The characters to draw. Spaces and other invisible characters are left out. */
  readonly quads: readonly GlyphQuad[]
  /** The width of the widest line. */
  readonly width: number
  /** The height of all lines together. */
  readonly height: number
  /** How many lines there are. At least 1. */
  readonly lineCount: number
  /** The width of each line. */
  readonly lineWidths: readonly number[]
}

interface Item {
  readonly codepoint: number
  readonly index: number
  readonly glyph: Glyph | undefined
  readonly before: number
  readonly advance: number
}

const isSpace = (item: Item): boolean => item.codepoint === 32 || item.codepoint === 9

/**
 * Works out where every character of a text goes.
 *
 * Lines break at `\n` and, when `maxWidth` is given, at spaces. A word wider
 * than `maxWidth` is split between characters. Spaces that would start a
 * wrapped line are dropped and spaces that would end one are ignored.
 * Characters the font lacks are replaced by its fallback, and skipped if it
 * has none.
 *
 * @param font - The font to measure with.
 * @param text - The text.
 * @param options - Wrapping, alignment and scale.
 * @example
 * ```ts
 * const layout = layoutText(font, 'Hello, adventurer!', { maxWidth: 120, align: 'center' })
 * panel.height = layout.height + 8
 * ```
 */
export function layoutText(font: BitmapFont, text: string, options: LayoutOptions = {}): TextLayout {
  const scale = options.scale ?? 1
  const maxWidth = options.maxWidth ?? Number.POSITIVE_INFINITY
  const lineSpacing = options.lineSpacing ?? 0
  const lineStep = font.lineHeight * scale + lineSpacing

  const paragraphs: Item[][] = [[]]
  let index = 0
  let previous: number | undefined
  for (const character of text) {
    const codepoint = character.codePointAt(0) as number
    const position = index++
    if (codepoint === 10) {
      paragraphs.push([])
      previous = undefined
      continue
    }
    if (codepoint === 13) continue

    const glyph = font.lookup(codepoint)
    const spaced = codepoint === 32 || codepoint === 9
    ;(paragraphs[paragraphs.length - 1] as Item[]).push({
      codepoint,
      index: position,
      glyph,
      before: previous === undefined ? 0 : font.kerning(previous, codepoint) * scale,
      advance: (spaced ? (font.glyph(codepoint)?.xAdvance ?? font.spaceAdvance) : (glyph?.xAdvance ?? 0)) * scale
    })
    previous = codepoint
  }

  const lines: Item[][] = []
  for (const paragraph of paragraphs) lines.push(...wrap(paragraph, maxWidth))

  const quads: GlyphQuad[] = []
  const lineWidths: number[] = []
  const placed: Array<Array<Omit<GlyphQuad, 'x'> & { x: number }>> = []

  lines.forEach((items, lineIndex) => {
    let pen = 0
    const row: Array<Omit<GlyphQuad, 'x'> & { x: number }> = []
    items.forEach((item, position) => {
      if (position > 0) pen += item.before
      const glyph = item.glyph
      if (glyph && !isSpace(item) && glyph.width > 0 && glyph.height > 0) {
        row.push({
          glyph,
          x: pen + glyph.xOffset * scale,
          y: lineIndex * lineStep + glyph.yOffset * scale,
          width: glyph.width * scale,
          height: glyph.height * scale,
          line: lineIndex,
          index: item.index
        })
      }
      pen += item.advance
    })
    lineWidths.push(pen)
    placed.push(row)
  })

  const width = Math.max(0, ...lineWidths)
  const reference = Number.isFinite(maxWidth) ? maxWidth : width
  const align = options.align ?? 'left'
  placed.forEach((row, lineIndex) => {
    const free = reference - (lineWidths[lineIndex] as number)
    const offset = align === 'center' ? free / 2 : align === 'right' ? free : 0
    for (const quad of row) quads.push({ ...quad, x: quad.x + offset })
  })

  return {
    quads,
    width,
    height: lines.length * font.lineHeight * scale + (lines.length - 1) * lineSpacing,
    lineCount: lines.length,
    lineWidths
  }
}

function wrap(items: Item[], maxWidth: number): Item[][] {
  if (!Number.isFinite(maxWidth)) return [items]

  const lines: Item[][] = []
  let line: Item[] = []
  let width = 0

  const widthOf = (item: Item): number => (line.length === 0 ? 0 : item.before) + item.advance
  const flush = (): void => {
    while (line.length > 0 && isSpace(line[line.length - 1] as Item)) line.pop()
    lines.push(line)
    line = []
    width = 0
  }

  let position = 0
  while (position < items.length) {
    const first = items[position] as Item
    if (isSpace(first)) {
      position++
      if (line.length === 0 && lines.length > 0) continue
      width += widthOf(first)
      line.push(first)
      continue
    }

    let end = position
    while (end < items.length && !isSpace(items[end] as Item)) end++
    const word = items.slice(position, end)
    position = end

    const wordWidth = word.reduce((sum, item, i) => sum + (i === 0 && line.length === 0 ? 0 : item.before) + item.advance, 0)
    if (width + wordWidth > maxWidth && line.some((item) => !isSpace(item))) flush()

    if (wordWidth > maxWidth) {
      for (const item of word) {
        if (width + widthOf(item) > maxWidth && line.length > 0) flush()
        width += widthOf(item)
        line.push(item)
      }
    } else {
      for (const item of word) {
        width += widthOf(item)
        line.push(item)
      }
    }
  }
  flush()
  return lines
}
