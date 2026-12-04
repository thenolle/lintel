import { describe, expect, test } from 'bun:test'
import { Tween, Tweens } from '../src/index.ts'

const make = () => ({ x: 0, y: 10, name: 'a' })

describe('Tween', () => {
  test('moves numeric properties and leaves others alone', () => {
    const target = make()
    const completed: number[] = []
    const tween = new Tween(target, { x: 100, y: 0 }, { duration: 2, easing: 'linear', onComplete: () => completed.push(1) })

    expect(tween.update(1)).toBe(true)
    expect(target.x).toBeCloseTo(50, 9)
    expect(target.y).toBeCloseTo(5, 9)
    expect(tween.update(1)).toBe(false)
    expect(target).toEqual({ x: 100, y: 0, name: 'a' })
    expect(tween.finished).toBe(true)
    expect(completed).toEqual([1])
    expect(tween.update(1)).toBe(false)
    expect(completed).toEqual([1])
  })

  test('waits for the delay', () => {
    const target = make()
    const tween = new Tween(target, { x: 100 }, { duration: 2, delay: 0.5, easing: 'linear' })
    tween.update(0.4)
    expect(target.x).toBe(0)
    tween.update(0.2)
    expect(target.x).toBeCloseTo(5, 6)
  })

  test('reads start values when the delay ends', () => {
    const target = make()
    const tween = new Tween(target, { x: 20 }, { duration: 1, delay: 1, easing: 'linear' })
    target.x = 10
    tween.update(1.5)
    expect(target.x).toBeCloseTo(15, 9)
  })

  test('eases with quadOut by default and accepts your own curve', () => {
    const byDefault = make()
    new Tween(byDefault, { x: 100 }, { duration: 1 }).update(0.5)
    expect(byDefault.x).toBeCloseTo(75, 9)

    const custom = make()
    new Tween(custom, { x: 100 }, { duration: 1, easing: (t) => t * t }).update(0.5)
    expect(custom.x).toBeCloseTo(25, 9)
  })

  test('repeats from the start', () => {
    const target = make()
    const done: number[] = []
    const tween = new Tween(target, { x: 10 }, { duration: 1, easing: 'linear', repeat: 1, onComplete: () => done.push(1) })

    tween.update(1)
    expect(target.x).toBe(0)
    tween.update(0.5)
    expect(target.x).toBeCloseTo(5, 9)
    tween.update(0.5)
    expect(target.x).toBe(10)
    expect(done).toEqual([1])
  })

  test('yoyo plays every other run backwards', () => {
    const target = make()
    const tween = new Tween(target, { x: 10 }, { duration: 1, easing: 'linear', repeat: 1, yoyo: true })
    const seen: number[] = []
    for (let i = 0; i < 4; i++) {
      tween.update(0.5)
      seen.push(target.x)
    }
    expect(seen).toEqual([5, 10, 5, 0])
    expect(tween.finished).toBe(true)
  })

  test('large steps skip whole runs correctly', () => {
    const target = make()
    new Tween(target, { x: 10 }, { duration: 1, easing: 'linear', repeat: 3, yoyo: true }).update(2.5)
    expect(target.x).toBeCloseTo(5, 9)
  })

  test('can repeat forever', () => {
    const target = make()
    const tween = new Tween(target, { x: 10 }, { duration: 1, easing: 'linear', repeat: Infinity })
    tween.update(100.25)
    expect(tween.finished).toBe(false)
    expect(target.x).toBeCloseTo(2.5, 6)
    expect(() => tween.complete()).toThrow(RangeError)
  })

  test('reports progress to onUpdate', () => {
    const target = make()
    const calls: Array<[unknown, number]> = []
    new Tween(target, { x: 10 }, { duration: 1, easing: 'linear', onUpdate: (t, p) => calls.push([t, p]) }).update(0.5)
    expect(calls).toEqual([[target, 0.5]])
  })

  test('a zero duration jumps straight to the end', () => {
    const target = make()
    const tween = new Tween(target, { x: 7 }, { duration: 0 })
    tween.update(0.001)
    expect(target.x).toBe(7)
    expect(tween.finished).toBe(true)
  })

  test('always ends exactly on the target value', () => {
    const target = make()
    new Tween(target, { x: 1 }, { duration: 1, easing: 'elasticOut' }).update(5)
    expect(target.x).toBe(1)
  })

  test('can be paused', () => {
    const target = make()
    const tween = new Tween(target, { x: 10 }, { duration: 1, easing: 'linear' })
    tween.paused = true
    expect(tween.update(1)).toBe(true)
    expect(target.x).toBe(0)
    tween.paused = false
    tween.update(0.5)
    expect(target.x).toBeCloseTo(5, 9)
  })

  test('kill stops without completing', async () => {
    const target = make()
    const done: number[] = []
    const tween = new Tween(target, { x: 10 }, { duration: 1, easing: 'linear', onComplete: () => done.push(1) })
    tween.update(0.5)
    tween.kill()
    expect(tween.update(1)).toBe(false)
    expect(target.x).toBeCloseTo(5, 9)
    expect(done).toEqual([])
    expect(await tween.done).toBe(false)
  })

  test('complete jumps to the end', async () => {
    const target = make()
    const done: number[] = []
    const tween = new Tween(target, { x: 10 }, { duration: 5, delay: 2, onComplete: () => done.push(1) })
    tween.complete()
    expect(target.x).toBe(10)
    expect(done).toEqual([1])
    expect(await tween.done).toBe(true)
  })

  test('done resolves when the tween completes', async () => {
    const tween = new Tween(make(), { x: 10 }, { duration: 1 })
    const result = tween.done
    tween.update(2)
    expect(await result).toBe(true)
  })

  test('killing from onUpdate on the final frame prevents completion', async () => {
    const done: number[] = []
    const tween: Tween<{ x: number }> = new Tween({ x: 0 }, { x: 10 }, {
      duration: 1,
      easing: 'linear',
      onUpdate: () => tween.kill(),
      onComplete: () => done.push(1)
    })
    tween.update(1)
    expect(done).toEqual([])
    expect(await tween.done).toBe(false)
  })

  test('completing from onUpdate completes exactly once', async () => {
    for (const step of [0.5, 1]) {
      const done: number[] = []
      const tween: Tween<{ x: number }> = new Tween({ x: 0 }, { x: 10 }, {
        duration: 1,
        easing: 'linear',
        onUpdate: () => tween.complete(),
        onComplete: () => done.push(1)
      })
      tween.update(step)
      expect(done).toEqual([1])
      expect(tween.finished).toBe(true)
      expect(await tween.done).toBe(true)
    }
  })

  test('a throwing onComplete still settles done', async () => {
    const tween = new Tween({ x: 0 }, { x: 10 }, {
      duration: 1,
      onComplete: () => {
        throw new Error('boom')
      }
    })
    expect(() => tween.update(1)).toThrow('boom')
    expect(tween.finished).toBe(true)
    expect(await tween.done).toBe(true)
  })

  test('rejects invalid options', () => {
    expect(() => new Tween(make(), { x: 1 }, { duration: -1 })).toThrow(RangeError)
    expect(() => new Tween(make(), { x: 1 }, { duration: 1, delay: -1 })).toThrow(RangeError)
    expect(() => new Tween(make(), { x: 1 }, { duration: 1, repeat: 1.5 })).toThrow(RangeError)
    expect(() => new Tween(make(), { x: 1 }, { duration: 1, easing: 'nope' as never })).toThrow('Unknown easing')
  })
})

