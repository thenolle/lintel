import { Atlas } from '@lintel/render'
import type { TileGrid } from './collision.ts'

/** Tiled sets these high bits of a tile id to mirror or rotate the tile. */
export const FLIP_HORIZONTAL = 0x80000000
/** The vertical flip flag. */
export const FLIP_VERTICAL = 0x40000000
/** The diagonal flip flag, which swaps the tile's x and y axes. */
export const FLIP_DIAGONAL = 0x20000000
/** Removes every flip flag, leaving the tile id. */
export const TILE_ID_MASK = 0x1fffffff

/** Custom values attached to a tile, object or map. */
export type Properties = Readonly<Record<string, unknown>>

/**
 * One layer of tile ids.
 *
 * Id 0 means "no tile". Other ids refer to a tileset, and may carry flip
 * flags in their top bits. {@link TileLayer.at} strips the flags and
 * {@link TileLayer.rawAt} keeps them.
 */
export class TileLayer {
  /** The layer's name. */
  readonly name: string
  /** The width in tiles. */
  readonly width: number
  /** The height in tiles. */
  readonly height: number
  /** The tile ids, row by row, with flip flags. */
  readonly data: Uint32Array
  /** Whether the layer is drawn. */
  visible = true
  /** How opaque the layer is, from 0 to 1. */
  opacity = 1
  /** Shifts the layer horizontally, in world units. */
  offsetX = 0
  /** Shifts the layer vertically, in world units. */
  offsetY = 0
  /** Custom values from the editor. */
  properties: Properties = {}

  /**
   * @param name - The layer's name.
   * @param width - The width in tiles.
   * @param height - The height in tiles.
   * @param data - The initial ids. Defaults to an empty layer.
   * @throws {RangeError} If the data length is not `width × height`.
   */
  constructor(name: string, width: number, height: number, data?: ArrayLike<number>) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 0 || height < 0) {
      throw new RangeError('A layer needs a whole, non-negative width and height')
    }
    if (data && data.length !== width * height) {
      throw new RangeError(`Layer "${name}" has ${data.length} tiles but needs ${width * height}`)
    }
    this.name = name
    this.width = width
    this.height = height
    this.data = new Uint32Array(width * height)
    if (data) this.data.set(data)
  }

  /**
   * Whether a tile position is inside the layer.
   *
   * @param tx - The tile column.
   * @param ty - The tile row.
   */
  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height
  }

  /**
   * Returns a tile id including its flip flags.
   *
   * @param tx - The tile column.
   * @param ty - The tile row.
   * @returns The raw id, or 0 outside the layer.
   */
  rawAt(tx: number, ty: number): number {
    return this.inBounds(tx, ty) ? (this.data[ty * this.width + tx] as number) : 0
  }

  /**
   * Returns a tile id without flip flags.
   *
   * @param tx - The tile column.
   * @param ty - The tile row.
   * @returns The id, or 0 for an empty tile or a position outside the layer.
   */
  at(tx: number, ty: number): number {
    return this.rawAt(tx, ty) & TILE_ID_MASK
  }

  /**
   * Changes a tile. Positions outside the layer are ignored.
   *
   * @param tx - The tile column.
   * @param ty - The tile row.
   * @param id - The new id. Include flip flags if needed. Use 0 to clear the tile.
   */
  set(tx: number, ty: number, id: number): void {
    if (this.inBounds(tx, ty)) this.data[ty * this.width + tx] = id
  }
}

/** A tileset: an image of equally sized tiles, with their properties. */
export interface TilesetInfo {
  /** The tileset's name. */
  readonly name: string
  /** The id of the tileset's first tile. Ids count up from here. */
  readonly firstGid: number
  /** The number of tiles. */
  readonly tileCount: number
  /** The number of tiles per row of the image. */
  readonly columns: number
  /** The tile width in pixels. */
  readonly tileWidth: number
  /** The tile height in pixels. */
  readonly tileHeight: number
  /** The image path as written in the map file, relative to it. */
  readonly image: string
  /** The image width in pixels. */
  readonly imageWidth: number
  /** The image height in pixels. */
  readonly imageHeight: number
  /** The texture coordinates of each tile, numbered from 0 in image order. */
  readonly atlas: Atlas
  /** Custom values of tiles, by tile number within the tileset. */
  readonly tiles: ReadonlyMap<number, Properties>
}

