import type { AtlasFrame } from '@lintel/render'

/** The error thrown for font files that cannot be read. */
export class FontError extends Error {
  /**
   * @param message - A readable explanation.
   */
  constructor(message: string) {
    super(message)
    this.name = 'FontError'
  }
}

/** One character as described in a BMFont file. */
export interface CharData {
  /** The Unicode code point. */
  id: number
  /** The left edge in the page image, in pixels. */
  x: number
  /** The top edge in the page image, in pixels. */
  y: number
  /** The width in the page image. */
  width: number
  /** The height in the page image. */
  height: number
  /** How far right of the pen position to draw the glyph. */
  xoffset: number
  /** How far below the top of the line to draw the glyph. */
  yoffset: number
  /** How far to move the pen after the glyph. */
  xadvance: number
  /** The index of the page image the glyph is on. */
  page: number
}

/** A pair of characters whose spacing is adjusted. */
export interface KerningData {
  /** The code point of the first character. */
  first: number
  /** The code point of the second character. */
  second: number
  /** The pixels to add between them. Usually negative. */
  amount: number
}

/** Everything needed to build a {@link BitmapFont}. */
export interface BitmapFontInit {
  /** The font's name. */
  face?: string
  /** The size the font was generated at. */
  size?: number
  /** The distance between lines, in pixels. */
  lineHeight: number
  /** The distance from the top of a line to the baseline. */
  base: number
  /** The width of the page images. */
  scaleW: number
  /** The height of the page images. */
  scaleH: number
  /** The file names of the page images. */
  pages: string[]
  /** The characters. */
  chars: CharData[]
  /** The kerning pairs. */
  kernings?: KerningData[]
  /** The code point drawn for characters the font lacks. Defaults to `63` (`?`). */
  fallback?: number
}

/** One drawable character, with its texture coordinates. */
export interface Glyph {
  /** The Unicode code point. */
  readonly id: number
  /** The left edge in the page image. */
  readonly x: number
  /** The top edge in the page image. */
  readonly y: number
  /** The width in pixels. */
  readonly width: number
  /** The height in pixels. */
  readonly height: number
  /** How far right of the pen position to draw the glyph. */
  readonly xOffset: number
  /** How far below the top of the line to draw the glyph. */
  readonly yOffset: number
  /** How far to move the pen after the glyph. */
  readonly xAdvance: number
  /** The index of the page image the glyph is on. */
  readonly page: number
  /** The glyph as a sprite frame, ready to draw. */
  readonly frame: AtlasFrame
}

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function numberOf(value: unknown, what: string): number {
  const number = typeof value === 'string' ? Number(value) : value
  if (typeof number !== 'number' || Number.isNaN(number)) throw new FontError(`The font file has an invalid ${what}`)
  return number
}

function isSpace(character: string): boolean {
  return character === ' ' || character === '\t' || character === '\r' || character === '\n'
}

function parseAttributes(line: string): Map<string, string> {
  const attributes = new Map<string, string>()
  let i = 0
  while (i < line.length) {
    while (i < line.length && isSpace(line.charAt(i))) i++
    const start = i
    while (i < line.length && line.charAt(i) !== '=' && !isSpace(line.charAt(i))) i++
    const key = line.slice(start, i)
    if (line.charAt(i) !== '=') continue
    i++

    let value: string
    if (line.charAt(i) === '"') {
      const end = line.indexOf('"', i + 1)
      const stop = end === -1 ? line.length : end
      value = line.slice(i + 1, stop)
      i = stop + 1
    } else {
      const valueStart = i
      while (i < line.length && !isSpace(line.charAt(i))) i++
      value = line.slice(valueStart, i)
    }
    if (key !== '') attributes.set(key, value)
  }
  return attributes
}

function charOf(get: (key: string) => unknown): CharData {
  return {
    id: numberOf(get('id'), 'character id'),
    x: numberOf(get('x'), 'character x'),
    y: numberOf(get('y'), 'character y'),
    width: numberOf(get('width'), 'character width'),
    height: numberOf(get('height'), 'character height'),
    xoffset: numberOf(get('xoffset') ?? 0, 'character xoffset'),
    yoffset: numberOf(get('yoffset') ?? 0, 'character yoffset'),
    xadvance: numberOf(get('xadvance'), 'character xadvance'),
    page: numberOf(get('page') ?? 0, 'character page')
  }
}

