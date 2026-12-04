/** A value type that can be stored in a uniform buffer. */
export type UniformType = 'f32' | 'i32' | 'u32' | 'vec2f' | 'vec3f' | 'vec4f' | 'mat4x4f'

/**
 * One field of a uniform block: a single value, or a fixed-size array.
 *
 * WGSL only allows arrays in uniform buffers when their elements are a
 * multiple of 16 bytes, so arrays are limited to `vec4f` and `mat4x4f`.
 */
export type UniformField =
  | UniformType
  | { readonly type: 'vec4f' | 'mat4x4f'; readonly count: number }

/** Maps field names to their types, in declaration order. */
export type UniformSchema = Readonly<Record<string, UniformField>>

/** Where one field lives inside a uniform block. */
export interface UniformEntry {
  /** The field name. */
  readonly name: string
  /** The element type. */
  readonly type: UniformType
  /** The number of elements. 1 for fields that are not arrays. */
  readonly count: number
  /** Whether the field was declared as an array. */
  readonly isArray: boolean
  /** The byte offset of the first element. */
  readonly offset: number
  /** The byte distance between array elements. */
  readonly stride: number
  /** The number of numbers in one element. */
  readonly components: number
}

interface TypeInfo {
  readonly align: number
  readonly size: number
  readonly components: number
}