/** An item placed on an object layer, such as a spawn point or a trigger. */
export interface MapObject {
  /** The object's unique number. */
  readonly id: number
  /** The object's name. */
  readonly name: string
  /** The object's type or class, as set in the editor. */
  readonly type: string
  /** The x position in world units. */
  readonly x: number
  /** The y position in world units. */
  readonly y: number
  /** The width in world units. 0 for points. */
  readonly width: number
  /** The height in world units. 0 for points. */
  readonly height: number
  /** The rotation in degrees, clockwise. */
  readonly rotation: number
  /** Custom values from the editor. */
  readonly properties: Properties
}

/** A named group of {@link MapObject}s. */
export interface ObjectLayer {
  /** The layer's name. */
  readonly name: string
  /** The objects on the layer. */
  readonly objects: readonly MapObject[]
}

/** Everything needed to build a {@link TileMap}. */
export interface TileMapInit {
  /** The width in tiles. */
  width: number
  /** The height in tiles. */
  height: number
  /** The tile width in world units. */
  tileWidth: number
  /** The tile height in world units. */
  tileHeight: number
  /** The tile layers, from back to front. */
  layers?: TileLayer[]
  /** The tilesets the layers draw from. */
  tilesets?: TilesetInfo[]
  /** The object layers. */
  objectLayers?: ObjectLayer[]
  /** Custom values of the whole map. */
  properties?: Properties
}

/** Options for {@link TileMap.grid}. */
export interface GridOptions {
  /** Whether positions outside the layer block movement. Defaults to `false`. */
  outsideSolid?: boolean
  /**
   * Decides which tile ids block movement. By default a tile is solid when its
   * `solid` property is `true`.
   */
  isSolid?: (id: number) => boolean
}

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fail(message: string): never {
  throw new TypeError(`Invalid Tiled map: ${message}`)
}

function number(value: unknown, name: string, fallback?: number): number {
  if (typeof value === 'number') return value
  if (value === undefined && fallback !== undefined) return fallback
  return fail(`"${name}" must be a number`)
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function properties(value: unknown): Properties {
  const result: Record<string, unknown> = {}
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (isRecord(entry) && typeof entry['name'] === 'string') result[entry['name']] = entry['value']
    }
  } else if (isRecord(value)) {
    Object.assign(result, value)
  }
  return result
}

/**
 * A level made of tile layers, object layers and the tilesets they use.
 *
 * Build one from a map exported by [Tiled](https://www.mapeditor.org/) with
 * {@link TileMap.fromTiled}, or by hand with the constructor. Draw it with
 * `drawTileLayer` and collide with it through {@link TileMap.grid}.
 *
 * @example
 * ```ts
 * const map = TileMap.fromTiled(await (await fetch('/level1.json')).json())
 * const spawn = map.object('spawn')
 * const grid = map.grid('ground', { outsideSolid: true })
 * ```
 */
export class TileMap {
  /** The width in tiles. */
  readonly width: number
  /** The height in tiles. */
  readonly height: number
  /** The tile width in world units. */
  readonly tileWidth: number
  /** The tile height in world units. */
  readonly tileHeight: number
  /** The tile layers, from back to front. */
  readonly layers: readonly TileLayer[]
  /** The tilesets, ordered by their first id. */
  readonly tilesets: readonly TilesetInfo[]
  /** The object layers. */
  readonly objectLayers: readonly ObjectLayer[]
  /** Custom values of the whole map. */
  readonly properties: Properties

