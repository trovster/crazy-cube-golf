import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js'
import '@babylonjs/core/Culling/ray.js' // scene.createPickingRay
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js'
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import type { Scene } from '@babylonjs/core/scene.js'
import { R } from './Ball'

/** A full-power pull is this share of the screen's shorter side, so it feels the same at any zoom. */
export const PULL = 0.35
export type Band = 'green' | 'yellow' | 'red'

export const powerFor = (pullPx: number, w: number, h: number) => Math.min(1, pullPx / (PULL * Math.min(w, h)))
export const band = (p: number): Band => (p <= 0.4 ? 'green' : p <= 0.75 ? 'yellow' : 'red')

const COLOURS: Record<Band, string> = { green: '#3ddc4a', yellow: '#ffd23f', red: '#ff4b3a' }

/** Pull-back aiming: press on the ball, drag away from the target, release to shoot. Also arrows/A–D + Space. */
export class Shot {
  /** set by the game while the ball is waiting for a shot */
  enabled = false
  aiming = false
  angle = 0
  power = 0
  onShoot: (angle: number, power: number) => void = () => {}
  /** the pointer went down off the ball: the camera is being dragged */
  onOrbit: () => void = () => {}
  onAim: (aiming: boolean) => void = () => {}
  private pointer = -1
  private start = { x: 0, y: 0 }
  private keys = new Set<string>()
  private charge = -1
  private arrow: TransformNode
  private shaft: Mesh
  private head: Mesh[]
  private mats: Record<Band, StandardMaterial>
  private scene: Scene
  private camera: ArcRotateCamera
  private canvas: HTMLCanvasElement
  private ball: () => Vector3

  constructor(scene: Scene, camera: ArcRotateCamera, canvas: HTMLCanvasElement, ball: () => Vector3) {
    this.scene = scene
    this.camera = camera
    this.canvas = canvas
    this.ball = ball
    this.mats = Object.fromEntries(
      (Object.keys(COLOURS) as Band[]).map((b) => {
        const m = new StandardMaterial(`aim-${b}`, scene)
        m.emissiveColor = Color3.FromHexString(COLOURS[b])
        m.diffuseColor = Color3.Black()
        m.disableLighting = true
        return [b, m]
      }),
    ) as Record<Band, StandardMaterial>
    // A chunky pixel arrow lying on the ground; +x points along the aim.
    this.arrow = new TransformNode('arrow', scene)
    this.shaft = CreateBox('shaft', { width: 1, height: 0.04, depth: 0.12 }, scene)
    // a stepped chevron, wide at the back, so it reads as an arrow even from a low camera
    this.head = [0.72, 0.54, 0.36, 0.18].map((w) => CreateBox('head', { width: 0.18, height: 0.04, depth: w }, scene))
    for (const m of [this.shaft, ...this.head]) {
      m.parent = this.arrow
      m.isPickable = false
      m.renderingGroupId = 1 // drawn over walls, so the aim is never hidden
    }
    this.arrow.setEnabled(false)

    // Capture phase on window: decide before Babylon's camera sees the press.
    addEventListener('pointerdown', (e) => this.down(e), { capture: true })
    addEventListener('pointermove', (e) => this.move(e), { capture: true })
    addEventListener('pointerup', (e) => this.up(e, true), { capture: true })
    addEventListener('pointercancel', (e) => this.up(e, false), { capture: true })
    addEventListener('keydown', (e) => this.key(e, true))
    addEventListener('keyup', (e) => this.key(e, false))
    addEventListener('blur', () => this.cancel())
  }

  /** The ball's position on screen (CSS pixels) and a generous touch radius around it. */
  private onScreen() {
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    const b = this.ball()
    const p = Vector3.Project(b.add(new Vector3(0, R, 0)), Matrix.Identity(), this.scene.getTransformMatrix(), this.camera.viewport.toGlobal(w, h))
    const dist = Vector3.Distance(this.camera.position, b)
    const radius = (R * h) / (2 * dist * Math.tan(this.camera.fov / 2))
    return { x: p.x, y: p.y, touch: Math.max(44, radius * 3) }
  }

