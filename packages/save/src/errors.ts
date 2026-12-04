/** What went wrong in a {@link SaveError}. */
export type SaveErrorCode =
  | 'invalid-slot'
  | 'corrupt'
  | 'newer-version'
  | 'migration-failed'
  | 'storage-failed'
  | 'storage-unavailable'

/**
 * The error thrown by every save operation.
 *
 * Check {@link SaveError.code} to decide what to tell the player. For example,
 * `'newer-version'` means the save was written by a newer version of the game.
 */
export class SaveError extends Error {
  /** What went wrong. */
  readonly code: SaveErrorCode

  /**
   * @param code - What went wrong.
   * @param message - A readable explanation.
   * @param cause - The underlying error, if any.
   */
  constructor(code: SaveErrorCode, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'SaveError'
    this.code = code
  }
}
