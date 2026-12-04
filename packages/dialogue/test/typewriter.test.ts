import { describe, expect, test } from 'bun:test'
import { Typewriter } from '../src/index.ts'

describe('Typewriter', () => {
  test('reveals characters at the chosen speed', () => {
    const typewriter = new Typewriter({ charsPerSecond: 10 }).start('Hello world')
    typewriter.update(0.3)
    expect(typewriter.visibleText).toBe('Hel')
    expect(typewriter.visibleCount).toBe(3)
    typewriter.update(0.2)
    expect(typewriter.visibleText).toBe('Hello')
    expect(typewriter.finished).toBe(false)
    expect(typewriter.progress).toBeCloseTo(5 / 11, 6)
  })

  test('pauses after the end of a sentence', () => {
    const typewriter = new Typewriter({ charsPerSecond: 10 }).start('Hi. Yo')
    typewriter.update(0.3)
    expect(typewriter.visibleText).toBe('Hi.')
    typewriter.update(0.2)
    expect(typewriter.visibleText).toBe('Hi.')
    typewriter.update(0.2)
    expect(typewriter.visibleText).toBe('Hi. ')
  })

  test('an ellipsis pauses only at its end', () => {
    const typewriter = new Typewriter({ charsPerSecond: 10 }).start('A... B')
    typewriter.update(0.5)
    expect(typewriter.visibleText).toBe('A...')
    typewriter.update(0.2)
    expect(typewriter.visibleText).toBe('A...')
  })

  test('punctuation inside a word does not pause', () => {
    const typewriter = new Typewriter({ charsPerSecond: 10 }).start('3.14')
    typewriter.update(0.4)
    expect(typewriter.finished).toBe(true)
  })

  test('a new line pauses', () => {
    const typewriter = new Typewriter({ charsPerSecond: 10 }).start('a\nb')
    typewriter.update(0.3)
    expect(typewriter.visibleText).toBe('a\n')
    typewriter.update(0.1)
    expect(typewriter.visibleText).toBe('a\n')
    typewriter.update(0.2)
    expect(typewriter.visibleText).toBe('a\nb')
    expect(typewriter.finished).toBe(true)
  })

  test('pauses can be customized', () => {
    const typewriter = new Typewriter({ charsPerSecond: 10, pauses: { '.': 0 } }).start('Hi. Yo')
    typewriter.update(0.5)
    expect(typewriter.visibleText).toBe('Hi. Y')
  })

  test('skip shows everything', () => {
    const typewriter = new Typewriter().start('Hello')
    typewriter.skip()
    expect(typewriter.finished).toBe(true)
    expect(typewriter.visibleText).toBe('Hello')
    expect(typewriter.progress).toBe(1)
  })

  test('infinite speed shows everything at once', () => {
    const typewriter = new Typewriter({ charsPerSecond: Infinity }).start('Hello. World')
    typewriter.update(0.001)
    expect(typewriter.finished).toBe(true)
  })

  test('reports each revealed character', () => {
    const seen: string[] = []
    const typewriter = new Typewriter({ charsPerSecond: 10, onReveal: (c) => seen.push(c) }).start('abcdef')
    typewriter.update(0.3)
    expect(seen).toEqual(['a', 'b', 'c'])
  })

  test('empty text is finished at once', () => {
    expect(new Typewriter().finished).toBe(true)
    const typewriter = new Typewriter().start('')
    expect(typewriter.finished).toBe(true)
    expect(typewriter.progress).toBe(1)
    expect(typewriter.visibleText).toBe('')
  })

  test('starting again resets everything', () => {
    const typewriter = new Typewriter({ charsPerSecond: 10 }).start('abc')
    typewriter.update(0.2)
    typewriter.start('xyz')
    expect(typewriter.visibleText).toBe('')
    expect(typewriter.text).toBe('xyz')
    expect(typewriter.finished).toBe(false)
  })

  test('counts emoji as one character', () => {
    const typewriter = new Typewriter({ charsPerSecond: 10 }).start('a😀b')
    typewriter.update(0.2)
    expect(typewriter.visibleText).toBe('a😀')
    expect(typewriter.visibleCount).toBe(2)
  })

  test('ignores time that does not move forward', () => {
    const typewriter = new Typewriter({ charsPerSecond: 10 }).start('abc')
    typewriter.update(0)
    typewriter.update(-1)
    expect(typewriter.visibleText).toBe('')
  })
})
