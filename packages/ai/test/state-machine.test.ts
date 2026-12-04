import { describe, expect, test } from 'bun:test'
import { StateMachine } from '../src/index.ts'

type Mode = 'idle' | 'chase'
interface Guard {
  seesPlayer: boolean
  log: string[]
}

function make(): { guard: Guard; machine: StateMachine<Guard, Mode> } {
  const guard: Guard = { seesPlayer: false, log: [] }
  const machine = new StateMachine<Guard, Mode>(
    guard,
    {
      idle: {
        enter: (g, previous) => g.log.push(`enter idle from ${previous}`),
        update: (g) => {
          g.log.push('update idle')
          return g.seesPlayer ? 'chase' : undefined
        },
        exit: (g, next) => g.log.push(`exit idle to ${next}`)
      },
      chase: {
        enter: (g, previous) => g.log.push(`enter chase from ${previous}`),
        update: (g) => {
          g.log.push('update chase')
        },
        exit: (g, next) => g.log.push(`exit chase to ${next}`)
      }
    },
    'idle'
  )
  return { guard, machine }
}

describe('StateMachine', () => {
  test('enters the first state', () => {
    const { guard, machine } = make()
    expect(machine.current).toBe('idle')
    expect(machine.previous).toBeUndefined()
    expect(machine.is('idle')).toBe(true)
    expect(guard.log).toEqual(['enter idle from undefined'])
  })

  test('updates the current state and measures time in it', () => {
    const { guard, machine } = make()
    machine.update(0.25)
    machine.update(0.25)
    expect(machine.time).toBe(0.5)
    expect(guard.log.filter((line) => line === 'update idle').length).toBe(2)
  })

  test('follows the transition an update asks for, in order', () => {
    const { guard, machine } = make()
    guard.log.length = 0
    guard.seesPlayer = true
    machine.update(1)
    expect(guard.log).toEqual(['update idle', 'exit idle to chase', 'enter chase from idle'])
    expect(machine.current).toBe('chase')
    expect(machine.previous).toBe('idle')
    expect(machine.time).toBe(0)
  })

  test('time restarts in each state', () => {
    const { machine } = make()
    machine.update(1)
    machine.transition('chase')
    machine.update(0.5)
    expect(machine.time).toBe(0.5)
  })

  test('switching to the current state leaves and enters it again', () => {
    const { guard, machine } = make()
    guard.log.length = 0
    machine.transition('idle')
    expect(guard.log).toEqual(['exit idle to idle', 'enter idle from idle'])
  })

  test('rejects unknown states', () => {
    const { machine } = make()
    expect(() => machine.transition('flee' as Mode)).toThrow(RangeError)
    expect(() => new StateMachine({}, { a: {} }, 'b' as 'a')).toThrow(RangeError)
  })

  test('detects states that switch to each other forever', () => {
    let machine: StateMachine<object, 'start' | 'a' | 'b'> | undefined
    machine = new StateMachine<object, 'start' | 'a' | 'b'>(
      {},
      {
        start: {},
        a: { enter: () => machine?.transition('b') },
        b: { enter: () => machine?.transition('a') }
      },
      'start'
    )
    expect(() => machine?.transition('a')).toThrow('endless chain')
    expect(() => machine?.transition('start')).not.toThrow()
  })
})
