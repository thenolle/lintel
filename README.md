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

| Package        | Purpose                                                |
| -------------- | ------------------------------------------------------ |
| `@lintel/core` | Typed event emitter shared by the engine               |
| `@lintel/math` | Scalar helpers, seedable random numbers and 2D vectors |

## Example

```ts
import { Emitter } from '@lintel/core'
import { Random, Vec2, clamp } from '@lintel/math'

interface GameEvents {
  spawn: Vec2
}

const events = new Emitter()
const rng = new Random('level-1')

events.on('spawn', (at) => console.log(`Spawned at ${at.x}, ${at.y}`))
events.emit('spawn', new Vec2(clamp(rng.float(-5, 15), 0, 10), rng.float(0, 10)))
```

## Development

```bash
bun install
bun run check
```

## Community

- [Discussions](https://github.com/thenolle/lintel/discussions) for questions and ideas
- [Issues](https://github.com/thenolle/lintel/issues/new/choose) for bugs and requests
- [Contributing](./.github/CONTRIBUTING.md) and [security policy](./.github/SECURITY.md)

## License

Lintel is source-available under the [Nolly Source-Available License](./LICENSE). You may install it to build and ship your own games. Modification and redistribution of the engine itself are not permitted.
