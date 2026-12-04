/**
 * Entities, components and systems.
 *
 * An entity is just a handle. Components attach data to it, and systems are
 * plain functions that process every entity with a given set of components.
 * Define components once, at module level, and share them.
 *
 * Run it with `bun run ecs` from the repository root.
 */
import assert from 'node:assert/strict'
import { GameLoop, Schedule, World, defineComponent } from '@lintel/core'
import type { Entity } from '@lintel/core'

interface Vector {
  x: number
  y: number
}

const Position = defineComponent<Vector>('Position')
const Velocity = defineComponent<Vector>('Velocity')
const Lifetime = defineComponent<number>('Lifetime') // seconds remaining

const world = new World()

function spawnParticle(vx: number, vy: number, lifetime: number): Entity {
  const entity = world.spawn()
  world.add(entity, Position, { x: 0, y: 0 })
  world.add(entity, Velocity, { x: vx, y: vy })
  world.add(entity, Lifetime, lifetime)
  return entity
}

const short = spawnParticle(10, 0, 0.1)
const medium = spawnParticle(0, 10, 0.2)
const long = spawnParticle(10, 10, 0.5)

// Systems are functions of (world, dt). `each` visits only the entities that
// have every listed component, and passes their values in the same order.
const movement = (world: World, dt: number): void => {
  world.each([Position, Velocity], (_entity, position, velocity) => {
    position.x += velocity.x * dt
    position.y += velocity.y * dt
  })
}

// Component values are replaced with `add`, since numbers are not objects
// that can be changed in place. Despawning from inside `each` is safe: the
// removal is applied once the iteration finishes, so no entity is skipped.
const aging = (world: World, dt: number): void => {
  world.each([Lifetime], (entity, remaining) => {
    const next = remaining - dt
    if (next <= 0) world.despawn(entity)
    else world.add(entity, Lifetime, next)
  })
}

// A schedule groups systems into named stages. Lower priority numbers run
// first, and equal priorities run in the order they were added.
const schedule = new Schedule()
schedule.add('update', movement)
schedule.add('update', aging, 10)

// Connect the schedule to a game loop. Here `advance` feeds in time by hand;
// in an app, call `loop.start()`.
const loop = new GameLoop({ update: (step) => schedule.run('update', world, step) })
loop.advance(0.25)

assert.equal(world.isAlive(short), false)
assert.equal(world.isAlive(medium), false)
assert.equal(world.isAlive(long), true)
assert.equal(world.entityCount, 1)

// Handles carry a generation, so an old handle never points at a new entity
// that reused its slot.
const replacement = world.spawn()
assert.notEqual(replacement, short)
assert.equal(world.has(short, Position), false)

const survivor = world.get(long, Position)
console.log(`Survivor at (${survivor?.x.toFixed(2)}, ${survivor?.y.toFixed(2)})`)

// `query` returns the matching entities as an array, handy for one-off lookups.
assert.deepEqual(world.query(Lifetime), [long])
