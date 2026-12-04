/**
 * The fixed-timestep game loop.
 *
 * `update` always receives the same step (1/60 s by default), so gameplay and
 * physics behave identically on any display. `render` runs once per frame
 * and receives `alpha`, the fraction of a step left over, which lets you
 * draw smoothly between two simulation states.
 *
 * This example uses `advance` to feed in frame times by hand, so it runs
 * instantly without a browser. In an app, call `loop.start()` instead and the
 * loop drives itself with `requestAnimationFrame`:
 *
 *   const loop = new GameLoop({ update, render })
 *   loop.start()
 *
 * Run it with `bun run loop` from the repository root.
 */
import assert from 'node:assert/strict'
import { GameLoop } from '@lintel/core'

let previousX = 0
let x = 0
const speed = 60 // units per second
const drawn: number[] = []

const loop = new GameLoop({
  update(step) {
    previousX = x // keep the last state so render can blend with it
    x += speed * step
  },
  render(alpha) {
    drawn.push(previousX + (x - previousX) * alpha)
  }
})

// A 30 Hz display: every frame is two simulation steps long.
for (let frame = 0; frame < 10; frame++) loop.advance(1 / 30)
assert.equal(loop.ticks, 20)
assert.equal(loop.frames, 10)
assert.ok(Math.abs(loop.elapsed - 20 / 60) < 1e-9)
console.log(`Simulated ${loop.elapsed.toFixed(3)} s in ${loop.frames} frames`)

// A 144 Hz display: most frames run no update at all, yet render still moves
// smoothly because `alpha` interpolates between the last two states.
drawn.length = 0
for (let frame = 0; frame < 6; frame++) loop.advance(1 / 144)
assert.equal(drawn.length, 6)
assert.ok(drawn.every((value, i) => i === 0 || value >= (drawn[i - 1] as number)))

// Long hitches are capped, so a stalled tab does not trigger a burst of
// catch-up updates. The cap is `maxFrameTime`, 0.25 s by default.
const before = loop.ticks
loop.advance(30)
assert.equal(loop.ticks - before, 15)

// `timeScale` changes the simulation speed: 0.5 is slow motion.
const slow = new GameLoop({ update() {}, timeScale: 0.5 })
slow.advance(0.1)
assert.equal(slow.ticks, 3)

// While `paused` is true the simulation stands still but frames still render,
// which is what a pause menu needs.
slow.paused = true
slow.advance(0.1)
assert.equal(slow.ticks, 3)
assert.equal(slow.frames, 2)
