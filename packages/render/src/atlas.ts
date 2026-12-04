/** A rectangle inside an atlas texture, in pixels, with optional pivot. */
export interface AtlasFrameInput {
  /** The left edge in pixels. */
  x: number
  /** The top edge in pixels. */
  y: number
  /** The width in pixels. */
  width: number
  /** The height in pixels. */
  height: number
  /** Horizontal pivot from 0 (left) to 1 (right). Defaults to `0.5`. */
  pivotX?: number
  /** Vertical pivot from 0 (top) to 1 (bottom). Defaults to `0.5`. */
  pivotY?: number
}

/** One image inside an atlas, with its texture coordinates. */
export interface AtlasFrame {
  /** The frame's name. */
  readonly name: string
  /** The frame's position in the atlas order. */
  readonly index: number
  /** The left edge in pixels. */
  readonly x: number
  /** The top edge in pixels. */
  readonly y: number
  /** The width in pixels. */
  readonly width: number
  /** The height in pixels. */
  readonly height: number
  /** The left texture coordinate, 0 to 1. */
  readonly u0: number
  /** The top texture coordinate, 0 to 1. */
  readonly v0: number
  /** The right texture coordinate, 0 to 1. */
  readonly u1: number
  /** The bottom texture coordinate, 0 to 1. */
  readonly v1: number
  /** Horizontal pivot from 0 (left) to 1 (right). */
  readonly pivotX: number
  /** Vertical pivot from 0 (top) to 1 (bottom). */
  readonly pivotY: number
}

/** Options for building an {@link Atlas}. */
export interface AtlasOptions {
  /**
   * Shrinks every frame's texture coordinates by this many pixels on each
   * side, which stops neighboring frames bleeding in when smooth filtering is
   * used. Pixel art with `'nearest'` filtering does not need it. Defaults to 0.
   */
  inset?: number
}

/** Options for {@link Atlas.fromGrid}. */
export interface GridOptions extends AtlasOptions {
  /** Pixels of empty border around the whole sheet. Defaults to 0. */
  margin?: number
  /** Pixels of empty space between cells. Defaults to 0. */
  spacing?: number
  /** Text put in front of each cell's index to form its name. Defaults to `''`. */
  prefix?: string
}

/**
 * Looks up images inside one big texture by name or index.
 *
 * Packing many images into one texture lets the renderer draw them all in a
 * single batch. An atlas is only data: it turns frame names into texture
 * coordinates and has no GPU resources of its own.
 *
 * @example
 * ```ts
 * // a sprite sheet of equal cells
 * const hero = Atlas.fromGrid(256, 128, 32, 32, { prefix: 'hero-' })
 * hero.get('hero-5') // the sixth cell, row by row
 * hero.get(5) // the same
 *
 * // an export from TexturePacker or Aseprite
 * const level = Atlas.fromJSON(await (await fetch('/level.json')).json())
 * ```
 */
export class Atlas {
  /** The width of the atlas texture in pixels. */
  readonly width: number
  /** The height of the atlas texture in pixels. */
  readonly height: number
  /** Every frame, in order. */
  readonly frames: readonly AtlasFrame[]

  readonly #byName = new Map<string, AtlasFrame>()

  /**
   * @param width - The texture width in pixels.
   * @param height - The texture height in pixels.
   * @param frames - The frames by name, in order.
   * @param options - Texture coordinate options.
   * @throws {RangeError} If a frame is empty or lies outside the texture.
   */
  constructor(
    width: number,
    height: number,
    frames: Readonly<Record<string, AtlasFrameInput>>,
    options: AtlasOptions = {}
  ) {
    if (!(width > 0) || !(height > 0)) throw new RangeError('The atlas size must be greater than 0')
    const inset = options.inset ?? 0
    const list: AtlasFrame[] = []

    for (const name of Object.keys(frames)) {
      const input = frames[name] as AtlasFrameInput
      if (!(input.width > 0) || !(input.height > 0)) {
        throw new RangeError(`Frame "${name}" must have a width and height greater than 0`)
      }
      if (input.x < 0 || input.y < 0 || input.x + input.width > width || input.y + input.height > height) {
        throw new RangeError(`Frame "${name}" lies outside the ${width}×${height} atlas`)
      }
      const frame: AtlasFrame = {
        name,
        index: list.length,
        x: input.x,
        y: input.y,
        width: input.width,
        height: input.height,
        u0: (input.x + inset) / width,
        v0: (input.y + inset) / height,
        u1: (input.x + input.width - inset) / width,
        v1: (input.y + input.height - inset) / height,
        pivotX: input.pivotX ?? 0.5,
        pivotY: input.pivotY ?? 0.5
      }
      list.push(frame)
      this.#byName.set(name, frame)
    }

    this.width = width
    this.height = height
    this.frames = list
  }

