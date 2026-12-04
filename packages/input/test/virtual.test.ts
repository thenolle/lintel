import { describe, expect, test } from 'bun:test'
import { VirtualControls } from '../src/index.ts'

describe('VirtualControls', () => {
  test('buttons press and release with edges', () => {
    const controls = new VirtualControls()
    controls.press('jump')
    expect(controls.isDown('jump')).toBe(true)
    expect(controls.wasPressed('jump')).toBe(true)
    controls.endTick()
    expect(controls.wasPressed('jump')).toBe(false)
    controls.release('jump')
    expect(controls.isDown('jump')).toBe(false)
    expect(controls.wasReleased('jump')).toBe(true)
  })

  test('values are clamped and unknown controls read as zero', () => {
    const controls = new VirtualControls()
    controls.set('stick.x', 5)
    expect(controls.value('stick.x')).toBe(1)
    controls.set('stick.x', -5)
    expect(controls.value('stick.x')).toBe(-1)
    expect(controls.value('missing')).toBe(0)
  })

  test('counts as held once the magnitude reaches half', () => {
    const controls = new VirtualControls()
    controls.set('stick.x', 0.4)
    expect(controls.isDown('stick.x')).toBe(false)
    controls.set('stick.x', -0.6)
    expect(controls.isDown('stick.x')).toBe(true)
    expect(controls.wasPressed('stick.x')).toBe(true)
  })

  test('releaseAll lets go of every control', () => {
    const controls = new VirtualControls()
    controls.press('a')
    controls.set('b', 0.9)
    controls.releaseAll()
    expect(controls.isDown('a')).toBe(false)
    expect(controls.isDown('b')).toBe(false)
  })
})
