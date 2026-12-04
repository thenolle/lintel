import { describe, expect, test } from 'bun:test'
import { BitmapFont, FontError } from '../src/index.ts'
import { FONT_JSON, FONT_TEXT } from './fixture.ts'

describe('BitmapFont.parse', () => {
  const font = BitmapFont.parse(FONT_TEXT)

  test('reads the metrics and pages', () => {
    expect(font.face).toBe('Test Font')
    expect(font.size).toBe(10)
    expect(font.lineHeight).toBe(10)
    expect(font.base).toBe(8)
    expect(font.pages).toEqual(['font_0.png'])
    expect(font.glyphCount).toBe(6)
  })

  test('reads glyphs with texture coordinates', () => {
    const glyph = font.glyph(66)
    expect(glyph).toMatchObject({ id: 66, x: 6, y: 0, width: 6, height: 8, xOffset: 1, yOffset: 1, xAdvance: 7, page: 0 })
    expect(glyph?.frame.u0).toBeCloseTo(6 / 64, 9)
    expect(glyph?.frame.u1).toBeCloseTo(12 / 64, 9)
    expect(glyph?.frame.v0).toBe(0)
    expect(glyph?.frame.v1).toBeCloseTo(8 / 32, 9)
    expect(font.has(66)).toBe(true)
    expect(font.has(67)).toBe(false)
  })

  test('reads kerning pairs', () => {
    expect(font.kerning(65, 86)).toBe(-2)
    expect(font.kerning(86, 65)).toBe(0)
  })

  test('falls back to a question mark', () => {
    expect(font.lookup(90)?.id).toBe(63)
    expect(font.lookup(65)?.id).toBe(65)
  })

  test('knows how wide a space is', () => {
    expect(font.spaceAdvance).toBe(4)
    const noSpace = BitmapFont.parse({ ...FONT_JSON, chars: FONT_JSON.chars.filter((c) => c.id !== 32) })
    expect(noSpace.spaceAdvance).toBe(2.5)
  })

  test('reads the JSON format the same way', () => {
    const fromJson = BitmapFont.parse(JSON.stringify(FONT_JSON))
    expect(fromJson.glyphCount).toBe(font.glyphCount)
    expect(fromJson.kerning(65, 86)).toBe(-2)
    expect(fromJson.face).toBe('Test Font')
    expect(BitmapFont.parse(FONT_JSON).glyph(105)?.xAdvance).toBe(4)
  })

  test('accepts Windows line endings', () => {
    expect(BitmapFont.parse(FONT_TEXT.replaceAll('\n', '\r\n')).glyphCount).toBe(6)
  })

  test('parses hostile input quickly', () => {
    const inputs = ['0'.repeat(100_000), `info ${'0'.repeat(100_000)}`, `info face=${' '.repeat(100_000)}x`, `0${' '.repeat(100_000)}`]
    for (const input of inputs) {
      const start = performance.now()
      expect(() => BitmapFont.parse(input)).toThrow(FontError)
      expect(performance.now() - start).toBeLessThan(500)
    }
  })

  test('reads quoted values with spaces and empty values', () => {
    const parsed = BitmapFont.parse(FONT_TEXT.replace('face="Test Font"', 'face="A  B C" extra= other'))
    expect(parsed.face).toBe('A  B C')
  })

  test('rejects files that are not fonts', () => {
    expect(() => BitmapFont.parse('hello')).toThrow(FontError)
    expect(() => BitmapFont.parse('{"nope":1}')).toThrow('BMFont JSON')
    expect(() => BitmapFont.parse('{not json')).toThrow('not valid')
    expect(() => BitmapFont.parse(FONT_TEXT.replace('lineHeight=10', 'lineHeight=tall'))).toThrow('lineHeight')
    expect(() => BitmapFont.parse(FONT_TEXT.replace('scaleW=64', 'scaleW=0'))).toThrow(FontError)
  })
})
