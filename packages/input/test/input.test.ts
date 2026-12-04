import { describe, expect, test } from 'bun:test'
import { GamepadButton, Input } from '../src/index.ts'

function fire(target: EventTarget, type: string, props: Record<string, unknown> = {}): Event {
  const event = Object.assign(new Event(type, { cancelable: true }), props)
  target.dispatchEvent(event)
  return event
}

function fakeCanvas(): EventTarget & { width: number; height: number } {
  return Object.assign(new EventTarget(), {
    width: 200,
    height: 100,
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 100, height: 50 })
  })
}

describe('Input.attach', () => {
  test('feeds keyboard events', () => {
    const target = new EventTarget()
    const input = new Input()
    input.attach(target, { keyTarget: target })

    fire(target, 'keydown', { code: 'KeyW' })
    expect(input.keyboard.isDown('KeyW')).toBe(true)
    fire(target, 'keyup', { code: 'KeyW' })
    expect(input.keyboard.isDown('KeyW')).toBe(false)
  })

  test('cancels the default action of scrolling keys only', () => {
    const target = new EventTarget()
    new Input().attach(target, { keyTarget: target })
    expect(fire(target, 'keydown', { code: 'Space' }).defaultPrevented).toBe(true)
    expect(fire(target, 'keydown', { code: 'KeyF' }).defaultPrevented).toBe(false)
  })

  test('releases everything when focus is lost', () => {
    const target = new EventTarget()
    const input = new Input()
    input.attach(target, { keyTarget: target })
    fire(target, 'keydown', { code: 'KeyA' })
    fire(target, 'pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 0, clientY: 0 })
    fire(target, 'blur')
    expect(input.keyboard.isDown('KeyA')).toBe(false)
    expect(input.mouse.isDown(0)).toBe(false)
  })

  test('routes mouse pointers to the mouse, relative to the element', () => {
    const canvas = fakeCanvas()
    const input = new Input()
    input.attach(canvas, { keyTarget: canvas })

    fire(canvas, 'pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 60, clientY: 35 })
    expect(input.mouse.x).toBe(50)
    expect(input.mouse.y).toBe(25)
    expect(input.mouse.wasPressed(0)).toBe(true)

    fire(canvas, 'pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 70, clientY: 35 })
    expect(input.mouse.dx).toBe(10 + 50)
    fire(canvas, 'pointerup', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 70, clientY: 35 })
    expect(input.mouse.isDown(0)).toBe(false)
  })

  test('can report positions in the canvas pixel grid', () => {
    const canvas = fakeCanvas()
    const input = new Input()
    input.attach(canvas, { keyTarget: canvas, space: 'canvas' })
    fire(canvas, 'pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 60, clientY: 35 })
    expect(input.mouse.x).toBe(100)
    expect(input.mouse.y).toBe(50)
  })

  test('routes touch pointers to touches', () => {
    const canvas = fakeCanvas()
    const input = new Input()
    input.attach(canvas, { keyTarget: canvas })

    fire(canvas, 'pointerdown', { pointerId: 5, pointerType: 'touch', button: 0, clientX: 20, clientY: 20 })
    fire(canvas, 'pointermove', { pointerId: 5, pointerType: 'touch', clientX: 30, clientY: 20 })
    expect(input.touches.count).toBe(1)
    expect(input.touches.get(5)?.dx).toBe(10)
    expect(input.mouse.isDown(0)).toBe(false)

    fire(canvas, 'pointerup', { pointerId: 5, pointerType: 'touch', button: 0, clientX: 30, clientY: 20 })
    expect(input.touches.get(5)?.released).toBe(true)
  })

  test('normalizes wheel deltas and cancels page scrolling', () => {
    const canvas = fakeCanvas()
    const input = new Input()
    input.attach(canvas, { keyTarget: canvas })
    const event = fire(canvas, 'wheel', { deltaX: 0, deltaY: 3, deltaMode: 1 })
    expect(input.mouse.wheel.y).toBe(48)
    expect(event.defaultPrevented).toBe(true)
  })

  test('cancels the context menu unless disabled', () => {
    const a = new EventTarget()
    new Input().attach(a, { keyTarget: a })
    expect(fire(a, 'contextmenu').defaultPrevented).toBe(true)

    const b = new EventTarget()
    new Input().attach(b, { keyTarget: b, preventContextMenu: false })
    expect(fire(b, 'contextmenu').defaultPrevented).toBe(false)
  })

  test('detach stops all listening', () => {
    const target = new EventTarget()
    const input = new Input()
    const detach = input.attach(target, { keyTarget: target })
    detach()
    fire(target, 'keydown', { code: 'KeyA' })
    expect(input.keyboard.isDown('KeyA')).toBe(false)
  })
})

describe('Input ticks', () => {
  test('endTick clears one-shot state on every device', () => {
    const pad = {
      index: 0,
      id: 'Pad',
      connected: true,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      axes: [0, 0, 0, 0]
    }
    pad.buttons[GamepadButton.South] = { pressed: true, value: 1 }
    const input = new Input({ gamepadSource: () => [pad] })

    input.keyboard.press('Space')
    input.mouse.press(0)
    input.touches.start(1, 0, 0)
    input.poll()

    expect(input.keyboard.wasPressed('Space')).toBe(true)
    expect(input.mouse.wasPressed(0)).toBe(true)
    expect(input.touches.get(1)?.pressed).toBe(true)
    expect(input.gamepads.first?.wasPressed(GamepadButton.South)).toBe(true)

    input.endTick()

    expect(input.keyboard.wasPressed('Space')).toBe(false)
    expect(input.mouse.wasPressed(0)).toBe(false)
    expect(input.touches.get(1)?.pressed).toBe(false)
    expect(input.gamepads.first?.wasPressed(GamepadButton.South)).toBe(false)
    expect(input.keyboard.isDown('Space')).toBe(true)
  })

  test('input that arrives before the next tick is not lost', () => {
    const input = new Input()
    input.keyboard.press('KeyJ')
    input.keyboard.release('KeyJ')
    expect(input.keyboard.wasPressed('KeyJ')).toBe(true)
    input.endTick()
    expect(input.keyboard.wasPressed('KeyJ')).toBe(false)
  })
})
