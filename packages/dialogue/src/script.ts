import { DialogueError } from './errors.ts'
import { compile, interpolationExpressions } from './expression.ts'

/** One choice the player can pick. */
export interface ChoiceOption {
  /** The text shown to the player. It may contain `{expressions}`. */
  readonly text: string
  /** The scene to continue with. */
  readonly target: string
  /** An expression. The option is only offered while it is true. */
  readonly condition?: string
  /** When `true`, the option disappears once it has been picked. */
  readonly once?: boolean
}

/** One step of a scene. */
export type Instruction =
  | {
      /** Shows a line of text. */
      readonly type: 'line'
      /** Who says it. Leave out for narration. */
      readonly speaker?: string
      /** The text. It may contain `{expressions}`. */
      readonly text: string
      /** Labels such as an emotion, for your UI to use. */
      readonly tags?: readonly string[]
    }
  | {
      /** Offers choices and waits for the player. */
      readonly type: 'choice'
      /** The options. Those whose condition is false are hidden. */
      readonly options: readonly ChoiceOption[]
    }
  | {
      /** Sets a variable. */
      readonly type: 'set'
      /** The variable's name. */
      readonly name: string
      /** An expression, or a number or boolean used as is. */
      readonly value: string | number | boolean
    }
  | {
      /** Continues in another scene. */
      readonly type: 'jump'
      /** The scene to continue with. */
      readonly target: string
    }
  | {
      /** Continues in another scene when the condition is true. */
      readonly type: 'if'
      /** An expression. */
      readonly condition: string
      /** The scene to continue with. */
      readonly target: string
    }
  | {
      /** Asks your game to do something, such as giving an item. */
      readonly type: 'command'
      /** The command's name. */
      readonly name: string
      /** The arguments. They may contain `{expressions}`. */
      readonly args?: readonly string[]
    }
  | {
      /** Ends the dialogue. */
      readonly type: 'end'
    }

/** A whole dialogue: scenes by name, each a list of instructions. */
export type DialogueScript = Readonly<Record<string, readonly Instruction[]>>

/**
 * Creates a line of dialogue.
 *
 * @param speaker - Who says it, or `undefined` for narration.
 * @param text - The text.
 * @param tags - Labels for your UI, such as an emotion.
 */
export function say(speaker: string | undefined, text: string, ...tags: string[]): Instruction {
  return {
    type: 'line',
    text,
    ...(speaker !== undefined ? { speaker } : {}),
    ...(tags.length > 0 ? { tags } : {})
  }
}

/**
 * Creates a choice.
 *
 * @param options - The options to offer.
 */
export function ask(...options: ChoiceOption[]): Instruction {
  return { type: 'choice', options }
}

/**
 * Creates an instruction that sets a variable.
 *
 * @param name - The variable's name.
 * @param value - An expression such as `"gold - 5"`, or a number or boolean.
 */
export function assign(name: string, value: string | number | boolean): Instruction {
  return { type: 'set', name, value }
}

/**
 * Creates an instruction that continues in another scene.
 *
 * @param target - The scene's name.
 */
export function goto(target: string): Instruction {
  return { type: 'jump', target }
}

/**
 * Creates an instruction that continues in another scene when a condition is true.
 *
 * @param condition - An expression.
 * @param target - The scene's name.
 */
export function when(condition: string, target: string): Instruction {
  return { type: 'if', condition, target }
}

/**
 * Creates an instruction that asks your game to do something.
 *
 * @param name - The command's name.
 * @param args - The arguments.
 */
export function command(name: string, ...args: string[]): Instruction {
  return { type: 'command', name, args }
}

/** Creates an instruction that ends the dialogue. */
export function finish(): Instruction {
  return { type: 'end' }
}

function fail(message: string, line: number): never {
  throw new DialogueError(message, line)
}

function isSpace(character: string): boolean {
  return character !== '' && character.trim() === ''
}

function isWordCharacter(character: string): boolean {
  return (
    (character >= 'a' && character <= 'z') ||
    (character >= 'A' && character <= 'Z') ||
    (character >= '0' && character <= '9') ||
    character === '_'
  )
}

function startsIdentifier(character: string): boolean {
  return isWordCharacter(character) && !(character >= '0' && character <= '9')
}

function isName(value: string): boolean {
  if (value === '') return false
  for (const character of value) {
    if (!isWordCharacter(character) && character !== '.' && character !== '-') return false
  }
  return true
}

/** Splits "text => scene" at the last arrow, if what follows is a scene name. */
function splitAtArrow(text: string): { before: string; after: string } | undefined {
  const arrow = text.lastIndexOf('=>')
  if (arrow < 0) return undefined
  const after = text.slice(arrow + 2).trim()
  return isName(after) ? { before: text.slice(0, arrow).trim(), after } : undefined
}

