# Examples

Runnable programs that show how the Lintel packages fit together. Each file begins with a comment that explains the concepts it covers, and checks its own results with assertions.

From the repository root:

```bash
bun install
bun run examples
```

Run one at a time:

| Command            | File                                                             | Covers                                                                |
| ------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------- |
| `bun run events`   | [`01-events.ts`](./src/01-events.ts)                             | Typed events, one-time listeners, unsubscribing                       |
| `bun run math`     | [`02-math.ts`](./src/02-math.ts)                                 | Scalars, seeded random numbers, vectors, rotations, matrices, colors  |
| `bun run loop`     | [`03-game-loop.ts`](./src/03-game-loop.ts)                       | Fixed timestep, interpolation, pausing, time scaling                  |
| `bun run ecs`      | [`04-entities-and-systems.ts`](./src/04-entities-and-systems.ts) | Entities, components, queries, systems, schedules                     |
| `bun run input`    | [`05-input.ts`](./src/05-input.ts)                               | Keyboard, mouse, touch and gamepad input, one-shot edges              |
| `bun run actions`  | [`06-actions.ts`](./src/06-actions.ts)                           | Named actions, rebinding, virtual controls, saving controls           |
| `bun run uniforms` | [`07-uniforms.ts`](./src/07-uniforms.ts)                         | Uniform buffer layout, generated WGSL structs, writing fields by name |
| `bun run sprites`  | [`08-sprites.ts`](./src/08-sprites.ts)                           | Sprite sheets, atlases, animation clips, 2D cameras                   |
| `bun run tilemap`  | [`09-tilemap.ts`](./src/09-tilemap.ts)                           | Tiled maps, objects, culled tile drawing, tile collision              |
| `bun run saves`    | [`10-saves.ts`](./src/10-saves.ts)                               | Save slots, migrations, backups, autosave, settings                   |
| `bun run dialogue` | [`11-dialogue.ts`](./src/11-dialogue.ts)                         | Dialogue scripts, choices, commands, typewriter text                  |
| `bun run audio`    | [`12-audio.ts`](./src/12-audio.ts)                               | Positional sound math                                                 |
| `bun run tween`    | [`13-tween.ts`](./src/13-tween.ts)                               | Tweens, easing curves, timers                                         |
| `bun run text`     | [`14-text.ts`](./src/14-text.ts)                                 | Bitmap fonts, text wrapping, typewriter drawing                       |
| `bun run ai`       | [`15-ai.ts`](./src/15-ai.ts)                                     | A* pathfinding, path smoothing, line of sight, state machines         |

Run these with `bun run --filter @lintel/examples <command>` if your shell does not resolve the short form.

## Running the loop in a browser

The examples feed time into the loop by hand so they run anywhere. In a page, start the loop and it drives itself with `requestAnimationFrame`:

```ts
import { GameLoop } from '@lintel/core'

const loop = new GameLoop({
  update(step) {
    // advance the simulation by `step` seconds
  },
  render(alpha) {
    // draw, blending the previous and current state by `alpha`
  }
})

loop.start()
```

## Sending a matrix to the GPU

`Mat4` stores its values as a column-major `Float32Array` that matches WGSL's `mat4x4<f32>`:

```ts
import { Mat4 } from '@lintel/math'

const projection = new Mat4().setPerspective(Math.PI / 3, canvas.width / canvas.height, 0.1, 100)
device.queue.writeBuffer(uniformBuffer, 0, projection.elements)
```

## Browser demos

Demos that need WebGPU run in a browser. From the repository root:

```bash
bun run triangle
```

Open the address Bun prints in a browser with WebGPU support.

| Demo                                     | Covers                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------ |
| [`web/triangle`](./web/triangle/main.ts) | Device setup, canvas sizing, uniforms, a render pipeline, the game loop  |
| [`web/sprites`](./web/sprites/main.ts)   | Sprite batching, atlases, animation, pixel-snapped camera, input actions |
| [`web/audio`](./web/audio/main.ts)       | Buses, music crossfades, positional sound (open in browser)              |
