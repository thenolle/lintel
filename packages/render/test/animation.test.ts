import { describe, expect, test } from 'bun:test'
import { Animator } from '../src/index.ts'
import type { AnimationClip } from '../src/index.ts'

const run: AnimationClip = { frames: ['a', 'b', 'c', 'd'], fps: 10 }

describe('Animator', () => {
  test('starts on the first frame', () => {
    const animator = new Animator(run)
    expect(animator.frame).toBe('a')
    expect(animator.frameIndex).toBe(0)
  })

  test('has no frame without a clip', () => {
    const animator = new Animator()
    expect(animator.frame).toBeUndefined()
    animator.update(1)
    expect(animator.time).toBe(0)
  })

  test('advances at the clip speed', () => {
    const animator = new Animator(run)
    animator.update(0.1)
    expect(animator.frame).toBe('b')
    animator.update(0.2)
    expect(animator.frame).toBe('d')
  })

  test('loops back to the start', () => {
    const animator = new Animator(run)
    animator.update(0.4)
    expect(animator.frame).toBe('a')
    animator.update(0.1)
    expect(animator.frame).toBe('b')
    expect(animator.finished).toBe(false)
  })

  test('once stays on the last frame and reports finished', () => {
    const animator = new Animator({ frames: [0, 1, 2], fps: 10, mode: 'once' })
    animator.update(0.25)
    expect(animator.frame).toBe(2)
    expect(animator.finished).toBe(false)
    animator.update(0.1)
    expect(animator.frame).toBe(2)
    expect(animator.finished).toBe(true)
    animator.update(5)
    expect(animator.frame).toBe(2)
  })

  test('pingpong plays forward then backward without repeating the ends', () => {
    const animator = new Animator({ frames: [0, 1, 2, 3], fps: 10, mode: 'pingpong' })
    const seen: number[] = []
    for (let i = 0; i < 8; i++) {
      seen.push(animator.frame as number)
      animator.update(0.1)
    }
    expect(seen).toEqual([0, 1, 2, 3, 2, 1, 0, 1])
  })

  test('a single frame always shows that frame', () => {
    const animator = new Animator({ frames: ['only'], fps: 10, mode: 'pingpong' })
    animator.update(3)
    expect(animator.frame).toBe('only')
  })

  test('is not thrown off by floating point sums', () => {
    const animator = new Animator({ frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], fps: 10 })
    for (let i = 0; i < 3; i++) animator.update(0.1)
    expect(animator.frameIndex).toBe(3)
  })

  test('speed scales time and zero pauses', () => {
    const animator = new Animator(run)
    animator.speed = 2
    animator.update(0.1)
    expect(animator.frame).toBe('c')
    animator.speed = 0
    animator.update(10)
    expect(animator.frame).toBe('c')
  })

  test('playing the same clip keeps its place, restart resets it', () => {
    const animator = new Animator(run)
    animator.update(0.2)
    animator.play(run)
    expect(animator.frame).toBe('c')
    animator.play(run, true)
    expect(animator.frame).toBe('a')
  })

  test('switching clips starts the new clip from the beginning', () => {
    const animator = new Animator(run)
    animator.update(0.3)
    animator.play({ frames: ['x', 'y'], fps: 2 })
    expect(animator.frame).toBe('x')
    expect(animator.time).toBe(0)
  })

  test('restart rewinds the current clip', () => {
    const animator = new Animator(run)
    animator.update(0.3)
    animator.restart()
    expect(animator.frame).toBe('a')
  })

  test('rejects invalid clips', () => {
    expect(() => new Animator({ frames: [], fps: 10 })).toThrow(RangeError)
    expect(() => new Animator({ frames: [0], fps: 0 })).toThrow(RangeError)
  })
})
