/** The pixel size of a canvas's drawing surface. */
export interface BackbufferSize {
  /** The width in device pixels. */
  readonly width: number
  /** The height in device pixels. */
  readonly height: number
}

/**
 * Works out how many pixels a canvas should render, from the size it is
 * displayed at.
 *
 * The result is the CSS size times the pixel ratio, rounded, and never below
 * 1 or above the largest texture the device supports. Capping the ratio keeps
 * phones with 3× screens from rendering far more pixels than they need.
 *
 * @param cssWidth - The displayed width in CSS pixels.
 * @param cssHeight - The displayed height in CSS pixels.
 * @param pixelRatio - The screen's device pixel ratio.
 * @param maxPixelRatio - The highest ratio to render at.
 * @param maxDimension - The largest allowed width or height, from the device limits.
 * @example
 * ```ts
 * computeBackbufferSize(400, 300, 3, 2, 8192) // { width: 800, height: 600 }
 * ```
 */
export function computeBackbufferSize(
  cssWidth: number,
  cssHeight: number,
  pixelRatio: number,
  maxPixelRatio: number,
  maxDimension: number
): BackbufferSize {
  const ratio = pixelRatio > 0 ? Math.min(pixelRatio, maxPixelRatio) : 1
  const fit = (css: number): number => Math.min(Math.max(Math.round(css * ratio), 1), maxDimension)
  return { width: fit(cssWidth), height: fit(cssHeight) }
}