/** Removes `[once]` and `[if condition]` markers in one pass. */
function stripMarkers(text: string): { label: string; condition: string | undefined; once: boolean } {
  let label = ''
  let condition: string | undefined
  let once = false
  let index = 0
  while (index < text.length) {
    const open = text.indexOf('[', index)
    if (open < 0) break
    const close = text.indexOf(']', open + 1)
    if (close < 0) break

    const inner = text.slice(open + 1, close).trim()
    const isCondition = inner.startsWith('if') && isSpace(inner.charAt(2)) && inner.slice(3).trim() !== ''
    if (inner === 'once' || isCondition) {
      label += text.slice(index, open)
      if (inner === 'once') once = true
      else condition = inner.slice(2).trim()
      index = close + 1
    } else {
      label += text.slice(index, open + 1)
      index = open + 1
    }
  }
  label += text.slice(index)
  return { label: label.trim(), condition, once }
}

/** Takes `#tags` off the end of a line. */
function splitTags(text: string): { body: string; tags: string[] } {
  const tags: string[] = []
  let end = text.length
  for (;;) {
    let tokenEnd = end
    while (tokenEnd > 0 && isSpace(text.charAt(tokenEnd - 1))) tokenEnd--
    let tokenStart = tokenEnd
    while (tokenStart > 0 && !isSpace(text.charAt(tokenStart - 1))) tokenStart--

    const token = text.slice(tokenStart, tokenEnd)
    let valid = tokenStart > 0 && token.length > 1 && token.charAt(0) === '#'
    for (let i = 1; valid && i < token.length; i++) {
      const character = token.charAt(i)
      valid = isWordCharacter(character) || character === '-'
    }
    if (!valid) break
    tags.unshift(token.slice(1))
    end = tokenStart
  }
  return { body: text.slice(0, end).trimEnd(), tags }
}

/** Splits "Speaker: text" when the part before the colon looks like a name. */
function splitSpeaker(body: string): { speaker: string; text: string } | undefined {
  const colon = body.indexOf(':')
  if (colon < 1 || colon > 32 || !startsIdentifier(body.charAt(0))) return undefined
  for (let i = 1; i < colon; i++) {
    const character = body.charAt(i)
    if (!isWordCharacter(character) && character !== "'" && character !== ' ' && character !== '.' && character !== '-') {
      return undefined
    }
  }
  const after = body.slice(colon + 1)
  if (!isSpace(after.charAt(0))) return undefined
  const text = after.trim()
  return text === '' ? undefined : { speaker: body.slice(0, colon), text }
}

/** Splits "name op expression" for `@set`. */
function splitAssignment(rest: string): { name: string; operator: string; expression: string } | undefined {
  if (!startsIdentifier(rest.charAt(0))) return undefined
  let index = 0
  while (index < rest.length && (isWordCharacter(rest.charAt(index)) || rest.charAt(index) === '.')) index++
  const name = rest.slice(0, index)
  while (index < rest.length && isSpace(rest.charAt(index))) index++

  const pair = rest.slice(index, index + 2)
  let operator: string
  if (pair === '+=' || pair === '-=' || pair === '*=' || pair === '/=') operator = pair
  else if (rest.charAt(index) === '=') operator = '='
  else return undefined

  const expression = rest.slice(index + operator.length).trim()
  return expression === '' ? undefined : { name, operator, expression }
}

/**
 * Reads a dialogue written as text.
 *
 * ```text
 * # a comment
 * == start ==
 * Elder: Welcome, {name}. #worried
 * Narration has no speaker.
 * : A line that starts with a colon is narration, even if it contains "Word: ".
 * @set gold -= 5
 * @if gold < 0 => broke
 * @emit giveItem sword 1
 * -> Ask about the bridge [if bridgeKnown] => bridge
 * -> Say goodbye [once] => bye
 * @jump start
 * @end
 * ```
 *
 * Consecutive `->` lines form one choice. `@set` accepts `=`, `+=`, `-=`,
 * `*=` and `/=`. Everything inside `{braces}` is an expression.
 *
 * Syntax and expressions are checked here, with line numbers. Whether scenes
 * exist is checked by {@link validateScript} and by `DialogueRunner`.
 *
 * @param source - The script text.
 * @throws {DialogueError} For any mistake, naming the line.
 */
