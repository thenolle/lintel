import { describe, expect, test } from 'bun:test'
import { Keyboard, Mouse, Touches } from '../src/index.ts'

describe('Keyboard', () => {
  test('press and release set held state and edges', () => {
    const keyboard = new Keyboard()
    keyboard.press('KeyA')
    expect(keyboard.isDown('KeyA')).toBe(true)
    expect(keyboard.wasPressed('KeyA')).toBe(true)
    keyboard.endTick()
    expect(keyboard.isDown('KeyA')).toBe(true)
    expect(keyboard.wasPressed('KeyA')).toBe(false)
    keyboard.release('KeyA')
    expect(keyboard.isDown('KeyA')).toBe(false)
    expect(keyboard.wasReleased('KeyA')).toBe(true)
  })

  test('key repeat does not create new press edges', () => {
    const keyboard = new Keyboard()
    keyboard.press('Space')
    keyboard.endTick()
    keyboard.press('Space')
    expect(keyboard.wasPressed('Space')).toBe(false)
  })

  test('releasing a key that is not held does nothing', () => {
    const keyboard = new Keyboard()
    keyboard.release('KeyB')
    expect(keyboard.wasReleased('KeyB')).toBe(false)
  })

  test('a quick tap between ticks is seen as pressed and released', () => {
    const keyboard = new Keyboard()
    keyboard.press('KeyE')
    keyboard.release('KeyE')
    expect(keyboard.isDown('KeyE')).toBe(false)
    expect(keyboard.wasPressed('KeyE')).toBe(true)
    expect(keyboard.wasReleased('KeyE')).toBe(true)
  })

  test('releaseAll releases every key', () => {
    const keyboard = new Keyboard()
    keyboard.press('KeyA')
    keyboard.press('KeyB')
    keyboard.releaseAll()
    expect(keyboard.downCodes).toEqual([])
    expect(keyboard.wasReleased('KeyA')).toBe(true)
  })
})

describe('Mouse', () => {
  test('tracks position and accumulates movement', () => {
    const mouse = new Mouse()
    mouse.move(10, 10)
    mouse.move(15, 8)
    expect(mouse.x).toBe(15)
    expect(mouse.y).toBe(8)
    expect(mouse.dx).toBe(15)
    expect(mouse.dy).toBe(8)
    mouse.endTick()
    expect(mouse.dx).toBe(0)
    mouse.move(20, 8)
    expect(mouse.dx).toBe(5)
  })

  test('explicit movement overrides the position difference', () => {
    const mouse = new Mouse()
    mouse.move(100, 100, 3, -2)
    expect(mouse.dx).toBe(3)
    expect(mouse.dy).toBe(-2)
  })

  test('buttons are independent and edge-triggered', () => {
    const mouse = new Mouse()
    mouse.press(0)
    mouse.press(2)
    expect(mouse.isDown(0)).toBe(true)
    expect(mouse.isDown(1)).toBe(false)
    expect(mouse.wasPressed(2)).toBe(true)
    mouse.endTick()
    mouse.release(0)
    expect(mouse.isDown(0)).toBe(false)
    expect(mouse.wasReleased(0)).toBe(true)
    expect(mouse.isDown(2)).toBe(true)
    mouse.release(0)
    mouse.endTick()
    expect(mouse.wasReleased(0)).toBe(false)
  })

  test('scrolling accumulates and resets', () => {
    const mouse = new Mouse()
    mouse.scroll(0, 100)
    mouse.scroll(5, 20)
    expect(mouse.wheel.x).toBe(5)
    expect(mouse.wheel.y).toBe(120)
    mouse.endTick()
    expect(mouse.wheel.y).toBe(0)
  })
})

describe('Touches', () => {
  test('follows a finger from touch to release', () => {
    const touches = new Touches()
    touches.start(7, 10, 20)
    expect(touches.count).toBe(1)
    expect(touches.get(7)?.pressed).toBe(true)

    touches.endTick()
    touches.move(7, 30, 25)
    const point = touches.get(7)
    expect(point?.x).toBe(30)
    expect(point?.startX).toBe(10)
    expect(point?.dx).toBe(20)
    expect(point?.dy).toBe(5)
    expect(point?.pressed).toBe(false)

    touches.end(7)
    expect(touches.count).toBe(0)
    expect(touches.get(7)?.released).toBe(true)
    expect(touches.points.length).toBe(1)

    touches.endTick()
    expect(touches.get(7)).toBeUndefined()
    expect(touches.points.length).toBe(0)
  })

  test('tracks several fingers independently', () => {
    const touches = new Touches()
    touches.start(1, 0, 0)
    touches.start(2, 100, 100)
    touches.move(2, 110, 100)
    touches.end(1)
    expect(touches.count).toBe(1)
    expect(touches.get(2)?.dx).toBe(10)
    expect(touches.get(1)?.dx).toBe(0)
  })

  test('ignores moves and ends for unknown or lifted fingers', () => {
    const touches = new Touches()
    touches.move(9, 1, 1)
    touches.end(9)
    touches.start(3, 0, 0)
    touches.end(3)
    touches.move(3, 50, 50)
    expect(touches.get(3)?.x).toBe(0)
  })

  test('releaseAll lifts every finger', () => {
    const touches = new Touches()
    touches.start(1, 0, 0)
    touches.start(2, 0, 0)
    touches.releaseAll()
    expect(touches.count).toBe(0)
  })
})
