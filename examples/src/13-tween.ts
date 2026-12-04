/**
 * Tweens, easing and timers.
 *
 * A `Tween` moves numeric properties of any object toward target values. A
 * `Timers` object runs code after a delay. Both are driven by your game loop,
 * so they pause and slow down with the game. This example runs them for three
 * simulated seconds at 60 frames per second.
 *
 * Run it with `bun run tween` from the repository root.
 */
import assert from 'node:assert/strict'
import { Timers, Tweens, cubicBezier, easings } from '@lintel/tween'

const tweens = new Tweens()
const timers = new Timers()

const popup = { y: 0, alpha: 0 }
const log: string[] = []

// Slide a notification in with a little overshoot, then fade it out later.
tweens.to(popup, { y: -40, alpha: 1 }, {
  duration: 0.5,
  easing: 'backOut',
  onComplete: () => log.push('shown')
})
timers.after(2, () => {
  tweens.to(popup, { alpha: 0 }, { duration: 0.25, easing: 'linear', onComplete: () => log.push('hidden') })
})

// Your game loop calls these once per step.
for (let frame = 0; frame < 180; frame++) {
  tweens.update(1 / 60)
  timers.update(1 / 60)
}

assert.deepEqual(log, ['shown', 'hidden'])
assert.equal(popup.y, -40) // tweens always finish exactly on their target
assert.equal(popup.alpha, 0)
console.log(`The popup ended at y=${popup.y}, alpha=${popup.alpha}`)

// Curves are plain functions from progress to progress.
const bounce = easings.bounceOut(0.5)
const ease = cubicBezier(0.25, 0.1, 0.25, 1) // the CSS "ease" curve
assert.ok(Math.abs(bounce - 0.765625) < 1e-6)
console.log(`bounceOut(0.5) = ${bounce.toFixed(3)}, ease(0.5) = ${ease(0.5).toFixed(3)}`)

// Tweens can be awaited, which keeps cutscenes readable. This tween is driven
// by hand here, where a real game would use `tweens.update`.
const door = { angle: 0 }
const opening = tweens.to(door, { angle: 90 }, { duration: 1, easing: 'cubicInOut' })
tweens.update(1)
assert.equal(await opening.done, true)
assert.equal(door.angle, 90)
