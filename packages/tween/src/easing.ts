/**
 * Reshapes progress. It takes how far along an animation is, from 0 to 1,
 * and returns how far along the value should be.
 *
 * @param t - The progress from 0 to 1.
 */
export type EasingFunction = (t: number) => number

interface Family {
  readonly in: EasingFunction
  readonly out: EasingFunction
  readonly inOut: EasingFunction
}

const power = (p: number): Family => ({
  in: (t) => t ** p,
  out: (t) => 1 - (1 - t) ** p,
  inOut: (t) => (t < 0.5 ? 2 ** (p - 1) * t ** p : 1 - (-2 * t + 2) ** p / 2)
})

const BACK = 1.70158
const BACK_IN_OUT = BACK * 1.525
const ELASTIC = (2 * Math.PI) / 3
const ELASTIC_IN_OUT = (2 * Math.PI) / 4.5

const bounceOut: EasingFunction = (t) => {
  const n = 7.5625
  const d = 2.75
  if (t < 1 / d) return n * t * t
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375
  return n * (t -= 2.625 / d) * t + 0.984375
}

const quad = power(2)
const cubic = power(3)
const quart = power(4)
const quint = power(5)

/**
 * Ready-made easing curves, by name. Names ending in `In` start slowly,
 * `Out` end slowly, and `InOut` do both. `back` overshoots, `elastic`
 * springs and `bounce` bounces.
 *
 * @example
 * ```ts
 * easings.cubicOut(0.5) // 0.875
 * ```
 */
export const easings = {
  linear: (t: number) => t,
  quadIn: quad.in,
  quadOut: quad.out,
  quadInOut: quad.inOut,
  cubicIn: cubic.in,
  cubicOut: cubic.out,
  cubicInOut: cubic.inOut,
  quartIn: quart.in,
  quartOut: quart.out,
  quartInOut: quart.inOut,
  quintIn: quint.in,
  quintOut: quint.out,
  quintInOut: quint.inOut,
  sineIn: (t: number) => 1 - Math.cos((t * Math.PI) / 2),
  sineOut: (t: number) => Math.sin((t * Math.PI) / 2),
  sineInOut: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  expoIn: (t: number) => (t === 0 ? 0 : 2 ** (10 * t - 10)),
  expoOut: (t: number) => (t === 1 ? 1 : 1 - 2 ** (-10 * t)),
  expoInOut: (t: number) =>
    t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2,
  circIn: (t: number) => 1 - Math.sqrt(1 - t * t),
  circOut: (t: number) => Math.sqrt(1 - (t - 1) ** 2),
  circInOut: (t: number) =>
    t < 0.5 ? (1 - Math.sqrt(1 - (2 * t) ** 2)) / 2 : (Math.sqrt(1 - (-2 * t + 2) ** 2) + 1) / 2,
  backIn: (t: number) => (BACK + 1) * t ** 3 - BACK * t ** 2,
  backOut: (t: number) => 1 + (BACK + 1) * (t - 1) ** 3 + BACK * (t - 1) ** 2,
  backInOut: (t: number) =>
    t < 0.5
      ? ((2 * t) ** 2 * ((BACK_IN_OUT + 1) * 2 * t - BACK_IN_OUT)) / 2
      : ((2 * t - 2) ** 2 * ((BACK_IN_OUT + 1) * (2 * t - 2) + BACK_IN_OUT) + 2) / 2,
  elasticIn: (t: number) =>
    t === 0 ? 0 : t === 1 ? 1 : -(2 ** (10 * t - 10)) * Math.sin((10 * t - 10.75) * ELASTIC),
  elasticOut: (t: number) =>
    t === 0 ? 0 : t === 1 ? 1 : 2 ** (-10 * t) * Math.sin((10 * t - 0.75) * ELASTIC) + 1,
  elasticInOut: (t: number) =>
    t === 0
      ? 0
      : t === 1
        ? 1
        : t < 0.5
          ? -(2 ** (20 * t - 10) * Math.sin((20 * t - 11.125) * ELASTIC_IN_OUT)) / 2
          : (2 ** (-20 * t + 10) * Math.sin((20 * t - 11.125) * ELASTIC_IN_OUT)) / 2 + 1,
  bounceIn: (t: number) => 1 - bounceOut(1 - t),
  bounceOut,
  bounceInOut: (t: number) => (t < 0.5 ? (1 - bounceOut(1 - 2 * t)) / 2 : (1 + bounceOut(2 * t - 1)) / 2)
} as const satisfies Record<string, EasingFunction>

/** The name of a curve in {@link easings}. */
export type EasingName = keyof typeof easings

/**
 * Creates a curve like CSS `cubic-bezier()`.
 *
 * @param x1 - The x of the first control point, from 0 to 1.
 * @param y1 - The y of the first control point.
 * @param x2 - The x of the second control point, from 0 to 1.
 * @param y2 - The y of the second control point.
 * @throws {RangeError} If an x value is outside 0 to 1.
 * @example
 * ```ts
 * const ease = cubicBezier(0.25, 0.1, 0.25, 1) // CSS "ease"
 * ```
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EasingFunction {
  if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) throw new RangeError('The x values of a Bézier curve must be between 0 and 1')

  const ax = 1 - 3 * x2 + 3 * x1
  const bx = 3 * x2 - 6 * x1
  const cx = 3 * x1
  const ay = 1 - 3 * y2 + 3 * y1
  const by = 3 * y2 - 6 * y1
  const cy = 3 * y1

  const sampleX = (s: number): number => ((ax * s + bx) * s + cx) * s
  const sampleY = (s: number): number => ((ay * s + by) * s + cy) * s
  const slopeX = (s: number): number => (3 * ax * s + 2 * bx) * s + cx

  return (t) => {
    if (t <= 0) return 0
    if (t >= 1) return 1
    let s = t
    for (let i = 0; i < 8; i++) {
      const error = sampleX(s) - t
      if (Math.abs(error) < 1e-7) return sampleY(s)
      const slope = slopeX(s)
      if (Math.abs(slope) < 1e-6) break
      s -= error / slope
    }
    let low = 0
    let high = 1
    s = t
    for (let i = 0; i < 40; i++) {
      const x = sampleX(s)
      if (Math.abs(x - t) < 1e-7) break
      if (x < t) low = s
      else high = s
      s = (low + high) / 2
    }
    return sampleY(s)
  }
}

/**
 * Creates a curve that moves in equal jumps, for frame-by-frame looks.
 *
 * @param count - How many jumps to make. Must be at least 1.
 * @throws {RangeError} If the count is less than 1 or not a whole number.
 */
export function steps(count: number): EasingFunction {
  if (!Number.isInteger(count) || count < 1) throw new RangeError('steps needs a whole number of at least 1')
  return (t) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.floor(t * count) / count)
}
