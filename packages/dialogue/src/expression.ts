import { DialogueError } from './errors.ts'

/** A value in a dialogue expression. */
export type Value = number | string | boolean

type BinaryOperator = '||' | '&&' | '==' | '!=' | '<' | '<=' | '>' | '>=' | '+' | '-' | '*' | '/' | '%'

/** A parsed expression. */
export type Expr =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'string'; readonly value: string }
  | { readonly kind: 'boolean'; readonly value: boolean }
  | { readonly kind: 'variable'; readonly name: string }
  | { readonly kind: 'unary'; readonly operator: '!' | '-'; readonly operand: Expr }
  | { readonly kind: 'binary'; readonly operator: BinaryOperator; readonly left: Expr; readonly right: Expr }
  | { readonly kind: 'call'; readonly name: string; readonly args: readonly Expr[] }

/** What an expression needs from its surroundings. */
export interface EvalContext {
  /**
   * Reads a variable.
   *
   * @param name - The variable's name.
   * @returns The value, or `undefined` if there is no such variable.
   */
  get(name: string): Value | undefined

  /**
   * Calls a function.
   *
   * @param name - The function's name.
   * @param args - The evaluated arguments.
   */
  call(name: string, args: readonly Value[]): Value
}

interface Token {
  readonly kind: 'number' | 'string' | 'name' | 'symbol' | 'end'
  readonly text: string
  readonly value: number | string
}

const NUMBER = /\d+(?:\.\d+)?/y
const NAME = /[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/y
const SYMBOLS = ['&&', '||', '==', '!=', '<=', '>=', '+', '-', '*', '/', '%', '!', '<', '>', '(', ')', ',']
const WORD_OPERATORS: Readonly<Record<string, string>> = { and: '&&', or: '||', not: '!' }

function syntaxError(source: string, message: string): DialogueError {
  return new DialogueError(`${message} in "${source}"`)
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < source.length) {
    const ch = source.charAt(i)
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++
      continue
    }

    NUMBER.lastIndex = i
    const number = NUMBER.exec(source)
    if (number) {
      tokens.push({ kind: 'number', text: number[0], value: Number(number[0]) })
      i += number[0].length
      continue
    }

    if (ch === '"' || ch === "'") {
      let value = ''
      let j = i + 1
      let closed = false
      while (j < source.length) {
        const c = source.charAt(j)
        if (c === '\\') {
          const next = source.charAt(j + 1)
          value += next === 'n' ? '\n' : next === 't' ? '\t' : next
          j += 2
        } else if (c === ch) {
          closed = true
          j++
          break
        } else {
          value += c
          j++
        }
      }
      if (!closed) throw syntaxError(source, 'The text is missing its closing quote')
      tokens.push({ kind: 'string', text: source.slice(i, j), value })
      i = j
      continue
    }

    NAME.lastIndex = i
    const name = NAME.exec(source)
    if (name) {
      const word = WORD_OPERATORS[name[0]]
      tokens.push(
        word === undefined
          ? { kind: 'name', text: name[0], value: name[0] }
          : { kind: 'symbol', text: word, value: word }
      )
      i += name[0].length
      continue
    }

    const symbol = SYMBOLS.find((candidate) => source.startsWith(candidate, i))
    if (!symbol) throw syntaxError(source, `Unexpected "${ch}"`)
    tokens.push({ kind: 'symbol', text: symbol, value: symbol })
    i += symbol.length
  }
  tokens.push({ kind: 'end', text: '', value: '' })
  return tokens
}

class Parser {
  readonly #source: string
  readonly #tokens: Token[]
  #position = 0

  constructor(source: string) {
    this.#source = source
    this.#tokens = tokenize(source)
  }

  parse(): Expr {
    const expression = this.#or()
    if (this.#peek().kind !== 'end') throw this.#unexpected(this.#peek())
    return expression
  }

  #peek(): Token {
    return this.#tokens[this.#position] as Token
  }

