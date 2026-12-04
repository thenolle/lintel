/**
 * An audio playground. Every sound is generated in code, so there are no
 * files to load.
 *
 * Try the buttons for sound effects and music crossfades, the sliders for
 * bus volumes, and click inside the box to place a sound to the left or right
 * of you and near or far. Run it from the repository root with
 * `bun run audio-demo`.
 */
import { AudioEngine } from '@lintel/audio'

const engine = new AudioEngine()
engine.unlockOnInteraction()
const context = engine.context

function synth(seconds: number, sample: (t: number) => number): AudioBuffer {
  const length = Math.floor(context.sampleRate * seconds)
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = sample(i / context.sampleRate)
  return buffer
}

function arpeggio(notes: number[]): AudioBuffer {
  const step = 0.25
  return synth(step * 16, (t) => {
    const index = Math.floor(t / step)
    const frequency = notes[index % notes.length] as number
    return Math.sin(2 * Math.PI * frequency * t) * Math.exp(-(t - index * step) * 12) * 0.3
  })
}

engine.add('blip', synth(0.25, (t) => Math.sin(2 * Math.PI * 660 * t) * Math.exp(-t * 14) * 0.6))
engine.add('thud', synth(0.4, (t) => Math.sin(2 * Math.PI * (120 - 60 * t) * t) * Math.exp(-t * 8) * 0.8))
engine.add('theme', arpeggio([261.63, 311.13, 392, 523.25]))
engine.add('battle', arpeggio([293.66, 349.23, 440, 587.33]))

function must<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`The page is missing ${selector}`)
  return element
}

must('#blip').addEventListener('click', () => engine.play('blip', { pitchVariation: 0.15 }))
must('#thud').addEventListener('click', () => engine.play('thud'))
must('#theme').addEventListener('click', () => engine.music.play('theme', { fade: 1.5, volume: 0.8 }))
must('#battle').addEventListener('click', () => engine.music.play('battle', { fade: 0.5, volume: 0.8 }))
must('#stop-music').addEventListener('click', () => engine.music.stop(1.5))

for (const bus of ['master', 'music', 'sfx']) {
  must<HTMLInputElement>(`#vol-${bus}`).addEventListener('input', (event) => {
    engine.setVolume(bus, Number((event.currentTarget as HTMLInputElement).value))
  })
}

const field = must<HTMLDivElement>('#field')
field.addEventListener('pointerdown', (event) => {
  const box = field.getBoundingClientRect()
  const x = event.clientX - box.left - box.width / 2
  const y = event.clientY - box.top - box.height / 2
  engine.play('blip', { spatial: { position: { x, y }, maxDistance: box.width / 2 }, pitchVariation: 0.1 })

  const dot = document.createElement('div')
  dot.className = 'dot'
  dot.style.left = `${event.clientX - box.left}px`
  dot.style.top = `${event.clientY - box.top}px`
  field.append(dot)
  setTimeout(() => dot.remove(), 400)
})

function frame(): void {
  engine.update()
  requestAnimationFrame(frame)
}
frame()