function parseText(source: string): BitmapFontInit {
  const pages: string[] = []
  const chars: CharData[] = []
  const kernings: KerningData[] = []
  let face: string | undefined
  let size: number | undefined
  let common: Map<string, string> | undefined

  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    const split = line.search(/\s/)
    const tag = split === -1 ? line : line.slice(0, split)
    if (tag === '') continue
    const attributes = parseAttributes(split === -1 ? '' : line.slice(split + 1))
    switch (tag) {
      case 'info':
        face = attributes.get('face')
        if (attributes.has('size')) size = Math.abs(numberOf(attributes.get('size'), 'size'))
        break
      case 'common':
        common = attributes
        break
      case 'page':
        pages[numberOf(attributes.get('id'), 'page id')] = attributes.get('file') ?? ''
        break
      case 'char':
        chars.push(charOf((key) => attributes.get(key)))
        break
      case 'kerning':
        kernings.push({
          first: numberOf(attributes.get('first'), 'kerning first'),
          second: numberOf(attributes.get('second'), 'kerning second'),
          amount: numberOf(attributes.get('amount'), 'kerning amount')
        })
        break
    }
  }
  if (!common) throw new FontError('The font file has no "common" line, so it is not a BMFont text file')

  return {
    ...(face !== undefined ? { face } : {}),
    ...(size !== undefined ? { size } : {}),
    lineHeight: numberOf(common.get('lineHeight'), 'lineHeight'),
    base: numberOf(common.get('base'), 'base'),
    scaleW: numberOf(common.get('scaleW'), 'scaleW'),
    scaleH: numberOf(common.get('scaleH'), 'scaleH'),
    pages,
    chars,
    kernings
  }
}

function parseJson(data: unknown): BitmapFontInit {
  if (!isRecord(data) || !isRecord(data['common']) || !Array.isArray(data['chars'])) {
    throw new FontError('The font file is not in the BMFont JSON format')
  }
  const common = data['common']
  const info = isRecord(data['info']) ? data['info'] : {}
  const face = typeof info['face'] === 'string' ? info['face'] : undefined
  const size = info['size'] === undefined ? undefined : Math.abs(numberOf(info['size'], 'size'))

  return {
    ...(face !== undefined ? { face } : {}),
    ...(size !== undefined ? { size } : {}),
    lineHeight: numberOf(common['lineHeight'], 'lineHeight'),
    base: numberOf(common['base'], 'base'),
    scaleW: numberOf(common['scaleW'], 'scaleW'),
    scaleH: numberOf(common['scaleH'], 'scaleH'),
    pages: (Array.isArray(data['pages']) ? data['pages'] : []).map((page) => String(page)),
    chars: (data['chars'] as unknown[]).map((entry) => {
      if (!isRecord(entry)) throw new FontError('A character in the font file is not an object')
      return charOf((key) => entry[key])
    }),
    kernings: (Array.isArray(data['kernings']) ? (data['kernings'] as unknown[]) : []).map((entry) => {
      if (!isRecord(entry)) throw new FontError('A kerning pair in the font file is not an object')
      return {
        first: numberOf(entry['first'], 'kerning first'),
        second: numberOf(entry['second'], 'kerning second'),
        amount: numberOf(entry['amount'], 'kerning amount')
      }
    })
  }
}

/**
 * A font made of pre-drawn characters on one or more images.
 *
 * Create one with {@link BitmapFont.parse} from a BMFont file exported by
 * tools such as BMFont, Hiero, Littera or msdf-bmfont. Pages are numbered in
 * the order of {@link BitmapFont.pages}, and the textures you pass to
 * `drawText` must follow the same order.
 *
 * @example
 * ```ts
 * const font = BitmapFont.parse(await (await fetch('/fonts/pixel.fnt')).text())
 * font.pages // ['pixel_0.png']
 * ```
 */
