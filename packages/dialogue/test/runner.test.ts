import { describe, expect, test } from 'bun:test'
import { DialogueError, DialogueRunner, ask, finish, parseScript, say } from '../src/index.ts'
import type { DialogueRunnerOptions } from '../src/index.ts'

const gate = parseScript(`
== start ==
Guard: Halt, {name}.
@set gold -= 1
@if gold < 0 => broke
-> Pay the toll => paid
-> Sneak past [if stealth > 2] => sneaked
-> Turn back [once] => back

== paid ==
Guard: Pass.
@end

== sneaked ==
Guard: Hey!
@emit alarm loud "north gate"

== back ==
Guard: Smart.

== broke ==
Guard: You have nothing.
`)

function make(variables: DialogueRunnerOptions['variables'], extra: DialogueRunnerOptions = {}) {
  const commands: Array<[string, string[]]> = []
  let ended = 0
  const runner = new DialogueRunner(gate, {
    ...(variables === undefined ? {} : { variables }),
    onCommand: (name, args) => commands.push([name, args]),
    onEnd: () => ended++,
    ...extra
  })
  return { runner, commands, ended: () => ended }
}

const line = (text: string, speaker = 'Guard') => ({ type: 'line' as const, speaker, text, tags: [] })

describe('DialogueRunner', () => {
  test('plays lines, choices and the end', () => {
    const { runner, ended } = make({ name: 'Ada', gold: 5, stealth: 1 })

    expect(runner.start('start')).toEqual(line('Halt, Ada.'))
    expect(runner.running).toBe(true)

    expect(runner.advance()).toEqual({
      type: 'choices',
      options: [
        { index: 0, text: 'Pay the toll' },
        { index: 1, text: 'Turn back' }
      ]
    })
    expect(runner.get('gold')).toBe(4)

    expect(runner.choose(1)).toEqual(line('Smart.'))
    expect(runner.advance()).toEqual({ type: 'end' })
    expect(runner.running).toBe(false)
    expect(ended()).toBe(1)

    expect(runner.advance()).toEqual({ type: 'end' })
    expect(ended()).toBe(1)
  })

  test('once options disappear after being picked', () => {
    const { runner } = make({ name: 'Ada', gold: 5, stealth: 1 })
    runner.start('start')
    runner.advance()
    runner.choose(1)
    runner.advance()

    runner.start('start')
    expect(runner.advance()).toEqual({ type: 'choices', options: [{ index: 0, text: 'Pay the toll' }] })
  })

  test('conditions reveal options, and commands reach the game', () => {
    const { runner, commands, ended } = make({ name: 'Ada', gold: 5, stealth: 3 })
    runner.start('start')
    const choices = runner.advance()
    expect(choices.type === 'choices' && choices.options.map((o) => o.text)).toEqual([
      'Pay the toll',
      'Sneak past',
      'Turn back'
    ])

    expect(runner.choose(1)).toEqual(line('Hey!'))
    expect(runner.advance()).toEqual({ type: 'end' })
    expect(commands).toEqual([['alarm', ['loud', 'north gate']]])
    expect(ended()).toBe(1)
  })

  test('jumps when a condition is true', () => {
    const { runner } = make({ name: 'Ada', gold: 0, stealth: 0 })
    runner.start('start')
    expect(runner.advance()).toEqual(line('You have nothing.'))
    expect(runner.get('gold')).toBe(-1)
  })

  test('visited counts how often a scene was entered', () => {
    const loop = parseScript(`
== a ==
Narrator: In a.
-> again => a
-> done => b

== b ==
@set n = visited("a")
Narrator: Visited a {n} times.
`)
    const runner = new DialogueRunner(loop)
    runner.start('a')
    runner.advance()
    runner.choose(0)
    runner.advance()
    expect(runner.choose(1)).toEqual(line('Visited a 2 times.', 'Narrator'))
  })

  test('hidden choices are skipped and the dialogue carries on', () => {
    const script = parseScript(`
== a ==
-> Never [if false] => b
Narrator: fallback

== b ==
Narrator: no
`)
    expect(new DialogueRunner(script).start('a')).toEqual(line('fallback', 'Narrator'))
  })

  test('scripts can call your functions', () => {
    const script = parseScript(`
== a ==
@if has("key") => yes
Narrator: no
@end

== yes ==
Narrator: yes
`)
    const withKey = new DialogueRunner(script, { functions: { has: (item) => item === 'key' } })
    expect(withKey.start('a')).toEqual(line('yes', 'Narrator'))
    const without = new DialogueRunner(script, { functions: { has: () => false } })
    expect(without.start('a')).toEqual(line('no', 'Narrator'))
  })

  test('has built-in functions, and random can be controlled', () => {
    const script = parseScript(`
== a ==
@set roll = random(1, 6)
Narrator: Rolled {roll}, best is {max(2, 7, 5)}.
`)
    const runner = new DialogueRunner(script, { random: () => 0.5 })
    expect(runner.start('a')).toEqual(line('Rolled 4, best is 7.', 'Narrator'))
  })

  test('unknown variables read as 0, or fail in strict mode', () => {
    const script = parseScript('== a ==\n@if ghost => a\nNarrator: hi')
    expect(new DialogueRunner(script).start('a')).toEqual(line('hi', 'Narrator'))
    expect(() => new DialogueRunner(script, { strict: true }).start('a')).toThrow('Unknown variable "ghost"')
  })

  test('variables can be read and changed from the game', () => {
    const runner = new DialogueRunner(gate, { variables: { gold: 1 } })
    runner.set('gold', 9)
    expect(runner.get('gold')).toBe(9)
    expect(runner.get('missing')).toBeUndefined()
    const copy = runner.variables as Record<string, unknown>
    copy['gold'] = 0
    expect(runner.get('gold')).toBe(9)
  })

  test('works with scripts built from TypeScript', () => {
    const built = {
      start: [say('Elder', 'Hi'), ask({ text: 'Bye', target: 'end' }), say('Elder', 'Never shown')],
      end: [finish()]
    }
    const runner = new DialogueRunner(built)
    expect(runner.start('start')).toEqual(line('Hi', 'Elder'))
    runner.advance()
    expect(runner.choose(0)).toEqual({ type: 'end' })
  })
})

