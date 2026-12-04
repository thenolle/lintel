import { afterEach, describe, expect, test } from 'bun:test'
import { AudioEngine, AudioError, spatialize } from '../src/index.ts'
import type { AudioEngineOptions } from '../src/index.ts'

class FakeParam {
  events: Array<[string, ...number[]]> = []
  constructor(public value: number) {}
  setValueAtTime(value: number, time: number) {
    this.value = value
    this.events.push(['set', value, time])
    return this
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.value = value
    this.events.push(['ramp', value, time])
    return this
  }
  setTargetAtTime(value: number, time: number, constant: number) {
    this.value = value
    this.events.push(['target', value, time, constant])
    return this
  }
  cancelScheduledValues(time: number) {
    this.events.push(['cancel', time])
    return this
  }
}

class FakeNode {
  connections: unknown[] = []
  connect(node: unknown) {
    this.connections.push(node)
    return node
  }
  disconnect() {
    this.connections = []
  }
}

class FakeGain extends FakeNode {
  gain = new FakeParam(1)
}

class FakePanner extends FakeNode {
  pan = new FakeParam(0)
}

class FakeSource extends FakeNode {
  buffer: unknown = null
  loop = false
  playbackRate = new FakeParam(1)
  startedAt: number | undefined
  stopCalls: Array<number | undefined> = []
  onended: (() => void) | null = null
  start(when?: number) {
    this.startedAt = when
  }
  stop(when?: number) {
    this.stopCalls.push(when)
  }
  end() {
    this.onended?.()
  }
}

class FakeContext {
  currentTime = 0
  sampleRate = 48000
  state = 'running'
  resumeCalls = 0
  closed = false
  failDecode = false
  destination = new FakeNode()
  gains: FakeGain[] = []
  panners: FakePanner[] = []
  sources: FakeSource[] = []
  createGain() {
    const node = new FakeGain()
    this.gains.push(node)
    return node
  }
  createStereoPanner() {
    const node = new FakePanner()
    this.panners.push(node)
    return node
  }
  createBufferSource() {
    const node = new FakeSource()
    this.sources.push(node)
    return node
  }
  async resume() {
    this.resumeCalls++
    this.state = 'running'
  }
  async suspend() {
    this.state = 'suspended'
  }
  async close() {
    this.closed = true
  }
  async decodeAudioData(data: ArrayBuffer) {
    if (this.failDecode) throw new Error('bad audio')
    return { duration: data.byteLength / 1000 }
  }
}

function setup(options: AudioEngineOptions = {}) {
  const context = new FakeContext()
  const engine = new AudioEngine({
    context: context as unknown as AudioContext,
    suspendWhenHidden: false,
    ...options
  })
  return { context, engine }
}

const buffer = (seconds = 1) => ({ duration: seconds }) as unknown as AudioBuffer

const globals = globalThis as unknown as { AudioContext?: unknown; fetch: typeof fetch }
const originalFetch = globals.fetch
afterEach(() => {
  globals.fetch = originalFetch
  delete globals.AudioContext
})

function stubFetch(response: object | Error): () => number {
  let calls = 0
  globals.fetch = (async () => {
    calls++
    if (response instanceof Error) throw response
    return response
  }) as unknown as typeof fetch
  return () => calls
}

const okResponse = (bytes: number) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  arrayBuffer: async () => new ArrayBuffer(bytes)
})

async function loadError(promise: Promise<unknown>): Promise<AudioError> {
  try {
    await promise
  } catch (error) {
    return error as AudioError
  }
  throw new Error('Expected loading to fail')
}

describe('spatialize', () => {
  const origin = { x: 0, y: 0 }

  test('is full volume and centered at the listener', () => {
    expect(spatialize(origin, origin, 100)).toEqual({ gain: 1, pan: 0 })
  })

  test('fades linearly and pans toward the source', () => {
    expect(spatialize(origin, { x: 50, y: 0 }, 100)).toEqual({ gain: 0.5, pan: 1 })
    const left = spatialize(origin, { x: -25, y: 0 }, 100)
    expect(left.gain).toBeCloseTo(0.75, 9)
    expect(left.pan).toBeCloseTo(-0.5, 9)
  })

  test('is silent at and beyond the maximum distance', () => {
    expect(spatialize(origin, { x: 100, y: 0 }, 100).gain).toBe(0)
    expect(spatialize(origin, { x: 300, y: 400 }, 100).gain).toBe(0)
  })

  test('vertical distance lowers the volume without panning', () => {
    const result = spatialize(origin, { x: 0, y: 60 }, 100)
    expect(result.gain).toBeCloseTo(0.4, 9)
    expect(result.pan).toBe(0)
  })

  test('a larger rolloff fades faster', () => {
    expect(spatialize(origin, { x: 50, y: 0 }, 100, 2).gain).toBeCloseTo(0.25, 9)
  })
})

