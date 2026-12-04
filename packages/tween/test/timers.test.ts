import { describe, expect, test } from 'bun:test'
import { Timers } from '../src/index.ts'

describe('Timers', () => {
  test('after runs once when the time has passed', () => {
    const timers = new Timers()
    const calls: number[] = []
    timers.after(1, () => calls.push(1))
    timers.update(0.5)
    expect(calls).toEqual([])
    timers.update(0.5)
    expect(calls).toEqual([1])
    timers.update(5)
    expect(calls).toEqual([1])
    expect(timers.count).toBe(0)
  })

  test('after with no delay runs on the next update', () => {
    const timers = new Timers()
    let ran = false
    timers.after(0, () => {
      ran = true
    })
    expect(ran).toBe(false)
    timers.update(0.01)
    expect(ran).toBe(true)
  })

  test('every repeats and counts its runs', () => {
    const timers = new Timers()
    const counts: number[] = []
    timers.every(1, (count) => counts.push(count))
    timers.update(1)
    timers.update(1)
    expect(counts).toEqual([1, 2])
  })

  test('every catches up after a long frame', () => {
    const timers = new Timers()
    const counts: number[] = []
    timers.every(1, (count) => counts.push(count))
    timers.update(2.5)
    expect(counts).toEqual([1, 2])
    timers.update(0.5)
    expect(counts).toEqual([1, 2, 3])
  })

  test('every can run right away', () => {
    const timers = new Timers()
    const counts: number[] = []
    timers.every(10, (count) => counts.push(count), { immediate: true })
    timers.update(0.01)
    expect(counts).toEqual([1])
  })

  test('handles cancel timers', () => {
    const timers = new Timers()
    const calls: string[] = []
    const once = timers.after(1, () => calls.push('after'))
    const repeat = timers.every(1, () => calls.push('every'))
    expect(once.active && repeat.active).toBe(true)
    once.cancel()
    repeat.cancel()
    expect(once.active).toBe(false)
    timers.update(5)
    expect(calls).toEqual([])
  })

  test('a timer can cancel itself', () => {
    const timers = new Timers()
    const counts: number[] = []
    const handle = timers.every(1, (count) => {
      counts.push(count)
      if (count === 2) handle.cancel()
    })
    timers.update(10)
    expect(counts).toEqual([1, 2])
  })

  test('clear removes every timer', () => {
    const timers = new Timers()
    let ran = false
    timers.after(1, () => {
      ran = true
    })
    timers.every(1, () => {
      ran = true
    })
    timers.clear()
    timers.update(5)
    expect(ran).toBe(false)
    expect(timers.count).toBe(0)
  })

  test('timers created by a callback start counting on the next update', () => {
    const timers = new Timers()
    const calls: string[] = []
    timers.after(1, () => {
      calls.push('first')
      timers.after(0.5, () => calls.push('second'))
    })
    timers.update(1)
    expect(calls).toEqual(['first'])
    timers.update(0.5)
    expect(calls).toEqual(['first', 'second'])
  })

  test('wait resolves after game time passes', async () => {
    const timers = new Timers()
    let done = false
    const waiting = timers.wait(1).then(() => {
      done = true
    })
    timers.update(0.5)
    await Promise.resolve()
    expect(done).toBe(false)
    timers.update(0.5)
    await waiting
    expect(done).toBe(true)
  })

  test('ignores time that does not move forward', () => {
    const timers = new Timers()
    let ran = false
    timers.after(0, () => {
      ran = true
    })
    timers.update(0)
    timers.update(-1)
    expect(ran).toBe(false)
  })

  test('rejects invalid delays', () => {
    const timers = new Timers()
    expect(() => timers.after(-1, () => undefined)).toThrow(RangeError)
    expect(() => timers.every(0, () => undefined)).toThrow(RangeError)
    expect(() => timers.every(Number.NaN, () => undefined)).toThrow(RangeError)
  })

  test('a one-shot callback that throws does not run again', () => {
    const timers = new Timers()
    let calls = 0
    timers.after(1, () => {
      calls++
      throw new Error('boom')
    })
    expect(() => timers.update(1)).toThrow('boom')
    timers.update(1)
    timers.update(1)
    expect(calls).toBe(1)
    expect(timers.count).toBe(0)
  })

  test('a repeating callback that throws does not repeat the same occurrence', () => {
    const timers = new Timers()
    let calls = 0
    timers.every(1, () => {
      calls++
      if (calls === 1) throw new Error('boom')
    })
    expect(() => timers.update(1)).toThrow('boom')
    timers.update(0.5)
    expect(calls).toBe(1)
    timers.update(0.5)
    expect(calls).toBe(2)
  })
})
