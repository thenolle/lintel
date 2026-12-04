/**
 * Cameras, atlases and sprite animation.
 *
 * Everything here is plain data, so it runs without a GPU. In a page, load
 * the image with `Texture.load(gpu.device, '/hero.png')` and pair it with the
 * atlas you build below.
 *
 * Run it with `bun run sprites` from the repository root.
 */
import assert from 'node:assert/strict'
import { Rect } from '@lintel/math'
import { Animator, Atlas, Camera2D } from '@lintel/render'

// --- Atlases -----------------------------------------------------------------

// A sprite sheet of equal cells: 4 columns by 2 rows of 32×32 images,
// numbered row by row.
const hero = Atlas.fromGrid(128, 64, 32, 32, { prefix: 'hero-' })
assert.equal(hero.size, 8)

const frame = hero.get('hero-5') // second row, second column
assert.equal(frame.x, 32)
assert.equal(frame.y, 32)
assert.equal(hero.get(5), frame) // the same frame by index
console.log(`hero-5 covers u ${frame.u0}..${frame.u1}, v ${frame.v0}..${frame.v1}`)

// TexturePacker and Aseprite export JSON that maps names to rectangles. Pivots
// say where a sprite is anchored: (0.5, 1) is the middle of its feet.
const scenery = Atlas.fromJSON({
  frames: {
    'tree.png': { frame: { x: 0, y: 0, w: 16, h: 32 }, pivot: { x: 0.5, y: 1 } },
    'rock.png': { frame: { x: 16, y: 0, w: 16, h: 16 } }
  },
  meta: { size: { w: 64, h: 64 } }
})
assert.equal(scenery.get('tree.png').pivotY, 1)

// --- Animation ---------------------------------------------------------------

const idle = { frames: [0, 1], fps: 2 }
const run = { frames: [2, 3, 4, 5], fps: 10 }
const attack = { frames: [6, 7], fps: 8, mode: 'once' as const }

const animator = new Animator(idle)

// Ask for the clip that matches the current state every step. Asking for the
// clip that is already playing keeps its place.
function step(moving: boolean, dt: number): void {
  animator.play(moving ? run : idle).update(dt)
}

step(false, 0.5)
assert.equal(animator.frame, 1)

animator.play(run) // a new clip starts from its first frame
assert.equal(animator.frame, 2)
step(true, 0.2) // 2 frames in at 10 fps lands on the third entry of the clip
assert.equal(animator.frame, 4)
step(true, 0.15)
assert.equal(animator.frame, 5)

animator.play(attack)
animator.update(1)
assert.equal(animator.finished, true) // `once` clips stop on their last frame
console.log(`Attack finished on frame ${animator.frame}`)

// --- Cameras -----------------------------------------------------------------

const camera = new Camera2D(1280, 720)
camera.zoom = 4 // every world unit covers 4 screen pixels
camera.position.set(200, 120)

// The mouse position in the world, for aiming and clicking.
const clicked = camera.screenToWorld(640, 360)
assert.ok(clicked.equals({ x: 200, y: 120 })) // the screen center is the camera position

// Keep the camera inside a 1000×500 level and on whole pixels.
const level = new Rect(0, 0, 1000, 500)
camera.follow({ x: 990, y: 490 }, 8, 1 / 60).clampTo(level).snapToPixels()

// Skip anything outside the view.
const visible = camera.bounds()
console.log(`Visible world: ${visible.width}×${visible.height} units`)
assert.equal(visible.width, 320)

// `viewProjection` fills the matrix your shader needs:
//   uniforms.set('viewProjection', camera.viewProjection(matrix))
