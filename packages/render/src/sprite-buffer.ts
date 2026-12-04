import type { AtlasFrame } from './atlas.ts'

/** The number of 32-bit values stored for each sprite. */
export const SPRITE_FLOATS = 12

/** The number of bytes stored for each sprite. */
export const SPRITE_STRIDE = SPRITE_FLOATS * 4

/** A tint color with components from 0 to 1. */
export interface SpriteColor {
  readonly r: number
  readonly g: number
  readonly b: number
  /** Opacity from 0 to 1. Defaults to 1. */
  readonly a?: number
}

/** How a sprite is placed and shaded. Every field is optional. */
export interface SpriteOptions {
  /**
   * The part of the texture to draw, usually from an atlas. It also sets the
   * default size and pivot. Without it the whole texture is drawn.
   */
  frame?: AtlasFrame
  /** The width in world units. Defaults to the frame's or texture's width. */
  width?: number
  /** The height in world units. Defaults to the frame's or texture's height. */
  height?: number
  /** Multiplies the width. Defaults to 1. */
  scaleX?: number
  /** Multiplies the height. Defaults to 1. */
  scaleY?: number
  /** The rotation in radians. Positive turns clockwise on screen. Defaults to 0. */
  rotation?: number
  /**
   * The point that sits at the sprite's position and that rotation turns
   * around, from 0 (left) to 1 (right). Defaults to the frame's pivot, or `0.5`.
   */
  pivotX?: number
  /**
   * The vertical pivot, from 0 (top) to 1 (bottom). Defaults to the frame's
   * pivot, or `0.5`.
   */
  pivotY?: number
  /** Mirror the image left to right. */
  flipX?: boolean
  /** Mirror the image top to bottom. */
  flipY?: boolean
  /** Multiplies the image's colors and opacity. Defaults to white. */
  color?: SpriteColor
}

const WHITE = 0xffffffff

/**
 * Packs a tint into four bytes, in the memory order the GPU reads them.
 *
 * Colors are premultiplied by their alpha, to match textures that store
 * premultiplied alpha.
 *
 * @param r - Red from 0 to 1.
 * @param g - Green from 0 to 1.
 * @param b - Blue from 0 to 1.
 * @param a - Opacity from 0 to 1. Defaults to 1.
 */
export function packColor(r: number, g: number, b: number, a = 1): number {
  const alpha = Math.min(Math.max(a, 0), 1)
  const byte = (value: number): number => Math.round(Math.min(Math.max(value * alpha, 0), 1) * 255)
  return (byte(r) | (byte(g) << 8) | (byte(b) << 16) | (Math.round(alpha * 255) << 24)) >>> 0
}

/**
 * The CPU-side list of sprites that a {@link SpriteBatch} sends to the GPU.
 *
 * Each sprite occupies {@link SPRITE_STRIDE} bytes: position, size, rotation,
 * pivot, texture rectangle and a packed color. The buffer doubles in size
 * when it fills up.
 *
 * @example
 * ```ts
 * const sprites = new SpriteBuffer()
 * sprites.add(texture.width, texture.height, 100, 50, { rotation: 0.5 })
 * sprites.count // 1
 * ```
 */
export class SpriteBuffer {
  /** The sprite data as floats. Only the first `count` sprites are meaningful. */
  data: Float32Array
  /** The same bytes viewed as integers, used for packed colors. */
  u32: Uint32Array
  /** The number of sprites stored. */
  count = 0

  /**
   * @param capacity - How many sprites to make room for at first. Defaults to 1024.
   */
  constructor(capacity = 1024) {
    const sprites = Math.max(1, Math.floor(capacity))
    this.data = new Float32Array(sprites * SPRITE_FLOATS)
    this.u32 = new Uint32Array(this.data.buffer)
  }

  /** How many sprites fit before the buffer has to grow. */
  get capacity(): number {
    return this.data.length / SPRITE_FLOATS
  }

  /** Removes every sprite. The memory is kept. */
  clear(): void {
    this.count = 0
  }

  /**
   * Adds a sprite.
   *
   * @param textureWidth - The texture's width in pixels, used as the default size.
   * @param textureHeight - The texture's height in pixels, used as the default size.
   * @param x - The x position of the sprite's pivot in world units.
   * @param y - The y position of the sprite's pivot in world units.
   * @param options - Size, rotation, tint and other settings.
   */
  add(textureWidth: number, textureHeight: number, x: number, y: number, options: SpriteOptions = {}): void {
    if (this.count === this.capacity) this.#grow()

    const frame = options.frame
    const width = (options.width ?? frame?.width ?? textureWidth) * (options.scaleX ?? 1)
    const height = (options.height ?? frame?.height ?? textureHeight) * (options.scaleY ?? 1)

    let u0 = frame?.u0 ?? 0
    let v0 = frame?.v0 ?? 0
    let u1 = frame?.u1 ?? 1
    let v1 = frame?.v1 ?? 1
    if (options.flipX) [u0, u1] = [u1, u0]
    if (options.flipY) [v0, v1] = [v1, v0]

    const color = options.color
    const base = this.count * SPRITE_FLOATS
    const data = this.data
    data[base] = x
    data[base + 1] = y
    data[base + 2] = width
    data[base + 3] = height
    data[base + 4] = options.rotation ?? 0
    data[base + 5] = options.pivotX ?? frame?.pivotX ?? 0.5
    data[base + 6] = options.pivotY ?? frame?.pivotY ?? 0.5
    data[base + 7] = u0
    data[base + 8] = v0
    data[base + 9] = u1
    data[base + 10] = v1
    this.u32[base + 11] = color ? packColor(color.r, color.g, color.b, color.a ?? 1) : WHITE
    this.count++
  }

  #grow(): void {
    const next = new Float32Array(this.data.length * 2)
    next.set(this.data)
    this.data = next
    this.u32 = new Uint32Array(next.buffer)
  }
}