describe('snapshots', () => {
  test('restore returns to the same step, through JSON', () => {
    const first = make({ name: 'Ada', gold: 5, stealth: 1 }).runner
    first.start('start')
    first.advance()
    const saved = JSON.parse(JSON.stringify(first.snapshot()))

    const second = make({ name: 'Other', gold: 999, stealth: 0 }).runner
    expect(second.restore(saved)).toEqual({
      type: 'choices',
      options: [
        { index: 0, text: 'Pay the toll' },
        { index: 1, text: 'Turn back' }
      ]
    })
    expect(second.get('gold')).toBe(4)
    expect(second.get('name')).toBe('Ada')
    expect(second.choose(0)).toEqual(line('Pass.'))
  })

  test('restore remembers which once choices were picked', () => {
    const first = make({ name: 'Ada', gold: 5, stealth: 1 }).runner
    first.start('start')
    first.advance()
    first.choose(1)
    const saved = first.snapshot()

    const second = make({}).runner
    expect(second.restore(saved)).toEqual(line('Smart.'))
    expect(second.advance()).toEqual({ type: 'end' })
    second.start('start')
    expect(second.advance()).toEqual({ type: 'choices', options: [{ index: 0, text: 'Pay the toll' }] })
  })

  test('a snapshot of an idle runner restores to the end', () => {
    const runner = new DialogueRunner(gate, { variables: { gold: 1 } })
    const snapshot = runner.snapshot()
    expect(snapshot).toEqual({ pc: 0, variables: { gold: 1 }, visited: {}, once: [] })
    expect(runner.restore(snapshot)).toEqual({ type: 'end' })
    expect(runner.running).toBe(false)
  })

  test('restoring into a scene that no longer exists is an error', () => {
    const runner = new DialogueRunner(gate)
    expect(() => runner.restore({ scene: 'gone', pc: 0, variables: {}, visited: {}, once: [] })).toThrow(
      'no longer exists'
    )
  })
})

describe('mistakes', () => {
  test('starting an unknown scene', () => {
    expect(() => make({}).runner.start('nope')).toThrow('Unknown scene "nope"')
  })

  test('advancing before starting', () => {
    expect(() => make({}).runner.advance()).toThrow('has not started')
  })

  test('advancing while choices wait', () => {
    const { runner } = make({ gold: 5 })
    runner.start('start')
    runner.advance()
    expect(() => runner.advance()).toThrow('choose()')
  })

  test('choosing without choices, or an option that does not exist', () => {
    const { runner } = make({ gold: 5 })
    runner.start('start')
    expect(() => runner.choose(0)).toThrow('no choices')
    runner.advance()
    expect(() => runner.choose(7)).toThrow(RangeError)
  })

  test('a script with missing scenes is refused up front', () => {
    expect(() => new DialogueRunner(parseScript('== a ==\n@jump nowhere'))).toThrow('nowhere')
    expect(() => new DialogueRunner(parseScript('== a ==\n@jump nowhere'))).toThrow(DialogueError)
  })

  test('an endless loop is detected', () => {
    const runner = new DialogueRunner(parseScript('== a ==\n@jump a'))
    expect(() => runner.start('a')).toThrow('endless loop')
  })
})
