import { describe, expect, test } from 'bun:test'
import { GameLoop } from '../src/index.ts'
import type { FrameCallback, FrameScheduler } from '../src/index.ts'

function manualScheduler() {
  let pending: FrameCallback | undefined
  let handle = 0
  const scheduler: FrameScheduler = {
    request(callback) {
      pending = callback
      return ++handle
    },
    cancel() {
      pending = undefined
    }
  }
  return {
    scheduler,
    isPending: () => pending !== undefined,
    frame(time: number) {
      const callback = pending
      pending = undefined
      callback?.(time)
    }
  }
}

describe('GameLoop', () => {
  test('runs whole fixed steps for the time that passed', () => {
    let steps = 0
    const loop = new GameLoop({ update: () => steps++ })
    loop.advance(0.05)
    expect(steps).toBe(3)
    expect(loop.ticks).toBe(3)
    expect(loop.elapsed).toBeCloseTo(0.05, 9)
  })

  test('gives update the fixed step every time', () => {
    const received: number[] = []
    const loop = new GameLoop({ update: (step) => received.push(step), fixedStep: 0.01 })
    loop.advance(0.03)
    expect(received).toEqual([0.01, 0.01, 0.01])
  })

  test('passes the leftover fraction to render as alpha', () => {
    let alpha = -1
    const loop = new GameLoop({ update() {}, render: (a) => (alpha = a) })
    loop.advance((1 / 60) * 1.5)
    expect(alpha).toBeCloseTo(0.5, 6)
  })

  test('carries leftover time into the next frame', () => {
    let steps = 0
    const loop = new GameLoop({ update: () => steps++ })
    loop.advance((1 / 60) * 0.6)
    expect(steps).toBe(0)
    loop.advance((1 / 60) * 0.6)
    expect(steps).toBe(1)
  })

  test('caps long frames', () => {
    let steps = 0
    const loop = new GameLoop({ update: () => steps++ })
    loop.advance(10)
    expect(steps).toBe(15)
  })

  test('time scale changes the simulation speed', () => {
    let steps = 0
    const loop = new GameLoop({ update: () => steps++, timeScale: 0.5 })
    loop.advance(0.1)
    expect(steps).toBe(3)
    loop.timeScale = -4
    loop.advance(0.1)
    expect(steps).toBe(3)
  })

  test('pausing stops updates but keeps rendering', () => {
    let steps = 0
    let renders = 0
    const loop = new GameLoop({ update: () => steps++, render: () => renders++ })
    loop.paused = true
    loop.advance(0.1)
    expect(steps).toBe(0)
    expect(renders).toBe(1)
    loop.paused = false
    loop.advance(0.1)
    expect(steps).toBeGreaterThan(0)
  })

  test('pausing from inside update stops the remaining steps', () => {
    let steps = 0
    const loop = new GameLoop({
      update() {
        steps++
        loop.paused = true
      }
    })
    loop.advance(0.1)
    expect(steps).toBe(1)
  })

  test('updates run before render in each frame', () => {
    const order: string[] = []
    const loop = new GameLoop({
      update: () => order.push('update'),
      render: () => order.push('render')
    })
    loop.advance(1 / 60)
    expect(order).toEqual(['update', 'render'])
  })

  test('start schedules frames and measures time between them', () => {
    const sim = manualScheduler()
    let steps = 0
    const loop = new GameLoop({ update: () => steps++, scheduler: sim.scheduler })

    loop.start()
    expect(loop.running).toBe(true)
    sim.frame(1000)
    expect(steps).toBe(0)
    expect(sim.isPending()).toBe(true)
    sim.frame(1050)
    expect(steps).toBe(3)
    expect(loop.frames).toBe(2)
    expect(loop.fps).toBeGreaterThan(0)
  })

  test('stop cancels the pending frame and start resumes without a jump', () => {
    const sim = manualScheduler()
    let steps = 0
    const loop = new GameLoop({ update: () => steps++, scheduler: sim.scheduler })

    loop.start()
    sim.frame(0)
    loop.stop()
    expect(loop.running).toBe(false)
    expect(sim.isPending()).toBe(false)

    loop.start()
    sim.frame(60_000)
    expect(steps).toBe(0)
  })

  test('an error stops the loop and is rethrown', () => {
    const sim = manualScheduler()
    const loop = new GameLoop({
      scheduler: sim.scheduler,
      update() {
        throw new Error('boom')
      }
    })

    loop.start()
    sim.frame(0)
    expect(() => sim.frame(100)).toThrow('boom')
    expect(loop.running).toBe(false)
    expect(sim.isPending()).toBe(false)
  })

  test('rejects invalid timing options', () => {
    expect(() => new GameLoop({ update() {}, fixedStep: 0 })).toThrow(RangeError)
    expect(() => new GameLoop({ update() {}, maxFrameTime: -1 })).toThrow(RangeError)
  })
})
