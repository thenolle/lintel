# Changelog

## Unreleased

- Add `@lintel/ai` with `StateMachine`, `findPath`, `smoothPath` and `lineOfSight`.
- Fix slow regular expressions in the BMFont parser, and callback ordering in `Tween` and `Timers`.
- Add `@lintel/text` with `BitmapFont`, `layoutText`, `drawText` and `loadFont`.
- Add the `ship` script to open, check and squash-merge a pull request.
- Add `@lintel/tween` with easing curves, `Tween`, `Tweens` and `Timers`.
- Add `@lintel/audio` with `AudioEngine`, buses, positional sound and `MusicPlayer`.
- Add `@lintel/dialogue` with a text script format, `DialogueRunner`, a safe expression language and `Typewriter`.
- Add `@lintel/save` with save slots, migrations, backups, `Autosaver`, `Settings` and storage backends.
- Add `@lintel/tilemap` with `TileMap`, Tiled JSON import, `drawTileLayer` and `moveAndCollide`.
- Add `SpriteBatch` and `SpriteBuffer` to `@lintel/render` for instanced, batched sprite drawing.
- Add `@lintel/render` with `Camera2D`, `Texture`, `Atlas` and `Animator`.
- Add `@lintel/gpu` with WebGPU setup, canvas sizing, uniform layouts and uniform buffers.
- Add `ActionMap`, `VirtualControls` and `captureBinding` to `@lintel/input`.
- Add `@lintel/input` with keyboard, mouse, touch and gamepad input.
- Add `Quat` and `Color` to `@lintel/math`, plus `Mat4.setCompose` and `Vec3.applyQuat`.
- Move usage examples into the runnable `examples` workspace and run them in CI.
- Add an entity-component system to `@lintel/core`: `World`, `defineComponent` and `Schedule`.
- Add `GameLoop` to `@lintel/core`: a fixed-timestep simulation with interpolated rendering, pausing and time scaling.
- Add `Vec3`, `Mat4` and `Rect` to `@lintel/math`. `Mat4` is column-major and uses WebGPU clip space.
- Add `@lintel/math` with scalar helpers, a seedable `Random` and `Vec2`.
- Document the public API of `@lintel/core` with TSDoc.
- Add GitHub workflows, issue forms, a pull request template, a security policy and Dependabot configuration.

## 0.1.0

- Add the Bun workspace and continuous integration.
- Add `@lintel/core` with a typed `Emitter`.
