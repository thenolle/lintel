/** A position in the 2D world. A `Vec2` fits. */
export interface Point2 {
  readonly x: number
  readonly y: number
}

/** How a sound should be heard from the listener's position. */
export interface SpatialResult {
  /** The volume multiplier, from 0 (silent) to 1 (at the listener). */
  readonly gain: number
  /** The stereo position, from -1 (left) to 1 (right). */
  readonly pan: number
}

/**
 * Works out how loud a sound is and where it sits between the speakers.
 *
 * Volume falls from 1 at the listener to 0 at `maxDistance`. The sound pans
 * fully to one side when it is half of `maxDistance` away horizontally.
 *
 * @param listener - Where the listener is.
 * @param source - Where the sound comes from.
 * @param maxDistance - The distance at which the sound becomes silent.
 * @param rolloff - How fast it fades. `1` is linear, larger values fade faster near the listener. Defaults to `1`.
 * @example
 * ```ts
 * const { gain, pan } = spatialize(player.position, torch.position, 300)
 * ```
 */
export function spatialize(listener: Point2, source: Point2, maxDistance: number, rolloff = 1): SpatialResult {
  const dx = source.x - listener.x
  const dy = source.y - listener.y
  const distance = Math.hypot(dx, dy)
  const gain = distance >= maxDistance ? 0 : (1 - distance / maxDistance) ** rolloff
  const pan = Math.min(Math.max(dx / (maxDistance * 0.5), -1), 1)
  return { gain, pan }
}