  /**
   * @param init - The map's size, layers and tilesets.
   */
  constructor(init: TileMapInit) {
    this.width = init.width
    this.height = init.height
    this.tileWidth = init.tileWidth
    this.tileHeight = init.tileHeight
    this.layers = init.layers ?? []
    this.tilesets = [...(init.tilesets ?? [])].sort((a, b) => a.firstGid - b.firstGid)
    this.objectLayers = init.objectLayers ?? []
    this.properties = init.properties ?? {}
  }

  /** The map's width in world units. */
  get worldWidth(): number {
    return this.width * this.tileWidth
  }

  /** The map's height in world units. */
  get worldHeight(): number {
    return this.height * this.tileHeight
  }

  /**
   * Finds a tile layer.
   *
   * @param key - The layer's name or position.
   * @throws {Error} If the layer does not exist.
   */
  layer(key: string | number): TileLayer {
    const layer = typeof key === 'number' ? this.layers[key] : this.layers.find((l) => l.name === key)
    if (!layer) throw new Error(`Unknown tile layer: ${String(key)}`)
    return layer
  }

  /**
   * Returns the objects of an object layer.
   *
   * @param layerName - The layer's name.
   * @returns The objects, or an empty list if the layer does not exist.
   */
  objects(layerName: string): readonly MapObject[] {
    return this.objectLayers.find((l) => l.name === layerName)?.objects ?? []
  }

  /**
   * Finds an object by name on any object layer.
   *
   * @param name - The object's name.
   */
  object(name: string): MapObject | undefined {
    for (const layer of this.objectLayers) {
      const found = layer.objects.find((o) => o.name === name)
      if (found) return found
    }
    return undefined
  }

  /**
   * Finds the tileset a tile id belongs to.
   *
   * @param id - A tile id without flip flags.
   */
  tilesetFor(id: number): TilesetInfo | undefined {
    for (let i = this.tilesets.length - 1; i >= 0; i--) {
      const tileset = this.tilesets[i] as TilesetInfo
      if (id >= tileset.firstGid) return id < tileset.firstGid + tileset.tileCount ? tileset : undefined
    }
    return undefined
  }

  /**
   * Returns the custom values of a tile.
   *
   * @param id - A tile id without flip flags.
   */
  tileProperties(id: number): Properties | undefined {
    const tileset = this.tilesetFor(id)
    return tileset?.tiles.get(id - tileset.firstGid)
  }

  /**
   * Creates a collision grid from a tile layer.
   *
   * @param layer - The layer's name or position.
   * @param options - Which tiles are solid, and what lies outside the layer.
   */
  grid(layer: string | number, options: GridOptions = {}): TileGrid {
    const source = this.layer(layer)
    const outside = options.outsideSolid ?? false
    const isSolid = options.isSolid ?? ((id: number): boolean => this.tileProperties(id)?.['solid'] === true)
    return {
      tileWidth: this.tileWidth,
      tileHeight: this.tileHeight,
      isSolid: (tx, ty) => {
        if (!source.inBounds(tx, ty)) return outside
        const id = source.at(tx, ty)
        return id !== 0 && isSolid(id)
      }
    }
  }

