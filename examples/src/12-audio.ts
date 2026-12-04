/**
 * Positional sound.
 *
 * `spatialize` works out how loud a sound is and where it sits between the
 * speakers, from the listener's and the source's positions. The engine uses
 * it for any sound played with `spatial` options, and it is plain math, so
 * it also runs here without a browser.
 *
 * Playing real sound needs a page. See `bun run audio-demo`.
 *
 * Run this file with `bun run audio` from the repository root.
 */
import assert from 'node:assert/strict'
import { spatialize } from '@lintel/audio'

// In a game you would write:
//
//   const audio = new AudioEngine()
//   audio.unlockOnInteraction()
//   await audio.loadAll({ torch: '/torch.ogg' })
//   audio.play('torch', { loop: true, spatial: { position: torch.position, maxDistance: 300 } })
//
//   // every frame
//   audio.listener.x = player.x
//   audio.listener.y = player.y
//   audio.update()

const listener = { x: 0, y: 0 }

const near = spatialize(listener, { x: 40, y: 0 }, 200)
console.log(`40 units to the right: volume ${near.gain.toFixed(2)}, pan ${near.pan.toFixed(2)}`)
assert.ok(Math.abs(near.gain - 0.8) < 1e-9)
assert.ok(Math.abs(near.pan - 0.4) < 1e-9)

// Anything at or beyond the maximum distance is silent.
assert.equal(spatialize(listener, { x: 200, y: 0 }, 200).gain, 0)

// A sound straight above or below is quieter but stays centered.
const above = spatialize(listener, { x: 0, y: -100 }, 200)
assert.equal(above.pan, 0)
assert.ok(above.gain > 0 && above.gain < 1)

// A steeper rolloff fades faster near the listener.
const steep = spatialize(listener, { x: 100, y: 0 }, 200, 2)
assert.ok(Math.abs(steep.gain - 0.25) < 1e-9)
