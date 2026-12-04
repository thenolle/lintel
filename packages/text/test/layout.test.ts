import { describe, expect, test } from 'bun:test'
import { BitmapFont, layoutText } from '../src/index.ts'
import { FONT_JSON, FONT_TEXT } from './fixture.ts'

const font = BitmapFont.parse(FONT_TEXT)

describe('layoutText', () => {
  test('places characters along a line', () => {
    const layout = layoutText(font, 'AB')
    expect(layout.quads.map((q) => [q.x, q.y, q.width, q.height])).toEqual([
      [0, 1, 6, 8],
      [8, 1, 6, 8]
    ])
    expect(layout.width).toBe(14)
    expect(layout.height).toBe(10)
    expect(layout.lineCount).toBe(1)
  })

  test('applies kerning', () => {
    const layout = layoutText(font, 'AV')
    expect(layout.quads[1]?.x).toBe(5)
    expect(layout.width).toBe(12)
  })

  test('scales everything', () => {
    const layout = layoutText(font, 'A', { scale: 2 })
    expect(layout.quads[0]).toMatchObject({ x: 0, y: 2, width: 12, height: 16 })
    expect(layout.width).toBe(14)
    expect(layout.height).toBe(20)
  })

  test('breaks lines at new lines and numbers characters', () => {
    const layout = layoutText(font, 'A\nB')
    expect(layout.lineCount).toBe(2)
    expect(layout.height).toBe(20)
    expect(layout.quads[1]).toMatchObject({ y: 11, line: 1, index: 2 })
  })

  test('adds line spacing between lines only', () => {
    const layout = layoutText(font, 'A\nB', { lineSpacing: 3 })
    expect(layout.quads[1]?.y).toBe(14)
    expect(layout.height).toBe(23)
  })

  test('wraps at spaces', () => {
    const layout = layoutText(font, 'AB AB', { maxWidth: 20 })
    expect(layout.lineCount).toBe(2)
    expect(layout.quads.map((q) => q.line)).toEqual([0, 0, 1, 1])
    expect(layout.quads.map((q) => q.index)).toEqual([0, 1, 3, 4])
    expect(layout.lineWidths).toEqual([14, 14])
    expect(layout.width).toBe(14)
  })

  test('splits a word that is wider than the line', () => {
    const layout = layoutText(font, 'ABABAB', { maxWidth: 20 })
    expect(layout.lineCount).toBe(3)
    expect(layout.quads.map((q) => q.line)).toEqual([0, 0, 1, 1, 2, 2])
  })

  test('drops spaces at the wrap point', () => {
    const layout = layoutText(font, 'AB   AB', { maxWidth: 20 })
    expect(layout.lineCount).toBe(2)
    expect(layout.lineWidths).toEqual([14, 14])
  })

  test('aligns lines', () => {
    const right = layoutText(font, 'AB\nA', { align: 'right' })
    expect(right.quads.find((q) => q.line === 1)?.x).toBe(7)
    const center = layoutText(font, 'AB\nA', { align: 'center' })
    expect(center.quads.find((q) => q.line === 1)?.x).toBe(3.5)
    const wide = layoutText(font, 'A', { align: 'right', maxWidth: 30 })
    expect(wide.quads[0]?.x).toBe(23)
  })

  test('replaces missing characters and skips them without a fallback', () => {
    expect(layoutText(font, 'Z').quads[0]?.glyph.id).toBe(63)
    const bare = BitmapFont.parse({ ...FONT_JSON, chars: FONT_JSON.chars.filter((c) => c.id !== 63) })
    const layout = layoutText(bare, 'Z')
    expect(layout.quads).toEqual([])
    expect(layout.width).toBe(0)
  })

  test('treats Windows line endings as one break', () => {
    const layout = layoutText(font, 'A\r\nB')
    expect(layout.lineCount).toBe(2)
    expect(layout.quads[1]?.index).toBe(3)
  })

  test('an empty text is one empty line', () => {
    const layout = layoutText(font, '')
    expect(layout.quads).toEqual([])
    expect(layout.lineCount).toBe(1)
    expect(layout.width).toBe(0)
    expect(layout.height).toBe(10)
  })

  test('leaves spaces out of the quads but advances past them', () => {
    const layout = layoutText(font, 'A A')
    expect(layout.quads.length).toBe(2)
    expect(layout.quads[1]?.x).toBe(11)
  })
})
