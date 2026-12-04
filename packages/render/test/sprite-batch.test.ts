import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { Mat4 } from '@lintel/math'
import { SPRITE_STRIDE, SpriteBatch } from '../src/index.ts'
import type { Texture } from '../src/index.ts'

const globals = globalThis as unknown as {
  GPUBufferUsage?: { UNIFORM: number; COPY_DST: number; VERTEX: number }
  GPUShaderStage?: { VERTEX: number; FRAGMENT: number }
}

beforeEach(() => {
  globals.GPUBufferUsage = { UNIFORM: 64, COPY_DST: 8, VERTEX: 32 }
  globals.GPUShaderStage = { VERTEX: 1, FRAGMENT: 2 }
})
afterEach(() => {
  delete globals.GPUBufferUsage
  delete globals.GPUShaderStage
})

function makeFakes() {
  const buffers: Array<{ size: number; usage: number; destroyed: boolean }> = []
  const writes: Array<{ size: number | undefined; offset: number | undefined; bytes: number }> = []
  const bindGroups: unknown[] = []
  const pipelines: GPURenderPipelineDescriptor[] = []

  const device = {
    createBuffer(descriptor: GPUBufferDescriptor) {
      const buffer = { size: descriptor.size, usage: descriptor.usage, destroyed: false, destroy() { this.destroyed = true } }
      buffers.push(buffer)
      return buffer
    },
    createBindGroupLayout: () => ({}),
    createBindGroup(descriptor: unknown) {
      bindGroups.push(descriptor)
      return { id: bindGroups.length }
    },
    createShaderModule: () => ({}),
    createPipelineLayout: () => ({}),
    createRenderPipeline(descriptor: GPURenderPipelineDescriptor) {
      pipelines.push(descriptor)
      return {}
    },
    queue: {
      writeBuffer(_buffer: unknown, _offset: number, data: ArrayBuffer, dataOffset?: number, size?: number) {
        writes.push({ size, offset: dataOffset, bytes: data.byteLength })
      }
    }
  }

  const calls: string[] = []
  const draws: number[][] = []
  const pass = {
    setPipeline: () => calls.push('pipeline'),
    setBindGroup: (index: number) => calls.push(`bind${index}`),
    setVertexBuffer: () => calls.push('vertices'),
    draw: (...args: number[]) => {
      calls.push('draw')
      draws.push(args)
    }
  }

  return {
    device: device as unknown as GPUDevice,
    pass: pass as unknown as GPURenderPassEncoder,
    buffers,
    writes,
    bindGroups,
    pipelines,
    calls,
    draws
  }
}

function fakeTexture(): Texture {
  return { view: 'view', sampler: 'sampler', width: 16, height: 16 } as unknown as Texture
}

