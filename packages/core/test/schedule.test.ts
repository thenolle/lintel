import { describe, expect, test } from 'bun:test'
import { Schedule, World } from '../src/index.ts'

describe('Schedule', () => {
  test('runs systems by priority, then insertion order', () => {
    const schedule = new Schedule()
    const order: string[] = []
    schedule.add('update', () => order.push('late'), 10)
    schedule.add('update', () => order.push('first'))
    schedule.add('update', () => order.push('second'))
    schedule.add('update', () => order.push('early'), -5)

    schedule.run('update', new World(), 0.016)
    expect(order).toEqual(['early', 'first', 'second', 'late'])
  })

  test('passes the world and the time step to systems', () => {
    const schedule = new Schedule()
    const world = new World()
    let received: [unknown, number] | undefined
    schedule.add('update', (w, dt) => {
      received = [w, dt]
    })
    schedule.run('update', world, 0.5)
    expect(received).toEqual([world, 0.5])
  })

  test('stages are independent and unknown stages are ignored', () => {
    const schedule = new Schedule()
    let updates = 0
    schedule.add('update', () => updates++)
    schedule.run('render', new World(), 0)
    expect(updates).toBe(0)
    expect(schedule.count('update')).toBe(1)
    expect(schedule.count('render')).toBe(0)
  })

  test('the returned function removes the system', () => {
    const schedule = new Schedule()
    let calls = 0
    const remove = schedule.add('update', () => calls++)
    schedule.run('update', new World(), 0)
    remove()
    remove()
    schedule.run('update', new World(), 0)
    expect(calls).toBe(1)
    expect(schedule.count('update')).toBe(0)
  })

  test('a system may remove itself while the stage runs', () => {
    const schedule = new Schedule()
    const order: string[] = []
    const remove = schedule.add('update', () => {
      order.push('a')
      remove()
    })
    schedule.add('update', () => order.push('b'))
    schedule.run('update', new World(), 0)
    schedule.run('update', new World(), 0)
    expect(order).toEqual(['a', 'b', 'b'])
  })
})
