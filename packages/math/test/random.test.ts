import { describe, expect, test } from 'bun:test'
import { Random } from '../src/index.ts'

describe('Random', () => {
  test('the same seed gives the same sequence', () => {
    const a = new Random('seed')
    const b = new Random('seed')
    for (let i = 0; i < 20; i++) expect(a.next()).toBe(b.next())
  })

  test('different seeds give different sequences', () => {
    expect(new Random(1).next()).not.toBe(new Random(2).next())
  })

  test('next stays within [0, 1)', () => {
    const rng = new Random(7)
    for (let i = 0; i < 1000; i++) {
      const n = rng.next()
      expect(n).toBeGreaterThanOrEqual(0)
      expect(n).toBeLessThan(1)
    }
  })

  test('int is inclusive on both ends', () => {
    const rng = new Random(3)
    const seen = new Set<number>()
    for (let i = 0; i < 500; i++) seen.add(rng.int(1, 6))
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6])
  })

  test('state can be saved and restored', () => {
    const rng = new Random(42)
    rng.next()
    const saved = rng.state
    const expected = [rng.next(), rng.next()]
    rng.state = saved
    expect([rng.next(), rng.next()]).toEqual(expected)
  })

  test('fork continues independently', () => {
    const rng = new Random(9)
    const fork = rng.fork()
    expect(fork.next()).toBe(rng.next())
    fork.next()
    fork.next()
    expect(rng.state).not.toBe(fork.state)
  })

  test('shuffle keeps every element', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8]
    const result = new Random(5).shuffle([...items])
    expect([...result].sort()).toEqual(items)
  })

  test('pick throws on an empty array', () => {
    expect(() => new Random(1).pick([])).toThrow(RangeError)
    expect(new Random(1).pick(['a'])).toBe('a')
  })
})
