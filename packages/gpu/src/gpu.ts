import { Emitter } from '@lintel/core'
import { computeBackbufferSize } from './size.ts'

/** Why WebGPU could not be started. */
export type GpuUnsupportedReason = 'no-webgpu' | 'no-adapter' | 'no-context' | 'device-failed'

/**
 * Thrown by {@link Gpu.create} when WebGPU is not available. The message is
 * written for players, so it is safe to show on the page.
 */
export class GpuUnsupportedError extends Error {
  /** What went wrong. */
  readonly reason: GpuUnsupportedReason

  /**
   * @param reason - What went wrong.
   * @param message - A readable explanation.
   * @param cause - The underlying error, if any.
   */
  constructor(reason: GpuUnsupportedReason, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'GpuUnsupportedError'
    this.reason = reason
  }
}

/** Options for {@link Gpu.create}. */
export interface GpuOptions {
  /** The canvas to draw on. */
  canvas: HTMLCanvasElement
  /** Which GPU to prefer on machines with more than one. */
  powerPreference?: GPUPowerPreference
  /** How the canvas is blended with the page. Defaults to `'opaque'`. */
  alphaMode?: GPUCanvasAlphaMode
  /** The canvas texture format. Defaults to the platform's preferred format. */
  format?: GPUTextureFormat
  /** The highest pixel ratio to render at. Defaults to `2`. */
  maxPixelRatio?: number
  /** Optional GPU features to enable. */
  requiredFeatures?: GPUFeatureName[]
  /** Limits to raise above the defaults. */
  requiredLimits?: Record<string, number>
  /** A name shown in browser debugging tools. */
  label?: string
  /**
   * The WebGPU entry point. Defaults to `navigator.gpu`. Pass `null` to
   * behave as if WebGPU were missing.
   */
  gpu?: GPU | null
  /** Reads the screen's pixel ratio. Defaults to `window.devicePixelRatio`. */
  pixelRatio?: () => number
}

/** What a frame callback receives. */
export interface GpuFrame {
  /** Records commands for this frame. */
  readonly encoder: GPUCommandEncoder
  /** The canvas texture to render into. */
  readonly view: GPUTextureView
  /** The canvas width in pixels. */
  readonly width: number
  /** The canvas height in pixels. */
  readonly height: number
}

/** Events emitted by {@link Gpu}. */
export interface GpuEvents {
  /** The canvas drawing surface changed size. */
  resize: { width: number; height: number }
  /** The device was lost, for example after a driver reset. */
  lost: { reason: string; message: string }
  /** The GPU reported an error that nothing else handled. */
  error: { message: string }
}

/**
 * A ready-to-use WebGPU device bound to a canvas.
 *
 * Create it with {@link Gpu.create}. It keeps the canvas's pixel size in step
 * with how large the canvas is displayed, and wraps the per-frame boilerplate.
 *
 * @example
 * ```ts
 * const gpu = await Gpu.create({ canvas })
 * gpu.observeResize()
 *
 * function render() {
 *   gpu.frame(({ encoder, view }) => {
 *     const pass = encoder.beginRenderPass({
 *       colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue:  }][0][1]
 *     })
 *     pass.end()
 *   })
 * }
 * ```
 */
export class Gpu {
  /** The adapter the device came from. */
  readonly adapter: GPUAdapter
  /** The device. Use it to create buffers, textures and pipelines. */
  readonly device: GPUDevice
  /** The canvas context. */
  readonly context: GPUCanvasContext
  /** The canvas. */
  readonly canvas: HTMLCanvasElement
  /** The canvas texture format. Use it when creating render pipelines. */
  readonly format: GPUTextureFormat
  /** Emits `resize`, `lost` and `error`. */
  readonly events = new Emitter<GpuEvents>()

  readonly #maxPixelRatio: number
  readonly #pixelRatio: () => number
  #destroyed = false
  #lost = false

  private constructor(
    adapter: GPUAdapter,
    device: GPUDevice,
    context: GPUCanvasContext,
    canvas: HTMLCanvasElement,
    format: GPUTextureFormat,
    maxPixelRatio: number,
    pixelRatio: () => number
  ) {
    this.adapter = adapter
    this.device = device
    this.context = context
    this.canvas = canvas
    this.format = format
    this.#maxPixelRatio = maxPixelRatio
    this.#pixelRatio = pixelRatio
  }

