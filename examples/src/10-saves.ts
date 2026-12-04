/**
 * Saving and loading.
 *
 * A `SaveManager` writes your game state into named slots. It keeps `Map`,
 * `Set`, `Date`, typed arrays and other values that plain JSON would lose,
 * upgrades old saves with your migrations, and recovers from damaged files.
 *
 * This example keeps saves in memory. In a browser, use
 * `new LocalStorageBackend()` instead and everything else stays the same.
 *
 * Run it with `bun run saves` from the repository root.
 */
import assert from 'node:assert/strict'
import { Autosaver, MemoryStorage, SaveError, SaveManager, Settings } from '@lintel/save'

interface State {
  level: number
  hp: number
  inventory: Map<string, number>
  visited: Set<string>
}

const storage = new MemoryStorage()

// --- Saving and loading -------------------------------------------------------

const saves = new SaveManager<State>({ storage, namespace: 'cave-game', version: 1 })

const state: State = {
  level: 3,
  hp: 7,
  inventory: new Map([['torch', 2]]),
  visited: new Set(['start', 'bridge'])
}

// The metadata is what a load-game menu shows, without loading the state.
await saves.save('slot-1', state, { title: 'The Bridge', playTime: 5400 })

const loaded = await saves.load('slot-1')
assert.equal(loaded?.inventory.get('torch'), 2)
assert.ok(loaded?.visited.has('bridge'))

for (const info of await saves.list()) {
  console.log(`${info.slot}: ${String(info.meta['title'])} (${info.savedAt.toISOString()})`)
}

// --- Updating the game without breaking old saves ------------------------------

// Version 2 adds `mana`. A migration upgrades saves written by version 1.
const upgraded = new SaveManager<State & { mana: number }>({
  storage,
  namespace: 'cave-game',
  version: 2,
  migrations: { 1: (old) => ({ ...(old as State), mana: 10 }) }
})
const migrated = await upgraded.load('slot-1')
assert.equal(migrated?.mana, 10)
assert.equal(migrated?.level, 3)

// A save from a newer game is refused, never silently downgraded.
await upgraded.save('slot-2', { ...state, mana: 5 })
const newerError = (await saves.load('slot-2').catch((e: unknown) => e)) as SaveError
assert.equal(newerError.code, 'newer-version')

// --- Damaged files -------------------------------------------------------------

// Saving over a slot keeps the previous good save as a backup.
await saves.save('slot-1', { ...state, level: 4 })
await storage.set('cave-game/save/slot-1', '{"truncated":') // a crash while writing

const recovered = new SaveManager<State>({
  storage,
  namespace: 'cave-game',
  onRecover: (slot) => console.log(`Recovered ${slot} from its backup`)
})
assert.equal((await recovered.load('slot-1'))?.level, 3)

// --- Autosave ------------------------------------------------------------------

// Call `update` from your game loop. Saves rotate through three slots, always
// overwriting the oldest, and never overlap.
const autosaver = new Autosaver(saves, () => state, {
  interval: 60,
  meta: () => ({ title: 'Autosave' })
})
for (let second = 0; second < 61; second++) autosaver.update(1)
await autosaver.idle()
assert.equal(await autosaver.latestSlot(), 'auto-1')

// --- Settings ------------------------------------------------------------------

// Player preferences merge over your defaults, so options you add later
// appear for existing players with their default value.
const settings = new Settings(storage, 'cave-game', { volume: 0.8, shake: true })
await settings.update({ volume: 0.4 })
const reloaded = await new Settings(storage, 'cave-game', { volume: 0.8, shake: true }).load()
assert.equal(reloaded.volume, 0.4)
console.log(`Volume ${reloaded.volume}, screen shake ${reloaded.shake}`)
