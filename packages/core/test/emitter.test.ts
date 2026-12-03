import { describe, expect, test } from 'bun:test'
import { Emitter } from '../src/index.ts'

interface Events {
  score: number
  reset: void
}

describe('Emitter', () => {
  test('delivers payloads to listeners', () => {
    const events = new Emitter<Events>()
    const received: number[] = []
    events.on('score', (n) => received.push(n))
    events.emit('score', 3)
    events.emit('score', 5)
    expect(received).toEqual([3, 5])
  })

  test('supports events without a payload', () => {
    const events = new Emitter<Events>()
    let calls = 0
    events.on('reset', () => calls++)
    events.emit('reset')
    expect(calls).toBe(1)
  })

  test('unsubscribe stops delivery', () => {
    const events = new Emitter<Events>()
    let calls = 0
    const stop = events.on('score', () => calls++)
    events.emit('score', 1)
    stop()
    events.emit('score', 1)
    expect(calls).toBe(1)
    expect(events.listenerCount('score')).toBe(0)
  })

  test('once fires a single time', () => {
    const events = new Emitter<Events>()
    let calls = 0
    events.once('score', () => calls++)
    events.emit('score', 1)
    events.emit('score', 2)
    expect(calls).toBe(1)
  })

  test('removing a listener during emit does not skip others', () => {
    const events = new Emitter<Events>()
    const order: string[] = []
    const stop = events.on('score', () => {
      order.push('a')
      stop()
    })
    events.on('score', () => order.push('b'))
    events.emit('score', 1)
    events.emit('score', 1)
    expect(order).toEqual(['a', 'b', 'b'])
  })

  test('clear removes listeners for one type or all', () => {
    const events = new Emitter<Events>()
    events.on('score', () => {})
    events.on('reset', () => {})
    events.clear('score')
    expect(events.listenerCount('score')).toBe(0)
    expect(events.listenerCount('reset')).toBe(1)
    events.clear()
    expect(events.listenerCount('reset')).toBe(0)
  })
})
