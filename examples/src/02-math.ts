/**
 * The math toolkit: scalars, seeded randomness, vectors, rotations, matrices,
 * rectangles and colors.
 *
 * Vectors, quaternions and matrices change in place and return themselves, so
 * calls chain without allocating. Use `clone()` when you need a copy.
 *
 * Run it with `bun run math` from the repository root.
 */
import assert from 'node:assert/strict'
import {
  Color,
  Mat4,
  Quat,
  Random,
  Rect,
  Vec2,
  Vec3,
  clamp,
  damp,
  lerp,
  remap,
  wrap
} from '@lintel/math'

// --- Scalars ---------------------------------------------------------------

assert.equal(clamp(12, 0, 10), 10)
assert.equal(lerp(10, 20, 0.25), 12.5)
assert.equal(remap(5, 0, 10, 100, 200), 150) // map one range onto another
assert.equal(wrap(370, 0, 360), 10) // angles and tile coordinates

// `damp` smooths a value toward a target and behaves the same at any frame
// rate. Call it every frame with the frame's delta time.
let cameraX = 0
for (let frame = 0; frame < 60; frame++) cameraX = damp(cameraX, 100, 8, 1 / 60)
assert.ok(cameraX > 99 && cameraX < 100)

// --- Seeded randomness -----------------------------------------------------

// The same seed gives the same numbers on every device, which is what
// procedural worlds, replays and daily challenges need.
const first = new Random('daily-seed')
const second = new Random('daily-seed')
assert.equal(first.int(1, 6), second.int(1, 6))

// The state is one integer. Store it in a save file and restore it later to
// continue the exact same sequence.
const saved = first.state
const nextRoll = first.int(1, 6)
first.state = saved
assert.equal(first.int(1, 6), nextRoll)

const loot = first.pick(['sword', 'shield', 'potion'])
console.log(`Loot drop: ${loot}`)

// --- Vectors ---------------------------------------------------------------

const velocity = new Vec2(1, 0).rotate(Math.PI / 2).scale(120)
assert.ok(velocity.equals({ x: 0, y: 120 }, 1e-4))

const position = new Vec2(10, 10)
position.add(velocity.clone().scale(1 / 60)) // clone() keeps `velocity` intact
assert.ok(position.equals({ x: 10, y: 12 }, 1e-4))

// --- Rotations -------------------------------------------------------------

// Quaternions combine without gimbal lock. `multiply` applies the argument
// first, just like matrix multiplication.
const yaw = new Quat().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
const facing = new Vec3(0, 0, 1).applyQuat(yaw)
assert.ok(facing.equals({ x: 1, y: 0, z: 0 }, 1e-5))

// `slerp` turns along the shortest arc at constant speed.
const halfway = new Quat().slerp(yaw, 0.5)
assert.ok(halfway.equals(new Quat().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 4), 1e-6))

// --- Matrices and the camera -----------------------------------------------

// A model matrix places an object: scale, then rotate, then translate.
const model = new Mat4().setCompose({ x: 2, y: 0, z: 0 }, yaw, { x: 1, y: 1, z: 1 })
assert.ok(new Vec3(0, 0, 1).applyMat4(model).equals({ x: 3, y: 0, z: 0 }, 1e-5))

// The view matrix is the camera, the projection is its lens. Lintel uses
// WebGPU's clip space, where depth runs from 0 (near) to 1 (far).
const view = new Mat4().setLookAt({ x: 0, y: 2, z: 6 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })
const projection = new Mat4().setPerspective(Math.PI / 3, 16 / 9, 0.1, 100)
const viewProjection = new Mat4().multiplyMatrices(projection, view)
const mvp = new Mat4().multiplyMatrices(viewProjection, model)

// `elements` is a column-major Float32Array that matches WGSL's mat4x4<f32>,
// so it can be written straight into a GPU buffer:
//   device.queue.writeBuffer(uniformBuffer, 0, mvp.elements)
assert.equal(mvp.elements.length, 16)

const inverse = mvp.clone()
assert.equal(inverse.invert(), true) // `false` means the matrix is singular

// --- Rectangles ------------------------------------------------------------

const hitbox = new Rect(10, 10, 16, 16)
assert.equal(hitbox.contains(12, 12), true)
assert.equal(hitbox.overlaps(new Rect(20, 20, 16, 16)), true)
assert.equal(hitbox.overlaps(new Rect(26, 10, 16, 16)), false) // touching is not overlapping

// --- Colors ----------------------------------------------------------------

// Hex colors are sRGB, like CSS. Convert to linear light before blending or
// lighting, and back to sRGB for display.
const sky = Color.fromHex('#87ceeb')
const dusk = Color.fromHex('#ff7a59')
const blended = sky.clone().lerp(dusk, 0.5)
console.log(`Blend: ${blended.toHex()}`)

const linear = blended.toLinear()
assert.ok(linear.toSrgb().equals(blended, 1e-6))

// Pack many colors into one buffer without allocating.
const palette = new Float32Array(8)
sky.writeTo(palette, 0)
dusk.writeTo(palette, 4)
assert.equal(palette[3], 1)