describe('AudioEngine buses', () => {
  test('connects buses through the master to the output', () => {
    const { context, engine } = setup()
    engine.getVolume('music')
    expect(context.gains[0]?.connections[0]).toBe(context.destination)
    expect(context.gains[1]?.connections[0]).toBe(context.gains[0])
  })

  test('clamps volumes and remembers them', () => {
    const { engine } = setup()
    engine.setVolume('sfx', 3)
    expect(engine.getVolume('sfx')).toBe(1)
    engine.setVolume('sfx', -1)
    expect(engine.getVolume('sfx')).toBe(0)
    engine.setVolume('sfx', 0.4)
    expect(engine.getVolume('sfx')).toBe(0.4)
  })

  test('muting silences a bus and keeps its volume', () => {
    const { context, engine } = setup()
    engine.setVolume('sfx', 0.6)
    const gain = context.gains[1] as FakeGain

    engine.setMuted('sfx', true)
    expect(gain.gain.value).toBe(0)
    expect(engine.isMuted('sfx')).toBe(true)
    expect(engine.getVolume('sfx')).toBe(0.6)

    engine.setMuted('sfx', false)
    expect(gain.gain.value).toBe(0.6)
  })

  test('volumes can be read and restored as a record', () => {
    const { engine } = setup()
    engine.setVolumes({ music: 0.2, sfx: 0.9 })
    expect(engine.volumes).toEqual({ master: 1, music: 0.2, sfx: 0.9 })

    const other = setup({ volumes: engine.volumes })
    expect(other.engine.getVolume('music')).toBe(0.2)
    expect((other.context.gains[1] as FakeGain).gain.value).toBe(0.2)
  })
})

describe('AudioEngine clips and loading', () => {
  test('registers and finds clips', () => {
    const { engine } = setup()
    const clip = engine.add('boom', buffer(2))
    expect(clip.duration).toBe(2)
    expect(engine.get('boom')).toBe(clip)
    expect(engine.has('boom')).toBe(true)
    expect(engine.has('nope')).toBe(false)
  })

  test('an unknown clip is an error', () => {
    const { engine } = setup()
    const error = (() => {
      try {
        engine.get('nope')
      } catch (e) {
        return e as AudioError
      }
      return undefined
    })()
    expect(error?.code).toBe('unknown-clip')
    expect(() => engine.play('nope')).toThrow(AudioError)
  })

  test('loads, decodes and caches a file', async () => {
    const calls = stubFetch(okResponse(2500))
    const { engine } = setup()
    const clip = await engine.load('hit', '/hit.ogg')
    expect(clip.duration).toBe(2.5)
    expect(engine.get('hit')).toBe(clip)
    expect(await engine.load('hit', '/hit.ogg')).toBe(clip)
    expect(calls()).toBe(1)
  })

  test('requests made at the same time share one download', async () => {
    const calls = stubFetch(okResponse(1000))
    const { engine } = setup()
    const [a, b] = await Promise.all([engine.load('a', '/a.ogg'), engine.load('a', '/a.ogg')])
    expect(a).toBe(b)
    expect(calls()).toBe(1)
  })

  test('loadAll reports progress', async () => {
    stubFetch(okResponse(1000))
    const { engine } = setup()
    const progress: Array<[number, number]> = []
    await engine.loadAll({ a: '/a.ogg', b: '/b.ogg' }, (loaded, total) => progress.push([loaded, total]))
    expect(progress).toEqual([
      [1, 2],
      [2, 2]
    ])
    expect(engine.has('a') && engine.has('b')).toBe(true)
  })

  test('reports download and decode failures', async () => {
    const { engine, context } = setup()

    stubFetch({ ok: false, status: 404, statusText: 'Not Found' })
    const missing = await loadError(engine.load('x', '/x.ogg'))
    expect(missing.code).toBe('load-failed')
    expect(missing.message).toContain('404')

    stubFetch(new Error('offline'))
    const offline = await loadError(engine.load('y', '/y.ogg'))
    expect(offline.code).toBe('load-failed')

    stubFetch(okResponse(100))
    context.failDecode = true
    const broken = await loadError(engine.load('z', '/z.ogg'))
    expect(broken.code).toBe('decode-failed')

    context.failDecode = false
    expect((await engine.load('z', '/z.ogg')).name).toBe('z')
  })
})

