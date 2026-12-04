/**
 * The error thrown for mistakes in dialogue scripts and expressions.
 *
 * Errors found while parsing text scripts include the line number.
 */
export class DialogueError extends Error {
  /** The line of the script that caused the error, when known. */
  readonly line: number | undefined

  /**
   * @param message - A readable explanation.
   * @param line - The script line the error belongs to.
   */
  constructor(message: string, line?: number) {
    super(line === undefined ? message : `Line ${line}: ${message}`)
    this.name = 'DialogueError'
    this.line = line
  }
}
