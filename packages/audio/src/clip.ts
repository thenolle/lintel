/** A sound that has been loaded and decoded, ready to play many times. */
export interface AudioClip {
  /** The name it was registered under. */
  readonly name: string
  /** The decoded audio. */
  readonly buffer: AudioBuffer
  /** The length in seconds. */
  readonly duration: number
}