  private down(e: PointerEvent) {
    if (e.target !== this.canvas) return
    if (this.pointer !== -1) return this.cancel() // a second finger: that's a pinch, not a shot
    const s = this.onScreen()
    const rect = this.canvas.getBoundingClientRect()
    if (!this.enabled || Math.hypot(e.clientX - rect.left - s.x, e.clientY - rect.top - s.y) > s.touch) return this.onOrbit()
    this.pointer = e.pointerId
    this.start = { x: s.x, y: s.y }
    this.camera.detachControl()
    this.aiming = true
    this.onAim(true)
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  private move(e: PointerEvent) {
    if (e.pointerId !== this.pointer) return
    e.stopImmediatePropagation()
    const rect = this.canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const pull = Math.hypot(x - this.start.x, y - this.start.y)
    this.power = powerFor(pull, this.canvas.clientWidth, this.canvas.clientHeight)
    // Point the arrow away from the finger: where the finger is on the ground, flipped through the ball.
    const b = this.ball()
    const ray = this.scene.createPickingRay(x, y, Matrix.Identity(), this.camera)
    const k = ray.direction.y < -1e-3 ? (b.y + R - ray.origin.y) / ray.direction.y : -1
    if (k > 0) {
      const p = ray.origin.add(ray.direction.scale(k))
      if (Math.hypot(p.x - b.x, p.z - b.z) > 1e-3) this.angle = Math.atan2(b.z - p.z, b.x - p.x)
    } else {
      // above the horizon: use the drag on screen, turned by the camera's heading
      const a = Math.atan2(-(y - this.start.y), x - this.start.x) // screen angle, up positive
      this.angle = this.camera.alpha + Math.PI / 2 + a + Math.PI
    }
    this.show()
  }

  private up(e: PointerEvent, shoot: boolean) {
    if (e.pointerId !== this.pointer) return
    e.stopImmediatePropagation()
    const s = this.onScreen()
    const rect = this.canvas.getBoundingClientRect()
    // Letting go back on the ball cancels.
    const near = Math.hypot(e.clientX - rect.left - s.x, e.clientY - rect.top - s.y) < s.touch * 0.6
    if (shoot && !near && this.power > 0.02) this.fire()
    else this.cancel()
  }

  private key(e: KeyboardEvent, down: boolean) {
    if (!['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space'].includes(e.code)) return
    if (e.target instanceof HTMLElement && e.target.closest('button, input')) return
    e.preventDefault()
    if (!this.enabled) return
    if (down && !this.aiming) {
      // start aiming where the camera looks
      this.angle = this.camera.alpha + Math.PI
      this.power = 0.05
      this.aiming = true
      this.onAim(true)
    }
    if (down) this.keys.add(e.code)
    else this.keys.delete(e.code)
    if (e.code === 'Space' && down && !e.repeat) this.charge = 0
    if (e.code === 'Space' && !down && this.charge >= 0) {
      this.charge = -1
      this.fire()
    }
    this.show()
  }

  /** Keyboard aiming and charging: the power rises and falls while Space is held. */
  update(dt: number) {
    if (!this.aiming || this.pointer !== -1) return
    const turn = (this.keys.has('ArrowLeft') || this.keys.has('KeyA') ? 1 : 0) - (this.keys.has('ArrowRight') || this.keys.has('KeyD') ? 1 : 0)
    this.angle += turn * dt * 1.2
    if (this.charge >= 0) {
      this.charge += dt
      const u = (this.charge / 1.2) % 2
      this.power = Math.max(0.03, u < 1 ? u : 2 - u)
    }
    this.show()
  }

  private show() {
    const b = this.ball()
    const len = 0.35 + this.power * 3
    this.arrow.setEnabled(this.aiming)
    this.arrow.position.set(b.x, b.y + 0.03, b.z)
    this.arrow.rotation.y = -this.angle
    this.shaft.scaling.x = len
    this.shaft.position.x = R + 0.05 + len / 2
    this.head.forEach((m, i) => (m.position.x = R + 0.05 + len + 0.09 + i * 0.18))
    const mat = this.mats[band(this.power)]
    for (const m of [this.shaft, ...this.head]) m.material = mat
  }

  private fire() {
    const { angle, power } = this
    this.cancel()
    this.onShoot(angle, power)
  }

  cancel() {
    if (this.pointer !== -1) this.camera.attachControl(true)
    this.pointer = -1
    this.charge = -1
    this.keys.clear()
    if (this.aiming) this.onAim(false)
    this.aiming = false
    this.arrow.setEnabled(false)
  }
}
