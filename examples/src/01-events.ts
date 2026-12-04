/**
 * Typed events with `Emitter`.
 *
 * Describe your events in an interface that maps each name to its payload
 * type. TypeScript then checks every `on`, `once` and `emit` call, and
 * `void` events take no payload.
 *
 * Run it with `bun run events` from the repository root.
 */
import assert from 'node:assert/strict'
import { Emitter } from '@lintel/core'

interface ShopEvents {
  purchase: { item: string; price: number }
  closed: void
}

const shop = new Emitter<ShopEvents>()

// `on` returns a function that removes the listener.
let revenue = 0
const stopCounting = shop.on('purchase', ({ item, price }) => {
  revenue += price
  console.log(`Sold ${item} for ${price}`)
})

// `once` fires a single time, then removes itself.
let closings = 0
shop.once('closed', () => closings++)

shop.emit('purchase', { item: 'coffee', price: 3 })
shop.emit('purchase', { item: 'croissant', price: 2 })
shop.emit('closed') // `void` events take no payload
shop.emit('closed') // the `once` listener is already gone

assert.equal(revenue, 5)
assert.equal(closings, 1)

// Listeners are called in registration order. Removing listeners while an
// event is being emitted is safe: the current round still reaches everyone
// who was registered when it started.
stopCounting()
shop.emit('purchase', { item: 'tea', price: 99 })
assert.equal(revenue, 5)
assert.equal(shop.listenerCount('purchase'), 0)

// `clear` removes one event's listeners, or every listener when called
// without an argument.
shop.on('closed', () => {})
shop.clear()
assert.equal(shop.listenerCount('closed'), 0)

console.log(`Revenue: ${revenue}`)
