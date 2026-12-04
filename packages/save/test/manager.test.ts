import { describe, expect, test } from 'bun:test'
import { LocalStorageBackend, MemoryStorage, SaveError, SaveManager } from '../src/index.ts'
import type { StorageLike } from '../src/index.ts'

interface State {
  level: number
  inventory: Map<string, number>
}

function setup(options: { version?: number; migrations?: Record<number, (data: unknown) => unknown> } = {}) {
  const storage = new MemoryStorage()
  let tick = 0
  const recovered: string[] = []
  const manager = new SaveManager<State>({
    storage,
    namespace: 'game',
    now: () => new Date(Date.UTC(2026, 11, 4, 10, 0, tick++)),
    onRecover: (slot) => recovered.push(slot),
    ...options
  })
  return { storage, manager, recovered }
}

const state = (): State => ({ level: 3, inventory: new Map([['key', 2]]) })

describe('SaveManager', () => {
  test('saves and loads game state with rich types', async () => {
    const { manager } = setup()
    await manager.save('slot-1', state())
    const loaded = await manager.load('slot-1')
    expect(loaded?.level).toBe(3)
    expect(loaded?.inventory.get('key')).toBe(2)
  })

  test('loading an empty slot returns undefined', async () => {
    const { manager } = setup()
    expect(await manager.load('nothing')).toBeUndefined()
    expect(await manager.info('nothing')).toBeUndefined()
    expect(await manager.exists('nothing')).toBe(false)
  })

  test('changes made after saving do not leak into the save', async () => {
    const { manager } = setup()
    const current = state()
    const saving = manager.save('slot-1', current)
    current.level = 99
    current.inventory.clear()
    await saving
    const loaded = await manager.load('slot-1')
    expect(loaded?.level).toBe(3)
    expect(loaded?.inventory.size).toBe(1)
  })

  test('reports slot information', async () => {
    const { manager } = setup({ version: 4, migrations: {} })
    const saved = await manager.save('slot-1', state(), { title: 'Cave', playTime: 120 })
    expect(saved.version).toBe(4)
    const info = await manager.info('slot-1')
    expect(info?.meta).toEqual({ title: 'Cave', playTime: 120 })
    expect(info?.savedAt.toISOString()).toBe('2026-12-04T10:00:00.000Z')
    expect(info?.corrupt).toBe(false)
    expect(await manager.exists('slot-1')).toBe(true)
  })

  test('lists saves newest first and flags damaged ones last', async () => {
    const { manager, storage } = setup()
    await manager.save('old', state())
    await manager.save('new', state())
    await storage.set('game/save/broken', '{nope')
    const slots = (await manager.list()).map((info) => [info.slot, info.corrupt])
    expect(slots).toEqual([
      ['new', false],
      ['old', false],
      ['broken', true]
    ])
  })

  test('deletes a slot and its backup', async () => {
    const { manager, storage } = setup()
    await manager.save('slot-1', state())
    await manager.save('slot-1', state())
    await manager.delete('slot-1')
    expect(storage.size).toBe(0)
    await manager.delete('slot-1')
  })

  test('copies a slot', async () => {
    const { manager } = setup()
    await manager.save('a', state(), { title: 'Original' })
    expect(await manager.copy('a', 'b')).toBe(true)
    expect((await manager.info('b'))?.meta).toEqual({ title: 'Original' })
    expect((await manager.load('b'))?.level).toBe(3)
    expect(await manager.copy('missing', 'c')).toBe(false)
  })

  test('validates slot names', async () => {
    const { manager } = setup()
    for (const slot of ['', '../x', 'a b', '-lead', 'x'.repeat(65)]) {
      const error = (await manager.save(slot, state()).catch((e: unknown) => e)) as SaveError
      expect(error.code).toBe('invalid-slot')
    }
  })
})

describe('migrations', () => {
  test('older saves are upgraded step by step', async () => {
    const storage = new MemoryStorage()
    const v1 = new SaveManager<{ hp: number }>({ storage, namespace: 'g', version: 1 })
    await v1.save('s', { hp: 10 })

    const v3 = new SaveManager<{ health: number; mana: number }>({
      storage,
      namespace: 'g',
      version: 3,
      migrations: {
        1: (old) => ({ health: (old as { hp: number }).hp }),
        2: (old) => ({ ...(old as { health: number }), mana: 5 })
      }
    })
    expect(await v3.load('s')).toEqual({ health: 10, mana: 5 })
  })

  test('a missing migration is reported', async () => {
    const storage = new MemoryStorage()
    await new SaveManager({ storage, namespace: 'g', version: 1 }).save('s', {})
    const next = new SaveManager({ storage, namespace: 'g', version: 2 })
    const error = (await next.load('s').catch((e: unknown) => e)) as SaveError
    expect(error.code).toBe('migration-failed')
  })

  test('a failing migration is reported with its cause', async () => {
    const storage = new MemoryStorage()
    await new SaveManager({ storage, namespace: 'g', version: 1 }).save('s', {})
    const next = new SaveManager({
      storage,
      namespace: 'g',
      version: 2,
      migrations: {
        1: () => {
          throw new Error('bad data')
        }
      }
    })
    const error = (await next.load('s').catch((e: unknown) => e)) as SaveError
    expect(error.code).toBe('migration-failed')
    expect((error.cause as Error).message).toBe('bad data')
  })

  test('saves from a newer game are refused', async () => {
    const storage = new MemoryStorage()
    await new SaveManager({ storage, namespace: 'g', version: 5 }).save('s', {})
    const older = new SaveManager({ storage, namespace: 'g', version: 2 })
    const error = (await older.load('s').catch((e: unknown) => e)) as SaveError
    expect(error.code).toBe('newer-version')
  })
})

