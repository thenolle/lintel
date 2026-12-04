import { describe, expect, test } from 'bun:test'
import { GamepadAxis, GamepadButton, Gamepads } from '../src/index.ts'
import type { GamepadSnapshot } from '../src/index.ts'

function makePad(index = 0): { -readonly [K in keyof GamepadSnapshot]: GamepadSnapshot[K] } & {
  buttons: { pressed: boolean; value: number }[]
  axes: number[]
} {
  return {
    index,
    id: 'Test Pad',
    connected: true,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    axes: [0, 0, 0, 0]
  }
}

describe('Gamepads', () => {
  test('reports connected pads', () => {
    const pad = makePad()
    const pads = new Gamepads({ source: () => [pad] })
    expect(pads.first).toBeUndefined()
    pads.poll()
    expect(pads.first?.id).toBe('Test Pad')
    expect(pads.all.length).toBe(1)
    expect(pads.get(0)).toBe(pads.first)
    expect(pads.get(1)).toBeUndefined()
  })

  test('ignores empty and disconnected slots', () => {
    const pad = { ...makePad(1), connected: false }
    const pads = new Gamepads({ source: () => [null, pad, undefined] })
    pads.poll()
    expect(pads.all).toEqual([])
  })

  test('detects button presses and releases', () => {
    const pad = makePad()
    const pads = new Gamepads({ source: () => [pad] })
    pads.poll()
    pad.buttons[GamepadButton.South] = { pressed: true, value: 1 }
    pads.poll()
    const state = pads.first
    expect(state?.isDown(GamepadButton.South)).toBe(true)
    expect(state?.wasPressed(GamepadButton.South)).toBe(true)
    pads.endTick()
    pads.poll()
    expect(state?.wasPressed(GamepadButton.South)).toBe(false)

    pad.buttons[GamepadButton.South] = { pressed: false, value: 0 }
    pads.poll()
    expect(state?.isDown(GamepadButton.South)).toBe(false)
    expect(state?.wasReleased(GamepadButton.South)).toBe(true)
  })

  test('edges survive several polls until the tick ends', () => {
    const pad = makePad()
    const pads = new Gamepads({ source: () => [pad] })
    pads.poll()
    pad.buttons[GamepadButton.West] = { pressed: true, value: 1 }
    pads.poll()
    pad.buttons[GamepadButton.West] = { pressed: false, value: 0 }
    pads.poll()
    expect(pads.first?.wasPressed(GamepadButton.West)).toBe(true)
    expect(pads.first?.wasReleased(GamepadButton.West)).toBe(true)
  })

  test('analog triggers count as down past half and expose their value', () => {
    const pad = makePad()
    const pads = new Gamepads({ source: () => [pad] })
    pad.buttons[GamepadButton.RightTrigger] = { pressed: false, value: 0.7 }
    pads.poll()
    expect(pads.first?.isDown(GamepadButton.RightTrigger)).toBe(true)
    expect(pads.first?.value(GamepadButton.RightTrigger)).toBe(0.7)
    expect(pads.first?.value(GamepadButton.LeftTrigger)).toBe(0)
  })

  test('applies a radial dead zone to sticks', () => {
    const pad = makePad()
    const pads = new Gamepads({ source: () => [pad], deadzone: 0.15 })

    pad.axes = [0.1, 0.1, 0, 0]
    pads.poll()
    expect(pads.first?.stick('left').length()).toBe(0)

    pad.axes = [1, 0, 0, 0]
    pads.poll()
    expect(pads.first?.axis(GamepadAxis.LeftX)).toBeCloseTo(1, 6)

    pad.axes = [0.575, 0, 0, -0.575]
    pads.poll()
    expect(pads.first?.axis(GamepadAxis.LeftX)).toBeCloseTo(0.5, 6)
    expect(pads.first?.stick('right').y).toBeCloseTo(-0.5, 6)
  })

  test('diagonal stick input never exceeds length 1', () => {
    const pad = makePad()
    pad.axes = [1, 1, 0, 0]
    const pads = new Gamepads({ source: () => [pad] })
    pads.poll()
    expect(pads.first?.stick('left').length()).toBeLessThanOrEqual(1 + 1e-9)
  })

  test('unplugging releases held buttons, then forgets the pad', () => {
    let present = true
    const pad = makePad()
    pad.buttons[GamepadButton.Start] = { pressed: true, value: 1 }
    const pads = new Gamepads({ source: () => (present ? [pad] : [null]) })

    pads.poll()
    const state = pads.first
    pads.endTick()

    present = false
    pads.poll()
    expect(pads.first).toBeUndefined()
    expect(state?.connected).toBe(false)
    expect(state?.isDown(GamepadButton.Start)).toBe(false)
    expect(state?.wasReleased(GamepadButton.Start)).toBe(true)

    pads.endTick()
    present = true
    pads.poll()
    expect(pads.first).not.toBe(state)
  })
})
