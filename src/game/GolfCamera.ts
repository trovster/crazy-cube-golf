import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import type { Scene } from '@babylonjs/core/scene.js'

export interface Pose {
  target: Vector3
  alpha: number
  beta: number
  radius: number
}

interface Leg {
  to: Pose
  time: number
  /** called as the leg starts */
  start?: () => void
}

const TAU = Math.PI * 2
/** The equivalent of angle b nearest to a, so a turn always goes the shorter way round. */
export const nearest = (a: number, b: number) => b + Math.round((a - b) / TAU) * TAU
const smooth = (u: number) => u * u * u * (u * (u * 6 - 15) + 10)
/** Camera tilt limits: never below the ground's horizon. */
const LOW = 0.12
const HIGH = 1.35

/**
 * An orbit camera on the ball: drag to orbit, pinch or wheel to zoom. It eases after a rolling ball, swings round
 * behind it to face the cup when it stops, flies between holes and circles the course behind the menus.
 */
export class GolfCamera {
  readonly camera: ArcRotateCamera
  mode: 'follow' | 'flight' | 'orbit' = 'orbit'
  /** the player has dragged the view since the last shot: don't swing it round for them */
  moved = false
  private swing: number | null = null
  private legs: Leg[] = []
  private from?: Pose
  private clock = 0
  private done?: () => void
  /** height of the course under a point, so the camera can stay above walls and obstacles */
  ground: (x: number, z: number) => number = () => 0
  private still = matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

  constructor(scene: Scene, canvas: HTMLCanvasElement) {
    const c = (this.camera = new ArcRotateCamera('camera', -Math.PI / 2, 0.9, 70, Vector3.Zero(), scene))
    Object.assign(c, {
      lowerBetaLimit: LOW,
      upperBetaLimit: HIGH,
      lowerRadiusLimit: 2.5,
      upperRadiusLimit: 40,
      panningSensibility: 0,
      wheelDeltaPercentage: 0.01,
      useNaturalPinchZoom: true, // the ground under the fingers stays under them
      angularSensibilityX: 2000,
      angularSensibilityY: 2000,
      minZ: 0.1,
      maxZ: 600,
      fov: 0.85,
      inertia: 0.85,
    })
    c.attachControl(canvas, true)
  }

  get pose(): Pose {
    const c = this.camera
    return { target: c.target.clone(), alpha: c.alpha, beta: c.beta, radius: c.radius }
  }

  set pose(p: Pose) {
    const c = this.camera
    c.target.copyFrom(p.target)
    c.alpha = p.alpha
    c.beta = p.beta
    c.radius = p.radius
  }

  /** A view behind a point, looking along a world heading (radians, 0 = east, π/2 = north). */
  static behind(target: Vector3, heading: number, radius = 6, beta = 1.05): Pose {
    return { target: target.clone(), alpha: heading + Math.PI, beta, radius }
  }

  /** Fly through a series of poses, each eased in and out. A leg whose pose matches the last is a pause. */
  fly(legs: Leg[], done?: () => void) {
    this.mode = 'flight'
    this.camera.inputs.attached.pointers?.detachControl()
    this.legs = legs
    this.from = this.pose
    this.clock = 0
    this.done = done
    this.swing = null
    legs[0]?.start?.()
  }

  /** Jump to the end of a flight. */
  skip() {
    if (this.mode !== 'flight') return
    for (const leg of this.legs.slice(1)) leg.start?.()
    const last = this.legs.at(-1)
    if (last) this.pose = last.to
    this.legs = []
    this.land()
  }

  private land() {
    this.mode = 'follow'
    this.camera.inputs.attached.pointers?.attachControl(true)
    const done = this.done
    this.done = undefined
    done?.()
  }

  /** Circle the whole course slowly (about once a minute) behind the menus. */
  orbit(target: Vector3, radius: number) {
    this.mode = 'orbit'
    this.legs = []
    this.camera.target.copyFrom(target)
    this.camera.beta = 0.95
    this.camera.radius = radius
  }

  /** After a shot: follow the ball, and swing round when it stops unless the player takes over. */
  shot() {
    this.moved = false
    this.swing = null
  }

  /** When the ball stops: turn to face a heading (unless the player has dragged the view since the shot). */
  face(heading: number) {
    if (!this.moved) this.swing = nearest(this.camera.alpha, heading + Math.PI)
  }

  update(dt: number, ball?: Vector3) {
    const c = this.camera
    const ease = (rate: number) => 1 - Math.exp(-rate * dt)
    if (this.mode === 'orbit') {
      if (!this.still) c.alpha += (dt * TAU) / 60
      return
    }
    if (this.mode === 'flight') {
      // leftover drag or wheel momentum would fight the flight
      c.inertialAlphaOffset = c.inertialBetaOffset = c.inertialRadiusOffset = 0
      const leg = this.legs[0]
      if (!leg || !this.from) return this.land()
      this.clock += dt
      const u = Math.min(1, this.clock / leg.time)
      const k = smooth(u)
      const a = this.from
      const b = leg.to
      c.target.copyFrom(Vector3.Lerp(a.target, b.target, k))
      c.alpha = a.alpha + (nearest(a.alpha, b.alpha) - a.alpha) * k
      c.beta = a.beta + (b.beta - a.beta) * k
      c.radius = a.radius + (b.radius - a.radius) * k
      if (u >= 1) {
        this.from = { ...b, target: b.target.clone(), alpha: nearest(a.alpha, b.alpha) }
        this.clock = 0
        this.legs.shift()
        if (this.legs.length) this.legs[0].start?.()
        else this.land()
      }
      return
    }
    if (ball) Vector3.LerpToRef(c.target, ball, ease(6), c.target)
    if (this.moved) this.swing = null
    if (this.swing !== null) {
      c.alpha += (this.swing - c.alpha) * ease(3)
      if (Math.abs(this.swing - c.alpha) < 1e-3) this.swing = null
    }
    this.keepAbove()
  }

  /** True when nothing tall stands between a pose's camera and its target. */
  clear(p: Pose) {
    const sb = Math.sin(p.beta)
    const [dx, dy, dz] = [Math.cos(p.alpha) * sb, Math.cos(p.beta), Math.sin(p.alpha) * sb]
    for (let d = 0.5; d <= p.radius; d += 0.25) if (p.target.y + dy * d < this.ground(p.target.x + dx * d, p.target.z + dz * d) + 0.15) return false
    return true
  }

  /** Tip the camera up if it would sink into a wall, a tier or a big obstacle. */
  private keepAbove() {
    const c = this.camera
    const sb = Math.sin(c.beta)
    const x = c.target.x + c.radius * Math.cos(c.alpha) * sb
    const z = c.target.z + c.radius * Math.sin(c.alpha) * sb
    const floor = this.ground(x, z) + 0.6
    const y = c.target.y + c.radius * Math.cos(c.beta)
    if (y < floor) c.beta = Math.max(LOW, Math.acos(Math.min(1, (floor - c.target.y) / c.radius)))
  }
}
