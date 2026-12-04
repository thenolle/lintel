import { describe, expect, test } from 'bun:test'
import type { SpriteOptions, Texture } from '@lintel/render'
import { BitmapFont, drawText, loadFont } from '../src/index.ts'
import type { SpriteSink } from '../src/index.ts'
import { FONT_TEXT } from './fixture.ts'

const font = BitmapFont.parse(FONT_TEXT)
const texture = { name: 'page' } as unknown as Texture

interface Call {
  texture: Texture
  x: number
  y: number
  options: SpriteOptions
}

function recorder(): { sink: SpriteSink; calls: Call[] } {
  const calls: Call[] = []
  return {
    calls,
    sink: {
      draw(drawn, x, y, options) {
        calls.push({ texture: drawn, x, y, options: { ...options } })
      }
    }
  }
}

describe('drawText', () => {
  test('draws each character from its frame', () => {
    const { sink, calls } = recorder()
    const layout = drawText(sink, font, [texture], 'AB', 100, 50)
    expect(calls.map((c) => [c.x, c.y])).toEqual([
      [100, 51],
      [108, 51]
    ])
    expect(calls[0]?.texture).toBe(texture)
    expect(calls[0]?.options).toMatchObject({ width: 6, height: 8, pivotX: 0, pivotY: 0 })
    expect(calls[0]?.options.frame?.name).toBe('A')
    expect(calls[1]?.options.frame?.name).toBe('B')
    expect(layout.width).toBe(14)
  })

  test('anchors the block on its position', () => {
    const { sink, calls } = recorder()
    drawText(sink, font, [texture], 'AB', 100, 50, { anchorX: 0.5, anchorY: 1 })
    expect(calls[0]?.x).toBe(93)
    expect(calls[0]?.y).toBe(41)
  })

  test('snaps positions to whole numbers', () => {
    const { sink, calls } = recorder()
    drawText(sink, font, [texture], 'AB', 0.4, 0.4, { snap: true })
    expect(calls.map((c) => [c.x, c.y])).toEqual([
      [0, 1],
      [8, 1]
    ])
  })

  test('tints the text', () => {
    const { sink, calls } = recorder()
    drawText(sink, font, [texture], 'A', 0, 0, { color: { r: 1, g: 0, b: 0 } })
    expect(calls[0]?.options.color).toEqual({ r: 1, g: 0, b: 0 })
  })

  test('only draws characters before visibleCount', () => {
    const { sink, calls } = recorder()
    drawText(sink, font, [texture], 'AB AB', 0, 0, { visibleCount: 1 })
    expect(calls.length).toBe(1)
    drawText(sink, font, [texture], 'AB AB', 0, 0, { visibleCount: 4 })
    expect(calls.length).toBe(1 + 3)
  })

  test('draws the shadow first', () => {
    const { sink, calls } = recorder()
    const shadow = { x: 1, y: 2, color: { r: 0, g: 0, b: 0, a: 0.5 } }
    drawText(sink, font, [texture], 'A', 10, 10, { shadow, color: { r: 1, g: 1, b: 1 } })
    expect(calls.length).toBe(2)
    expect([calls[0]?.x, calls[0]?.y]).toEqual([11, 13])
    expect(calls[0]?.options.color).toEqual(shadow.color)
    expect([calls[1]?.x, calls[1]?.y]).toEqual([10, 11])
    expect(calls[1]?.options.color).toEqual({ r: 1, g: 1, b: 1 })
  })

  test('skips characters whose page has no texture', () => {
    const { sink, calls } = recorder()
    drawText(sink, font, [], 'AB', 0, 0)
    expect(calls).toEqual([])
  })
})

describe('loadFont', () => {
  test('downloads the font and loads its pages beside it', async () => {
    const original = globalThis.fetch
    globalThis.fetch = (async () => ({ ok: true, status: 200, statusText: 'OK', text: async () => FONT_TEXT })) as unknown as typeof fetch
    try {
      const requested: string[] = []
      const loaded = await loadFont({} as GPUDevice, 'https://example.com/fonts/test.fnt', {
        loadTexture: async (url) => {
          requested.push(url.href)
          return texture
        }
      })
      expect(loaded.font.glyphCount).toBe(6)
      expect(loaded.textures).toEqual([texture])
      expect(requested).toEqual(['https://example.com/fonts/font_0.png'])
    } finally {
      globalThis.fetch = original
    }
  })

  test('reports a failed download', async () => {
    const original = globalThis.fetch
    globalThis.fetch = (async () => ({ ok: false, status: 404, statusText: 'Not Found' })) as unknown as typeof fetch
    try {
      await expect(loadFont({} as GPUDevice, 'https://example.com/missing.fnt')).rejects.toThrow('404')
    } finally {
      globalThis.fetch = original
    }
  })
})
