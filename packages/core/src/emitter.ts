/**
 * A function that receives the payload of an event.
 *
 * @typeParam T - The payload type of the event.
 */
export type Listener<T> = (payload: T) => void

/** A function that removes the listener it was returned for. */
export type Unsubscribe = () => void

type Payload<T> = T extends void ? [] : [T]

/**
 * A small, strongly typed event emitter.
 *
 * Events are described by an interface that maps each event name to its
 * payload type. Use `void` for events that carry no payload.
 *
 * Listeners are invoked synchronously in the order they were added. A
 * listener may safely remove itself, or any other listener, while an event
 * is being emitted.
 *
 * @typeParam E - An interface mapping event names to payload types.
 *
 * @example
 * ```ts
 * interface GameEvents {
 *   score: number
 *   gameOver: void
 * }
 *
 * const events = new Emitter<GameEvents>()
 * const stop = events.on('score', (points) => console.log(points))
 *
 * events.emit('score', 10)
 * events.emit('gameOver')
 * stop()
 * ```
 */
export class Emitter<E extends object> {
	readonly #listeners = new Map<keyof E, Set<Listener<E[keyof E]>>>()

	/**
	 * Adds a listener for an event.
	 *
	 * @param type - The event name.
	 * @param listener - Called with the payload each time the event is emitted.
	 * @returns A function that removes the listener.
	 */
	on<K extends keyof E>(type: K, listener: Listener<E[K]>): Unsubscribe {
		let set = this.#listeners.get(type)
		if (!set) {
			set = new Set()
			this.#listeners.set(type, set)
		}
		set.add(listener as Listener<E[keyof E]>)
		return () => this.off(type, listener)
	}

	/**
	 * Adds a listener that is removed after its first call.
	 *
	 * @param type - The event name.
	 * @param listener - Called with the payload the next time the event is emitted.
	 * @returns A function that removes the listener before it fires.
	 */
	once<K extends keyof E>(type: K, listener: Listener<E[K]>): Unsubscribe {
		const off = this.on(type, (payload) => {
			off()
			listener(payload)
		})
		return off
	}

	/**
	 * Removes a listener. Does nothing if the listener is not registered.
	 *
	 * @param type - The event name.
	 * @param listener - The exact function that was passed to {@link Emitter.on}.
	 */
	off<K extends keyof E>(type: K, listener: Listener<E[K]>): void {
		const set = this.#listeners.get(type)
		if (!set) return
		set.delete(listener as Listener<E[keyof E]>)
		if (set.size === 0) this.#listeners.delete(type)
	}

	/**
	 * Calls every listener of an event, in registration order.
	 *
	 * @param type - The event name.
	 * @param payload - The event payload. Omit it for `void` events.
	 */
	emit<K extends keyof E>(type: K, ...payload: Payload<E[K]>): void {
		const set = this.#listeners.get(type)
		if (!set) return
		const value = (payload as unknown[])[0] as E[K]
		for (const listener of [...set]) listener(value)
	}

	/**
	 * Returns how many listeners are registered for an event.
	 *
	 * @param type - The event name.
	 */
	listenerCount(type: keyof E): number {
		return this.#listeners.get(type)?.size ?? 0
	}

	/**
	 * Removes listeners.
	 *
	 * @param type - The event to clear. When omitted, every event is cleared.
	 */
	clear(type?: keyof E): void {
		if (type === undefined) this.#listeners.clear()
		else this.#listeners.delete(type)
	}
}