const TYPES: Record<UniformType, TypeInfo> = {
  f32: { align: 4, size: 4, components: 1 },
  i32: { align: 4, size: 4, components: 1 },
  u32: { align: 4, size: 4, components: 1 },
  vec2f: { align: 8, size: 8, components: 2 },
  vec3f: { align: 16, size: 12, components: 3 },
  vec4f: { align: 16, size: 16, components: 4 },
  mat4x4f: { align: 16, size: 64, components: 16 }
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/

function roundUp(value: number, multiple: number): number {
  return Math.ceil(value / multiple) * multiple
}

/**
 * The memory layout of a uniform block, computed with WGSL's alignment rules,
 * plus the matching WGSL `struct` declaration.
 *
 * Describing the block once and generating the struct from it keeps the CPU
 * and shader sides in agreement. A `vec3f` occupies 12 bytes but starts on a
 * 16-byte boundary, and a following `f32` can use the 4 bytes left over.
 *
 * @typeParam S - The schema, which gives field names their types.
 * @example
 * ```ts
 * const layout = new UniformLayout({
 *   viewProjection: 'mat4x4f',
 *   cameraPosition: 'vec3f',
 *   time: 'f32'
 * })
 *
 * layout.byteSize // 80
 * layout.wgsl('Camera') // "struct Camera { viewProjection: mat4x4f, ... }"
 * ```
 */
export class UniformLayout<S extends UniformSchema> {
  /** The schema this layout was built from. */
  readonly schema: S
  /** Every field with its position, in declaration order. */
  readonly entries: readonly UniformEntry[]
  /** The size of the block in bytes, rounded up to a multiple of 16. */
  readonly byteSize: number

  readonly #byName = new Map<string, UniformEntry>()

  /**
   * @param schema - The fields of the block, in order.
   * @throws {TypeError} If the schema is empty, or a name is not a valid WGSL identifier.
   * @throws {RangeError} If an array count is not a positive integer.
   */
  constructor(schema: S) {
    const names = Object.keys(schema)
    if (names.length === 0) throw new TypeError('A uniform block needs at least one field')

    const entries: UniformEntry[] = []
    let cursor = 0

    for (const name of names) {
      if (!IDENTIFIER.test(name)) throw new TypeError(`Invalid uniform field name: ${name}`)
      const field = schema[name] as UniformField
      const isArray = typeof field === 'object'
      const type = isArray ? field.type : field
      const count = isArray ? field.count : 1
      if (!Number.isInteger(count) || count < 1) {
        throw new RangeError(`Uniform array "${name}" needs a positive integer count`)
      }

      const info = TYPES[type]
      const offset = roundUp(cursor, info.align)
      const stride = info.size
      cursor = offset + stride * count
      entries.push({ name, type, count, isArray, offset, stride, components: info.components })
    }

    this.schema = schema
    this.entries = entries
    this.byteSize = roundUp(cursor, 16)
    for (const entry of entries) this.#byName.set(entry.name, entry)
  }

  /**
   * Looks up a field's position.
   *
   * @param name - The field name.
   * @throws {Error} If the field does not exist.
   */
  entry(name: keyof S & string): UniformEntry {
    const entry = this.#byName.get(name)
    if (!entry) throw new Error(`Unknown uniform field: ${name}`)
    return entry
  }

  /**
   * Generates the WGSL declaration of the block.
   *
   * @param name - The struct name in the shader.
   * @returns Source text to paste into a shader module.
   * @example
   * ```ts
   * const code = `${layout.wgsl('Camera')}
   * @group(0) @binding(0) var<uniform> camera: Camera;`
   * ```
   */
  wgsl(name: string): string {
    if (!IDENTIFIER.test(name)) throw new TypeError(`Invalid struct name: ${name}`)
    const fields = this.entries.map((entry) => {
      const type = entry.isArray ? `array<${entry.type}, ${entry.count}>` : entry.type
      return `  ${entry.name}: ${type},`
    })
    return `struct ${name} {\n${fields.join('\n')}\n}`
  }
}

/** A color-like value, read as `r, g, b, a`. */
export interface ColorValue {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a?: number
}

/** A vector-like value, read as `x, y, z, w`. */
export interface VectorValue {
  readonly x: number
  readonly y: number
  readonly z?: number
  readonly w?: number
}

/** A matrix-like value that exposes 16 numbers in column-major order. */
export interface MatrixValue {
  readonly elements: ArrayLike<number>
}

/**
 * Everything {@link UniformData.set} accepts: a number, an array or typed
 * array, a vector such as `Vec3`, a `Quat`, a `Color` or a `Mat4`.
 */
export type UniformValue = number | ArrayLike<number> | VectorValue | ColorValue | MatrixValue

/**
 * The CPU-side bytes of a uniform block. Write fields by name, then hand
 * {@link UniformData.buffer} to the GPU, or use {@link UniformBuffer} to do
 * both.
 *
 * @typeParam S - The schema of the layout.
 * @example
 * ```ts
 * const data = new UniformData(layout)
 * data.set('viewProjection', camera.viewProjection) // a Mat4
 * data.set('cameraPosition', camera.position) // a Vec3
 * data.set('time', 1.5)
 * ```
 */
export class UniformData<S extends UniformSchema> {
  /** The layout that describes the bytes. */
  readonly layout: UniformLayout<S>
  /** The raw bytes, ready to copy to a GPU buffer. */
  readonly buffer: ArrayBuffer
  /** `true` when a value changed since {@link UniformData.clearDirty}. */
  dirty = true

  readonly #f32: Float32Array
  readonly #i32: Int32Array
  readonly #u32: Uint32Array

  /**
   * @param layout - The block layout.
   */
  constructor(layout: UniformLayout<S>) {
    this.layout = layout
    this.buffer = new ArrayBuffer(layout.byteSize)
    this.#f32 = new Float32Array(this.buffer)
    this.#i32 = new Int32Array(this.buffer)
    this.#u32 = new Uint32Array(this.buffer)
  }

  /**
   * Writes a field.
   *
   * Vectors and colors are read by property, so a `Vec3` fills a `vec3f` and
   * a `Color` fills a `vec4f`. Arrays and typed arrays must have exactly the
   * right length.
   *
   * @param name - The field name.
   * @param value - The value to store.
   * @param index - The element to write, for array fields. Defaults to 0.
   * @throws {Error} If the field does not exist.
   * @throws {RangeError} If the value does not fit the field, or the index is out of range.
   */
  set(name: keyof S & string, value: UniformValue, index = 0): this {
    const entry = this.layout.entry(name)
    if (!Number.isInteger(index) || index < 0 || index >= entry.count) {
      throw new RangeError(`Index ${index} is out of range for uniform "${name}"`)
    }

    const words = (entry.offset + index * entry.stride) / 4
    const view = entry.type === 'i32' ? this.#i32 : entry.type === 'u32' ? this.#u32 : this.#f32
    const size = entry.components

    if (typeof value === 'number') {
      if (size !== 1) throw new RangeError(`Uniform "${name}" needs ${size} values, got a number`)
      view[words] = value
    } else if ('elements' in value) {
      this.#copy(name, view, words, value.elements, size)
    } else if ('x' in value) {
      if (size < 2 || size > 4) throw new RangeError(`Uniform "${name}" cannot be set from a vector`)
      if (size > 2 && value.z === undefined) throw new RangeError(`Uniform "${name}" needs a z component`)
      if (size > 3 && value.w === undefined) throw new RangeError(`Uniform "${name}" needs a w component`)
      view[words] = value.x
      view[words + 1] = value.y
      if (size > 2) view[words + 2] = value.z as number
      if (size > 3) view[words + 3] = value.w as number
    } else if ('r' in value) {
      if (size !== 3 && size !== 4) throw new RangeError(`Uniform "${name}" cannot be set from a color`)
      view[words] = value.r
      view[words + 1] = value.g
      view[words + 2] = value.b
      if (size === 4) view[words + 3] = value.a ?? 1
    } else {
      this.#copy(name, view, words, value, size)
    }

    this.dirty = true
    return this
  }

  /**
   * Reads a field back as numbers.
   *
   * @param name - The field name.
   * @param index - The element to read, for array fields. Defaults to 0.
   * @throws {Error} If the field does not exist.
   * @throws {RangeError} If the index is out of range.
   */
  read(name: keyof S & string, index = 0): number[] {
    const entry = this.layout.entry(name)
    if (!Number.isInteger(index) || index < 0 || index >= entry.count) {
      throw new RangeError(`Index ${index} is out of range for uniform "${name}"`)
    }
    const words = (entry.offset + index * entry.stride) / 4
    const view = entry.type === 'i32' ? this.#i32 : entry.type === 'u32' ? this.#u32 : this.#f32
    return Array.from(view.subarray(words, words + entry.components))
  }

  /** Marks the data as uploaded. */
  clearDirty(): void {
    this.dirty = false
  }

  #copy(
    name: string,
    view: Float32Array | Int32Array | Uint32Array,
    words: number,
    source: ArrayLike<number>,
    size: number
  ): void {
    if (source.length !== size) {
      throw new RangeError(`Uniform "${name}" needs ${size} values, got ${source.length}`)
    }
    for (let i = 0; i < size; i++) view[words + i] = source[i] as number
  }
}