describe('Tweens', () => {
  test('runs tweens until they finish', () => {
    const tweens = new Tweens()
    const target = make()
    tweens.to(target, { x: 10 }, { duration: 1, easing: 'linear' })
    expect(tweens.count).toBe(1)
    tweens.update(0.5)
    expect(target.x).toBeCloseTo(5, 9)
    tweens.update(0.5)
    expect(target.x).toBe(10)
    expect(tweens.count).toBe(0)
  })

  test('cancels the tweens of one object', () => {
    const tweens = new Tweens()
    const a = make()
    const b = make()
    tweens.to(a, { x: 10 }, { duration: 1, easing: 'linear' })
    tweens.to(a, { y: 0 }, { duration: 1, easing: 'linear' })
    tweens.to(b, { x: 10 }, { duration: 1, easing: 'linear' })

    expect(tweens.cancel(a)).toBe(2)
    expect(tweens.count).toBe(1)
    tweens.update(0.5)
    expect(a.x).toBe(0)
    expect(b.x).toBeCloseTo(5, 9)
    expect(tweens.cancel()).toBe(1)
    expect(tweens.count).toBe(0)
  })

  test('time scale speeds tweens up', () => {
    const tweens = new Tweens()
    const target = make()
    tweens.timeScale = 2
    tweens.to(target, { x: 10 }, { duration: 1, easing: 'linear' })
    tweens.update(0.25)
    expect(target.x).toBeCloseTo(5, 9)
  })

  test('tweens started from a callback begin on the next update', () => {
    const tweens = new Tweens()
    const target = make()
    tweens.to(target, { x: 10 }, {
      duration: 1,
      easing: 'linear',
      onComplete: () => {
        tweens.to(target, { x: 20 }, { duration: 1, easing: 'linear' })
      }
    })
    tweens.update(1)
    expect(tweens.count).toBe(1)
    expect(target.x).toBe(10)
    tweens.update(0.5)
    expect(target.x).toBeCloseTo(15, 9)
  })
})