export function parseScript(source: string): DialogueScript {
  const scenes: Record<string, Instruction[]> = {}
  let scene: Instruction[] | undefined
  let options: ChoiceOption[] | undefined

  const lines = source.split(/\r?\n/)
  for (let index = 0; index < lines.length; index++) {
    const number = index + 1
    const text = (lines[index] as string).trim()
    if (text === '' || text.startsWith('#')) continue

    const checkExpression = (expression: string): void => {
      try {
        compile(expression)
      } catch (error) {
        fail(error instanceof Error ? error.message.replace(/^Line \d+: /, '') : String(error), number)
      }
    }
    const checkText = (value: string): void => {
      let expressions: string[] = []
      try {
        expressions = interpolationExpressions(value)
      } catch (error) {
        fail(error instanceof Error ? error.message : String(error), number)
      }
      expressions.forEach(checkExpression)
    }

    if (text.length > 4 && text.startsWith('==') && text.endsWith('==')) {
      const name = text.slice(2, -2).trim()
      if (isName(name)) {
        if (Object.hasOwn(scenes, name)) fail(`The scene "${name}" is defined twice`, number)
        scene = []
        scenes[name] = scene
        options = undefined
        continue
      }
    }
    if (!scene) fail('Write a scene header such as "== start ==" before any content', number)

    if (text.startsWith('->')) {
      const split = splitAtArrow(text.slice(2).trim())
      if (!split) fail('A choice looks like "-> Text => scene"', number)
      const markers = stripMarkers(split.before)
      if (markers.label === '') fail('A choice needs some text', number)
      checkText(markers.label)
      if (markers.condition !== undefined) checkExpression(markers.condition)

      const option: ChoiceOption = {
        text: markers.label,
        target: split.after,
        ...(markers.condition !== undefined ? { condition: markers.condition } : {}),
        ...(markers.once ? { once: true } : {})
      }
      if (!options) {
        options = []
        scene.push({ type: 'choice', options })
      }
      options.push(option)
      continue
    }
    options = undefined

    if (text.startsWith('@')) {
      let end = 1
      while (end < text.length && isWordCharacter(text.charAt(end))) end++
      const directive = text.slice(1, end)
      if (directive === '') fail('A directive looks like "@set", "@jump", "@if", "@emit" or "@end"', number)
      const rest = text.slice(end).trim()

      switch (directive) {
        case 'end':
          scene.push({ type: 'end' })
          break
        case 'jump':
          if (!isName(rest)) fail('"@jump" needs a scene name', number)
          scene.push({ type: 'jump', target: rest })
          break
        case 'if': {
          const split = splitAtArrow(rest)
          if (!split || split.before === '') fail('"@if" looks like "@if condition => scene"', number)
          checkExpression(split.before)
          scene.push({ type: 'if', condition: split.before, target: split.after })
          break
        }
        case 'set': {
          const assignment = splitAssignment(rest)
          if (!assignment) fail('"@set" looks like "@set name = expression"', number)
          const value =
            assignment.operator === '='
              ? assignment.expression
              : `${assignment.name} ${assignment.operator.charAt(0)} (${assignment.expression})`
          checkExpression(value)
          scene.push({ type: 'set', name: assignment.name, value })
          break
        }
        case 'emit': {
          const words = [...rest.matchAll(/"([^"]*)"|\S+/g)].map((m) => m[1] ?? m[0])
          const name = words.shift()
          if (!name) fail('"@emit" needs a command name', number)
          words.forEach(checkText)
          scene.push({ type: 'command', name, args: words })
          break
        }
        default:
          fail(`Unknown directive "@${directive}"`, number)
      }
      continue
    }

    const split = splitTags(text)
    let body = split.body
    let speaker: string | undefined
    if (body.startsWith(':')) {
      body = body.slice(1).trim()
    } else {
      const spoken = splitSpeaker(body)
      if (spoken) {
        speaker = spoken.speaker
        body = spoken.text
      }
    }
    if (body === '') fail('This line has no text', number)
    checkText(body)
    scene.push({
      type: 'line',
      text: body,
      ...(speaker !== undefined ? { speaker } : {}),
      ...(split.tags.length > 0 ? { tags: split.tags } : {})
    })
  }
  return scenes
}

/**
 * Checks a script for mistakes: scenes that do not exist, expressions that do
 * not parse, and braces that are never closed.
 *
 * @param script - The script to check.
 * @returns A description of each problem. Empty when the script is fine.
 */
export function validateScript(script: DialogueScript): string[] {
  const problems: string[] = []

  const check = (where: string, action: () => void): void => {
    try {
      action()
    } catch (error) {
      problems.push(`${where}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const checkText = (where: string, text: string): void =>
    check(where, () => {
      for (const expression of interpolationExpressions(text)) compile(expression)
    })
  const checkTarget = (where: string, target: string): void => {
    if (!Object.hasOwn(script, target)) problems.push(`${where}: unknown scene "${target}"`)
  }

  for (const [name, instructions] of Object.entries(script)) {
    instructions.forEach((instruction, index) => {
      const where = `${name}[${index}]`
      switch (instruction.type) {
        case 'line':
          checkText(where, instruction.text)
          break
        case 'choice':
          instruction.options.forEach((option, optionIndex) => {
            const optionWhere = `${where}.options[${optionIndex}]`
            checkText(optionWhere, option.text)
            if (option.condition !== undefined) {
              const condition = option.condition
              check(optionWhere, () => compile(condition))
            }
            checkTarget(optionWhere, option.target)
          })
          break
        case 'set':
          if (typeof instruction.value === 'string') {
            const value = instruction.value
            check(where, () => compile(value))
          }
          break
        case 'jump':
          checkTarget(where, instruction.target)
          break
        case 'if':
          check(where, () => compile(instruction.condition))
          checkTarget(where, instruction.target)
          break
        case 'command':
          instruction.args?.forEach((arg) => checkText(where, arg))
          break
        case 'end':
          break
      }
    })
  }
  return problems
}