describe('damaged saves', () => {
  test('a damaged save falls back to the backup', async () => {
    const { manager, storage, recovered } = setup()
    await manager.save('slot-1', { ...state(), level: 1 })
    await manager.save('slot-1', { ...state(), level: 2 })
    await storage.set('game/save/slot-1', '{"broken":')

    const loaded = await manager.load('slot-1')
    expect(loaded?.level).toBe(1)
    expect(recovered).toEqual(['slot-1'])
  })

  test('a tampered save fails its integrity check', async () => {
    const { manager, storage } = setup()
    await manager.save('slot-1', state())
    const raw = (await storage.get('game/save/slot-1')) as string
    await storage.set('game/save/slot-1', raw.replace('"level":3', '"level":9'))
    const error = (await manager.load('slot-1').catch((e: unknown) => e)) as SaveError
    expect(error.code).toBe('corrupt')
    expect(error.message).toContain('integrity')
  })

  test('without a backup the corruption is reported', async () => {
    const { manager, storage } = setup()
    await storage.set('game/save/slot-1', 'garbage')
    const error = (await manager.load('slot-1').catch((e: unknown) => e)) as SaveError
    expect(error.code).toBe('corrupt')
  })

  test('both the save and its backup being damaged is reported', async () => {
    const { manager, storage } = setup()
    await manager.save('slot-1', state())
    await manager.save('slot-1', state())
    await storage.set('game/save/slot-1', 'garbage')
    await storage.set('game/backup/slot-1', 'garbage')
    const error = (await manager.load('slot-1').catch((e: unknown) => e)) as SaveError
    expect(error.code).toBe('corrupt')
  })

  test('a damaged save never overwrites a good backup', async () => {
    const { manager, storage } = setup()
    await manager.save('slot-1', { ...state(), level: 1 })
    await manager.save('slot-1', { ...state(), level: 2 })
    await storage.set('game/save/slot-1', 'garbage')
    await manager.save('slot-1', { ...state(), level: 3 })

    await storage.set('game/save/slot-1', 'garbage')
    expect((await manager.load('slot-1'))?.level).toBe(1)
  })

  test('a save with an unknown type tag is reported as corrupt', async () => {
    const { manager, storage } = setup()
    await manager.save('slot-1', state())
    const raw = JSON.parse((await storage.get('game/save/slot-1')) as string)
    raw.data = { $type: 'Banana' }
    const { checksum } = await import('../src/index.ts')
    raw.checksum = checksum(JSON.stringify(raw.data))
    await storage.set('game/save/slot-1', JSON.stringify(raw))
    const error = (await manager.load('slot-1').catch((e: unknown) => e)) as SaveError
    expect(error.code).toBe('corrupt')
  })
})

describe('LocalStorageBackend', () => {
  function fakeStorage(limit = Number.POSITIVE_INFINITY): StorageLike & { map: Map<string, string> } {
    const map = new Map<string, string>()
    return {
      map,
      get length() {
        return map.size
      },
      key: (index) => [...map.keys()][index] ?? null,
      getItem: (key) => map.get(key) ?? null,
      setItem(key, value) {
        if ([...map.values()].join('').length + value.length > limit) throw new Error('QuotaExceededError')
        map.set(key, value)
      },
      removeItem: (key) => void map.delete(key)
    }
  }

  test('works as a save backend', async () => {
    const backend = new LocalStorageBackend(fakeStorage())
    const manager = new SaveManager<State>({ storage: backend, namespace: 'game' })
    await manager.save('slot-1', state())
    await manager.save('slot-2', state())
    expect((await manager.list()).length).toBe(2)
    expect((await manager.load('slot-1'))?.level).toBe(3)
    await manager.delete('slot-1')
    expect(await manager.exists('slot-1')).toBe(false)
  })

  test('lists only keys with the prefix', async () => {
    const storage = fakeStorage()
    storage.setItem('a/1', 'x')
    storage.setItem('b/1', 'y')
    expect(await new LocalStorageBackend(storage).keys('a/')).toEqual(['a/1'])
  })

  test('a full storage is reported as a save error', async () => {
    const backend = new LocalStorageBackend(fakeStorage(10))
    const error = (await backend.set('k', 'x'.repeat(50)).catch((e: unknown) => e)) as SaveError
    expect(error.code).toBe('storage-failed')
  })

  test('reports when localStorage cannot be used', () => {
    expect(() => new LocalStorageBackend()).toThrow(SaveError)
  })
})
