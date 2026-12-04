import { describe, expect, test } from 'bun:test'
import { Mat4, Rect, Vec2, Vec3 } from '@lintel/math'
import { Camera2D } from '../src/index.ts'

function clipToScreen(camera: Camera2D, x: number, y: number): Vec2 {
  const clip = new Vec3(x, y, 0).applyMat4(camera.viewProjection())
  return new Vec2((clip.x * 0.5 + 0.5) * camera.width, (-clip.y * 0.5 + 0.5) * camera.height)
}

describe('Camera2D', () => {
  test('the camera position appears at the center of the clip space', () => {
    const camera = new Camera2D(800, 600)
    camera.position.set(100, 50)
    const clip = new Vec3(100, 50, 0).applyMat4(camera.viewProjection())
    expect(clip.x).toBeCloseTo(0, 6)
    expect(clip.y).toBeCloseTo(0, 6)
  })

  test('world y points down on screen', () => {
    const camera = new Camera2D(800, 600)
    const below = new Vec3(0, 100, 0).applyMat4(camera.viewProjection())
    const right = new Vec3(100, 0, 0).applyMat4(camera.viewProjection())
    expect(below.y).toBeLessThan(0)
    expect(right.x).toBeGreaterThan(0)
  })

  test('zoom is screen pixels per world unit', () => {
    const camera = new Camera2D(800, 600)
    camera.zoom = 4
    const screen = camera.worldToScreen(10, 0)
    expect(screen.x).toBeCloseTo(400 + 40, 6)
    expect(screen.y).toBeCloseTo(300, 6)
  })

  test('the matrix and the screen conversion agree', () => {
    const camera = new Camera2D(800, 600)
    camera.zoom = 3
    camera.rotation = 0.6
    camera.position.set(25, -40)
    const direct = camera.worldToScreen(70, 12)
    const viaMatrix = clipToScreen(camera, 70, 12)
    expect(direct.x).toBeCloseTo(viaMatrix.x, 4)
    expect(direct.y).toBeCloseTo(viaMatrix.y, 4)
  })

  test('screenToWorld inverts worldToScreen', () => {
    const camera = new Camera2D(1280, 720)
    camera.zoom = 2.5
    camera.rotation = -1.1
    camera.position.set(-300, 80)
    const world = camera.screenToWorld(123, 456)
    const back = camera.worldToScreen(world.x, world.y)
    expect(back.x).toBeCloseTo(123, 6)
    expect(back.y).toBeCloseTo(456, 6)
  })

  test('the center of the screen is the camera position', () => {
    const camera = new Camera2D(800, 600)
    camera.position.set(7, 9)
    camera.zoom = 2
    const world = camera.screenToWorld(400, 300)
    expect(world.equals({ x: 7, y: 9 })).toBe(true)
  })

  test('bounds cover the visible world', () => {
    const camera = new Camera2D(800, 600)
    camera.zoom = 2
    camera.position.set(100, 100)
    const bounds = camera.bounds()
    expect(bounds.x).toBe(-100)
    expect(bounds.y).toBe(-50)
    expect(bounds.width).toBe(400)
    expect(bounds.height).toBe(300)
  })

  test('bounds grow when the camera rotates', () => {
    const camera = new Camera2D(800, 600)
    const flat = camera.bounds()
    camera.rotation = Math.PI / 4
    const turned = camera.bounds()
    expect(turned.width).toBeGreaterThan(flat.width)
    expect(turned.height).toBeGreaterThan(flat.height - 1)
    camera.rotation = Math.PI / 2
    const sideways = camera.bounds()
    expect(sideways.width).toBeCloseTo(600, 6)
    expect(sideways.height).toBeCloseTo(800, 6)
  })

  test('follow moves toward the target without overshooting', () => {
    const camera = new Camera2D(800, 600)
    for (let i = 0; i < 120; i++) camera.follow({ x: 100, y: -50 }, 6, 1 / 60)
    expect(camera.position.x).toBeGreaterThan(95)
    expect(camera.position.x).toBeLessThanOrEqual(100)
    expect(camera.position.y).toBeLessThan(-45)
  })

  test('clampTo keeps the view inside the world', () => {
    const camera = new Camera2D(200, 100)
    const world = new Rect(0, 0, 1000, 500)
    camera.position.set(-50, 9999)
    camera.clampTo(world)
    expect(camera.position.x).toBe(100)
    expect(camera.position.y).toBe(450)
  })

  test('clampTo centers when the world is smaller than the view', () => {
    const camera = new Camera2D(800, 600)
    camera.position.set(500, 500)
    camera.clampTo(new Rect(0, 0, 100, 100))
    expect(camera.position.equals({ x: 50, y: 50 })).toBe(true)
  })

  test('snapToPixels rounds to whole screen pixels', () => {
    const camera = new Camera2D(800, 600)
    camera.zoom = 4
    camera.position.set(10.13, 20.37)
    camera.snapToPixels()
    expect(camera.position.x).toBe(10.25)
    expect(camera.position.y).toBe(20.25)
  })

  test('viewProjection can fill an existing matrix', () => {
    const camera = new Camera2D(100, 100)
    const matrix = new Mat4()
    expect(camera.viewProjection(matrix)).toBe(matrix)
  })

  test('rejects an empty viewport', () => {
    expect(() => new Camera2D(0, 100)).toThrow(RangeError)
    expect(() => new Camera2D(100, 100).setViewport(100, -1)).toThrow(RangeError)
  })
})
