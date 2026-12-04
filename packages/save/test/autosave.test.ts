import { describe, expect, test } from 'bun:test'
import { Autosaver, MemoryStorage, SaveManager, Settings } from '../src/index.ts'

function setup() {
  const storage = new MemoryStorage()
  let tick = 0
  const manager = new SaveManager<{ n: number }>({
    storage,
    namespace: 'game',
    now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++))
  })
  return { storage, manager }
}

describe('Autosaver', () => {
  test('saves when the interval passes', async () => {
    const { manager } = setup()
    let n = 0
    const autosaver = new Autosaver(manager, () => ({ n: ++n }), { interval: 10 })

    autosaver.update(4)
    autosaver.update(5)
    await autosaver.idle()
    expect(await manager.list()).toEqual([])

    autosaver.update(1)
    await autosaver.idle()
    expect((await manager.list()).length).toBe(1)
    expect((await manager.load('auto-1'))?.n).toBe(1)
  })

  test('rotates through slots, overwriting the oldest', async () => {
    const { manager } = setup()
    let n = 0
    const autosaver = new Autosaver(manager, () => ({ n: ++n }), { slots: 3 })

    for (let i = 0; i < 4; i++) await autosaver.saveNow()
    const values = Object.fromEntries(
      await Promise.all(['auto-1', 'auto-2', 'auto-3'].map(async (slot) => [slot, (await manager.load(slot))?.n]))
    )
    expect(values).toEqual({ 'auto-1': 4, 'auto-2': 2, 'auto-3': 3 })
    expect(await autosaver.latestSlot()).toBe('auto-1')
    expect((await autosaver.loadLatest())?.n).toBe(4)
  })

  test('a new autosaver continues the rotation of the old one', async () => {
    const { manager } = setup()
    let n = 0
    const first = new Autosaver(manager, () => ({ n: ++n }), { slots: 2 })
    await first.saveNow()
    await first.saveNow()

    const second = new Autosaver(manager, () => ({ n: ++n }), { slots: 2 })
    await second.saveNow()
    expect((await manager.load('auto-1'))?.n).toBe(3)
    expect((await manager.load('auto-2'))?.n).toBe(2)
  })

  test('a damaged slot is replaced first', async () => {
    const { manager, storage } = setup()
    let n = 0
    const autosaver = new Autosaver(manager, () => ({ n: ++n }), { slots: 2 })
    await autosaver.saveNow()
    await autosaver.saveNow()
    await storage.set('game/save/auto-2', 'garbage')
    await autosaver.saveNow()
    expect((await manager.load('auto-2'))?.n).toBe(3)
  })

  test('does not overlap saves', async () => {
    const { manager } = setup()
    const autosaver = new Autosaver(manager, () => ({ n: 1 }))
    const first = autosaver.saveNow()
    const second = autosaver.saveNow()
    expect(await second).toBeUndefined()
    expect(await first).toBeDefined()
  })

  test('stores metadata for menus', async () => {
    const { manager } = setup()
    const autosaver = new Autosaver(manager, () => ({ n: 1 }), { meta: () => ({ title: 'Cave' }) })
    await autosaver.saveNow()
    expect((await manager.info('auto-1'))?.meta).toEqual({ title: 'Cave' })
  })

  test('pausing stops the timer', async () => {
    const { manager } = setup()
    const autosaver = new Autosaver(manager, () => ({ n: 1 }), { interval: 1 })
    autosaver.enabled = false
    autosaver.update(10)
    await autosaver.idle()
    expect(await manager.list()).toEqual([])
  })

  test('failures are reported, not thrown', async () => {
    const { manager } = setup()
    const errors: unknown[] = []
    const autosaver = new Autosaver(
      manager,
      () => {
        throw new Error('state unavailable')
      },
      { interval: 1, onError: (error) => errors.push(error) }
    )
    autosaver.update(2)
    await autosaver.idle()
    expect(errors.length).toBe(1)
    expect((autosaver.lastError as Error).message).toBe('state unavailable')
    expect(await autosaver.saveNow()).toBeUndefined()
  })

  test('loadLatest finds nothing when there are no autosaves', async () => {
    const { manager } = setup()
    const autosaver = new Autosaver(manager, () => ({ n: 1 }))
    expect(await autosaver.latestSlot()).toBeUndefined()
    expect(await autosaver.loadLatest()).toBeUndefined()
  })

  test('rejects invalid options', () => {
    const { manager } = setup()
    expect(() => new Autosaver(manager, () => ({ n: 1 }), { interval: 0 })).toThrow(RangeError)
    expect(() => new Autosaver(manager, () => ({ n: 1 }), { slots: 0 })).toThrow(RangeError)
  })
})

describe('Settings', () => {
  const defaults = { volume: 0.8, fullscreen: false, muted: new Set<string>() }

  test('starts with the defaults', async () => {
    const settings = new Settings(new MemoryStorage(), 'game', defaults)
    expect(settings.value.volume).toBe(0.8)
    expect((await settings.load()).volume).toBe(0.8)
  })

  test('updates persist across instances', async () => {
    const storage = new MemoryStorage()
    const first = new Settings(storage, 'game', defaults)
    await first.update({ volume: 0.3, muted: new Set(['music']) })

    const second = new Settings(storage, 'game', defaults)
    const loaded = await second.load()
    expect(loaded.volume).toBe(0.3)
    expect(loaded.muted.has('music')).toBe(true)
    expect(loaded.fullscreen).toBe(false)
  })

  test('options added later get their defaults', async () => {
    const storage = new MemoryStorage()
    await new Settings(storage, 'game', { volume: 0.5 }).update({ volume: 0.2 })
    const upgraded = await new Settings(storage, 'game', { volume: 0.5, shake: true }).load()
    expect(upgraded).toEqual({ volume: 0.2, shake: true })
  })

  test('damaged settings fall back to the defaults', async () => {
    const storage = new MemoryStorage({ 'game/settings': '{nope' })
    expect((await new Settings(storage, 'game', defaults).load()).volume).toBe(0.8)
  })

  test('reset restores the defaults and forgets the stored values', async () => {
    const storage = new MemoryStorage()
    const settings = new Settings(storage, 'game', defaults)
    await settings.update({ volume: 0.1 })
    await settings.reset()
    expect(settings.value.volume).toBe(0.8)
    expect(storage.size).toBe(0)
  })
})
