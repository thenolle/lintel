/** Options for {@link Typewriter}. */
export interface TypewriterOptions {
  /** How many characters appear per second. Use `Infinity` to show text at once. Defaults to `40`. */
  charsPerSecond?: number
  /**
   * Extra seconds to wait after a character, merged over the defaults for
   * `. ! ? , ; :` and new lines. Pauses apply at the end of a word or
   * sentence only, so `...`, `?!` and `3.14` flow without stopping.
   */
  pauses?: Readonly<Record<string, number>>
  /**
   * Called for each character as it appears, for example to play a talking blip.
   *
   * @param character - The character that appeared.
   */
  onReveal?: (character: string) => void
}

const DEFAULT_PAUSES: Readonly<Record<string, number>> = {
  '.': 0.25,
  '!': 0.25,
  '?': 0.25,
  ',': 0.12,
  ';': 0.15,
  ':': 0.15,
  '\n': 0.2
}

const TOLERANCE = 1e-9

/**
 * Reveals text a few characters at a time, like speech.
 *
 * Call {@link Typewriter.start} with a line, {@link Typewriter.update} every
 * frame, and draw {@link Typewriter.visibleText}. Let the player call
 * {@link Typewriter.skip} to show the rest at once. Emoji and other characters
 * outside the basic range count as a single character.
 *
 * @example
 * ```ts
 * const typewriter = new Typewriter({ charsPerSecond: 30, onReveal: () => blip.play() })
 * typewriter.start(step.text)
 *
 * // each frame
 * typewriter.update(dt)
 * label.text = typewriter.visibleText
 *
 * if (confirmPressed) {
 *   if (typewriter.finished) step = runner.advance()
 *   else typewriter.skip()
 * }
 * ```
 */
export class Typewriter {
  /** Characters per second. Change it at any time. */
  charsPerSecond: number

  readonly #pauses: Readonly<Record<string, number>>
  readonly #onReveal: ((character: string) => void) | undefined

  #text = ''
  #chars: string[] = []
  #count = 0
  #budget = 0
  #visible = ''
  #visibleCount = 0

  /**
   * @param options - Speed, pauses and the reveal callback.
   */
  constructor(options: TypewriterOptions = {}) {
    this.charsPerSecond = options.charsPerSecond ?? 40
    this.#pauses = { ...DEFAULT_PAUSES, ...options.pauses }
    this.#onReveal = options.onReveal
  }

  /** The whole text being revealed. */
  get text(): string {
    return this.#text
  }

  /** The part of the text that has appeared so far. */
  get visibleText(): string {
    if (this.#visibleCount !== this.#count) {
      this.#visible = this.#chars.slice(0, this.#count).join('')
      this.#visibleCount = this.#count
    }
    return this.#visible
  }

  /** How many characters have appeared. */
  get visibleCount(): number {
    return this.#count
  }

  /** Whether all of the text has appeared. An empty text counts as finished. */
  get finished(): boolean {
    return this.#count >= this.#chars.length
  }

  /** How much of the text has appeared, from 0 to 1. */
  get progress(): number {
    return this.#chars.length === 0 ? 1 : this.#count / this.#chars.length
  }

  /**
   * Begins revealing new text.
   *
   * @param text - The text to reveal.
   */
  start(text: string): this {
    this.#text = text
    this.#chars = Array.from(text)
    this.#count = 0
    this.#budget = 0
    this.#visible = ''
    this.#visibleCount = 0
    return this
  }

  /**
   * Advances time and reveals characters.
   *
   * @param dt - The time step in seconds.
   */
  update(dt: number): this {
    if (this.finished || !(dt > 0)) return this
    if (!Number.isFinite(this.charsPerSecond)) return this.#revealAll()

    const interval = 1 / this.charsPerSecond
    this.#budget += dt
    while (this.#count < this.#chars.length && this.#budget >= interval - TOLERANCE) {
      const index = this.#count++
      this.#budget -= interval + this.#pauseAfter(index)
      this.#onReveal?.(this.#chars[index] as string)
    }
    return this
  }

  /** Shows all of the text at once. */
  skip(): this {
    return this.#revealAll()
  }

  #revealAll(): this {
    this.#count = this.#chars.length
    this.#budget = 0
    return this
  }

  #pauseAfter(index: number): number {
    const character = this.#chars[index] as string
    const pause = this.#pauses[character] ?? 0
    if (pause === 0) return 0
    if (character === '\n') return pause
    const next = this.#chars[index + 1]
    return next === undefined || /[\s"'\u2019\u201d)\]]/.test(next) ? pause : 0
  }
}