  /**
   * Reads a map exported from Tiled as JSON.
   *
   * Tile layers, object layers, embedded tilesets, tile properties, layer
   * offsets and opacity are supported. The layer data must be a plain array,
   * which is what Tiled writes with the "CSV" tile layer format.
   *
   * @param json - The parsed JSON document.
   * @throws {TypeError} If the document is malformed or uses an unsupported feature:
   * infinite maps, external tilesets, or base64 and compressed layer data.
   */
  static fromTiled(json: unknown): TileMap {
    if (!isRecord(json)) return fail('the document must be an object')
    if (json['infinite'] === true) return fail('infinite maps are not supported')

    const width = number(json['width'], 'width')
    const height = number(json['height'], 'height')
    const tileWidth = number(json['tilewidth'], 'tilewidth')
    const tileHeight = number(json['tileheight'], 'tileheight')

    const tilesets: TilesetInfo[] = []
    for (const entry of Array.isArray(json['tilesets']) ? (json['tilesets'] as unknown[]) : []) {
      if (!isRecord(entry)) return fail('a tileset must be an object')
      if (typeof entry['source'] === 'string') {
        return fail('external tilesets are not supported, embed the tileset in the map')
      }
      const tw = number(entry['tilewidth'], 'tileset.tilewidth')
      const th = number(entry['tileheight'], 'tileset.tileheight')
      const imageWidth = number(entry['imagewidth'], 'tileset.imagewidth')
      const imageHeight = number(entry['imageheight'], 'tileset.imageheight')
      const margin = number(entry['margin'], 'tileset.margin', 0)
      const spacing = number(entry['spacing'], 'tileset.spacing', 0)
      const atlas = Atlas.fromGrid(imageWidth, imageHeight, tw, th, { margin, spacing })

      const tiles = new Map<number, Properties>()
      for (const tile of Array.isArray(entry['tiles']) ? (entry['tiles'] as unknown[]) : []) {
        if (isRecord(tile) && typeof tile['id'] === 'number') tiles.set(tile['id'], properties(tile['properties']))
      }
      if (isRecord(entry['tileproperties'])) {
        for (const [key, value] of Object.entries(entry['tileproperties'])) tiles.set(Number(key), properties(value))
      }

      tilesets.push({
        name: text(entry['name']),
        firstGid: number(entry['firstgid'], 'tileset.firstgid'),
        tileCount: number(entry['tilecount'], 'tileset.tilecount', atlas.size),
        columns: number(entry['columns'], 'tileset.columns', Math.floor((imageWidth - margin * 2 + spacing) / (tw + spacing))),
        tileWidth: tw,
        tileHeight: th,
        image: text(entry['image']),
        imageWidth,
        imageHeight,
        atlas,
        tiles
      })
    }

    const layers: TileLayer[] = []
    const objectLayers: ObjectLayer[] = []
    for (const entry of Array.isArray(json['layers']) ? (json['layers'] as unknown[]) : []) {
      if (!isRecord(entry)) return fail('a layer must be an object')
      const name = text(entry['name'])

      if (entry['type'] === 'tilelayer') {
        if (!Array.isArray(entry['data'])) {
          return fail(`layer "${name}" must store its tiles as an array, not base64 or compressed data`)
        }
        const layer = new TileLayer(
          name,
          number(entry['width'], 'layer.width', width),
          number(entry['height'], 'layer.height', height),
          entry['data'] as number[]
        )
        layer.visible = entry['visible'] !== false
        layer.opacity = number(entry['opacity'], 'layer.opacity', 1)
        layer.offsetX = number(entry['offsetx'], 'layer.offsetx', 0)
        layer.offsetY = number(entry['offsety'], 'layer.offsety', 0)
        layer.properties = properties(entry['properties'])
        layers.push(layer)
      } else if (entry['type'] === 'objectgroup') {
        const objects: MapObject[] = []
        for (const item of Array.isArray(entry['objects']) ? (entry['objects'] as unknown[]) : []) {
          if (!isRecord(item)) continue
          objects.push({
            id: number(item['id'], 'object.id', 0),
            name: text(item['name']),
            type: text(item['class'], text(item['type'])),
            x: number(item['x'], 'object.x', 0),
            y: number(item['y'], 'object.y', 0),
            width: number(item['width'], 'object.width', 0),
            height: number(item['height'], 'object.height', 0),
            rotation: number(item['rotation'], 'object.rotation', 0),
            properties: properties(item['properties'])
          })
        }
        objectLayers.push({ name, objects })
      }
    }

    return new TileMap({
      width,
      height,
      tileWidth,
      tileHeight,
      layers,
      tilesets,
      objectLayers,
      properties: properties(json['properties'])
    })
  }
}