/**
 * A uniform block on the GPU together with its CPU-side data.
 *
 * Set values by name, then call {@link UniformBuffer.upload} once before
 * drawing. Nothing is sent to the GPU unless a value changed.
 *
 * @typeParam S - The schema of the layout.
 * @example
 * ```ts
 * const camera = new UniformBuffer(device, layout, 'camera')
 * camera.set('viewProjection', viewProjection).set('time', t)
 * camera.upload()
 *
 * const bindGroup = device.createBindGroup({
 *   layout: pipeline.getBindGroupLayout(0),
 *   entries: [{ binding: 0, resource: { buffer: camera.buffer } }]
 * })
 * ```
 */
export class UniformBuffer<S extends UniformSchema> {
  /** The CPU-side values. */
  readonly data: UniformData<S>
  /** The GPU buffer. Bind it as a uniform buffer. */
  readonly buffer: GPUBuffer

  readonly #device: GPUDevice

  /**
   * @param device - The device that owns the buffer.
   * @param layout - The block layout.
   * @param label - A name shown in browser debugging tools.
   */
  constructor(device: GPUDevice, layout: UniformLayout<S>, label?: string) {
    this.#device = device
    this.data = new UniformData(layout)
    const descriptor: GPUBufferDescriptor = {
      size: layout.byteSize,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    }
    if (label !== undefined) descriptor.label = label
    this.buffer = device.createBuffer(descriptor)
  }

  /**
   * Writes a field. See {@link UniformData.set}.
   *
   * @param name - The field name.
   * @param value - The value to store.
   * @param index - The element to write, for array fields.
   */
  set(name: keyof S & string, value: UniformValue, index = 0): this {
    this.data.set(name, value, index)
    return this
  }

  /**
   * Copies the data to the GPU if anything changed since the last upload.
   *
   * @returns `true` if data was sent.
   */
  upload(): boolean {
    if (!this.data.dirty) return false
    this.#device.queue.writeBuffer(this.buffer, 0, this.data.buffer)
    this.data.clearDirty()
    return true
  }

  /** Frees the GPU buffer. The object cannot be used afterwards. */
  destroy(): void {
    this.buffer.destroy()
  }
}