  /**
   * Builds an atlas from a sheet of equally sized cells, numbered row by row.
   *
   * @param width - The sheet width in pixels.
   * @param height - The sheet height in pixels.
   * @param cellWidth - The width of one cell.
   * @param cellHeight - The height of one cell.
   * @param options - Margin, spacing and naming.
   * @throws {RangeError} If a cell does not fit in the sheet.
   */
  static fromGrid(
    width: number,
    height: number,
    cellWidth: number,
    cellHeight: number,
    options: GridOptions = {}
  ): Atlas {
    const margin = options.margin ?? 0
    const spacing = options.spacing ?? 0
    const prefix = options.prefix ?? ''
    if (!(cellWidth > 0) || !(cellHeight > 0)) throw new RangeError('The cell size must be greater than 0')

    const columns = Math.floor((width - margin * 2 + spacing) / (cellWidth + spacing))
    const rows = Math.floor((height - margin * 2 + spacing) / (cellHeight + spacing))
    if (columns < 1 || rows < 1) throw new RangeError('The cells do not fit in the sheet')

    const frames: Record<string, AtlasFrameInput> = {}
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        frames[`${prefix}${row * columns + column}`] = {
          x: margin + column * (cellWidth + spacing),
          y: margin + row * (cellHeight + spacing),
          width: cellWidth,
          height: cellHeight
        }
      }
    }
    return new Atlas(width, height, frames, options.inset === undefined ? {} : { inset: options.inset })
  }

  /**
   * Builds an atlas from the JSON that TexturePacker or Aseprite exports, in
   * either its "hash" or "array" form. Pivots are read when present.
   *
   * @param json - The parsed JSON document.
   * @param options - Texture coordinate options.
   * @throws {TypeError} If the document is not in a recognized shape.
   */
  static fromJSON(json: unknown, options: AtlasOptions = {}): Atlas {
    const fail = (): never => {
      throw new TypeError('Unrecognized atlas JSON: expected "frames" and "meta.size"')
    }
    if (typeof json !== 'object' || json === null) return fail()
    const document = json as {
      frames?: unknown
      meta?: { size?: { w?: unknown; h?: unknown } }
    }
    const width = document.meta?.size?.w
    const height = document.meta?.size?.h
    if (typeof width !== 'number' || typeof height !== 'number' || typeof document.frames !== 'object' || document.frames === null) {
      return fail()
    }

    interface Entry {
      frame?: { x?: unknown; y?: unknown; w?: unknown; h?: unknown }
      pivot?: { x?: unknown; y?: unknown }
      filename?: unknown
    }
    const pairs: Array<[string, Entry]> = Array.isArray(document.frames)
      ? (document.frames as Entry[]).map((entry, i) => [
          typeof entry.filename === 'string' ? entry.filename : String(i),
          entry
        ])
      : Object.entries(document.frames as Record<string, Entry>)

    const frames: Record<string, AtlasFrameInput> = {}
    for (const [name, entry] of pairs) {
      const rect = entry.frame
      if (
        typeof rect?.x !== 'number' ||
        typeof rect.y !== 'number' ||
        typeof rect.w !== 'number' ||
        typeof rect.h !== 'number'
      ) {
        return fail()
      }
      const input: AtlasFrameInput = { x: rect.x, y: rect.y, width: rect.w, height: rect.h }
      if (typeof entry.pivot?.x === 'number') input.pivotX = entry.pivot.x
      if (typeof entry.pivot?.y === 'number') input.pivotY = entry.pivot.y
      frames[name] = input
    }
    return new Atlas(width, height, frames, options)
  }

  /** The number of frames. */
  get size(): number {
    return this.frames.length
  }

  /**
   * Whether a frame exists.
   *
   * @param key - A frame name or index.
   */
  has(key: string | number): boolean {
    return typeof key === 'number' ? this.frames[key] !== undefined : this.#byName.has(key)
  }

  /**
   * Returns a frame.
   *
   * @param key - A frame name or index.
   * @throws {Error} If the frame does not exist.
   */
  get(key: string | number): AtlasFrame {
    const frame = typeof key === 'number' ? this.frames[key] : this.#byName.get(key)
    if (!frame) throw new Error(`Unknown atlas frame: ${String(key)}`)
    return frame
  }
}
