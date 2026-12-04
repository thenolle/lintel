/**
 * Pathfinding and state machines for NPCs.
 *
 * Run it with `bun run ai` from the repository root.
 */
import assert from 'node:assert/strict'
import { StateMachine, findPath, lineOfSight, pathLength, smoothPath } from '@lintel/ai'
import type { PathGrid } from '@lintel/ai'

// --- Pathfinding -----------------------------------------------------------------

// Any grid works. With a tile map, `isBlocked` would call `map.grid('ground').isSolid`.
const rows = ['..........', '.####.###.', '.#........', '.#.#####..', '...#......']
const grid: PathGrid = {
  width: 10,
  height: rows.length,
  isBlocked: (x, y) => rows[y]?.[x] === '#'
}

const path = findPath(grid, { x: 0, y: 0 }, { x: 9, y: 4 })
assert.ok(path)

// Grid paths zigzag. Smoothing keeps only the corners that matter.
const smooth = smoothPath(grid, path)
assert.ok(smooth.length <= path.length)
assert.ok(pathLength(smooth) <= pathLength(path) + 1e-9)
console.log(`Path of ${path.length} cells smoothed to ${smooth.length} waypoints`)

// The same check answers "can the guard see the player?".
assert.equal(lineOfSight(grid, { x: 0, y: 0 }, { x: 9, y: 0 }), true)
assert.equal(lineOfSight(grid, { x: 0, y: 0 }, { x: 4, y: 3 }), false)

// --- State machines --------------------------------------------------------------

interface Guard {
  seesPlayer: boolean
  log: string[]
}
type Mode = 'patrol' | 'chase' | 'search'

const guard: Guard = { seesPlayer: false, log: [] }

// An `update` returns the state to switch to, so the rules for leaving a state
// stay next to the state.
const brain: StateMachine<Guard, Mode> = new StateMachine<Guard, Mode>(
  guard,
  {
    patrol: {
      enter: (g) => g.log.push('patrolling'),
      update: (g) => (g.seesPlayer ? 'chase' : undefined)
    },
    chase: {
      enter: (g) => g.log.push('chasing'),
      update: (g) => (g.seesPlayer ? undefined : 'search')
    },
    search: {
      enter: (g) => g.log.push('searching'),
      update: (g) => (g.seesPlayer ? 'chase' : brain.time > 2 ? 'patrol' : undefined)
    }
  },
  'patrol'
)

brain.update(0.5)
guard.seesPlayer = true
brain.update(0.5) // spots the player
guard.seesPlayer = false
brain.update(0.5) // loses the player
for (let second = 0; second < 3; second++) brain.update(1) // searches, then gives up

assert.deepEqual(guard.log, ['patrolling', 'chasing', 'searching', 'patrolling'])
assert.equal(brain.current, 'patrol')
console.log(`Guard behaviour: ${guard.log.join(' → ')}`)
