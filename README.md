# Lintel

[![CI](https://github.com/thenolle/lintel/actions/workflows/ci.yml/badge.svg)](https://github.com/thenolle/lintel/actions/workflows/ci.yml)
[![CodeQL](https://github.com/thenolle/lintel/actions/workflows/codeql.yml/badge.svg)](https://github.com/thenolle/lintel/actions/workflows/codeql.yml)

A WebGPU game engine for TypeScript.

Lintel is written in TypeScript, runs in the browser on WebGPU, and is built and tested with Bun. It is distributed as small ESM packages that ship their TypeScript source, and every public API is documented with TSDoc in your editor.

## Install

```bash
bun add @lintel/core @lintel/math @lintel/input @lintel/gpu @lintel/render @lintel/tilemap @lintel/save @lintel/dialogue @lintel/audio @lintel/tween @lintel/text @lintel/ai
```

Lintel needs a bundler that understands TypeScript, such as Bun, Vite or esbuild. WebGPU is required at runtime; see [browser support](https://caniuse.com/webgpu).

## Packages

| Package            | Purpose                                                                            |
| ------------------ | ---------------------------------------------------------------------------------- |
| `@lintel/core`     | Events, game loop, entity-component system and system scheduling                   |
| `@lintel/math`     | Scalars, seeded random numbers, vectors, quaternions, matrices, rectangles, colors |
| `@lintel/input`    | Keyboard, mouse, touch and gamepad input                                           |
| `@lintel/gpu`      | WebGPU device setup, canvas sizing and uniform buffers                             |
| `@lintel/render`   | Cameras, textures, atlases, sprite animation and batched sprite drawing            |
| `@lintel/tilemap`  | Tile maps, Tiled import, culled tile drawing and tile collision                    |
| `@lintel/save`     | Versioned saves with migrations, backups, autosave and settings                    |
| `@lintel/dialogue` | Branching dialogue scripts, a safe expression language and a typewriter effect     |
| `@lintel/audio`    | Web Audio engine: buses, loading, positional sound and music crossfades            |
| `@lintel/tween`    | Tweens, easing curves and timers                                                   |
| `@lintel/text`     | Bitmap fonts, text layout and text drawing                                         |
| `@lintel/ai`       | State machines and grid pathfinding for NPCs                                       |

## Examples

Runnable, commented examples live in [`examples/`](./examples). Run them all with `bun run examples`.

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
