/**
 * Input actions.
 *
 * Game code should ask "is jump pressed?" rather than "is Space pressed?".
 * An `ActionMap` connects names to inputs, so keyboard, mouse, gamepad and
 * on-screen controls all drive the same actions, and players can rebind them.
 *
 * Each simulation step: `input.poll()`, `actions.update()`, read your
 * actions, then `input.endTick()`.
 *
 * Run it with `bun run actions` from the repository root.
 */
import assert from 'node:assert/strict'
import {
  ActionMap,
  GamepadAxis,
  GamepadButton,
  Input,
  captureBinding,
  key,
  padAxis,
  padButton,
  virtual
} from '@lintel/input'

const pad = {
  index: 0,
  id: 'Example Pad',
  connected: true,
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  axes: [0, 0, 0, 0]
}
const input = new Input({ gamepadSource: () => [pad] })

// Every action lists the inputs that trigger it. The value of an action is
// the strongest of its bindings, so analog sticks give smooth 0 to 1 values
// while keys give exactly 0 or 1.
const actions = new ActionMap(input, {
  jump: [key('Space'), padButton(GamepadButton.South), virtual('jump')],
  left: [key('KeyA'), key('ArrowLeft'), padAxis(GamepadAxis.LeftX, -1), virtual('stick.x', -1)],
  right: [key('KeyD'), key('ArrowRight'), padAxis(GamepadAxis.LeftX, 1), virtual('stick.x', 1)],
  up: [key('KeyW'), key('ArrowUp'), padAxis(GamepadAxis.LeftY, -1), virtual('stick.y', -1)],
  down: [key('KeyS'), key('ArrowDown'), padAxis(GamepadAxis.LeftY, 1), virtual('stick.y', 1)]
})

function step(): void {
  input.poll()
  actions.update()
}

// --- A keyboard player -------------------------------------------------------
input.keyboard.press('KeyD')
step()
assert.equal(actions.isDown('right'), true)
assert.equal(actions.wasPressed('right'), true)
input.endTick()

// --- The same game on a gamepad ----------------------------------------------
input.keyboard.release('KeyD')
pad.axes = [0.575, 0, 0, 0] // stick half way: the dead zone leaves a value of 0.5
step()
console.log(`Stick value: ${actions.value('right').toFixed(2)}`)
assert.ok(Math.abs(actions.value('right') - 0.5) < 1e-6)
input.endTick()

// --- A phone player ----------------------------------------------------------
// An on-screen thumbstick and button write named values. A real touch UI
// calls these from its pointer handlers.
pad.axes = [0, 0, 0, 0]
input.virtual.set('stick.x', -1)
input.virtual.press('jump')
step()
assert.equal(actions.isDown('left'), true)
assert.equal(actions.wasPressed('jump'), true)
input.endTick()

// `vector` merges four actions into a movement vector no longer than 1.
input.virtual.set('stick.x', 0)
input.virtual.release('jump')
input.keyboard.press('KeyW')
input.keyboard.press('KeyD')
step()
const move = actions.vector('left', 'right', 'up', 'down')
assert.ok(Math.abs(move.length() - 1) < 1e-9)
console.log(`Moving (${move.x.toFixed(2)}, ${move.y.toFixed(2)})`)
input.endTick()

// --- Rebinding ---------------------------------------------------------------
// Wait for the player to press something, then bind it. Bindings are plain
// data, so they go straight into a settings file.
input.keyboard.releaseAll()
input.keyboard.press('KeyJ')
input.poll()
const captured = captureBinding(input)
assert.deepEqual(captured, key('KeyJ'))
if (captured) actions.setBindings('jump', [captured])
input.endTick()

const saved = JSON.stringify(actions)
const restored = new ActionMap(input, {
  jump: [],
  left: [],
  right: [],
  up: [],
  down: []
})
restored.load(JSON.parse(saved))
assert.deepEqual(restored.bindings('jump'), [key('KeyJ')])
console.log(`Saved ${saved.length} bytes of controls`)