export class BitmapFont {
  /** The font's name, or an empty string. */
  readonly face: string
  /** The size the font was generated at, or 0 if unknown. */
  readonly size: number
  /** The distance between lines, in pixels. */
  readonly lineHeight: number
  /** The distance from the top of a line to the baseline. */
  readonly base: number
  /** The width of the page images. */
  readonly scaleW: number
  /** The height of the page images. */
  readonly scaleH: number
  /** The file names of the page images, relative to the font file. */
  readonly pages: readonly string[]

  readonly #glyphs = new Map<number, Glyph>()
  readonly #kernings = new Map<number, number>()
  readonly #fallback: number

  /**
   * @param init - The font's metrics and characters.
   * @throws {FontError} If a size is not positive.
   */
  constructor(init: BitmapFontInit) {
    if (!(init.scaleW > 0) || !(init.scaleH > 0)) throw new FontError('The font page size must be greater than 0')
    this.face = init.face ?? ''
    this.size = init.size ?? 0
    this.lineHeight = init.lineHeight
    this.base = init.base
    this.scaleW = init.scaleW
    this.scaleH = init.scaleH
    this.pages = init.pages
    this.#fallback = init.fallback ?? 63

    init.chars.forEach((char, index) => {
      this.#glyphs.set(char.id, {
        id: char.id,
        x: char.x,
        y: char.y,
        width: char.width,
        height: char.height,
        xOffset: char.xoffset,
        yOffset: char.yoffset,
        xAdvance: char.xadvance,
        page: char.page,
        frame: {
          name: String.fromCodePoint(char.id),
          index,
          x: char.x,
          y: char.y,
          width: char.width,
          height: char.height,
          u0: char.x / init.scaleW,
          v0: char.y / init.scaleH,
          u1: (char.x + char.width) / init.scaleW,
          v1: (char.y + char.height) / init.scaleH,
          pivotX: 0,
          pivotY: 0
        }
      })
    })
    for (const pair of init.kernings ?? []) this.#kernings.set(BitmapFont.#key(pair.first, pair.second), pair.amount)
  }

  static #key(first: number, second: number): number {
    return first * 0x110000 + second
  }

  /**
   * Reads a font file.
   *
   * @param source - The text of a BMFont `.fnt` file, the text of a BMFont JSON file, or an already parsed JSON object.
   * @throws {FontError} If the file is malformed.
   */
  static parse(source: string | object): BitmapFont {
    if (typeof source !== 'string') return new BitmapFont(parseJson(source))
    if (source.trimStart().startsWith('{')) {
      let data: unknown
      try {
        data = JSON.parse(source)
      } catch {
        throw new FontError('The font file looks like JSON but is not valid')
      }
      return new BitmapFont(parseJson(data))
    }
    return new BitmapFont(parseText(source))
  }

  /** How many characters the font has. */
  get glyphCount(): number {
    return this.#glyphs.size
  }

  /** How far to move the pen for a space, even if the font has no space glyph. */
  get spaceAdvance(): number {
    return this.#glyphs.get(32)?.xAdvance ?? this.lineHeight / 4
  }

  /**
   * Tells whether the font has a character.
   *
   * @param codepoint - The Unicode code point.
   */
  has(codepoint: number): boolean {
    return this.#glyphs.has(codepoint)
  }

  /**
   * Finds a character.
   *
   * @param codepoint - The Unicode code point.
   * @returns The glyph, or `undefined` if the font lacks it.
   */
  glyph(codepoint: number): Glyph | undefined {
    return this.#glyphs.get(codepoint)
  }

  /**
   * Finds a character, or the font's fallback character (`?`) if it lacks it.
   *
   * @param codepoint - The Unicode code point.
   */
  lookup(codepoint: number): Glyph | undefined {
    return this.#glyphs.get(codepoint) ?? this.#glyphs.get(this.#fallback)
  }

  /**
   * Returns the spacing adjustment between two characters.
   *
   * @param first - The code point of the first character.
   * @param second - The code point of the second character.
   * @returns The pixels to add, or 0 for most pairs.
   */
  kerning(first: number, second: number): number {
    return this.#kernings.get(BitmapFont.#key(first, second)) ?? 0
  }
}