  #next(): Token {
    const token = this.#peek()
    if (token.kind !== 'end') this.#position++
    return token
  }

  #accept(symbol: string): boolean {
    const token = this.#peek()
    if (token.kind === 'symbol' && token.text === symbol) {
      this.#position++
      return true
    }
    return false
  }

  #unexpected(token: Token): DialogueError {
    return syntaxError(this.#source, token.kind === 'end' ? 'Unexpected end of expression' : `Unexpected "${token.text}"`)
  }

  #binary(operators: readonly BinaryOperator[], next: () => Expr): Expr {
    let left = next()
    for (;;) {
      const token = this.#peek()
      const operator = token.kind === 'symbol' ? operators.find((o) => o === token.text) : undefined
      if (!operator) return left
      this.#next()
      left = { kind: 'binary', operator, left, right: next() }
    }
  }

  #or(): Expr {
    return this.#binary(['||'], () => this.#and())
  }

  #and(): Expr {
    return this.#binary(['&&'], () => this.#equality())
  }

  #equality(): Expr {
    return this.#binary(['==', '!='], () => this.#comparison())
  }

  #comparison(): Expr {
    return this.#binary(['<', '<=', '>', '>='], () => this.#additive())
  }

  #additive(): Expr {
    return this.#binary(['+', '-'], () => this.#multiplicative())
  }

  #multiplicative(): Expr {
    return this.#binary(['*', '/', '%'], () => this.#unary())
  }

  #unary(): Expr {
    if (this.#accept('!')) return { kind: 'unary', operator: '!', operand: this.#unary() }
    if (this.#accept('-')) return { kind: 'unary', operator: '-', operand: this.#unary() }
    return this.#primary()
  }

  #primary(): Expr {
    const token = this.#next()
    if (token.kind === 'number') return { kind: 'number', value: token.value as number }
    if (token.kind === 'string') return { kind: 'string', value: token.value as string }

    if (token.kind === 'symbol' && token.text === '(') {
      const inner = this.#or()
      if (!this.#accept(')')) throw this.#unexpected(this.#peek())
      return inner
    }

    if (token.kind === 'name') {
      if (token.text === 'true') return { kind: 'boolean', value: true }
      if (token.text === 'false') return { kind: 'boolean', value: false }
      if (this.#accept('(')) {
        const args: Expr[] = []
        if (!this.#accept(')')) {
          do {
            args.push(this.#or())
          } while (this.#accept(','))
          if (!this.#accept(')')) throw this.#unexpected(this.#peek())
        }
        return { kind: 'call', name: token.text, args }
      }
      return { kind: 'variable', name: token.text }
    }

    throw this.#unexpected(token)
  }
}

const cache = new Map<string, Expr>()

/**
 * Parses an expression. Results are cached, so compiling the same text again
 * is free.
 *
 * @param source - The expression text, such as `gold >= 10 && !met("king")`.
 * @throws {DialogueError} If the text is not a valid expression.
 */
export function compile(source: string): Expr {
  let expression = cache.get(source)
  if (!expression) {
    expression = new Parser(source).parse()
    cache.set(source, expression)
  }
  return expression
}

/**
 * Tells whether a value counts as true. `false`, `0` and the empty text are
 * false, and everything else is true.
 *
 * @param value - The value to test.
 */
export function isTruthy(value: Value): boolean {
  return value !== false && value !== 0 && value !== ''
}

function numeric(value: Value, operator: string): number {
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  throw new DialogueError(`"${operator}" needs numbers, but got the text "${value}"`)
}

function compare(operator: string, left: Value, right: Value): boolean {
  if (typeof left === 'string' && typeof right === 'string') {
    return operator === '<' ? left < right : operator === '<=' ? left <= right : operator === '>' ? left > right : left >= right
  }
  const a = numeric(left, operator)
  const b = numeric(right, operator)
  return operator === '<' ? a < b : operator === '<=' ? a <= b : operator === '>' ? a > b : a >= b
}

/**
 * Calculates the value of a parsed expression.
 *
 * `&&` and `||` stop early, so `has("key") && use("key")` only calls `use`
 * when the first part is true. `+` joins text when either side is text.
 *
 * @param expression - The expression from {@link compile}.
 * @param context - Where variables and functions come from.
 * @throws {DialogueError} For unknown variables, or arithmetic on text.
 */
export function evaluate(expression: Expr, context: EvalContext): Value {
  switch (expression.kind) {
    case 'number':
    case 'string':
    case 'boolean':
      return expression.value
    case 'variable': {
      const value = context.get(expression.name)
      if (value === undefined) throw new DialogueError(`Unknown variable "${expression.name}"`)
      return value
    }
    case 'unary': {
      const operand = evaluate(expression.operand, context)
      return expression.operator === '!' ? !isTruthy(operand) : -numeric(operand, '-')
    }
    case 'call':
      return context.call(
        expression.name,
        expression.args.map((arg) => evaluate(arg, context))
      )
    case 'binary': {
      const { operator } = expression
      if (operator === '&&') {
        return isTruthy(evaluate(expression.left, context)) && isTruthy(evaluate(expression.right, context))
      }
      if (operator === '||') {
        return isTruthy(evaluate(expression.left, context)) || isTruthy(evaluate(expression.right, context))
      }
      const left = evaluate(expression.left, context)
      const right = evaluate(expression.right, context)
      switch (operator) {
        case '==':
          return left === right
        case '!=':
          return left !== right
        case '+':
          return typeof left === 'string' || typeof right === 'string'
            ? String(left) + String(right)
            : numeric(left, '+') + numeric(right, '+')
        case '-':
          return numeric(left, '-') - numeric(right, '-')
        case '*':
          return numeric(left, '*') * numeric(right, '*')
        case '/':
          return numeric(left, '/') / numeric(right, '/')
        case '%':
          return numeric(left, '%') % numeric(right, '%')
        default:
          return compare(operator, left, right)
      }
    }
  }
}

/**
 * Parses and calculates an expression in one step.
 *
 * @param source - The expression text.
 * @param context - Where variables and functions come from.
 * @throws {DialogueError} If the text is invalid or cannot be calculated.
 */
export function evaluateExpression(source: string, context: EvalContext): Value {
  return evaluate(compile(source), context)
}

function splitTemplate(text: string): Array<string | { expression: string }> {
  const parts: Array<string | { expression: string }> = []
  let literal = ''
  let i = 0
  while (i < text.length) {
    const ch = text.charAt(i)
    const next = text.charAt(i + 1)
    if (ch === '\\' && (next === '{' || next === '}')) {
      literal += next
      i += 2
    } else if (ch === '{') {
      const end = text.indexOf('}', i + 1)
      if (end === -1) throw new DialogueError(`Missing "}" in "${text}"`)
      if (literal) parts.push(literal)
      literal = ''
      parts.push({ expression: text.slice(i + 1, end) })
      i = end + 1
    } else {
      literal += ch
      i++
    }
  }
  if (literal) parts.push(literal)
  return parts
}

/**
 * Lists the expressions written inside `{braces}` in a piece of text.
 *
 * @param text - Text such as `You have {gold} coins.`
 * @throws {DialogueError} If a brace is never closed.
 */
export function interpolationExpressions(text: string): string[] {
  return splitTemplate(text).flatMap((part) => (typeof part === 'string' ? [] : [part.expression]))
}

/**
 * Fills the `{expressions}` in a piece of text with their values. Write `\{`
 * and `\}` for literal braces.
 *
 * @param text - Text such as `Welcome, {name}!`
 * @param context - Where variables and functions come from.
 * @throws {DialogueError} If a brace is never closed or an expression fails.
 */
export function interpolate(text: string, context: EvalContext): string {
  return splitTemplate(text)
    .map((part) => (typeof part === 'string' ? part : String(evaluateExpression(part.expression, context))))
    .join('')
}
