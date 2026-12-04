import { Texture } from '@lintel/render'
import type { TextureOptions } from '@lintel/render'
import { BitmapFont, FontError } from './font.ts'

/** Options for {@link loadFont}. */
export interface LoadFontOptions {
  /** How the page textures are created. Defaults to crisp, unfiltered pixels. */
  texture?: TextureOptions
  /**
   * Loads one page image. Replace it to load pages your own way. By default
   * it uses `Texture.load`.
   *
   * @param url - The page image's address.
   */
  loadTexture?: (url: URL) => Promise<Texture>
}

/** A font together with its page textures. */
export interface LoadedFont {
  /** The parsed font. */
  readonly font: BitmapFont
  /** One texture per font page, in order. Pass them to `drawText`. */
  readonly textures: readonly Texture[]
}

/**
 * Downloads a BMFont file and its page images.
 *
 * Page images are fetched relative to the font file's address.
 *
 * @param device - The GPU device that will own the textures.
 * @param url - Where the font file (`.fnt` or `.json`) is.
 * @param options - Texture options, or a custom page loader.
 * @throws {FontError} If the download fails or the file is malformed.
 * @example
 * ```ts
 * const { font, textures } = await loadFont(gpu.device, '/fonts/pixel.fnt')
 * drawText(batch, font, textures, 'Hello', 8, 8)
 * ```
 */
export async function loadFont(device: GPUDevice, url: string | URL, options: LoadFontOptions = {}): Promise<LoadedFont> {
  const base = typeof location === 'undefined' ? 'http://localhost/' : location.href
  const address = new URL(url, base)

  let response: Response
  try {
    response = await fetch(address)
  } catch (error) {
    throw new FontError(`Could not load the font ${address.href}: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!response.ok) throw new FontError(`Could not load the font ${address.href}: ${response.status} ${response.statusText}`)

  const font = BitmapFont.parse(await response.text())
  const load = options.loadTexture ?? ((page: URL) => Texture.load(device, page, options.texture))
  const textures = await Promise.all(font.pages.map((page) => load(new URL(page, address))))
  return { font, textures }
}
