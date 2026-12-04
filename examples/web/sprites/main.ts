/**
 * A pixel-art playground: a hopping blob you can steer over a grass field.
 *
 * It uses a sprite sheet generated in code, so there are no image files to
 * load. The pieces: `Texture` and `Atlas` for the sheet, `Animator` for the
 * hop, `Camera2D` for integer-scaled, pixel-snapped following, `SpriteBatch`
 * for drawing, and `ActionMap` so keyboard and gamepad both steer.
 *
 * Move with WASD, the arrow keys or a gamepad stick. Run it from the
 * repository root with `bun run sprite-demo`.
 */
import { GameLoop } from '@lintel/core'
import { Gpu, GpuUnsupportedError } from '@lintel/gpu'
import { ActionMap, GamepadAxis, Input, key, padAxis } from '@lintel/input'
import { Mat4, Random, Rect, Vec2, lerp } from '@lintel/math'
import { Animator, Atlas, Camera2D, SpriteBatch, Texture } from '@lintel/render'

const CELL = 16
const COLUMNS = 60
const ROWS = 34
const SPEED = 70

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

/** Paints a sheet of six 16×16 cells: four blob frames, then two grass tiles. */
function paintSheet(): Uint8Array {
  const width = CELL * 6
  const pixels = new Uint8Array(width * CELL * 4)
  const put = (x: number, y: number, r: number, g: number, b: number): void => {
    const i = (y * width + x) * 4
    pixels[i] = r
    pixels[i + 1] = g
    pixels[i + 2] = b
    pixels[i + 3] = 255
  }

  const squash = [0, 1, 0, -1]
  for (let frame = 0; frame < 4; frame++) {
    const rx = 6 + (squash[frame] as number)
    const ry = 6 - (squash[frame] as number)
    const cy = CELL - 1 - ry
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const d = ((x - 7.5) / rx) ** 2 + ((y - cy) / ry) ** 2
        if (d > 1) continue
        const edge = d > 0.7
        put(frame * CELL + x, y, edge ? 40 : 100 + y * 4, edge ? 120 : 210, edge ? 90 : 150)
      }
    }
    put(frame * CELL + 5, Math.round(cy - 1), 20, 20, 30)
    put(frame * CELL + 10, Math.round(cy - 1), 20, 20, 30)
  }

  const rng = new Random('grass')
  for (let tile = 0; tile < 2; tile++) {
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const shade = tile === 0 ? 0 : 8
        const speck = rng.bool(0.06)
        put((4 + tile) * CELL + x, y, 52 + shade + (speck ? 20 : 0), 120 + shade + (speck ? 30 : 0), 70 + shade)
      }
    }
  }
  return pixels
}

async function run(canvas: HTMLCanvasElement): Promise<void> {
  const gpu = await Gpu.create({ canvas, label: 'sprites' })
  gpu.observeResize()

  const sheet = Texture.fromPixels(gpu.device, CELL * 6, CELL, paintSheet(), { label: 'sheet' })
  const atlas = Atlas.fromGrid(sheet.width, sheet.height, CELL, CELL, { prefix: '' })
  const batch = new SpriteBatch(gpu.device, { format: gpu.format, label: 'world' })

  const input = new Input()
  input.attach(canvas, { keyTarget: window })
  const actions = new ActionMap(input, {
    left: [key('KeyA'), key('ArrowLeft'), padAxis(GamepadAxis.LeftX, -1)],
    right: [key('KeyD'), key('ArrowRight'), padAxis(GamepadAxis.LeftX, 1)],
    up: [key('KeyW'), key('ArrowUp'), padAxis(GamepadAxis.LeftY, -1)],
    down: [key('KeyS'), key('ArrowDown'), padAxis(GamepadAxis.LeftY, 1)]
  })

  const level = new Rect(0, 0, COLUMNS * CELL, ROWS * CELL)
  const camera = new Camera2D(gpu.width, gpu.height)
  gpu.events.on('resize', ({ width, height }) => camera.setViewport(width, height))

  const idle = { frames: [0], fps: 1 }
  const hop = { frames: [0, 1, 2, 3], fps: 8 }
  const animator = new Animator(idle)

  const position = new Vec2(level.centerX, level.centerY)
  const previous = position.clone()
  const direction = new Vec2()
  const matrix = new Mat4()
  const visible = new Rect()
  let facingRight = true
  let frames = 0

  const loop: GameLoop = new GameLoop({
    update(step) {
      input.poll()
      actions.update()

      actions.vector('left', 'right', 'up', 'down', direction)
      previous.copy(position)
      position.x = Math.min(Math.max(position.x + direction.x * SPEED * step, 8), level.right - 8)
      position.y = Math.min(Math.max(position.y + direction.y * SPEED * step, 16), level.bottom)
      if (direction.x !== 0) facingRight = direction.x > 0

      animator.play(direction.lengthSq() > 0 ? hop : idle).update(step)
      input.endTick()
    },

    render(alpha) {
      const x = lerp(previous.x, position.x, alpha)
      const y = lerp(previous.y, position.y, alpha)

      camera.zoom = Math.max(1, Math.floor(gpu.height / 180))
      camera.position.set(x, y - 8)
      camera.clampTo(level).snapToPixels()

      batch.begin(camera.viewProjection(matrix))

      camera.bounds(visible)
      const firstColumn = Math.max(0, Math.floor(visible.x / CELL))
      const lastColumn = Math.min(COLUMNS - 1, Math.floor(visible.right / CELL))
      const firstRow = Math.max(0, Math.floor(visible.y / CELL))
      const lastRow = Math.min(ROWS - 1, Math.floor(visible.bottom / CELL))
      for (let row = firstRow; row <= lastRow; row++) {
        for (let column = firstColumn; column <= lastColumn; column++) {
          batch.draw(sheet, column * CELL, row * CELL, {
            frame: atlas.get(4 + ((row + column) & 1)),
            pivotX: 0,
            pivotY: 0
          })
        }
      }

      batch.draw(sheet, x, y, {
        frame: atlas.get(animator.frame as number),
        pivotX: 0.5,
        pivotY: 1,
        flipX: !facingRight
      })

      gpu.frame(({ encoder, view }) => {
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            { view, clearValue: { r: 0.05, g: 0.05, b: 0.08, a: 1 }, loadOp: 'clear', storeOp: 'store' }
          ]
        })
        batch.end(pass)
        pass.end()
      })

      if (++frames % 30 === 0) {
        document.title = `Lintel sprites: ${batch.spriteCount} sprites, ${batch.drawCalls} draw call`
      }
    }
  })

  loop.start()
}