describe('AudioEngine playback', () => {
  test('builds the audio graph and applies options', () => {
    const { context, engine } = setup()
    context.currentTime = 10
    const clip = engine.add('boom', buffer(2))
    engine.play('boom', { volume: 0.5, pan: -0.25, pitch: 2, loop: true, delay: 0.5 })

    const source = context.sources[0] as FakeSource
    expect(source.buffer).toBe(clip.buffer)
    expect(source.loop).toBe(true)
    expect(source.playbackRate.value).toBe(2)
    expect(source.startedAt).toBe(10.5)

    expect(source.connections[0]).toBe(context.gains[2])
    expect(context.gains[2]?.connections[0]).toBe(context.panners[0])
    expect(context.panners[0]?.connections[0]).toBe(context.gains[1])
    expect(context.gains[2]?.gain.value).toBe(0.5)
    expect(context.panners[0]?.pan.value).toBe(-0.25)
  })

  test('pitch variation uses the random source', () => {
    const high = setup({ random: () => 1 })
    high.engine.add('boom', buffer())
    high.engine.play('boom', { pitchVariation: 0.1 })
    expect((high.context.sources[0] as FakeSource).playbackRate.value).toBeCloseTo(1.1, 9)

    const low = setup({ random: () => 0 })
    low.engine.add('boom', buffer())
    low.engine.play('boom', { pitchVariation: 0.1 })
    expect((low.context.sources[0] as FakeSource).playbackRate.value).toBeCloseTo(0.9, 9)
  })

  test('stops the oldest copy when too many play at once', () => {
    const { context, engine } = setup()
    engine.add('boom', buffer())
    const first = engine.play('boom', { maxInstances: 2 })
    const second = engine.play('boom', { maxInstances: 2 })
    const third = engine.play('boom', { maxInstances: 2 })

    expect((context.sources[0] as FakeSource).stopCalls.length).toBe(1)
    expect(first.playing).toBe(false)
    expect(second.playing).toBe(true)
    expect(third.playing).toBe(true)
    expect(engine.playingCount).toBe(2)
  })

  test('stop ends the sound at once', () => {
    const { context, engine } = setup()
    engine.add('boom', buffer())
    const sound = engine.play('boom')
    sound.stop()
    expect(sound.playing).toBe(false)
    expect((context.sources[0] as FakeSource).stopCalls).toEqual([undefined])
    sound.stop()
    expect((context.sources[0] as FakeSource).stopCalls.length).toBe(1)
  })

  test('stop can fade out first', () => {
    const { context, engine } = setup()
    engine.add('boom', buffer())
    const sound = engine.play('boom')
    context.currentTime = 5
    sound.stop(1)

    const gain = context.gains[2] as FakeGain
    expect(gain.gain.events).toContainEqual(['ramp', 0, 6])
    expect((context.sources[0] as FakeSource).stopCalls[0]).toBeCloseTo(6.02, 9)
    expect(sound.playing).toBe(false)
  })

  test('finished sounds clean up and report back', () => {
    const { context, engine } = setup()
    engine.add('boom', buffer())
    const ended: number[] = []
    const sound = engine.play('boom', { onEnded: () => ended.push(1) })

    const source = context.sources[0] as FakeSource
    source.end()
    expect(ended).toEqual([1])
    expect(sound.playing).toBe(false)
    expect(source.connections).toEqual([])
    expect(engine.playingCount).toBe(0)

    source.end()
    expect(ended).toEqual([1])
  })

  test('volume, pitch and pan change while playing', () => {
    const { context, engine } = setup()
    engine.add('boom', buffer())
    const sound = engine.play('boom')

    sound.volume = 0.3
    expect((context.gains[2] as FakeGain).gain.value).toBe(0.3)
    sound.pitch = 1.5
    expect((context.sources[0] as FakeSource).playbackRate.value).toBe(1.5)
    sound.pan = 2
    expect(sound.pan).toBe(1)
    expect((context.panners[0] as FakePanner).pan.value).toBe(1)
  })

  test('fadeTo ramps the volume', () => {
    const { context, engine } = setup()
    engine.add('boom', buffer())
    const sound = engine.play('boom')
    context.currentTime = 2
    sound.fadeTo(0.2, 1.5)
    expect((context.gains[2] as FakeGain).gain.events).toContainEqual(['ramp', 0.2, 3.5])
    expect(sound.volume).toBe(0.2)
  })

  test('stopAll stops every sound', () => {
    const { engine } = setup()
    engine.add('a', buffer())
    engine.add('b', buffer())
    const first = engine.play('a')
    const second = engine.play('b', { bus: 'voice' })
    engine.stopAll()
    expect(first.playing).toBe(false)
    expect(second.playing).toBe(false)
    expect(engine.playingCount).toBe(0)
  })
})

