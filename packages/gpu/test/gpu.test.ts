import { describe, expect, test } from 'bun:test'
import { Gpu, GpuUnsupportedError } from '../src/index.ts'

interface Fakes {
  gpu: GPU
  canvas: HTMLCanvasElement
  configured: GPUCanvasConfiguration[]
  submitted: unknown[][]
  destroyed: () => boolean
  loseDevice: (reason: string, message: string) => void
  uncaptured: (message: string) => void
  setCssSize: (width: number, height: number) => void
}

function makeFakes(overrides: { adapter?: null; failDevice?: boolean; noContext?: boolean } = {}): Fakes {
  const configured: GPUCanvasConfiguration[] = []
  const submitted: unknown[][] = []
  let destroyed = false
  let resolveLost: (info: { reason: string; message: string }) => void = () => {}
  const listeners: Array<(event: unknown) => void> = []

  const device = {
    limits: { maxTextureDimension2D: 8192 },
    lost: new Promise((resolve) => {
      resolveLost = resolve
    }),
    queue: { submit: (buffers: unknown[]) => submitted.push(buffers) },
    addEventListener: (_type: string, listener: (event: unknown) => void) => listeners.push(listener),
    createCommandEncoder: () => ({ finish: () => 'commands' }),
    destroy: () => {
      destroyed = true
    }
  }

  const adapter = {
    requestDevice: async () => {
      if (overrides.failDevice) throw new Error('no device')
      return device
    }
  }

  const context = {
    configure: (configuration: GPUCanvasConfiguration) => configured.push(configuration),
    getCurrentTexture: () => ({ createView: () => 'view' })
  }

  const canvas = {
    width: 0,
    height: 0,
    clientWidth: 400,
    clientHeight: 300,
    getContext: () => (overrides.noContext ? null : context)
  }

  const gpu = {
    requestAdapter: async () => (overrides.adapter === null ? null : adapter),
    getPreferredCanvasFormat: () => 'bgra8unorm'
  }

  return {
    gpu: gpu as unknown as GPU,
    canvas: canvas as unknown as HTMLCanvasElement,
    configured,
    submitted,
    destroyed: () => destroyed,
    loseDevice: (reason, message) => resolveLost({ reason, message }),
    uncaptured: (message) => {
      for (const listener of listeners) listener({ error: { message } })
    },
    setCssSize: (width, height) => {
      canvas.clientWidth = width
      canvas.clientHeight = height
    }
  }
}

describe('Gpu.create', () => {
  test('explains when WebGPU is missing', async () => {
    const fakes = makeFakes()
    const error = await Gpu.create({ canvas: fakes.canvas, gpu: null }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GpuUnsupportedError)
    expect((error as GpuUnsupportedError).reason).toBe('no-webgpu')
  })

  test('reports a missing adapter', async () => {
    const fakes = makeFakes({ adapter: null })
    const error = await Gpu.create({ canvas: fakes.canvas, gpu: fakes.gpu }).catch((e: unknown) => e)
    expect((error as GpuUnsupportedError).reason).toBe('no-adapter')
  })

  test('reports a device failure with its cause', async () => {
    const fakes = makeFakes({ failDevice: true })
    const error = (await Gpu.create({ canvas: fakes.canvas, gpu: fakes.gpu }).catch(
      (e: unknown) => e
    )) as GpuUnsupportedError
    expect(error.reason).toBe('device-failed')
    expect((error.cause as Error).message).toBe('no device')
  })

  test('reports a missing canvas context', async () => {
    const fakes = makeFakes({ noContext: true })
    const error = await Gpu.create({ canvas: fakes.canvas, gpu: fakes.gpu }).catch((e: unknown) => e)
    expect((error as GpuUnsupportedError).reason).toBe('no-context')
  })

  test('configures the canvas and sizes it', async () => {
    const fakes = makeFakes()
    const gpu = await Gpu.create({ canvas: fakes.canvas, gpu: fakes.gpu, pixelRatio: () => 2 })
    expect(gpu.format).toBe('bgra8unorm')
    expect(fakes.configured[0]?.format).toBe('bgra8unorm')
    expect(fakes.configured[0]?.alphaMode).toBe('opaque')
    expect(gpu.width).toBe(800)
    expect(gpu.height).toBe(600)
  })

  test('honors an explicit format and alpha mode', async () => {
    const fakes = makeFakes()
    await Gpu.create({
      canvas: fakes.canvas,
      gpu: fakes.gpu,
      format: 'rgba8unorm',
      alphaMode: 'premultiplied'
    })
    expect(fakes.configured[0]?.format).toBe('rgba8unorm')
    expect(fakes.configured[0]?.alphaMode).toBe('premultiplied')
  })
})

