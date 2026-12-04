import { describe, expect, test } from 'bun:test'
import {
  ActionMap,
  GamepadAxis,
  GamepadButton,
  Input,
  captureBinding,
  key,
  mouseButton,
  padAxis,
  padButton,
  virtual
} from '../src/index.ts'

function makePad() {
  return {
    index: 0,
    id: 'Test Pad',
    connected: true,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    axes: [0, 0, 0, 0]
  }
}

function setup() {
  const pad = makePad()
  const input = new Input({ gamepadSource: () => [pad] })
  const actions = new ActionMap(input, {
    jump: [key('Space'), padButton(GamepadButton.South), virtual('jump')],
    shoot: [mouseButton(0), key('KeyF')],
    left: [key('KeyA'), padAxis(GamepadAxis.LeftX, -1)],
    right: [key('KeyD'), padAxis(GamepadAxis.LeftX, 1)],
    up: [key('KeyW'), padAxis(GamepadAxis.LeftY, -1)],
    down: [key('KeyS'), padAxis(GamepadAxis.LeftY, 1)]
  })
  const tick = (): void => {
    input.poll()
    actions.update()
  }
  return { pad, input, actions, tick }
}

describe('ActionMap', () => {
  test('keys drive actions with press, hold and release edges', () => {
    const { input, actions, tick } = setup()

    input.keyboard.press('Space')
    tick()
    expect(actions.isDown('jump')).toBe(true)
    expect(actions.wasPressed('jump')).toBe(true)
    expect(actions.value('jump')).toBe(1)
    input.endTick()

    tick()
    expect(actions.isDown('jump')).toBe(true)
    expect(actions.wasPressed('jump')).toBe(false)
    input.endTick()

    input.keyboard.release('Space')
    tick()
    expect(actions.isDown('jump')).toBe(false)
    expect(actions.wasReleased('jump')).toBe(true)
    input.endTick()
  })

  test('a second binding does not create a second press', () => {
    const { input, actions, tick } = setup()
    input.keyboard.press('Space')
    tick()
    input.endTick()

    input.keyboard.press('KeyF')
    input.virtual.press('jump')
    tick()
    expect(actions.wasPressed('jump')).toBe(false)
    input.endTick()

    input.keyboard.release('Space')
    tick()
    expect(actions.isDown('jump')).toBe(true)
    expect(actions.wasReleased('jump')).toBe(false)
  })

  test('a tap between two ticks still registers', () => {
    const { input, actions, tick } = setup()
    input.keyboard.press('Space')
    input.keyboard.release('Space')
    tick()
    expect(actions.wasPressed('jump')).toBe(true)
    expect(actions.wasReleased('jump')).toBe(true)
    expect(actions.isDown('jump')).toBe(false)
  })

  test('gamepad buttons and virtual controls trigger actions', () => {
    const { pad, input, actions, tick } = setup()
    pad.buttons[GamepadButton.South] = { pressed: true, value: 1 }
    tick()
    expect(actions.isDown('jump')).toBe(true)
    input.endTick()

    pad.buttons[GamepadButton.South] = { pressed: false, value: 0 }
    input.virtual.press('jump')
    tick()
    expect(actions.isDown('jump')).toBe(true)
    expect(actions.wasPressed('jump')).toBe(false)
  })

  test('mouse buttons trigger actions', () => {
    const { input, actions, tick } = setup()
    input.mouse.press(0)
    tick()
    expect(actions.wasPressed('shoot')).toBe(true)
  })

  test('half axes give analog values, and count as held past the threshold', () => {
    const { pad, actions, tick } = setup()
    pad.axes = [-0.7, 0, 0, 0]
    tick()
    expect(actions.value('left')).toBeCloseTo(0.6471, 3)
    expect(actions.isDown('left')).toBe(true)
    expect(actions.value('right')).toBe(0)

    pad.axes = [-0.35, 0, 0, 0]
    tick()
    expect(actions.value('left')).toBeCloseTo(0.2353, 3)
    expect(actions.isDown('left')).toBe(false)
  })

  test('vector combines four actions and limits the length', () => {
    const { input, actions, tick } = setup()
    input.keyboard.press('KeyD')
    input.keyboard.press('KeyS')
    tick()
    const v = actions.vector('left', 'right', 'up', 'down')
    expect(v.length()).toBeCloseTo(1, 6)
    expect(v.x).toBeGreaterThan(0)
    expect(v.y).toBeGreaterThan(0)

    input.keyboard.press('KeyA')
    tick()
    expect(actions.vector('left', 'right', 'up', 'down').x).toBe(0)
  })

  test('a virtual thumbstick drives directional actions', () => {
    const input = new Input()
    const actions = new ActionMap(input, {
      left: [virtual('stick.x', -1)],
      right: [virtual('stick.x', 1)]
    })
    input.virtual.set('stick.x', -0.8)
    actions.update()
    expect(actions.value('left')).toBeCloseTo(0.8, 6)
    expect(actions.value('right')).toBe(0)
  })

  test('rebinding changes which inputs trigger an action', () => {
    const { input, actions, tick } = setup()
    actions.setBindings('jump', [key('KeyJ')])
    input.keyboard.press('Space')
    tick()
    expect(actions.isDown('jump')).toBe(false)
    input.keyboard.press('KeyJ')
    tick()
    expect(actions.isDown('jump')).toBe(true)

    actions.bind('jump', key('KeyK'))
    actions.bind('jump', key('KeyK'))
    expect(actions.bindings('jump').length).toBe(2)
    actions.unbind('jump', key('KeyJ'))
    expect(actions.bindings('jump')).toEqual([key('KeyK')])
    actions.unbind('jump')
    expect(actions.bindings('jump')).toEqual([])
  })

  test('bindings survive a JSON round trip and tolerate stale data', () => {
    const { actions } = setup()
    actions.setBindings('jump', [key('KeyJ')])
    const saved = JSON.parse(JSON.stringify(actions))

    const fresh = setup().actions
    fresh.load({ ...saved, removedAction: [key('KeyZ')] })
    expect(fresh.bindings('jump')).toEqual([key('KeyJ')])
    expect(fresh.bindings('shoot')).toEqual([mouseButton(0), key('KeyF')])
    expect(fresh.names).not.toContain('removedAction')
  })

  test('unknown actions throw', () => {
    const { actions } = setup()
    expect(() => actions.isDown('fly' as never)).toThrow('Unknown action')
  })
})

describe('captureBinding', () => {
  test('returns nothing when nothing was pressed', () => {
    expect(captureBinding(new Input())).toBeUndefined()
  })

  test('captures keys, mouse buttons and pad buttons', () => {
    const pad = makePad()
    const input = new Input({ gamepadSource: () => [pad] })

    input.keyboard.press('KeyQ')
    expect(captureBinding(input)).toEqual(key('KeyQ'))
    input.endTick()

    input.mouse.press(2)
    expect(captureBinding(input)).toEqual(mouseButton(2))
    input.endTick()

    pad.buttons[GamepadButton.North] = { pressed: true, value: 1 }
    input.poll()
    expect(captureBinding(input)).toEqual(padButton(GamepadButton.North))
  })

  test('captures a fully pushed stick direction', () => {
    const pad = makePad()
    pad.axes = [0, 0, 0, -1]
    const input = new Input({ gamepadSource: () => [pad] })
    input.poll()
    expect(captureBinding(input)).toEqual(padAxis(GamepadAxis.RightY, -1))
  })
})
