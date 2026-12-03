/** The smallest difference treated as "equal" by {@link approxEqual}. */
export const EPSILON = 1e-6

/** A full turn in radians (2π). */
export const TAU = Math.PI * 2

/** Multiply degrees by this to get radians. */
export const DEG2RAD = Math.PI / 180

/** Multiply radians by this to get degrees. */
export const RAD2DEG = 180 / Math.PI

/**
 * Restricts a value to a range.
 *
 * @param value - The value to restrict.
 * @param min - The lower bound.
 * @param max - The upper bound.
 * @example
 * ```ts
 * clamp(12, 0, 10) // 10
 * ```
 */
export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

/**
 * Restricts a value to the range 0 to 1.
 *
 * @param value - The value to restrict.
 */
export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

/**
 * Linearly interpolates between two numbers. The result is not clamped, so
 * `t` outside 0 to 1 extrapolates.
 *
 * @param a - The value at `t = 0`.
 * @param b - The value at `t = 1`.
 * @param t - The interpolation factor.
 * @example
 * ```ts
 * lerp(10, 20, 0.25) // 12.5
 * ```
 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/**
 * Returns where a value sits between two bounds, as the inverse of
 * {@link lerp}. Returns 0 when the bounds are equal.
 *
 * @param a - The value at 0.
 * @param b - The value at 1.
 * @param value - The value to locate.
 * @example
 * ```ts
 * inverseLerp(10, 20, 15) // 0.5
 * ```
 */
export function inverseLerp(a: number, b: number, value: number): number {
  return a === b ? 0 : (value - a) / (b - a)
}

/**
 * Maps a value from one range to another without clamping.
 *
 * @param value - The value to map.
 * @param inMin - The start of the input range.
 * @param inMax - The end of the input range.
 * @param outMin - The start of the output range.
 * @param outMax - The end of the output range.
 * @example
 * ```ts
 * remap(5, 0, 10, 100, 200) // 150
 * ```
 */
export function remap(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number
): number {
  return lerp(outMin, outMax, inverseLerp(inMin, inMax, value))
}

/**
 * Smooth Hermite interpolation between 0 and 1.
 *
 * @param edge0 - The value at which the result starts rising from 0.
 * @param edge1 - The value at which the result reaches 1.
 * @param x - The input value.
 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01(inverseLerp(edge0, edge1, x))
  return t * t * (3 - 2 * t)
}

/**
 * Moves a value toward a target using frame-rate independent exponential
 * smoothing. Call it every frame with the frame's delta time.
 *
 * @param current - The current value.
 * @param target - The value to approach.
 * @param lambda - How quickly to approach. Larger is faster.
 * @param dt - The time since the last call, in seconds.
 * @example
 * ```ts
 * camera.x = damp(camera.x, player.x, 8, dt)
 * ```
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt))
}

/**
 * Moves a value toward a target by at most `maxDelta`, without overshooting.
 *
 * @param current - The current value.
 * @param target - The value to approach.
 * @param maxDelta - The largest step allowed.
 */
export function moveToward(current: number, target: number, maxDelta: number): number {
  const delta = target - current
  return Math.abs(delta) <= maxDelta ? target : current + Math.sign(delta) * maxDelta
}

/**
 * Wraps a value into the half-open range `[min, max)`.
 *
 * @param value - The value to wrap.
 * @param min - The inclusive lower bound.
 * @param max - The exclusive upper bound.
 * @example
 * ```ts
 * wrap(370, 0, 360) // 10
 * wrap(-10, 0, 360) // 350
 * ```
 */
export function wrap(value: number, min: number, max: number): number {
  const range = max - min
  return ((((value - min) % range) + range) % range) + min
}

/**
 * Returns the signed shortest rotation from one angle to another, in radians.
 *
 * @param from - The starting angle.
 * @param to - The target angle.
 * @returns A value in the range `[-π, π)`.
 */
export function shortestAngle(from: number, to: number): number {
  return wrap(to - from, -Math.PI, Math.PI)
}

/**
 * Interpolates between two angles along the shortest rotation.
 *
 * @param a - The starting angle, in radians.
 * @param b - The target angle, in radians.
 * @param t - The interpolation factor.
 */
export function lerpAngle(a: number, b: number, t: number): number {
  return a + shortestAngle(a, b) * t
}

/**
 * Converts degrees to radians.
 *
 * @param degrees - The angle in degrees.
 */
export function degToRad(degrees: number): number {
  return degrees * DEG2RAD
}

/**
 * Converts radians to degrees.
 *
 * @param radians - The angle in radians.
 */
export function radToDeg(radians: number): number {
  return radians * RAD2DEG
}

/**
 * Checks whether two numbers differ by no more than a tolerance.
 *
 * @param a - The first number.
 * @param b - The second number.
 * @param epsilon - The largest allowed difference. Defaults to {@link EPSILON}.
 */
export function approxEqual(a: number, b: number, epsilon: number = EPSILON): boolean {
  return Math.abs(a - b) <= epsilon
}