describe('SpriteBatch', () => {
  test('merges sprites that share a texture into one draw call', () => {
    const fakes = makeFakes()
    const batch = new SpriteBatch(fakes.device, { format: 'bgra8unorm' })
    const a = fakeTexture()
    const b = fakeTexture()

    batch.begin(new Mat4())
    batch.draw(a, 0, 0).draw(a, 10, 0).draw(b, 20, 0).draw(a, 30, 0)
    batch.end(fakes.pass)

    expect(fakes.draws).toEqual([
      [6, 2, 0, 0],
      [6, 1, 0, 2],
      [6, 1, 0, 3]
    ])
    expect(batch.spriteCount).toBe(4)
    expect(batch.drawCalls).toBe(3)
  })

  test('uploads exactly the sprites that were drawn', () => {
    const fakes = makeFakes()
    const batch = new SpriteBatch(fakes.device, { format: 'bgra8unorm', capacity: 8 })
    batch.begin(new Mat4())
    batch.draw(fakeTexture(), 0, 0).draw(fakeTexture(), 1, 1)
    batch.end(fakes.pass)

    const upload = fakes.writes.find((write) => write.size === 2 * SPRITE_STRIDE)
    expect(upload?.offset).toBe(0)
  })

  test('uploads the camera matrix when a frame begins', () => {
    const fakes = makeFakes()
    const batch = new SpriteBatch(fakes.device, { format: 'bgra8unorm' })
    batch.begin(new Mat4())
    expect(fakes.writes.some((write) => write.bytes === 64)).toBe(true)
  })

  test('records the pipeline and bindings before drawing', () => {
    const fakes = makeFakes()
    const batch = new SpriteBatch(fakes.device, { format: 'bgra8unorm' })
    batch.begin(new Mat4()).draw(fakeTexture(), 0, 0)
    batch.end(fakes.pass)
    expect(fakes.calls).toEqual(['pipeline', 'bind0', 'vertices', 'bind1', 'draw'])
  })

  test('draws nothing when no sprites were added', () => {
    const fakes = makeFakes()
    const batch = new SpriteBatch(fakes.device, { format: 'bgra8unorm' })
    batch.begin(new Mat4())
    batch.end(fakes.pass)
    expect(fakes.calls).toEqual([])
    expect(batch.spriteCount).toBe(0)
    expect(batch.drawCalls).toBe(0)
  })

  test('begin discards sprites from the previous frame', () => {
    const fakes = makeFakes()
    const batch = new SpriteBatch(fakes.device, { format: 'bgra8unorm' })
    const texture = fakeTexture()

    batch.begin(new Mat4()).draw(texture, 0, 0).draw(texture, 1, 1)
    batch.end(fakes.pass)
    batch.begin(new Mat4()).draw(texture, 0, 0)
    batch.end(fakes.pass)

    expect(batch.spriteCount).toBe(1)
    expect(fakes.draws[fakes.draws.length - 1]).toEqual([6, 1, 0, 0])
  })

  test('creates one bind group per texture and reuses it', () => {
    const fakes = makeFakes()
    const batch = new SpriteBatch(fakes.device, { format: 'bgra8unorm' })
    const texture = fakeTexture()
    const before = fakes.bindGroups.length

    for (let frame = 0; frame < 3; frame++) {
      batch.begin(new Mat4()).draw(texture, 0, 0)
      batch.end(fakes.pass)
    }
    expect(fakes.bindGroups.length - before).toBe(1)
  })

  test('grows the GPU buffer when more sprites are drawn than fit', () => {
    const fakes = makeFakes()
    const batch = new SpriteBatch(fakes.device, { format: 'bgra8unorm', capacity: 2 })
    const texture = fakeTexture()

    batch.begin(new Mat4()).draw(texture, 0, 0)
    batch.end(fakes.pass)
    const instanceBuffers = (): typeof fakes.buffers => fakes.buffers.filter((buffer) => buffer.usage === 40)
    expect(instanceBuffers().length).toBe(1)
    expect(instanceBuffers()[0]?.size).toBe(2 * SPRITE_STRIDE)

    batch.begin(new Mat4())
    for (let i = 0; i < 5; i++) batch.draw(texture, i, 0)
    batch.end(fakes.pass)

    expect(instanceBuffers().length).toBe(2)
    expect(instanceBuffers()[0]?.destroyed).toBe(true)
    expect(instanceBuffers()[1]?.size).toBe(8 * SPRITE_STRIDE)
    expect(fakes.draws[fakes.draws.length - 1]).toEqual([6, 5, 0, 0])
  })

  test('configures blending for the chosen mode', () => {
    const alpha = makeFakes()
    new SpriteBatch(alpha.device, { format: 'bgra8unorm' })
    expect(alpha.pipelines[0]?.fragment?.targets).toEqual([
      {
        format: 'bgra8unorm',
        blend: {
          color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
        }
      }
    ])

    const additive = makeFakes()
    new SpriteBatch(additive.device, { format: 'bgra8unorm', blend: 'additive' })
    const target = additive.pipelines[0]?.fragment?.targets[0] as GPUColorTargetState
    expect(target.blend?.color.dstFactor).toBe('one')

    const opaque = makeFakes()
    new SpriteBatch(opaque.device, { format: 'bgra8unorm', blend: 'none' })
    expect(opaque.pipelines[0]?.fragment?.targets).toEqual([{ format: 'bgra8unorm' }])
  })

  test('describes the instance layout the shader expects', () => {
    const fakes = makeFakes()
    new SpriteBatch(fakes.device, { format: 'bgra8unorm' })
    const layout = fakes.pipelines[0]?.vertex.buffers?.[0] as GPUVertexBufferLayout
    expect(layout.arrayStride).toBe(48)
    expect(layout.stepMode).toBe('instance')
    expect(Array.from(layout.attributes).map((a) => [a.shaderLocation, a.offset, a.format])).toEqual([
      [0, 0, 'float32x2'],
      [1, 8, 'float32x2'],
      [2, 16, 'float32'],
      [3, 20, 'float32x2'],
      [4, 28, 'float32x4'],
      [5, 44, 'unorm8x4']
    ])
  })

  test('destroy frees the GPU buffers', () => {
    const fakes = makeFakes()
    const batch = new SpriteBatch(fakes.device, { format: 'bgra8unorm' })
    batch.begin(new Mat4()).draw(fakeTexture(), 0, 0)
    batch.end(fakes.pass)
    batch.destroy()
    expect(fakes.buffers.every((buffer) => buffer.destroyed)).toBe(true)
  })
})
