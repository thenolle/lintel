/**
 * A spinning triangle drawn with WebGPU.
 *
 * It shows how the pieces fit: `Gpu` sets up the device and keeps the canvas
 * sized, a `UniformLayout` generates the shader's struct, `UniformBuffer`
 * sends per-frame values, and `GameLoop` drives the frames.
 *
 * Run it from the repository root with `bun run triangle`, then open the
 * address Bun prints in a browser that supports WebGPU.
 */
import { GameLoop } from '@lintel/core'
import { Gpu, GpuUnsupportedError, UniformBuffer, UniformLayout } from '@lintel/gpu'

const canvas = document.querySelector<HTMLCanvasElement>('#game')
if (!canvas) throw new Error('The page needs a <canvas id="game">')

try {
  await run(canvas)
} catch (error) {
  const message = document.createElement('p')
  message.textContent =
    error instanceof GpuUnsupportedError ? error.message : 'Something went wrong. See the console for details.'
  document.body.replaceChildren(message)
  console.error(error)
}

async function run(canvas: HTMLCanvasElement): Promise<void> {
  const gpu = await Gpu.create({ canvas, label: 'triangle' })
  gpu.observeResize()
  gpu.events.on('lost', ({ message }) => console.error(`GPU device lost: ${message}`))

  const layout = new UniformLayout({ time: 'f32', aspect: 'f32', tint: 'vec4f' })
  const uniforms = new UniformBuffer(gpu.device, layout, 'frame')
  uniforms.set('tint', [1, 1, 1, 1]).set('aspect', gpu.width / gpu.height)
  gpu.events.on('resize', ({ width, height }) => uniforms.set('aspect', width / height))

  const module = gpu.device.createShaderModule({
    label: 'triangle',
    code: /* wgsl */ `
      ${layout.wgsl('Frame')}

      @group(0) @binding(0) var<uniform> frame: Frame;

      struct VertexOutput {
        @builtin(position) position: vec4f,
        @location(0) color: vec3f,
      }

      @vertex
      fn vertexMain(@builtin(vertex_index) index: u32) -> VertexOutput {
        var corners = array<vec2f, 3>(vec2f(0.0, 0.6), vec2f(-0.6, -0.5), vec2f(0.6, -0.5));
        var colors = array<vec3f, 3>(vec3f(1.0, 0.4, 0.3), vec3f(0.3, 1.0, 0.5), vec3f(0.4, 0.5, 1.0));

        let c = cos(frame.time);
        let s = sin(frame.time);
        let p = corners[index];
        let rotated = vec2f(p.x * c - p.y * s, p.x * s + p.y * c);

        var out: VertexOutput;
        out.position = vec4f(rotated.x / frame.aspect, rotated.y, 0.0, 1.0);
        out.color = colors[index];
        return out;
      }

      @fragment
      fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
        return vec4f(in.color, 1.0) * frame.tint;
      }
    `
  })

  const pipeline = gpu.device.createRenderPipeline({
    label: 'triangle',
    layout: 'auto',
    vertex: { module, entryPoint: 'vertexMain' },
    fragment: { module, entryPoint: 'fragmentMain', targets: [{ format: gpu.format }] },
    primitive: { topology: 'triangle-list' }
  })

  const bindGroup = gpu.device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uniforms.buffer } }]
  })

  const loop: GameLoop = new GameLoop({
    update() {},
    render(alpha) {
      uniforms.set('time', loop.elapsed + alpha * loop.fixedStep)
      uniforms.upload()

      gpu.frame(({ encoder, view }) => {
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            { view, clearValue: { r: 0.05, g: 0.05, b: 0.08, a: 1 }, loadOp: 'clear', storeOp: 'store' }
          ]
        })
        pass.setPipeline(pipeline)
        pass.setBindGroup(0, bindGroup)
        pass.draw(3)
        pass.end()
      })
    }
  })

  loop.start()
}
