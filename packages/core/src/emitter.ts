export type Listener<T> = (payload: T) => void
export type Unsubscribe = () => void

type Payload<T> = T extends void ? [] : [T]

export class Emitter<E extends object> {
  readonly #listeners = new Map<keyof E, Set<Listener<E[keyof E]>>>()

  on<K extends keyof E>(type: K, listener: Listener<E[K]>): Unsubscribe {
    let set = this.#listeners.get(type)
    if (!set) {
      set = new Set()
      this.#listeners.set(type, set)
    }
    set.add(listener as Listener<E[keyof E]>)
    return () => this.off(type, listener)
  }

  once<K extends keyof E>(type: K, listener: Listener<E[K]>): Unsubscribe {
    const off = this.on(type, (payload) => {
      off()
      listener(payload)
    })
    return off
  }

  off<K extends keyof E>(type: K, listener: Listener<E[K]>): void {
    const set = this.#listeners.get(type)
    if (!set) return
    set.delete(listener as Listener<E[keyof E]>)
    if (set.size === 0) this.#listeners.delete(type)
  }

  emit<K extends keyof E>(type: K, ...payload: Payload<E[K]>): void {
    const set = this.#listeners.get(type)
    if (!set) return
    const value = (payload as unknown[])[0] as E[K]
    for (const listener of [...set]) listener(value)
  }

  listenerCount(type: keyof E): number {
    return this.#listeners.get(type)?.size ?? 0
  }

  clear(type?: keyof E): void {
    if (type === undefined) this.#listeners.clear()
    else this.#listeners.delete(type)
  }
}
