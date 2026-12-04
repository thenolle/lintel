import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { Texture, getSampler, premultiplyPixels } from '../src/index.ts'

const globals = globalThis as unknown as {
  GPUTextureUsage?: { TEXTURE_BINDING: number; COPY_DST: number; RENDER_ATTACHMENT: number }
}

beforeEach(() => {
  globals.GPUTextureUsage = { TEXTURE_BINDING: 4, COPY_DST: 2, RENDER_ATTACHMENT: 16 }
})
afterEach(() => {
  delete globals.GPUTextureUsage
})

function makeDevice() {
  const textures: GPUTextureDescriptor[] = []
  const samplers: GPUSamplerDescriptor[] = []
  const writes: Array<{ data: Uint8Array; bytesPerRow: number | undefined; size: unknown }> = []
  const copies: Array<{ size: unknown; premultipliedAlpha: boolean | undefined }> = []
  let destroyed = 0

  const device = {
    createTexture(descriptor: GPUTextureDescriptor) {
      textures.push(descriptor)
      return { createView: () => 'view', destroy: () => destroyed++ }
    },
    createSampler(descriptor: GPUSamplerDescriptor) {
      samplers.push(descriptor)
      return { descriptor }
    },
    queue: {
      writeTexture(_target: unknown, data: Uint8Array, layout: GPUTexelCopyBufferLayout, size: unknown) {
        writes.push({ data, bytesPerRow: layout.bytesPerRow, size })
      },
      copyExternalImageToTexture(_source: unknown, destination: { premultipliedAlpha?: boolean }, size: unknown) {
        copies.push({ size, premultipliedAlpha: destination.premultipliedAlpha })
      }
    }
  }
  return { device: device as unknown as GPUDevice, textures, samplers, writes, copies, destroyed: () => destroyed }
}

describe('premultiplyPixels', () => {
  test('multiplies color by alpha', () => {
    const out = premultiplyPixels(new Uint8Array([255, 128, 0, 128, 10, 20, 30, 255, 200, 200, 200, 0]))
    expect(Array.from(out)).toEqual([128, 64, 0, 128, 10, 20, 30, 255, 0, 0, 0, 0])
  })

  test('does not change the input', () => {
    const input = new Uint8Array([255, 255, 255, 128])
    premultiplyPixels(input)
    expect(Array.from(input)).toEqual([255, 255, 255, 128])
  })
})

describe('getSampler', () => {
  test('shares samplers with the same settings', () => {
    const { device, samplers } = makeDevice()
    expect(getSampler(device)).toBe(getSampler(device, 'nearest', 'clamp-to-edge'))
    expect(getSampler(device, 'linear')).not.toBe(getSampler(device, 'nearest'))
    expect(samplers.length).toBe(2)
  })

  test('maps the filter and address modes', () => {
    const { device, samplers } = makeDevice()
    getSampler(device, 'linear', 'repeat')
    expect(samplers[0]).toMatchObject({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat'
    })
  })
})

describe('Texture', () => {
  test('fromPixels uploads premultiplied pixels', () => {
    const { device, textures, writes } = makeDevice()
    const texture = Texture.fromPixels(device, 1, 1, new Uint8Array([255, 255, 255, 128]), { label: 'dot' })

    expect(texture.width).toBe(1)
    expect(textures[0]).toMatchObject({ label: 'dot', size: [1, 1], format: 'rgba8unorm', usage: 22 })
    expect(Array.from(writes[0]?.data ?? [])).toEqual([128, 128, 128, 128])
    expect(writes[0]?.bytesPerRow).toBe(4)
  })

  test('the srgb option selects the sRGB format', () => {
    const { device, textures } = makeDevice()
    Texture.fromPixels(device, 1, 1, new Uint8Array(4), { srgb: true })
    expect(textures[0]?.format).toBe('rgba8unorm-srgb')
  })

  test('uses a nearest sampler by default and shares it', () => {
    const { device, samplers } = makeDevice()
    const a = Texture.fromPixels(device, 1, 1, new Uint8Array(4))
    const b = Texture.fromPixels(device, 1, 1, new Uint8Array(4))
    expect(a.sampler).toBe(b.sampler)
    expect(samplers[0]).toMatchObject({ magFilter: 'nearest' })
  })

  test('rejects data of the wrong length and invalid sizes', () => {
    const { device } = makeDevice()
    expect(() => Texture.fromPixels(device, 2, 2, new Uint8Array(8))).toThrow('Expected 16 bytes')
    expect(() => Texture.fromPixels(device, 0, 1, new Uint8Array(0))).toThrow(RangeError)
    expect(() => Texture.fromPixels(device, 1.5, 1, new Uint8Array(6))).toThrow(RangeError)
  })

  test('fromBitmap copies as premultiplied', () => {
    const { device, copies } = makeDevice()
    const bitmap = { width: 16, height: 8 } as unknown as ImageBitmap
    const texture = Texture.fromBitmap(device, bitmap)
    expect(texture.width).toBe(16)
    expect(texture.height).toBe(8)
    expect(copies[0]).toEqual({ size: [16, 8], premultipliedAlpha: true })
  })

  test('destroy frees the GPU texture', () => {
    const fakes = makeDevice()
    Texture.fromPixels(fakes.device, 1, 1, new Uint8Array(4)).destroy()
    expect(fakes.destroyed()).toBe(1)
  })
})
