/**
 * Uniform blocks.
 *
 * Shaders read per-frame data such as the camera matrix from a uniform
 * buffer. The memory layout has strict alignment rules, which are easy to get
 * wrong by hand. `UniformLayout` computes them and generates the matching
 * WGSL struct, and `UniformData` writes fields by name.
 *
 * This example only prepares the bytes, so it runs without a GPU. In a page,
 * `UniformBuffer` wraps the same data and uploads it with `upload()`.
 *
 * Run it with `bun run uniforms` from the repository root.
 */
import assert from 'node:assert/strict'
import { UniformData, UniformLayout } from '@lintel/gpu'
import { Color, Mat4, Vec3 } from '@lintel/math'

const layout = new UniformLayout({
  viewProjection: 'mat4x4f',
  cameraPosition: 'vec3f',
  time: 'f32',
  tint: 'vec4f',
  lights: { type: 'vec4f', count: 4 }
})

// A vec3f takes 12 bytes but starts on a 16-byte boundary, so `time` fits in
// the 4 bytes that follow it. The layout knows this and so does the shader.
assert.equal(layout.entry('cameraPosition').offset, 64)
assert.equal(layout.entry('time').offset, 76)
assert.equal(layout.byteSize, 160)

// Paste the generated struct into your shader so both sides always agree.
console.log(layout.wgsl('Camera'))

const data = new UniformData(layout)

// Matrices, vectors, quaternions and colors are accepted directly.
const viewProjection = new Mat4().setPerspective(Math.PI / 3, 16 / 9, 0.1, 100)
data.set('viewProjection', viewProjection)
data.set('cameraPosition', new Vec3(0, 2, 6))
data.set('time', 1.5)
data.set('tint', Color.fromHex('#ff7a59'))

// Array fields are written one element at a time.
data.set('lights', [1, 0.9, 0.8, 5], 0)
data.set('lights', [0.2, 0.4, 1, 3], 1)

assert.deepEqual(data.read('cameraPosition'), [0, 2, 6])
assert.deepEqual(data.read('time'), [1.5])
assert.deepEqual(data.read('lights', 1), [Math.fround(0.2), Math.fround(0.4), 1, 3])

// `data.buffer` holds the finished bytes.
assert.equal(data.buffer.byteLength, 160)

// Values of the wrong shape are rejected with a clear message.
assert.throws(() => data.set('tint', [1, 0, 0]), /needs 4 values/)