describe('Gpu behavior', () => {
  test('resize emits only when the size changes', async () => {
    const fakes = makeFakes()
    const gpu = await Gpu.create({ canvas: fakes.canvas, gpu: fakes.gpu, pixelRatio: () => 1 })
    const sizes: Array<{ width: number; height: number }> = []
    gpu.events.on('resize', (size) => sizes.push(size))

    expect(gpu.resize()).toBe(false)
    fakes.setCssSize(640, 480)
    expect(gpu.resize()).toBe(true)
    expect(sizes).toEqual([{ width: 640, height: 480 }])
  })

  test('caps the pixel ratio', async () => {
    const fakes = makeFakes()
    const gpu = await Gpu.create({
      canvas: fakes.canvas,
      gpu: fakes.gpu,
      pixelRatio: () => 3,
      maxPixelRatio: 1.5
    })
    expect(gpu.width).toBe(600)
  })

  test('frame records and submits one command buffer', async () => {
    const fakes = makeFakes()
    const gpu = await Gpu.create({ canvas: fakes.canvas, gpu: fakes.gpu, pixelRatio: () => 1 })
    let received: { view: unknown; width: number; height: number } | undefined
    gpu.frame((frame) => {
      received = frame
    })
    expect(received?.view).toBe('view')
    expect(received?.width).toBe(400)
    expect(fakes.submitted).toEqual([['commands']])
  })

  test('reports a lost device and stops rendering', async () => {
    const fakes = makeFakes()
    const gpu = await Gpu.create({ canvas: fakes.canvas, gpu: fakes.gpu })
    const events: Array<{ reason: string; message: string }> = []
    gpu.events.on('lost', (info) => events.push(info))

    fakes.loseDevice('unknown', 'driver reset')
    await Promise.resolve()
    expect(events).toEqual([{ reason: 'unknown', message: 'driver reset' }])
    expect(gpu.unusable).toBe(true)

    gpu.frame(() => {
      throw new Error('should not run')
    })
    expect(fakes.submitted.length).toBe(0)
  })

  test('forwards uncaptured GPU errors', async () => {
    const fakes = makeFakes()
    const gpu = await Gpu.create({ canvas: fakes.canvas, gpu: fakes.gpu })
    const messages: string[] = []
    gpu.events.on('error', ({ message }) => messages.push(message))
    fakes.uncaptured('validation failed')
    expect(messages).toEqual(['validation failed'])
  })

  test('destroy releases the device and is idempotent', async () => {
    const fakes = makeFakes()
    const gpu = await Gpu.create({ canvas: fakes.canvas, gpu: fakes.gpu })
    gpu.destroy()
    gpu.destroy()
    expect(fakes.destroyed()).toBe(true)
    expect(gpu.unusable).toBe(true)
  })

  test('observeResize is harmless without ResizeObserver', async () => {
    const fakes = makeFakes()
    const gpu = await Gpu.create({ canvas: fakes.canvas, gpu: fakes.gpu })
    expect(() => gpu.observeResize()()).not.toThrow()
  })
})
