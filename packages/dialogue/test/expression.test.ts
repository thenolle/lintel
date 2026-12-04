import { describe, expect, test } from 'bun:test'
import {
  DialogueError,
  compile,
  evaluateExpression,
  interpolate,
  interpolationExpressions,
  isTruthy
} from '../src/index.ts'
import type { EvalContext, Value } from '../src/index.ts'

function context(
  variables: Record<string, Value> = {},
  functions: Record<string, (...args: Value[]) => Value> = {}
): EvalContext {
  return {
    get: (name) => variables[name],
    call(name, args) {
      const fn = functions[name]
      if (!fn) throw new Error(`no function ${name}`)
      return fn(...args)
    }
  }
}

const run = (source: string, variables?: Record<string, Value>): Value =>
  evaluateExpression(source, context(variables))

describe('expressions', () => {
  test('follow the usual operator precedence', () => {
    expect(run('1 + 2 * 3')).toBe(7)
    expect(run('(1 + 2) * 3')).toBe(9)
    expect(run('10 - 4 - 3')).toBe(3)
    expect(run('7 % 4')).toBe(3)
    expect(run('10 / 4')).toBe(2.5)
  })

  test('support unary operators', () => {
    expect(run('-2 + 5')).toBe(3)
    expect(run('2 * -3')).toBe(-6)
    expect(run('!0')).toBe(true)
    expect(run('not false')).toBe(true)
  })

  test('compare and combine conditions', () => {
    expect(run('3 > 2 && 2 >= 2')).toBe(true)
    expect(run('1 == 1.0')).toBe(true)
    expect(run('1 != 2')).toBe(true)
    expect(run("'a' == 'a'")).toBe(true)
    expect(run("'abc' < 'abd'")).toBe(true)
    expect(run('true and false or true')).toBe(true)
    expect(run('1 < 2 && 2 < 1')).toBe(false)
  })

  test('join text with +', () => {
    expect(run("'a' + 'b'")).toBe('ab')
    expect(run("'n=' + 5")).toBe('n=5')
    expect(run('"it\\\'s"')).toBe("it's")
  })

  test('read variables, including dotted names', () => {
    expect(run('gold * 2', { gold: 4 })).toBe(8)
    expect(run('quest.bridge', { 'quest.bridge': true })).toBe(true)
  })

  test('call functions', () => {
    const ctx = context({}, { double: (n) => Number(n) * 2, add: (a, b) => Number(a) + Number(b) })
    expect(evaluateExpression('double(2 + 1)', ctx)).toBe(6)
    expect(evaluateExpression('add(1, 2) + 1', ctx)).toBe(4)
  })

  test('&& and || stop as soon as the answer is known', () => {
    const ctx = context(
      {},
      {
        boom: () => {
          throw new Error('should not be called')
        }
      }
    )
    expect(evaluateExpression('false && boom()', ctx)).toBe(false)
    expect(evaluateExpression('true || boom()', ctx)).toBe(true)
  })

  test('decide what counts as true', () => {
    expect([false, 0, ''].map(isTruthy)).toEqual([false, false, false])
    expect([true, 1, -1, 'x'].map(isTruthy)).toEqual([true, true, true, true])
  })

  test('report mistakes', () => {
    expect(() => compile('1 +')).toThrow('Unexpected end of expression')
    expect(() => compile('1 2')).toThrow('Unexpected "2"')
    expect(() => compile('(1')).toThrow(DialogueError)
    expect(() => compile("'abc")).toThrow('closing quote')
    expect(() => compile('@')).toThrow('Unexpected "@"')
    expect(() => compile('')).toThrow(DialogueError)
    expect(() => run('ghost')).toThrow('Unknown variable "ghost"')
    expect(() => run("'a' - 1")).toThrow('needs numbers')
  })

  test('are cached', () => {
    expect(compile('1 + 1')).toBe(compile('1 + 1'))
  })
})

describe('interpolation', () => {
  test('fills in expressions', () => {
    const ctx = context({ name: 'Ada', gold: 5 })
    expect(interpolate('Hi {name}, you have {gold + 1} coins.', ctx)).toBe('Hi Ada, you have 6 coins.')
    expect(interpolate('no braces', ctx)).toBe('no braces')
  })

  test('escaped braces stay as text', () => {
    expect(interpolate('\\{x\\}', context())).toBe('{x}')
  })

  test('lists the expressions in a text', () => {
    expect(interpolationExpressions('{name} has {gold + 1}')).toEqual(['name', 'gold + 1'])
  })

  test('an unclosed brace is an error', () => {
    expect(() => interpolate('Hi {name', context({ name: 'Ada' }))).toThrow('Missing "}"')
  })
})
