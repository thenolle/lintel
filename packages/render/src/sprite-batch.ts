import { UniformBuffer, UniformLayout } from '@lintel/gpu'
import type { Mat4 } from '@lintel/math'
import { SPRITE_STRIDE, SpriteBuffer } from './sprite-buffer.ts'
import type { SpriteOptions } from './sprite-buffer.ts'
import type { Texture } from './texture.ts'

/**
 * How sprites are combined with what is already on screen.
 *
 * - `'alpha'` is normal transparency, for premultiplied textures.
 * - `'additive'` adds light, for glows, fire and magic.
 * - `'none'` overwrites the pixels, for fully opaque sprites.
 */
export type BlendMode = 'alpha' | 'additive' | 'none'

/** Options for {@link SpriteBatch}. */
export interface SpriteBatchOptions {
  /** The format of the texture being drawn into, usually `gpu.format`. */
  format: GPUTextureFormat
  /** How many sprites to make room for at first. It grows when needed. Defaults to 1024. */
  capacity?: number
  /** How sprites blend with the background. Defaults to `'alpha'`. */
  blend?: BlendMode
  /** A name shown in browser debugging tools. */
  label?: string
}

interface Segment {
  readonly texture: Texture
  readonly start: number
  count: number
}

const cameraLayout = new UniformLayout({ viewProjection: 'mat4x4f' })

const SHADER = /* wgsl */ `
${cameraLayout.wgsl('Camera')}

@group(0) @binding(0) var<uniform> camera: Camera;
@group(1) @binding(0) var spriteTexture: texture_2d<f32>;
@group(1) @binding(1) var spriteSampler: sampler;

struct Instance {
  @location(0) position: vec2f,
  @location(1) size: vec2f,
  @location(2) rotation: f32,
  @location(3) pivot: vec2f,
  @location(4) uv: vec4f,
  @location(5) color: vec4f,
}

struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) color: vec4f,
}

var<private> corners = array<vec2f, 6>(
  vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
  vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0),
);

@vertex
fn vertexMain(@builtin(vertex_index) index: u32, instance: Instance) -> VertexOutput {
  let corner = corners[index];
  let local = (corner - instance.pivot) * instance.size;
  let c = cos(instance.rotation);
  let s = sin(instance.rotation);
  let rotated = vec2f(local.x * c - local.y * s, local.x * s + local.y * c);

  var out: VertexOutput;
  out.position = camera.viewProjection * vec4f(instance.position + rotated, 0.0, 1.0);
  out.uv = mix(instance.uv.xy, instance.uv.zw, corner);
  out.color = instance.color;
  return out;
}

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  return textureSample(spriteTexture, spriteSampler, in.uv) * in.color;
}
`

