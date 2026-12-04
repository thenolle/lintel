import { describe, expect, test } from 'bun:test'
import { DialogueError, ask, assign, command, finish, goto, parseScript, say, validateScript, when } from '../src/index.ts'

describe('parseScript', () => {
  test('reads lines, speakers and tags', () => {
    const script = parseScript(`
# a comment
== start ==
Elder: Hello there. #happy #slow
Just narration.
: Elder: this is narration because of the colon.
`)
    expect(script['start']).toEqual([
      { type: 'line', speaker: 'Elder', text: 'Hello there.', tags: ['happy', 'slow'] },
      { type: 'line', text: 'Just narration.' },
      { type: 'line', text: 'Elder: this is narration because of the colon.' }
    ])
  })

  test('groups consecutive options into one choice', () => {
    const script = parseScript(`
== start ==
-> Ask [if gold > 1] [once] => a

-> Leave => b
Elder: After.
-> Another => c
`)
    expect(script['start']).toEqual([
      {
        type: 'choice',
        options: [
          { text: 'Ask', target: 'a', condition: 'gold > 1', once: true },
          { text: 'Leave', target: 'b' }
        ]
      },
      { type: 'line', speaker: 'Elder', text: 'After.' },
      { type: 'choice', options: [{ text: 'Another', target: 'c' }] }
    ])
  })

  test('reads directives', () => {
    const script = parseScript(`
== start ==
@set gold -= 5
@set name = "Ada"
@set total += gold * 2
@if gold < 0 => broke
@emit giveItem sword "two words" 3
@jump start
@end
`)
    expect(script['start']).toEqual([
      { type: 'set', name: 'gold', value: 'gold - (5)' },
      { type: 'set', name: 'name', value: '"Ada"' },
      { type: 'set', name: 'total', value: 'total + (gold * 2)' },
      { type: 'if', condition: 'gold < 0', target: 'broke' },
      { type: 'command', name: 'giveItem', args: ['sword', 'two words', '3'] },
      { type: 'jump', target: 'start' },
      { type: 'end' }
    ])
  })

  test('accepts Windows line endings', () => {
    const script = parseScript('== a ==\r\nNarrator: Hi\r\n')
    expect(script['a']).toEqual([{ type: 'line', speaker: 'Narrator', text: 'Hi' }])
  })

  test('a hash in the middle of a line is just text', () => {
    const script = parseScript('== a ==\nElder: You are #1.')
    expect(script['a']).toEqual([{ type: 'line', speaker: 'Elder', text: 'You are #1.' }])
  })

  test('mistakes name the line', () => {
    const lineOf = (source: string): number | undefined => {
      try {
        parseScript(source)
      } catch (error) {
        return (error as DialogueError).line
      }
      return undefined
    }
    expect(lineOf('Hello')).toBe(1)
    expect(lineOf('== a ==\n@wat')).toBe(2)
    expect(lineOf('== a ==\n== a ==')).toBe(2)
    expect(lineOf('== a ==\n-> Missing target')).toBe(2)
    expect(lineOf('== a ==\n\n@if 1 + => a')).toBe(3)
    expect(lineOf('== a ==\nElder: Hi {name')).toBe(2)
    expect(lineOf('== a ==\n@set oops')).toBe(2)
    expect(() => parseScript('== a ==\n@wat')).toThrow('Line 2: Unknown directive "@wat"')
  })

  test('parses hostile input quickly', () => {
    const header = '== a ==\n'
    const inputs = [
      `${header}-> ${' '.repeat(100_000)}`,
      `${header}-> [if ${' '.repeat(100_000)}`,
      `${header}-> x [if${' '.repeat(100_000)}=> a`,
      `${header}@0${' '.repeat(100_000)}`,
      `${header}@if a${' '.repeat(100_000)}b`,
      `${header}@set A=${' '.repeat(100_000)}`,
      `${header}A: ${' '.repeat(100_000)}`,
      `${header}x${'- #'.repeat(30_000)}`,
      `${header}x${' #a'.repeat(30_000)}`
    ]
    for (const input of inputs) {
      const start = performance.now()
      try {
        parseScript(input)
      } catch (error) {
        expect(error).toBeInstanceOf(DialogueError)
      }
      expect(performance.now() - start).toBeLessThan(1000)
    }
  })

  test('keeps brackets that are not markers', () => {
    const script = parseScript('== a ==\n-> Go [nope] to [if] => b')
    expect(script['a']).toEqual([{ type: 'choice', options: [{ text: 'Go [nope] to [if]', target: 'b' }] }])
  })

  test('markers can come in any order and are removed in one pass', () => {
    const script = parseScript('== a ==\n-> [once] Ask [if gold > 1] => b')
    expect(script['a']).toEqual([
      { type: 'choice', options: [{ text: 'Ask', target: 'b', condition: 'gold > 1', once: true }] }
    ])
  })

  test('splits a choice at the last arrow', () => {
    const script = parseScript('== a ==\n-> Is => a trap? => b')
    expect(script['a']).toEqual([{ type: 'choice', options: [{ text: 'Is => a trap?', target: 'b' }] }])
  })
})

describe('validateScript', () => {
  test('accepts a correct script', () => {
    expect(validateScript(parseScript('== a ==\nNarrator: Hi\n@jump b\n== b ==\n@end'))).toEqual([])
  })

  test('reports missing scenes', () => {
    const problems = validateScript(
      parseScript('== a ==\n@jump nowhere\n@if 1 => gone\n-> Go => lost')
    )
    expect(problems.length).toBe(3)
    expect(problems.join('\n')).toContain('unknown scene "nowhere"')
    expect(problems.join('\n')).toContain('unknown scene "gone"')
    expect(problems.join('\n')).toContain('unknown scene "lost"')
  })

  test('reports bad expressions in scripts built by hand', () => {
    const problems = validateScript({
      a: [
        say('X', 'Hello {oops +'),
        assign('n', '1 +'),
        when('(', 'a'),
        ask({ text: 'Go', target: 'a', condition: '??' })
      ]
    })
    expect(problems.length).toBe(4)
  })
})

describe('builders', () => {
  test('create the same instructions as the text format', () => {
    const built = {
      start: [
        say('Elder', 'Hi', 'happy'),
        say(undefined, 'Narration'),
        ask({ text: 'Go', target: 'end' }),
        assign('n', 1),
        when('n > 0', 'end'),
        command('ring', 'bell'),
        goto('end')
      ],
      end: [finish()]
    }
    expect(built.start[0]).toEqual({ type: 'line', speaker: 'Elder', text: 'Hi', tags: ['happy'] })
    expect(built.start[1]).toEqual({ type: 'line', text: 'Narration' })
    expect(built.start[5]).toEqual({ type: 'command', name: 'ring', args: ['bell'] })
    expect(validateScript(built)).toEqual([])
  })
})
