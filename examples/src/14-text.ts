/**
 * Bitmap fonts and text layout.
 *
 * A bitmap font is an image of pre-drawn characters plus a file that says
 * where each one is. Any tool that exports the BMFont format works. This
 * example embeds a tiny font description, so it runs without images or a GPU.
 * In a page, `loadFont(device, '/fonts/pixel.fnt')` loads a real one.
 *
 * Run it with `bun run text` from the repository root.
 */
import assert from 'node:assert/strict'
import { Typewriter } from '@lintel/dialogue'
import { BitmapFont, drawText, layoutText } from '@lintel/text'
import type { SpriteSink } from '@lintel/text'

const font = BitmapFont.parse(`info face="Demo" size=10
common lineHeight=10 base=8 scaleW=64 scaleH=32 pages=1 packed=0
page id=0 file="demo_0.png"
chars count=3
char id=32 x=0 y=0 width=0 height=0 xoffset=0 yoffset=8 xadvance=4 page=0 chnl=15
char id=65 x=0 y=0 width=6 height=8 xoffset=0 yoffset=1 xadvance=7 page=0 chnl=15
char id=66 x=6 y=0 width=6 height=8 xoffset=1 yoffset=1 xadvance=7 page=0 chnl=15
`)

// Layout is plain math, so you can size panels and buttons around text
// before drawing anything.
const layout = layoutText(font, 'AB AB AB AB', { maxWidth: 36, align: 'center' })
console.log(`Wrapped into ${layout.lineCount} lines, ${layout.width}×${layout.height}`)
assert.equal(layout.lineCount, 2)

// Drawing goes to any sprite sink. A `SpriteBatch` is the real one, and this
// stand-in just counts.
let drawn = 0
const counter: SpriteSink = { draw: () => drawn++ }
const texture = {} as never // a loaded `Texture` in a real game

// The typewriter's `visibleCount` lines up with the characters' positions, so
// the two work together with no extra code.
const typewriter = new Typewriter({ charsPerSecond: 10 }).start('AB AB')
typewriter.update(0.3)
drawText(counter, font, [texture], typewriter.text, 8, 8, { visibleCount: typewriter.visibleCount })
assert.equal(drawn, 2) // "A" and "B"; the space is not drawn

// Centering a block of text on a point:
drawn = 0
drawText(counter, font, [texture], 'AB', 160, 90, { anchorX: 0.5, anchorY: 0.5, snap: true })
assert.equal(drawn, 2)
