/** What went wrong in an {@link AudioError}. */
export type AudioErrorCode = 'unsupported' | 'load-failed' | 'decode-failed' | 'unknown-clip' | 'not-spatial'

/**
 * The error thrown by audio operations.
 *
 * Check {@link AudioError.code} to decide how to react, for example to show
 * a message when a clip failed to load.
 */
export class AudioError extends Error {
  /** What went wrong. */
  readonly code: AudioErrorCode

  /**
   * @param code - What went wrong.
   * @param message - A readable explanation.
   * @param cause - The underlying error, if any.
   */
  constructor(code: AudioErrorCode, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'AudioError'
    this.code = code
  }
}
