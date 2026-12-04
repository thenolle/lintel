/** How a texture is sampled when it is drawn larger or smaller than its size. */
export type TextureFilter = 'nearest' | 'linear'

/** Options for creating a {@link Texture}. */
export interface TextureOptions {
  /**
   * `'nearest'` keeps pixels crisp, which pixel art needs. `'linear'` blends
   * neighboring pixels for smooth art. Defaults to `'nearest'`.
   */
  filter?: TextureFilter
  /**
   * What happens outside the 0 to 1 range. Defaults to `'clamp-to-edge'`.
   */
  address?: GPUAddressMode
  /**
   * Store the colors with the sRGB encoding, so the GPU converts them to
   * linear light when sampling. Use it when your lighting math is linear.
   * Defaults to `false`.
   */
  srgb?: boolean
  /** A name shown in browser debugging tools. */
  label?: string
}

/** Pixels that can be uploaded as a texture. */
export type PixelData = Uint8Array | Uint8ClampedArray

/** An image source that {@link Texture.fromBitmap} accepts. */
export type TextureSource = ImageBitmap | HTMLCanvasElement | OffscreenCanvas

const samplers = new WeakMap<GPUDevice, Map<string, GPUSampler>>()

/**
 * Returns a sampler for a device. Samplers with the same settings are shared.
 *
 * @param device - The device that owns the sampler.
 * @param filter - The filter mode. Defaults to `'nearest'`.
 * @param address - The address mode. Defaults to `'clamp-to-edge'`.
 */
export function getSampler(
  device: GPUDevice,
  filter: TextureFilter = 'nearest',
  address: GPUAddressMode = 'clamp-to-edge'
): GPUSampler {
  let cache = samplers.get(device)
  if (!cache) {
    cache = new Map()
    samplers.set(device, cache)
  }
  const key = `${filter}/${address}`
  let sampler = cache.get(key)
  if (!sampler) {
    sampler = device.createSampler({
      label: `sampler ${key}`,
      magFilter: filter,
      minFilter: filter,
      addressModeU: address,
      addressModeV: address
    })
    cache.set(key, sampler)
  }
  return sampler
}

/**
 * Multiplies each pixel's color by its alpha, returning a new array.
 *
 * @param pixels - RGBA bytes with straight alpha.
 * @returns RGBA bytes with premultiplied alpha.
 */
export function premultiplyPixels(pixels: PixelData): Uint8Array {
  const out = new Uint8Array(pixels.length)
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const alpha = (pixels[i + 3] as number) / 255
    out[i] = Math.round((pixels[i] as number) * alpha)
    out[i + 1] = Math.round((pixels[i + 1] as number) * alpha)
    out[i + 2] = Math.round((pixels[i + 2] as number) * alpha)
    out[i + 3] = pixels[i + 3] as number
  }
  return out
}

/**
 * An image on the GPU, ready to be drawn.
 *
 * Every Lintel texture stores **premultiplied alpha**: the color channels are
 * already multiplied by alpha. That avoids dark halos around sprite edges
 * when they are filtered, and renderers blend with it. Images loaded from
 * files, and pixels passed to {@link Texture.fromPixels}, are converted
 * automatically.
 *
 * @example
 * ```ts
 * const hero = await Texture.load(gpu.device, '/hero.png')
 * const smooth = await Texture.load(gpu.device, '/clouds.png', { filter: 'linear' })
 * const pixel = Texture.fromPixels(gpu.device, 1, 1, new Uint8Array())[255]
 * ```
 */
export class Texture {
  /** The GPU texture. */
  readonly texture: GPUTexture
  /** A view for binding the texture in a shader. */
  readonly view: GPUTextureView
  /** The sampler that matches the options. */
  readonly sampler: GPUSampler
  /** The width in pixels. */
  readonly width: number
  /** The height in pixels. */
  readonly height: number

  private constructor(
    texture: GPUTexture,
    sampler: GPUSampler,
    width: number,
    height: number
  ) {
    this.texture = texture
    this.view = texture.createView()
    this.sampler = sampler
    this.width = width
    this.height = height
  }

  static #create(device: GPUDevice, width: number, height: number, options: TextureOptions): GPUTexture {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
      throw new RangeError('A texture needs a whole width and height of at least 1')
    }
    const descriptor: GPUTextureDescriptor = {
      size: [width, height],
      format: options.srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
      usage:
        GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
    }
    if (options.label !== undefined) descriptor.label = options.label
    return device.createTexture(descriptor)
  }

  /**
   * Creates a texture from raw pixels.
   *
   * @param device - The device that owns the texture.
   * @param width - The width in pixels.
   * @param height - The height in pixels.
   * @param pixels - `width × height × 4` bytes of RGBA with straight alpha.
   * @param options - Filtering and format.
   * @throws {RangeError} If the size is invalid or does not match the data length.
   */
  static fromPixels(
    device: GPUDevice,
    width: number,
    height: number,
    pixels: PixelData,
    options: TextureOptions = {}
  ): Texture {
    if (pixels.length !== width * height * 4) {
      throw new RangeError(`Expected ${width * height * 4} bytes for a ${width}×${height} texture, got ${pixels.length}`)
    }
    const texture = Texture.#create(device, width, height, options)
    device.queue.writeTexture(
      { texture },
      premultiplyPixels(pixels),
      { bytesPerRow: width * 4 },
      [width, height]
    )
    return new Texture(texture, getSampler(device, options.filter, options.address), width, height)
  }

  /**
   * Creates a texture from a decoded image or a canvas.
   *
   * @param device - The device that owns the texture.
   * @param source - The image to copy.
   * @param options - Filtering and format.
   */
  static fromBitmap(device: GPUDevice, source: TextureSource, options: TextureOptions = {}): Texture {
    const texture = Texture.#create(device, source.width, source.height, options)
    device.queue.copyExternalImageToTexture(
      { source },
      { texture, premultipliedAlpha: true },
      [source.width, source.height]
    )
    return new Texture(texture, getSampler(device, options.filter, options.address), source.width, source.height)
  }

  /**
   * Downloads and decodes an image file.
   *
   * @param device - The device that owns the texture.
   * @param url - Where to fetch the image from.
   * @param options - Filtering and format.
   * @throws {Error} If the download fails.
   */
  static async load(device: GPUDevice, url: string | URL, options: TextureOptions = {}): Promise<Texture> {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Could not load ${String(url)}: ${response.status} ${response.statusText}`)
    const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' })
    try {
      return Texture.fromBitmap(device, bitmap, options)
    } finally {
      bitmap.close()
    }
  }

  /** Frees the GPU memory. The texture cannot be used afterwards. */
  destroy(): void {
    this.texture.destroy()
  }
}
