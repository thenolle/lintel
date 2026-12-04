import { clamp01 } from './scalar.ts'

function toLinearChannel(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function toSrgbChannel(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055
}

function toByte(c: number): string {
  return Math.round(clamp01(c) * 255)
    .toString(16)
    .padStart(2, '0')
}

/**
 * A color with red, green, blue and alpha components from 0 to 1.
 *
 * Components are stored exactly as given. Colors written by hand, such as
 * `#ff8800`, are in the sRGB encoding. Convert with {@link Color.toLinear}
 * before doing lighting or blending math, and back with {@link Color.toSrgb}.
 * Alpha is never converted.
 *
 * @example
 * ```ts
 * const sky = Color.fromHex('#87ceeb')
 * const dusk = Color.fromHex('#ff7a59')
 * const mixed = sky.clone().lerp(dusk, 0.5)
 *
 * device.queue.writeBuffer(buffer, 0, mixed.toFloat32Array())
 * ```
 */
export class Color {
  /** The red component, 0 to 1. */
  r: number
  /** The green component, 0 to 1. */
  g: number
  /** The blue component, 0 to 1. */
  b: number
  /** The alpha component, 0 (transparent) to 1 (opaque). */
  a: number

  /**
   * @param r - The red component. Defaults to 0.
   * @param g - The green component. Defaults to 0.
   * @param b - The blue component. Defaults to 0.
   * @param a - The alpha component. Defaults to 1.
   */
  constructor(r = 0, g = 0, b = 0, a = 1) {
    this.r = r
    this.g = g
    this.b = b
    this.a = a
  }

  /**
   * Creates a color from a hex string or number.
   *
   * Strings may have 3, 4, 6 or 8 digits with an optional leading `#`.
   * Numbers are read as `0xRRGGBB` and are always opaque.
   *
   * @param hex - The color to parse.
   * @throws {TypeError} If a string is not a valid hex color.
   * @example
   * ```ts
   * Color.fromHex('#f80')
   * Color.fromHex('#ff880080')
   * Color.fromHex(0xff8800)
   * ```
   */
  static fromHex(hex: string | number): Color {
    if (typeof hex === 'number') {
      return new Color(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, 1)
    }
    const match = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(hex)
    if (!match) throw new TypeError(`Invalid hex color: ${hex}`)
    let digits = match[1] as string
    if (digits.length <= 4) digits = [...digits].map((d) => d + d).join('')
    const channel = (i: number): number => parseInt(digits.slice(i, i + 2), 16) / 255
    return new Color(channel(0), channel(2), channel(4), digits.length === 8 ? channel(6) : 1)
  }

  /**
   * Sets all components.
   *
   * @param r - The red component.
   * @param g - The green component.
   * @param b - The blue component.
   * @param a - The alpha component. Defaults to 1.
   */
  set(r: number, g: number, b: number, a = 1): this {
    this.r = r
    this.g = g
    this.b = b
    this.a = a
    return this
  }

  /**
   * Copies another color.
   *
   * @param c - The color to copy.
   */
  copy(c: Color): this {
    return this.set(c.r, c.g, c.b, c.a)
  }

  /** Returns a new color with the same components. */
  clone(): Color {
    return new Color(this.r, this.g, this.b, this.a)
  }

  /**
   * Moves toward another color, component by component.
   *
   * @param target - The color at `t = 1`.
   * @param t - The interpolation factor, 0 to 1.
   */
  lerp(target: Color, t: number): this {
    this.r += (target.r - this.r) * t
    this.g += (target.g - this.g) * t
    this.b += (target.b - this.b) * t
    this.a += (target.a - this.a) * t
    return this
  }

  /** Returns a new color converted from sRGB to linear light. */
  toLinear(): Color {
    return new Color(toLinearChannel(this.r), toLinearChannel(this.g), toLinearChannel(this.b), this.a)
  }

  /** Returns a new color converted from linear light to sRGB. */
  toSrgb(): Color {
    return new Color(toSrgbChannel(this.r), toSrgbChannel(this.g), toSrgbChannel(this.b), this.a)
  }

  /**
   * Formats the color as a lowercase hex string. Components are clamped to 0
   * to 1 first.
   *
   * @param includeAlpha - Append the alpha digits. Defaults to `false`.
   * @returns A string such as `#ff8800` or `#ff880080`.
   */
  toHex(includeAlpha = false): string {
    return `#${toByte(this.r)}${toByte(this.g)}${toByte(this.b)}${includeAlpha ? toByte(this.a) : ''}`
  }

  /** Returns the components as a new `Float32Array` in `r, g, b, a` order. */
  toFloat32Array(): Float32Array {
    return new Float32Array([this.r, this.g, this.b, this.a])
  }

  /**
   * Writes the components into an existing array, in `r, g, b, a` order.
   * Use it to pack many colors into one buffer without allocating.
   *
   * @param target - The array to write into.
   * @param offset - The index of the first value. Defaults to 0.
   */
  writeTo(target: Float32Array | number[], offset = 0): void {
    target[offset] = this.r
    target[offset + 1] = this.g
    target[offset + 2] = this.b
    target[offset + 3] = this.a
  }

  /**
   * Checks whether another color has the same components, within a tolerance.
   *
   * @param c - The color to compare with.
   * @param epsilon - The largest allowed difference per component.
   */
  equals(c: Color, epsilon = 1e-6): boolean {
    return (
      Math.abs(this.r - c.r) <= epsilon &&
      Math.abs(this.g - c.g) <= epsilon &&
      Math.abs(this.b - c.b) <= epsilon &&
      Math.abs(this.a - c.a) <= epsilon
    )
  }
}
