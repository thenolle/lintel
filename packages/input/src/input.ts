import { Gamepads } from './gamepad.ts'
import type { GamepadSource } from './gamepad.ts'
import { Keyboard } from './keyboard.ts'
import { Mouse } from './mouse.ts'
import { Touches } from './touch.ts'
import { VirtualControls } from './virtual.ts'

/** Options for {@link Input}. */
export interface InputOptions {
  /** Where gamepads are read from. Defaults to the browser. */
  gamepadSource?: GamepadSource
  /** The stick dead zone, 0 to 1. Defaults to `0.15`. */
  deadzone?: number
}

/** Options for {@link Input.attach}. */
export interface AttachOptions {
  /**
   * Where keyboard events are listened for. Defaults to `window` when it
   * exists, otherwise the pointer target.
   */
  keyTarget?: EventTarget
  /**
   * The coordinate space of pointer positions. `'css'` uses CSS pixels
   * relative to the element. `'canvas'` scales them to the canvas's own pixel
   * grid, which matters on high-DPI screens. Defaults to `'css'`.
   */
  space?: 'css' | 'canvas'
  /**
   * Key codes whose default browser action, such as scrolling, is cancelled.
   * Defaults to space and the arrow keys.
   */
  preventDefaultKeys?: readonly string[]
  /** Cancel the right-click menu on the target. Defaults to `true`. */
  preventContextMenu?: boolean
  /** Cancel page scrolling when the wheel turns over the target. Defaults to `true`. */
  preventWheelScroll?: boolean
}

const DEFAULT_PREVENTED_KEYS = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']

type Listener = [EventTarget, string, (event: Event) => void, AddEventListenerOptions | undefined]

/**
 * All input devices in one place: keyboard, mouse, touch and gamepads.
 *
 * Each device keeps its own state, which you read in your update code.
 * Button changes such as "was pressed" last until you call
 * {@link Input.endTick}, so every press is seen exactly once, even when a
 * frame runs several simulation steps or none.
 *
 * Call {@link Input.poll} at the start of each simulation step and
 * {@link Input.endTick} at the end.
 *
 * @example
 * ```ts
 * const input = new Input()
 * const detach = input.attach(canvas)
 *
 * const loop = new GameLoop({
 *   update(step) {
 *     input.poll()
 *     if (input.keyboard.wasPressed('Space')) jump()
 *     input.endTick()
 *   }
 * })
 * ```
 */
export class Input {
  /** The keyboard. */
  readonly keyboard = new Keyboard()
  /** The mouse or pen. */
  readonly mouse = new Mouse()
  /** Fingers on a touch screen. */
  readonly touches = new Touches()
  /** On-screen and other software-driven controls. */
  readonly virtual = new VirtualControls()
  /** Connected gamepads. */
  readonly gamepads: Gamepads

  /**
   * @param options - Gamepad source and dead zone.
   */
  constructor(options: InputOptions = {}) {
    const gamepadOptions: { source?: GamepadSource; deadzone?: number } = {}
    if (options.gamepadSource) gamepadOptions.source = options.gamepadSource
    if (options.deadzone !== undefined) gamepadOptions.deadzone = options.deadzone
    this.gamepads = new Gamepads(gamepadOptions)
  }

