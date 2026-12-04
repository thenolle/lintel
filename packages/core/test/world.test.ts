import { describe, expect, test } from 'bun:test'
import { World, defineComponent } from '../src/index.ts'

const Position = defineComponent<{ x: number; y: number }>('Position')
const Velocity = defineComponent<{ x: number; y: number }>('Velocity')
const Health = defineComponent<number>('Health')
const Tag = defineComponent<true>('Tag')

describe('World entities', () => {
  test('spawn creates alive, distinct entities', () => {
    const world = new World()
    const a = world.spawn()
    const b = world.spawn()
    expect(a).not.toBe(b)
    expect(world.isAlive(a)).toBe(true)
    expect(world.entityCount).toBe(2)
  })

  test('stale handles stay invalid after a slot is reused', () => {
    const world = new World()
    const old = world.spawn()
    world.add(old, Health, 5)
    world.despawn(old)
    const fresh = world.spawn()

    expect(fresh).not.toBe(old)
    expect(world.isAlive(old)).toBe(false)
    expect(world.isAlive(fresh)).toBe(true)
    expect(world.get(old, Health)).toBeUndefined()
    expect(world.get(fresh, Health)).toBeUndefined()
    expect(world.entityCount).toBe(1)
  })

  test('despawning twice is harmless', () => {
    const world = new World()
    const e = world.spawn()
    world.despawn(e)
    world.despawn(e)
    expect(world.entityCount).toBe(0)
  })

  test('clear invalidates every handle', () => {
    const world = new World()
    const e = world.spawn()
    world.add(e, Health, 1)
    world.clear()
    expect(world.isAlive(e)).toBe(false)
    expect(world.entityCount).toBe(0)
    expect(world.query(Health)).toEqual([])
    const next = world.spawn()
    expect(world.isAlive(next)).toBe(true)
    expect(world.isAlive(e)).toBe(false)
  })
})

describe('World components', () => {
  test('add, get, has and remove', () => {
    const world = new World()
    const e = world.spawn()
    expect(world.has(e, Health)).toBe(false)
    expect(world.add(e, Health, 10)).toBe(10)
    expect(world.has(e, Health)).toBe(true)
    expect(world.get(e, Health)).toBe(10)
    world.add(e, Health, 7)
    expect(world.get(e, Health)).toBe(7)
    world.remove(e, Health)
    expect(world.has(e, Health)).toBe(false)
    expect(world.get(e, Health)).toBeUndefined()
  })

  test('adding to a dead entity throws', () => {
    const world = new World()
    const e = world.spawn()
    world.despawn(e)
    expect(() => world.add(e, Health, 1)).toThrow('Health')
  })

  test('removal keeps other entities intact', () => {
    const world = new World()
    const a = world.spawn()
    const b = world.spawn()
    const c = world.spawn()
    world.add(a, Health, 1)
    world.add(b, Health, 2)
    world.add(c, Health, 3)
    world.remove(a, Health)
    expect(world.get(b, Health)).toBe(2)
    expect(world.get(c, Health)).toBe(3)
    expect(world.query(Health).sort()).toEqual([b, c].sort())
  })
})

describe('World queries', () => {
  test('each visits entities that have every component, with typed values', () => {
    const world = new World()
    const moving = world.spawn()
    world.add(moving, Position, { x: 0, y: 0 })
    world.add(moving, Velocity, { x: 2, y: 3 })
    const still = world.spawn()
    world.add(still, Position, { x: 9, y: 9 })

    const visited: number[] = []
    world.each([Position, Velocity], (entity, position, velocity) => {
      visited.push(entity)
      position.x += velocity.x
      position.y += velocity.y
    })

    expect(visited).toEqual([moving])
    expect(world.get(moving, Position)).toEqual({ x: 2, y: 3 })
    expect(world.get(still, Position)).toEqual({ x: 9, y: 9 })
  })

  test('each supports more than three components', () => {
    const world = new World()
    const e = world.spawn()
    world.add(e, Position, { x: 1, y: 1 })
    world.add(e, Velocity, { x: 1, y: 1 })
    world.add(e, Health, 4)
    world.add(e, Tag, true)

    let total = 0
    world.each([Position, Velocity, Health, Tag], (_entity, _p, _v, health, tag) => {
      total += health
      expect(tag).toBe(true)
    })
    expect(total).toBe(4)
  })

  test('each does nothing when a component has no entities', () => {
    const world = new World()
    world.add(world.spawn(), Health, 1)
    let calls = 0
    world.each([Health, Tag], () => calls++)
    expect(calls).toBe(0)
  })

  test('query returns matching entities', () => {
    const world = new World()
    const a = world.spawn()
    const b = world.spawn()
    world.add(a, Health, 1)
    world.add(a, Tag, true)
    world.add(b, Health, 1)
    expect(world.query(Health, Tag)).toEqual([a])
    expect(world.query()).toEqual([])
  })

  test('despawning during each visits every entity exactly once', () => {
    const world = new World()
    for (let n = 1; n <= 5; n++) world.add(world.spawn(), Health, n)

    const seen: number[] = []
    world.each([Health], (entity, health) => {
      seen.push(health)
      world.despawn(entity)
    })

    expect(seen).toEqual([1, 2, 3, 4, 5])
    expect(world.entityCount).toBe(0)
  })

  test('removing another entity during each does not skip or repeat', () => {
    const world = new World()
    const entities = [1, 2, 3, 4].map((n) => {
      const e = world.spawn()
      world.add(e, Health, n)
      return e
    })

    const seen: number[] = []
    world.each([Health], (_entity, health) => {
      seen.push(health)
      if (health === 3) world.remove(entities[0] as number, Health)
    })

    expect(seen).toEqual([1, 2, 3, 4])
    expect(world.has(entities[0] as number, Health)).toBe(false)
  })

  test('components added during each are visible immediately but not visited', () => {
    const world = new World()
    const a = world.spawn()
    world.add(a, Health, 1)

    let visits = 0
    world.each([Health], (entity) => {
      visits++
      const child = world.spawn()
      world.add(child, Health, 99)
      expect(world.get(child, Health)).toBe(99)
      expect(world.isAlive(entity)).toBe(true)
    })

    expect(visits).toBe(1)
    expect(world.query(Health).length).toBe(2)
  })

  test('nested each applies deferred changes only after the outermost call', () => {
    const world = new World()
    const e = world.spawn()
    world.add(e, Health, 1)

    world.each([Health], (entity) => {
      world.each([Health], () => {
        world.despawn(entity)
      })
      expect(world.isAlive(entity)).toBe(true)
    })

    expect(world.isAlive(e)).toBe(false)
  })
})
