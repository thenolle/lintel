# Lintel

[![CI](https://github.com/thenolle/lintel/actions/workflows/ci.yml/badge.svg)](https://github.com/thenolle/lintel/actions/workflows/ci.yml)
[![CodeQL](https://github.com/thenolle/lintel/actions/workflows/codeql.yml/badge.svg)](https://github.com/thenolle/lintel/actions/workflows/codeql.yml)

A WebGPU game engine for TypeScript.

Lintel is written in TypeScript, runs in the browser on WebGPU, and is built and tested with Bun. It is distributed as small ESM packages that ship their TypeScript source, and every public API is documented with TSDoc in your editor.

## Install

```bash
bun add @lintel/core @lintel/math
```

Lintel needs a bundler that understands TypeScript, such as Bun, Vite or esbuild. WebGPU is required at runtime; see [browser support](https://caniuse.com/webgpu).

## Packages

| Package        | Purpose                                                                |
| -------------- | ---------------------------------------------------------------------- |
| `@lintel/core` | Event emitter and fixed-timestep game loop                             |
| `@lintel/math` | Scalar helpers, seedable random numbers, vectors, matrices, rectangles |

## Example

```ts
import { Mat4, Random, Vec3 } from '@lintel/math'

const rng = new Random('level-1')
const eye = new Vec3(0, 2, 6)

const view = new Mat4().setLookAt(eye, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })
const projection = new Mat4().setPerspective(Math.PI / 3, 16 / 9, 0.1, 100)
const viewProjection = new Mat4().multiplyMatrices(projection, view)

device.queue.writeBuffer(uniformBuffer, 0, viewProjection.elements)
console.log(rng.int(1, 6))
```

## Game loop

```ts
import { GameLoop } from '@lintel/core'

let previousX = 0
let x = 0

const loop = new GameLoop({
  update(step) {
    previousX = x
    x += 120 * step
  },
  render(alpha) {
    const drawX = previousX + (x - previousX) * alpha
    console.log(drawX)
  }
})

loop.start()
```

## Development

```bash
bun install
bun run check
```

## Community

- [Discord](https://discord.com/invite/JYDzHfgmrP) for questions and ideas
- [Issues](https://github.com/thenolle/lintel/issues/new/choose) for bugs and requests
- [Contributing](./.github/CONTRIBUTING.md) and [security policy](./.github/SECURITY.md)

## License

Lintel is source-available under the [Nolly Source-Available License](./LICENSE). You may install it to build and ship your own games. Modification and redistribution of the engine itself are not permitted.