function blendState(mode: BlendMode): GPUBlendState | undefined {
  if (mode === 'none') return undefined
  const component: GPUBlendComponent =
    mode === 'additive'
      ? { srcFactor: 'one', dstFactor: 'one', operation: 'add' }
      : { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
  return { color: component, alpha: component }
}

/**
 * Draws many sprites quickly.
 *
 * Sprites are collected between {@link SpriteBatch.begin} and
 * {@link SpriteBatch.end}, then sent to the GPU together. Sprites that follow
 * each other and share a texture are drawn in one call, so keep sprites that
 * look alike in one texture, such as an atlas, and draw them in a row.
 *
 * Sprites appear in the order they were drawn, so later sprites cover earlier
 * ones.
 *
 * Use one `begin` and `end` pair per frame for each batch. To draw in
 * separate layers, such as the world and the interface, create a batch for
 * each.
 *
 * @example
 * ```ts
 * const batch = new SpriteBatch(gpu.device, { format: gpu.format })
 *
 * batch.begin(camera.viewProjection(matrix))
 * batch.draw(sheet, 100, 80, { frame: atlas.get('hero-0') })
 * batch.draw(sheet, 140, 80, { frame: atlas.get('hero-1'), flipX: true })
 *
 * gpu.frame(({ encoder, view }) => {
 *   const pass = encoder.beginRenderPass({
 *     colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue:  }][0][1]
 *   })
 *   batch.end(pass)
 *   pass.end()
 * })
 * ```
 */
export class SpriteBatch {
  readonly #device: GPUDevice
  readonly #pipeline: GPURenderPipeline
  readonly #textureLayout: GPUBindGroupLayout
  readonly #camera: UniformBuffer<{ viewProjection: 'mat4x4f' }>
  readonly #cameraBindGroup: GPUBindGroup
  readonly #sprites: SpriteBuffer
  readonly #segments: Segment[] = []
  readonly #bindGroups = new WeakMap<Texture, GPUBindGroup>()
  readonly #label: string | undefined

  #instances: GPUBuffer | undefined
  #instanceCapacity = 0
  #spriteCount = 0
  #drawCalls = 0

  /**
   * @param device - The device that owns the batch.
   * @param options - The target format, blend mode and starting capacity.
   */
  constructor(device: GPUDevice, options: SpriteBatchOptions) {
    this.#device = device
    this.#label = options.label
    this.#sprites = new SpriteBuffer(options.capacity)
    const label = options.label ?? 'sprites'

    this.#camera = new UniformBuffer(device, cameraLayout, `${label} camera`)

    const cameraBindLayout = device.createBindGroupLayout({
      label: `${label} camera`,
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }]
    })
    this.#textureLayout = device.createBindGroupLayout({
      label: `${label} texture`,
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } }
      ]
    })
    this.#cameraBindGroup = device.createBindGroup({
      label: `${label} camera`,
      layout: cameraBindLayout,
      entries: [{ binding: 0, resource: { buffer: this.#camera.buffer } }]
    })

    const module = device.createShaderModule({ label, code: SHADER })
    const blend = blendState(options.blend ?? 'alpha')
    const target: GPUColorTargetState = blend
      ? { format: options.format, blend }
      : { format: options.format }

    this.#pipeline = device.createRenderPipeline({
      label,
      layout: device.createPipelineLayout({ bindGroupLayouts: [cameraBindLayout, this.#textureLayout] }),
      vertex: {
        module,
        entryPoint: 'vertexMain',
        buffers: [
          {
            arrayStride: SPRITE_STRIDE,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x2' },
              { shaderLocation: 1, offset: 8, format: 'float32x2' },
              { shaderLocation: 2, offset: 16, format: 'float32' },
              { shaderLocation: 3, offset: 20, format: 'float32x2' },
              { shaderLocation: 4, offset: 28, format: 'float32x4' },
              { shaderLocation: 5, offset: 44, format: 'unorm8x4' }
            ]
          }
        ]
      },
      fragment: { module, entryPoint: 'fragmentMain', targets: [target] },
      primitive: { topology: 'triangle-list' }
    })
  }

  /** The number of sprites sent in the latest {@link SpriteBatch.end}. */
  get spriteCount(): number {
    return this.#spriteCount
  }

  /** The number of draw calls made in the latest {@link SpriteBatch.end}. */
  get drawCalls(): number {
    return this.#drawCalls
  }

  /**
   * Starts a new frame of sprites, discarding any that were not drawn.
   *
   * @param viewProjection - Maps world coordinates to the screen, for example
   * from `Camera2D.viewProjection`.
   */
  begin(viewProjection: Mat4): this {
    this.#sprites.clear()
    this.#segments.length = 0
    this.#camera.set('viewProjection', viewProjection).upload()
    return this
  }

  /**
   * Adds a sprite.
   *
   * @param texture - The image to draw from.
   * @param x - The x position of the sprite's pivot in world units.
   * @param y - The y position of the sprite's pivot in world units.
   * @param options - Frame, size, rotation, tint and other settings.
   */
  draw(texture: Texture, x: number, y: number, options?: SpriteOptions): this {
    const index = this.#sprites.count
    this.#sprites.add(texture.width, texture.height, x, y, options)

    const last = this.#segments[this.#segments.length - 1]
    if (last && last.texture === texture) last.count++
    else this.#segments.push({ texture, start: index, count: 1 })
    return this
  }

  /**
   * Sends the sprites to the GPU and records their draw calls into a render
   * pass. The pass must be ended by the caller.
   *
   * @param pass - The render pass to draw into.
   */
  end(pass: GPURenderPassEncoder): void {
    const count = this.#sprites.count
    this.#spriteCount = count
    this.#drawCalls = 0
    if (count === 0) return

    const instances = this.#instanceBuffer()
    this.#device.queue.writeBuffer(instances, 0, this.#sprites.data.buffer, 0, count * SPRITE_STRIDE)

    pass.setPipeline(this.#pipeline)
    pass.setBindGroup(0, this.#cameraBindGroup)
    pass.setVertexBuffer(0, instances)
    for (const segment of this.#segments) {
      pass.setBindGroup(1, this.#bindGroupFor(segment.texture))
      pass.draw(6, segment.count, 0, segment.start)
      this.#drawCalls++
    }
  }

  /** Frees the GPU buffers. The batch cannot be used afterwards. */
  destroy(): void {
    this.#camera.destroy()
    this.#instances?.destroy()
    this.#instances = undefined
  }

  #instanceBuffer(): GPUBuffer {
    const needed = this.#sprites.capacity
    if (!this.#instances || this.#instanceCapacity < needed) {
      this.#instances?.destroy()
      const descriptor: GPUBufferDescriptor = {
        size: needed * SPRITE_STRIDE,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
      }
      if (this.#label !== undefined) descriptor.label = `${this.#label} instances`
      this.#instances = this.#device.createBuffer(descriptor)
      this.#instanceCapacity = needed
    }
    return this.#instances
  }

  #bindGroupFor(texture: Texture): GPUBindGroup {
    let group = this.#bindGroups.get(texture)
    if (!group) {
      group = this.#device.createBindGroup({
        layout: this.#textureLayout,
        entries: [
          { binding: 0, resource: texture.view },
          { binding: 1, resource: texture.sampler }
        ]
      })
      this.#bindGroups.set(texture, group)
    }
    return group
  }
}
