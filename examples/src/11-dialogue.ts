/**
 * Dialogue scripts, choices and the typewriter effect.
 *
 * Writers author conversations as plain text. `DialogueRunner` plays them and
 * tells your game what to show next, and `Typewriter` reveals each line a few
 * characters at a time.
 *
 * Run it with `bun run dialogue` from the repository root.
 */
import assert from 'node:assert/strict'
import { DialogueRunner, Typewriter, parseScript } from '@lintel/dialogue'
import type { DialogueStep, LineStep } from '@lintel/dialogue'

const script = parseScript(`
== start ==
Elder: Welcome, {name}. The bridge is out. #worried
@if gold >= 10 => offer
Elder: Come back when you have some coin.
@end

== offer ==
Elder: I can mend it for 10 coins.
-> Pay 10 coins => pay
-> Maybe later [once] => later

== pay ==
@set gold -= 10
@emit repairBridge north
Elder: Done! Safe travels, {name}.
@end

== later ==
Elder: As you wish.
@end
`)

function asLine(step: DialogueStep): LineStep {
  if (step.type !== 'line') throw new Error(`Expected a line, got ${step.type}`)
  return step
}

// --- A conversation with enough gold -------------------------------------------

const commands: string[] = []
const runner = new DialogueRunner(script, {
  variables: { name: 'Ada', gold: 12 },
  // `@emit` lines in the script arrive here, so scripts can drive your game.
  onCommand: (name, args) => commands.push(`${name} ${args.join(' ')}`)
})

const welcome = asLine(runner.start('start'))
assert.equal(welcome.text, 'Welcome, Ada. The bridge is out.')
assert.deepEqual(welcome.tags, ['worried']) // tags let your UI pick a portrait

asLine(runner.advance()) // "I can mend it for 10 coins."

const choices = runner.advance()
assert.equal(choices.type, 'choices')
if (choices.type === 'choices') {
  console.log(`Choices: ${choices.options.map((option) => option.text).join(' / ')}`)
}

const done = asLine(runner.choose(0)) // "Pay 10 coins"
assert.equal(done.text, 'Done! Safe travels, Ada.')
assert.equal(runner.get('gold'), 2)
assert.deepEqual(commands, ['repairBridge north'])
assert.equal(runner.advance().type, 'end')

// --- The same script when the player is poor -----------------------------------

const poor = new DialogueRunner(script, { variables: { name: 'Bo', gold: 3 } })
poor.start('start')
assert.equal(asLine(poor.advance()).text, 'Come back when you have some coin.')
assert.equal(poor.advance().type, 'end')

// --- Revealing a line ------------------------------------------------------------

// Call `update` every frame and draw `visibleText`. Pauses after commas and full
// stops come for free.
const typewriter = new Typewriter({ charsPerSecond: 20 }).start(welcome.text)
let frames = 0
while (!typewriter.finished) {
  typewriter.update(1 / 60)
  frames++
}
const seconds = frames / 60
assert.ok(seconds > 1.5 && seconds < 3)
console.log(`The line takes ${seconds.toFixed(1)} s to appear`)

// Let the player skip ahead.
typewriter.start(welcome.text).skip()
assert.equal(typewriter.visibleText, welcome.text)