  /**
   * Starts WebGPU on a canvas.
   *
   * @param options - The canvas and device preferences.
   * @throws {GpuUnsupportedError} If the browser, the GPU or the canvas cannot do WebGPU.
   */
  static async create(options: GpuOptions): Promise<Gpu> {
    const entry = options.gpu === undefined ? (typeof navigator !== 'undefined' ? navigator.gpu : undefined) : options.gpu
    if (!entry) {
      throw new GpuUnsupportedError(
        'no-webgpu',
        'This browser does not support WebGPU. Try a recent version of Chrome, Edge, Safari or Firefox.'
      )
    }

    const adapterOptions: GPURequestAdapterOptions = {}
    if (options.powerPreference) adapterOptions.powerPreference = options.powerPreference
    const adapter = await entry.requestAdapter(adapterOptions)
    if (!adapter) {
      throw new GpuUnsupportedError('no-adapter', 'No compatible graphics adapter was found.')
    }

    const deviceOptions: GPUDeviceDescriptor = {}
    if (options.label) deviceOptions.label = options.label
    if (options.requiredFeatures) deviceOptions.requiredFeatures = options.requiredFeatures
    if (options.requiredLimits) deviceOptions.requiredLimits = options.requiredLimits
    let device: GPUDevice
    try {
      device = await adapter.requestDevice(deviceOptions)
    } catch (error) {
      throw new GpuUnsupportedError('device-failed', 'The graphics device could not be created.', error)
    }

    const context = options.canvas.getContext('webgpu')
    if (!context) {
      throw new GpuUnsupportedError('no-context', 'The canvas could not start a WebGPU context.')
    }

    const format = options.format ?? entry.getPreferredCanvasFormat()
    context.configure({ device, format, alphaMode: options.alphaMode ?? 'opaque' })

    const pixelRatio =
      options.pixelRatio ?? ((): number => (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1))
    const gpu = new Gpu(adapter, device, context, options.canvas, format, options.maxPixelRatio ?? 2, pixelRatio)

    void device.lost.then((info) => {
      gpu.#lost = true
      gpu.events.emit('lost', { reason: info.reason, message: info.message })
    })
    device.addEventListener('uncapturederror', (event) => {
      gpu.events.emit('error', { message: (event as GPUUncapturedErrorEvent).error.message })
    })

    gpu.resize()
    return gpu
  }

  /** The canvas width in pixels. */
  get width(): number {
    return this.canvas.width
  }

  /** The canvas height in pixels. */
  get height(): number {
    return this.canvas.height
  }

  /** `true` after the device was lost or {@link Gpu.destroy} was called. */
  get unusable(): boolean {
    return this.#lost || this.#destroyed
  }

  /**
   * Matches the canvas's drawing surface to the size it is displayed at.
   * Emits `resize` when the size changed.
   *
   * @returns `true` if the size changed.
   */
  resize(): boolean {
    const { width, height } = computeBackbufferSize(
      this.canvas.clientWidth,
      this.canvas.clientHeight,
      this.#pixelRatio(),
      this.#maxPixelRatio,
      this.device.limits.maxTextureDimension2D
    )
    if (width === this.canvas.width && height === this.canvas.height) return false
    this.canvas.width = width
    this.canvas.height = height
    this.events.emit('resize', { width, height })
    return true
  }

  /**
   * Calls {@link Gpu.resize} whenever the canvas changes size or the page is
   * zoomed. Does nothing where `ResizeObserver` is missing.
   *
   * @returns A function that stops observing.
   */
  observeResize(): () => void {
    if (typeof ResizeObserver === 'undefined') return () => {}
    const observer = new ResizeObserver(() => {
      this.resize()
    })
    try {
      observer.observe(this.canvas, { box: 'device-pixel-content-box' })
    } catch {
      observer.observe(this.canvas)
    }
    return () => observer.disconnect()
  }

  /**
   * Records and submits one frame. Does nothing if the device is gone.
   *
   * @param draw - Records commands into the encoder, rendering into `view`.
   */
  frame(draw: (frame: GpuFrame) => void): void {
    if (this.unusable) return
    const encoder = this.device.createCommandEncoder({ label: 'frame' })
    const view = this.context.getCurrentTexture().createView()
    draw({ encoder, view, width: this.canvas.width, height: this.canvas.height })
    this.device.queue.submit([encoder.finish()])
  }

  /** Releases the device and removes every event listener. */
  destroy(): void {
    if (this.#destroyed) return
    this.#destroyed = true
    this.events.clear()
    this.device.destroy()
  }
}