describe('positional sounds', () => {
  test('are quieter and panned by distance, and follow the listener', () => {
    const { context, engine } = setup()
    engine.add('boom', buffer())
    engine.play('boom', { spatial: { position: { x: 50, y: 0 }, maxDistance: 100 } })
    const gain = context.gains[2] as FakeGain
    const panner = context.panners[0] as FakePanner
    expect(gain.gain.value).toBe(0.5)
    expect(panner.pan.value).toBe(1)

    engine.listener.x = 50
    engine.update()
    expect(gain.gain.value).toBe(1)
    expect(panner.pan.value).toBe(0)
  })

  test('follow a moving source', () => {
    const { context, engine } = setup()
    engine.add('boom', buffer())
    const sound = engine.play('boom', { spatial: { position: { x: 0, y: 0 }, maxDistance: 100 } })
    sound.setPosition(150, 0)
    engine.update()
    expect((context.gains[2] as FakeGain).gain.value).toBe(0)
    expect((context.panners[0] as FakePanner).pan.value).toBe(1)
    expect(sound.position).toEqual({ x: 150, y: 0 })
  })

  test('only positional sounds can be moved', () => {
    const { engine } = setup()
    engine.add('boom', buffer())
    const sound = engine.play('boom')
    const error = (() => {
      try {
        sound.setPosition(1, 1)
      } catch (e) {
        return e as AudioError
      }
      return undefined
    })()
    expect(error?.code).toBe('not-spatial')
  })

  test('need a positive distance', () => {
    const { engine } = setup()
    engine.add('boom', buffer())
    expect(() => engine.play('boom', { spatial: { position: { x: 0, y: 0 }, maxDistance: 0 } })).toThrow(RangeError)
    expect(engine.playingCount).toBe(0)
  })
})

describe('music', () => {
  test('fades in, crossfades and stops', () => {
    const { context, engine } = setup()
    engine.add('theme', buffer(4))
    engine.add('battle', buffer(4))

    const first = engine.music.play('theme')
    const source = context.sources[0] as FakeSource
    const gain = source.connections[0] as FakeGain
    expect(source.loop).toBe(true)
    expect(gain.gain.events).toContainEqual(['ramp', 1, 1])
    expect(engine.music.current).toBe('theme')

    expect(engine.music.play('theme')).toBe(first)
    expect(context.sources.length).toBe(1)

    const second = engine.music.play('battle')
    expect(first.playing).toBe(false)
    expect(source.stopCalls.length).toBe(1)
    expect(engine.music.current).toBe('battle')
    expect(engine.music.sound).toBe(second)

    engine.music.stop(0)
    expect(engine.music.current).toBeUndefined()
    expect(second.playing).toBe(false)
  })

  test('plays on the music bus', () => {
    const { context, engine } = setup()
    engine.add('theme', buffer(4))
    engine.setVolume('music', 0.25)
    engine.music.play('theme', { fade: 0, volume: 0.8 })
    const source = context.sources[0] as FakeSource
    const soundGain = source.connections[0] as FakeGain
    const panner = soundGain.connections[0] as FakePanner
    const bus = panner.connections[0] as FakeGain
    expect(soundGain.gain.value).toBe(0.8)
    expect(bus.gain.value).toBe(0.25)
  })
})

describe('unlocking audio', () => {
  test('resumes on the first interaction, then stops listening', async () => {
    const { context, engine } = setup()
    context.state = 'suspended'
    const target = new EventTarget()
    engine.unlockOnInteraction(target)

    target.dispatchEvent(new Event('pointerdown'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(context.state).toBe('running')
    expect(context.resumeCalls).toBe(1)

    target.dispatchEvent(new Event('keydown'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(context.resumeCalls).toBe(1)
  })

  test('the returned function stops listening early', async () => {
    const { context, engine } = setup()
    context.state = 'suspended'
    const target = new EventTarget()
    const stop = engine.unlockOnInteraction(target)
    stop()
    target.dispatchEvent(new Event('pointerdown'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(context.resumeCalls).toBe(0)
  })
})

describe('engine lifecycle', () => {
  test('needs Web Audio when no context is given', () => {
    expect(() => new AudioEngine({ suspendWhenHidden: false })).toThrow(AudioError)
  })

  test('creates and closes its own context', () => {
    globals.AudioContext = FakeContext
    const engine = new AudioEngine({ suspendWhenHidden: false })
    expect(engine.context).toBeInstanceOf(FakeContext)
    engine.destroy()
    expect((engine.context as unknown as FakeContext).closed).toBe(true)
  })

  test('leaves a context it was given open, and stops its sounds', () => {
    const { context, engine } = setup()
    engine.add('boom', buffer())
    const sound = engine.play('boom')
    engine.destroy()
    expect(sound.playing).toBe(false)
    expect(context.closed).toBe(false)
  })
})
