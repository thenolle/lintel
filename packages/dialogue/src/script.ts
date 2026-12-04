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

const NAME_PATTERN = /^[A-Za-z0-9_.-]+$/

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

    const header = /^==\s*([A-Za-z0-9_.-]+)\s*==$/.exec(text)
    if (header) {
      const name = header[1] as string
      if (Object.hasOwn(scenes, name)) fail(`The scene "${name}" is defined twice`, number)
      scene = []
      scenes[name] = scene
      options = undefined
      continue
    }
    if (!scene) fail('Write a scene header such as "== start ==" before any content', number)

    if (text.startsWith('->')) {
      const match = /^(.*?)\s*=>\s*([A-Za-z0-9_.-]+)$/.exec(text.slice(2).trim())
      if (!match) fail('A choice looks like "-> Text => scene"', number)
      const found: { condition?: string; once: boolean } = { once: false }
      const label = (match[1] as string)
        .replace(/\[(once|if\s+[^\]]+)\]/g, (_all, marker: string) => {
          if (marker === 'once') found.once = true
          else found.condition = marker.slice(2).trim()
          return ''
        })
        .trim()
      if (label === '') fail('A choice needs some text', number)
      checkText(label)
      if (found.condition !== undefined) checkExpression(found.condition)

      const option: ChoiceOption = {
        text: label,
        target: match[2] as string,
        ...(found.condition !== undefined ? { condition: found.condition } : {}),
        ...(found.once ? { once: true } : {})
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
      const parts = /^@(\w+)\s*(.*)$/.exec(text)
      if (!parts) fail('A directive looks like "@set", "@jump", "@if", "@emit" or "@end"', number)
      const directive = parts[1] as string
      const rest = (parts[2] as string).trim()

      switch (directive) {
        case 'end':
          scene.push({ type: 'end' })
          break
        case 'jump':
          if (!NAME_PATTERN.test(rest)) fail('"@jump" needs a scene name', number)
          scene.push({ type: 'jump', target: rest })
          break
        case 'if': {
          const match = /^(.+?)\s*=>\s*([A-Za-z0-9_.-]+)$/.exec(rest)
          if (!match) fail('"@if" looks like "@if condition => scene"', number)
          checkExpression(match[1] as string)
          scene.push({ type: 'if', condition: match[1] as string, target: match[2] as string })
          break
        }
        case 'set': {
          const match = /^([A-Za-z_][A-Za-z0-9_.]*)\s*(=|\+=|-=|\*=|\/=)\s*(.+)$/.exec(rest)
          if (!match) fail('"@set" looks like "@set name = expression"', number)
          const name = match[1] as string
          const operator = match[2] as string
          const value = operator === '=' ? (match[3] as string) : `${name} ${operator.charAt(0)} (${match[3] as string})`
          checkExpression(value)
          scene.push({ type: 'set', name, value })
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

    let body = text
    const tags: string[] = []
    const tagMatch = /((?:\s+#[A-Za-z0-9_-]+)+)$/.exec(body)
    if (tagMatch) {
      body = body.slice(0, tagMatch.index).trimEnd()
      for (const tag of (tagMatch[1] as string).trim().split(/\s+/)) tags.push(tag.slice(1))
    }

    let speaker: string | undefined
    if (body.startsWith(':')) {
      body = body.slice(1).trim()
    } else {
      const spoken = /^([A-Za-z_][A-Za-z0-9_' .-]{0,31}):\s+(.+)$/.exec(body)
      if (spoken) {
        speaker = spoken[1] as string
        body = spoken[2] as string
      }
    }
    if (body === '') fail('This line has no text', number)
    checkText(body)
    scene.push({
      type: 'line',
      text: body,
      ...(speaker !== undefined ? { speaker } : {}),
      ...(tags.length > 0 ? { tags } : {})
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
