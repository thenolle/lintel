/**
 * Reading input.
 *
 * `Input` combines the keyboard, mouse, touch screen and gamepads. In a page
 * you connect it to your canvas with `input.attach(canvas)`. Here the devices
 * are fed by hand, which is also how you would drive them from on-screen
 * controls or a recorded replay, so the example runs without a browser.
 *
 * The pattern for every game: call `poll()` at the start of each simulation
 * step, read what you need, then call `endTick()`. "Was pressed" stays true
 * until `endTick()`, so a press is never missed or counted twice.
 *
 * Run it with `bun run input` from the repository root.
 */
import assert from 'node:assert/strict'
import { GamepadAxis, GamepadButton, Input } from '@lintel/input'
import { Vec2 } from '@lintel/math'

// A stand-in for a physical pad. In a browser, leave `gamepadSource` out and
// Lintel reads `navigator.getGamepads()`.
const pad = {
  index: 0,
  id: 'Example Pad',
  connected: true,
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  axes: [0, 0, 0, 0]
}

const input = new Input({ gamepadSource: () => [pad], deadzone: 0.15 })

// In a page:
//   const detach = input.attach(canvas)
// attach() listens for keyboard, pointer and wheel events, disables touch
// scrolling on the canvas, and releases held keys when the window loses focus.

/** Combines keyboard and gamepad into one movement vector. */
function readMovement(): Vec2 {
  const move = new Vec2()
  const { keyboard } = input

  if (keyboard.isDown('KeyA') || keyboard.isDown('ArrowLeft')) move.x -= 1
  if (keyboard.isDown('KeyD') || keyboard.isDown('ArrowRight')) move.x += 1
  if (keyboard.isDown('KeyW') || keyboard.isDown('ArrowUp')) move.y -= 1
  if (keyboard.isDown('KeyS') || keyboard.isDown('ArrowDown')) move.y += 1

  const stick = input.gamepads.first?.stick('left')
  if (stick) move.add(stick)

  return move.clampLength(1) // diagonals are not faster than straight lines
}

// --- Tick 1: hold D and tap Space --------------------------------------------
input.keyboard.press('KeyD')
input.keyboard.press('Space')
input.poll()

assert.equal(readMovement().equals({ x: 1, y: 0 }), true)
assert.equal(input.keyboard.wasPressed('Space'), true) // the jump happens now
input.endTick()

// --- Tick 2: Space is still held but no longer "just pressed" ----------------
input.poll()
assert.equal(input.keyboard.isDown('Space'), true)
assert.equal(input.keyboard.wasPressed('Space'), false)
input.endTick()

// --- Tick 3: keyboard and a tilted stick work together -----------------------
// D is still held and the stick is pushed up. The two add up to a vector longer
// than 1, and `clampLength` brings it back so diagonals are not faster.
input.keyboard.release('Space')
pad.axes = [0, -0.8, 0, 0]
input.poll()
const move = readMovement()
assert.ok(move.x > 0 && move.y < 0)
assert.ok(Math.abs(move.length() - 1) < 1e-9)
input.endTick()

// --- Gamepad buttons ---------------------------------------------------------
pad.buttons[GamepadButton.South] = { pressed: true, value: 1 }
input.poll()
assert.equal(input.gamepads.first?.wasPressed(GamepadButton.South), true)
assert.ok(Math.abs((input.gamepads.first?.axis(GamepadAxis.LeftY) ?? 0) + 0.7647) < 1e-3)
input.endTick()

// --- Mouse and touch ---------------------------------------------------------
input.mouse.move(120, 80)
input.mouse.press(0)
assert.equal(input.mouse.wasPressed(0), true)
console.log(`Click at (${input.mouse.x}, ${input.mouse.y})`)
input.endTick()

input.touches.start(1, 40, 40)
input.touches.move(1, 60, 40)
const finger = input.touches.get(1)
assert.equal(finger?.dx, 20)
console.log(`Dragged ${finger?.dx}px from x=${finger?.startX}`)
input.endTick()
