import { Mat4, Rect, Vec2, damp } from '@lintel/math'
import type { Vec2Like } from '@lintel/math'

/**
 * A 2D camera looking at a world where x points right and y points down, like
 * screen coordinates.
 *
 * The camera's {@link Camera2D.position} is the world point shown at the
 * center of the screen. {@link Camera2D.zoom} is how many screen pixels one
 * world unit covers, so `zoom = 4` shows every world unit as 4 pixels.
 * {@link Camera2D.rotation} turns the view counter-clockwise on screen.
 *
 * Give the camera the size of your canvas with {@link Camera2D.setViewport},
 * for example from the `resize` event of `Gpu`.
 *
 * @example
 * ```ts
 * const camera = new Camera2D(gpu.width, gpu.height)
 * camera.zoom = 4
 *
 * // each frame
 * camera.follow(player.position, 8, dt).clampTo(levelBounds).snapToPixels()
 * camera.viewProjection(matrix)
 * ```
 */
export class Camera2D {
  /** The world point at the center of the screen. */
  readonly position = new Vec2()
  /** Screen pixels per world unit. Must be greater than 0. */
  zoom = 1
  /** The view rotation in radians, counter-clockwise on screen. */
  rotation = 0

  #width: number
  #height: number

  /**
   * @param width - The viewport width in pixels. Defaults to 1.
   * @param height - The viewport height in pixels. Defaults to 1.
   * @throws {RangeError} If a size is not greater than 0.
   */
  constructor(width = 1, height = 1) {
    Camera2D.#check(width, height)
    this.#width = width
    this.#height = height
  }

  static #check(width: number, height: number): void {
    if (!(width > 0) || !(height > 0)) throw new RangeError('The viewport size must be greater than 0')
  }

  /** The viewport width in pixels. */
  get width(): number {
    return this.#width
  }

  /** The viewport height in pixels. */
  get height(): number {
    return this.#height
  }

  /**
   * Sets the viewport size.
   *
   * @param width - The width in pixels.
   * @param height - The height in pixels.
   * @throws {RangeError} If a size is not greater than 0.
   */
  setViewport(width: number, height: number): this {
    Camera2D.#check(width, height)
    this.#width = width
    this.#height = height
    return this
  }

  /**
   * Writes the matrix that maps world coordinates to WebGPU clip space.
   *
   * @param out - The matrix to fill. A new one is created when omitted.
   */
  viewProjection(out: Mat4 = new Mat4()): Mat4 {
    const halfWidth = this.#width / 2
    const halfHeight = this.#height / 2
    return out
      .setOrthographic(-halfWidth, halfWidth, halfHeight, -halfHeight, -1, 1)
      .scale(this.zoom, this.zoom, 1)
      .rotateZ(-this.rotation)
      .translate(-this.position.x, -this.position.y, 0)
  }

  /**
   * Converts a point on the screen to world coordinates.
   *
   * @param screenX - The x position in pixels from the left edge.
   * @param screenY - The y position in pixels from the top edge.
   * @param out - The vector to fill. A new one is created when omitted.
   * @example
   * ```ts
   * const target = camera.screenToWorld(input.mouse.x, input.mouse.y)
   * ```
   */
  screenToWorld(screenX: number, screenY: number, out: Vec2 = new Vec2()): Vec2 {
    return out
      .set((screenX - this.#width / 2) / this.zoom, (screenY - this.#height / 2) / this.zoom)
      .rotate(this.rotation)
      .add(this.position)
  }

  /**
   * Converts a world point to its position on the screen.
   *
   * @param worldX - The world x coordinate.
   * @param worldY - The world y coordinate.
   * @param out - The vector to fill. A new one is created when omitted.
   */
  worldToScreen(worldX: number, worldY: number, out: Vec2 = new Vec2()): Vec2 {
    return out
      .set(worldX - this.position.x, worldY - this.position.y)
      .rotate(-this.rotation)
      .scale(this.zoom)
      .add({ x: this.#width / 2, y: this.#height / 2 })
  }

  /**
   * Writes the smallest axis-aligned world rectangle that contains everything
   * the camera can see. Use it to skip objects that are off screen.
   *
   * @param out - The rectangle to fill. A new one is created when omitted.
   */
  bounds(out: Rect = new Rect()): Rect {
    const [ex, ey] = this.#extent()
    return out.set(this.position.x - ex, this.position.y - ey, ex * 2, ey * 2)
  }

  /**
   * Moves the camera toward a target with smoothing that behaves the same at
   * any frame rate.
   *
   * @param target - The world point to follow.
   * @param lambda - How quickly to catch up. Larger is faster.
   * @param dt - The frame's delta time in seconds.
   */
  follow(target: Vec2Like, lambda: number, dt: number): this {
    this.position.x = damp(this.position.x, target.x, lambda, dt)
    this.position.y = damp(this.position.y, target.y, lambda, dt)
    return this
  }

  /**
   * Keeps the visible area inside a world rectangle. When the view is larger
   * than the rectangle on an axis, the camera centers on it.
   *
   * @param area - The world rectangle to stay inside.
   */
  clampTo(area: Rect): this {
    const [ex, ey] = this.#extent()
    this.position.x =
      area.width <= ex * 2
        ? area.centerX
        : Math.min(Math.max(this.position.x, area.x + ex), area.right - ex)
    this.position.y =
      area.height <= ey * 2
        ? area.centerY
        : Math.min(Math.max(this.position.y, area.y + ey), area.bottom - ey)
    return this
  }

  /**
   * Rounds the position to a whole screen pixel. Call it every frame after
   * moving the camera so pixel art does not shimmer. It only makes sense when
   * {@link Camera2D.rotation} is 0.
   */
  snapToPixels(): this {
    this.position.x = Math.round(this.position.x * this.zoom) / this.zoom
    this.position.y = Math.round(this.position.y * this.zoom) / this.zoom
    return this
  }

  #extent(): [number, number] {
    const halfWidth = this.#width / (2 * this.zoom)
    const halfHeight = this.#height / (2 * this.zoom)
    const cos = Math.abs(Math.cos(this.rotation))
    const sin = Math.abs(Math.sin(this.rotation))
    return [cos * halfWidth + sin * halfHeight, sin * halfWidth + cos * halfHeight]
  }
}