  /**
   * Starts listening to browser events on an element, usually the canvas.
   *
   * Touch scrolling is disabled on the element so finger drags reach the game.
   * Held keys and buttons are released when the window loses focus.
   *
   * @param target - The element that receives pointer events.
   * @param options - Coordinate space and which browser actions to cancel.
   * @returns A function that stops listening.
   */
  attach(target: EventTarget, options: AttachOptions = {}): () => void {
    const keyTarget =
      options.keyTarget ?? (typeof window !== 'undefined' ? window : target)
    const space = options.space ?? 'css'
    const preventedKeys = options.preventDefaultKeys ?? DEFAULT_PREVENTED_KEYS
    const listeners: Listener[] = []

    const listen = (
      on: EventTarget,
      type: string,
      handler: (event: Event) => void,
      listenerOptions?: AddEventListenerOptions
    ): void => {
      on.addEventListener(type, handler, listenerOptions)
      listeners.push([on, type, handler, listenerOptions])
    }

    const style = (target as { style?: { touchAction?: string } }).style
    if (style) style.touchAction = 'none'

    const locate = (event: PointerEvent): [number, number] => {
      const element = target as Partial<{
        getBoundingClientRect(): { left: number; top: number; width: number; height: number }
        width: number
        height: number
      }>
      const rect = element.getBoundingClientRect?.()
      if (!rect) return [event.clientX, event.clientY]
      let x = event.clientX - rect.left
      let y = event.clientY - rect.top
      if (space === 'canvas' && typeof element.width === 'number' && typeof element.height === 'number') {
        if (rect.width > 0) x *= element.width / rect.width
        if (rect.height > 0) y *= element.height / rect.height
      }
      return [x, y]
    }

    const isPointerLocked = (): boolean =>
      typeof document !== 'undefined' && document.pointerLockElement === (target as unknown)

    listen(keyTarget, 'keydown', (event) => {
      const e = event as KeyboardEvent
      if (preventedKeys.includes(e.code)) e.preventDefault()
      this.keyboard.press(e.code)
    })
    listen(keyTarget, 'keyup', (event) => {
      this.keyboard.release((event as KeyboardEvent).code)
    })
    listen(keyTarget, 'blur', () => {
      this.keyboard.releaseAll()
      this.mouse.releaseAll()
      this.touches.releaseAll()
    })

    listen(target, 'pointerdown', (event) => {
      const e = event as PointerEvent
      const [x, y] = locate(e)
      const capturing = target as Partial<{ setPointerCapture(id: number): void }>
      capturing.setPointerCapture?.(e.pointerId)
      if (e.pointerType === 'touch') {
        this.touches.start(e.pointerId, x, y)
      } else {
        this.mouse.move(x, y)
        this.mouse.press(e.button)
      }
    })
    listen(target, 'pointermove', (event) => {
      const e = event as PointerEvent
      const [x, y] = locate(e)
      if (e.pointerType === 'touch') {
        this.touches.move(e.pointerId, x, y)
      } else if (isPointerLocked()) {
        this.mouse.move(x, y, e.movementX, e.movementY)
      } else {
        this.mouse.move(x, y)
      }
    })
    const pointerEnd = (event: Event): void => {
      const e = event as PointerEvent
      if (e.pointerType === 'touch') {
        this.touches.end(e.pointerId)
      } else {
        const [x, y] = locate(e)
        this.mouse.move(x, y)
        this.mouse.release(e.button)
      }
    }
    listen(target, 'pointerup', pointerEnd)
    listen(target, 'pointercancel', (event) => {
      const e = event as PointerEvent
      if (e.pointerType === 'touch') this.touches.end(e.pointerId)
      else this.mouse.releaseAll()
    })

    listen(
      target,
      'wheel',
      (event) => {
        const e = event as WheelEvent
        if (options.preventWheelScroll !== false) e.preventDefault()
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1
        this.mouse.scroll(e.deltaX * unit, e.deltaY * unit)
      },
      { passive: false }
    )

    if (options.preventContextMenu !== false) {
      listen(target, 'contextmenu', (event) => event.preventDefault())
    }

    return () => {
      for (const [on, type, handler, listenerOptions] of listeners.splice(0)) {
        on.removeEventListener(type, handler, listenerOptions)
      }
    }
  }

  /**
   * Reads the current gamepad state. Call it at the start of each simulation
   * step. Keyboard, mouse and touch need no polling.
   */
  poll(): void {
    this.gamepads.poll()
  }

  /**
   * Clears every "was pressed" and "was released" flag, mouse movement and
   * scrolling. Call it at the end of each simulation step, after your game
   * code has read the input.
   */
  endTick(): void {
    this.keyboard.endTick()
    this.mouse.endTick()
    this.touches.endTick()
    this.gamepads.endTick()
    this.virtual.endTick()
  }
}
