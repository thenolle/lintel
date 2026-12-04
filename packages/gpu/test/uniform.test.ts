import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { UniformBuffer, UniformData, UniformLayout } from '../src/index.ts'

describe('UniformLayout', () => {
  test('follows the WGSL alignment rules', () => {
    const layout = new UniformLayout({
      viewProjection: 'mat4x4f',
      cameraPosition: 'vec3f',
      time: 'f32',
      tint: 'vec4f',
      lights: { type: 'vec4f', count: 4 }
    })
    const offsets = Object.fromEntries(layout.entries.map((e) => [e.name, e.offset]))
    expect(offsets).toEqual({
      viewProjection: 0,
      cameraPosition: 64,
      time: 76,
      tint: 80,
      lights: 96
    })
    expect(layout.byteSize).toBe(160)
  })

  test('aligns vec2f to 8 bytes and pads the block to 16', () => {
    const layout = new UniformLayout({ a: 'f32', b: 'vec2f', c: 'f32' })
    expect(layout.entry('b').offset).toBe(8)
    expect(layout.entry('c').offset).toBe(16)
    expect(layout.byteSize).toBe(32)
    expect(new UniformLayout({ a: 'f32' }).byteSize).toBe(16)
  })

  test('gives mat4x4f arrays a 64-byte stride', () => {
    const layout = new UniformLayout({ bones: { type: 'mat4x4f', count: 3 } })
    expect(layout.entry('bones').stride).toBe(64)
    expect(layout.byteSize).toBe(192)
  })

  test('generates a WGSL struct', () => {
    const layout = new UniformLayout({
      time: 'f32',
      tint: 'vec4f',
      lights: { type: 'vec4f', count: 2 }
    })
    expect(layout.wgsl('Frame')).toBe(
      'struct Frame {\n  time: f32,\n  tint: vec4f,\n  lights: array<vec4f, 2>,\n}'
    )
  })

  test('rejects invalid schemas', () => {
    expect(() => new UniformLayout({})).toThrow(TypeError)
    expect(() => new UniformLayout({ 'bad name': 'f32' })).toThrow('Invalid uniform field name')
    expect(() => new UniformLayout({ a: { type: 'vec4f', count: 0 } })).toThrow(RangeError)
    expect(() => new UniformLayout({ a: 'f32' }).wgsl('1bad')).toThrow(TypeError)
    expect(() => new UniformLayout({ a: 'f32' }).entry('missing' as never)).toThrow('Unknown uniform field')
  })
})

describe('UniformData', () => {
  const layout = new UniformLayout({
    viewProjection: 'mat4x4f',
    cameraPosition: 'vec3f',
    time: 'f32',
    tint: 'vec4f',
    count: 'u32',
    offset: 'i32',
    lights: { type: 'vec4f', count: 2 }
  })

  test('writes numbers, arrays and typed arrays', () => {
    const data = new UniformData(layout)
    data.set('time', 1.5)
    data.set('tint', [1, 0.5, 0.25, 1])
    data.set('viewProjection', new Float32Array(16).fill(2))
    expect(data.read('time')).toEqual([1.5])
    expect(data.read('tint')).toEqual([1, 0.5, 0.25, 1])
    expect(data.read('viewProjection')[15]).toBe(2)
  })

  test('writes vector, color and matrix objects', () => {
    const data = new UniformData(layout)
    data.set('cameraPosition', { x: 1, y: 2, z: 3 })
    data.set('tint', { r: 0.2, g: 0.4, b: 0.6 })
    data.set('viewProjection', { elements: new Float32Array(16).fill(7) })
    expect(data.read('cameraPosition')).toEqual([1, 2, 3])
    expect(data.read('tint')[3]).toBe(1)
    expect(data.read('viewProjection')[0]).toBe(7)
  })

  test('does not overwrite the float that shares a vec3f slot', () => {
    const data = new UniformData(layout)
    data.set('time', 9)
    data.set('cameraPosition', [1, 2, 3])
    expect(data.read('time')).toEqual([9])
  })

  test('stores integers as integers', () => {
    const data = new UniformData(layout)
    data.set('count', 4_000_000_000)
    data.set('offset', -5)
    expect(data.read('count')).toEqual([4_000_000_000])
    expect(data.read('offset')).toEqual([-5])
  })

  test('writes array elements by index', () => {
    const data = new UniformData(layout)
    data.set('lights', [1, 2, 3, 4], 0)
    data.set('lights', [5, 6, 7, 8], 1)
    expect(data.read('lights', 1)).toEqual([5, 6, 7, 8])
    expect(data.read('lights', 0)).toEqual([1, 2, 3, 4])
    expect(() => data.set('lights', [0, 0, 0, 0], 2)).toThrow(RangeError)
    expect(() => data.set('time', 1, 1)).toThrow(RangeError)
  })

  test('rejects values of the wrong shape', () => {
    const data = new UniformData(layout)
    expect(() => data.set('tint', 1)).toThrow(RangeError)
    expect(() => data.set('tint', [1, 2, 3])).toThrow('needs 4 values')
    expect(() => data.set('cameraPosition', { x: 1, y: 2 })).toThrow('z component')
    expect(() => data.set('time', { x: 1, y: 2 })).toThrow(RangeError)
    expect(() => data.set('viewProjection', { x: 1, y: 2, z: 3, w: 4 })).toThrow(RangeError)
    expect(() => data.set('cameraPosition', { r: 1, g: 1, b: 1 })).not.toThrow()
    expect(() => data.set('time', { r: 1, g: 1, b: 1 })).toThrow(RangeError)
  })

  test('tracks whether data needs uploading', () => {
    const data = new UniformData(layout)
    expect(data.dirty).toBe(true)
    data.clearDirty()
    expect(data.dirty).toBe(false)
    data.set('time', 2)
    expect(data.dirty).toBe(true)
  })
})

describe('UniformBuffer', () => {
  const globals = globalThis as unknown as { GPUBufferUsage?: { UNIFORM: number; COPY_DST: number } }

  beforeEach(() => {
    globals.GPUBufferUsage = { UNIFORM: 64, COPY_DST: 8 }
  })
  afterEach(() => {
    delete globals.GPUBufferUsage
  })

  test('creates a buffer of the right size and uploads only changes', () => {
    const writes: Array<{ offset: number; size: number }> = []
    const created: GPUBufferDescriptor[] = []
    let destroyed = false
    const device = {
      createBuffer(descriptor: GPUBufferDescriptor) {
        created.push(descriptor)
        return { destroy: () => (destroyed = true) }
      },
      queue: {
        writeBuffer(_buffer: unknown, offset: number, data: ArrayBuffer) {
          writes.push({ offset, size: data.byteLength })
        }
      }
    } as unknown as GPUDevice

    const layout = new UniformLayout({ time: 'f32', tint: 'vec4f' })
    const uniforms = new UniformBuffer(device, layout, 'frame')
    expect(created[0]).toEqual({ label: 'frame', size: 32, usage: 72 })

    uniforms.set('time', 1)
    expect(uniforms.upload()).toBe(true)
    expect(uniforms.upload()).toBe(false)
    uniforms.set('tint', [1, 1, 1, 1])
    expect(uniforms.upload()).toBe(true)
    expect(writes).toEqual([
      { offset: 0, size: 32 },
      { offset: 0, size: 32 }
    ])

    uniforms.destroy()
    expect(destroyed).toBe(true)
  })
})
