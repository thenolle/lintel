# Lintel

A WebGPU game engine for TypeScript.

Lintel is written in TypeScript, runs in the browser on WebGPU, and is built and tested with Bun. It is distributed as small ESM packages that ship their TypeScript source.

## Install

```bash
bun add @lintel/core
```

Lintel needs a bundler that understands TypeScript, such as Bun, Vite or esbuild. WebGPU is required at runtime; see [browser support](https://caniuse.com/webgpu).

## Packages

| Package        | Purpose                                  |
| -------------- | ---------------------------------------- |
| `@lintel/core` | Typed event emitter shared by the engine |

## Example

```ts
import { Emitter } from '@lintel/core'

interface GameEvents {
  score: number
  gameOver: void
}

const events = new Emitter<GameEvents>()

const stop = events.on('score', (points) => {
  console.log(`Score: ${points}`)
})

events.emit('score', 10)
events.emit('gameOver')

stop()
```

## Development

```bash
bun install
bun run check
```

## License

Lintel is source-available under the [Nolly Source-Available License](./LICENSE). You may install it to build and ship your own games. Modification and redistribution of the engine itself are not permitted.
