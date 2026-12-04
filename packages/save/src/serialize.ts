const TYPED_ARRAYS = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
  BigInt64Array,
  BigUint64Array
} as const

type TypedArrayName = keyof typeof TYPED_ARRAYS

function typedArrayName(value: ArrayBufferView): TypedArrayName | undefined {
  for (const name of Object.keys(TYPED_ARRAYS) as TypedArrayName[]) {
    if (value instanceof TYPED_ARRAYS[name]) return name
  }
  return undefined
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function setOwn(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true })
}

function encodeValue(value: unknown, path: Set<object>): unknown {
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value
    case 'number':
      return Number.isFinite(value) && !Object.is(value, -0) ? value : { $type: 'number', v: Object.is(value, -0) ? '-0' : String(value) }
    case 'bigint':
      return { $type: 'bigint', v: value.toString() }
    case 'undefined':
      return { $type: 'undefined' }
    case 'function':
    case 'symbol':
      throw new TypeError(`Cannot save a ${typeof value}`)
  }

  if (value === null) return null
  const object = value as object
  if (path.has(object)) throw new TypeError('Cannot save a value that contains itself')

  if (object instanceof Date) {
    const time = object.getTime()
    return { $type: 'Date', v: Number.isNaN(time) ? null : object.toISOString() }
  }
  if (object instanceof ArrayBuffer) {
    return { $type: 'ArrayBuffer', v: bytesToBase64(new Uint8Array(object)) }
  }
  if (ArrayBuffer.isView(object)) {
    const name = typedArrayName(object)
    if (!name) throw new TypeError('Cannot save this kind of binary view')
    const bytes = new Uint8Array(object.buffer, object.byteOffset, object.byteLength)
    return { $type: name, v: bytesToBase64(bytes) }
  }

  path.add(object)
  try {
    if (Array.isArray(object)) return object.map((item) => encodeValue(item, path))
    if (object instanceof Map) {
      return {
        $type: 'Map',
        v: [...object].map(([k, v]) => [encodeValue(k, path), encodeValue(v, path)])
      }
    }
    if (object instanceof Set) return { $type: 'Set', v: [...object].map((item) => encodeValue(item, path)) }

    const record = object as Record<string, unknown>
    const plain: Record<string, unknown> = {}
    for (const key of Object.keys(record)) setOwn(plain, key, encodeValue(record[key], path))
    return Object.hasOwn(record, '$type') ? { $type: 'Object', v: plain } : plain
  } finally {
    path.delete(object)
  }
}

function reviveValue(tag: string, node: Record<string, unknown>): unknown {
  const payload = node['v']
  switch (tag) {
    case 'number':
      return Number(payload)
    case 'bigint':
      return BigInt(payload as string)
    case 'undefined':
      return undefined
    case 'Date':
      return new Date(payload === null ? Number.NaN : (payload as string))
    case 'Map':
      return new Map((payload as unknown[][]).map(([k, v]) => [decode(k), decode(v)]))
    case 'Set':
      return new Set((payload as unknown[]).map((item) => decode(item)))
    case 'ArrayBuffer':
      return base64ToBytes(payload as string).buffer
    case 'Object': {
      const out: Record<string, unknown> = {}
      const source = payload as Record<string, unknown>
      for (const key of Object.keys(source)) setOwn(out, key, decode(source[key]))
      return out
    }
  }
  if (tag in TYPED_ARRAYS) {
    const Constructor = TYPED_ARRAYS[tag as TypedArrayName] as unknown as new (buffer: ArrayBufferLike) => ArrayBufferView
    return new Constructor(base64ToBytes(payload as string).buffer)
  }
  throw new TypeError(`Unknown saved type: ${tag}`)
}

/**
 * Converts game state into a structure that survives JSON.
 *
 * Plain JSON loses many things games rely on. This keeps `Map`, `Set`,
 * `Date`, typed arrays, `ArrayBuffer`, `bigint`, `undefined`, `NaN`,
 * `Infinity` and `-0`. Objects are saved by their own enumerable properties,
 * so class instances come back as plain objects.
 *
 * @param value - The value to encode.
 * @throws {TypeError} If the value contains a function, a symbol, or itself.
 */
export function encode(value: unknown): unknown {
  return encodeValue(value, new Set())
}

/**
 * Reverses {@link encode}.
 *
 * Objects are rebuilt with own properties only, so a `__proto__` key in an
 * edited save cannot change an object's prototype.
 *
 * @param value - A structure produced by {@link encode}, after a trip through JSON.
 * @throws {TypeError} If the structure holds an unknown type tag.
 */
export function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => decode(item))
  if (typeof value === 'object' && value !== null) {
    const node = value as Record<string, unknown>
    const tag = node['$type']
    if (typeof tag === 'string') return reviveValue(tag, node)
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(node)) setOwn(out, key, decode(node[key]))
    return out
  }
  return value
}

/**
 * Converts game state to a JSON string.
 *
 * @param value - The value to save. See {@link encode} for what is supported.
 * @throws {TypeError} If the value contains a function, a symbol, or itself.
 */
export function serialize(value: unknown): string {
  return JSON.stringify(encode(value))
}

/**
 * Reads a string written by {@link serialize}.
 *
 * @param text - The saved text.
 * @throws {SyntaxError} If the text is not valid JSON.
 * @throws {TypeError} If the structure holds an unknown type tag.
 */
export function deserialize(text: string): unknown {
  return decode(JSON.parse(text))
}

/**
 * Computes a short fingerprint of some text, used to detect damaged saves.
 * It is not a security feature.
 *
 * @param text - The text to fingerprint.
 * @returns Eight hexadecimal characters.
 */
export function checksum(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
