import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js'
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import type { Scene } from '@babylonjs/core/scene.js'
import { R, type Ball } from '../game/Ball'
import type { Ground, HoleField } from './Course'
import { Mesher } from './Course'
import type { ObstacleDef, Pt } from './Holes'
import type { MaterialName, Materials } from './Textures'

/** A solid in the ball's plane: a box (half sizes hx, hz, turned so its x axis points at angle with cos c, sin s) or, if r > 0, a post. */
export interface Collider {
  x: number
  z: number
  hx: number
  hz: number
  c: number
  s: number
  r: number
  /** height range it blocks */
  y0: number
  y1: number
  /** bounciness, the surface's own velocity, and a minimum kick-off speed (bumpers) */
  e: number
  vx: number
  vz: number
  kick: number
  hit?: (speed: number, ball: Ball) => void
}

/** Everything is a pure function of the hole clock t, so a recorded round replays exactly. */
export interface Obstacle {
  colliders?(t: number, out: Collider[], ball: Ball): void
  /** Moving ground, if any, under a point. */
  ground?(x: number, z: number, t: number): Ground | undefined
  /** May take the ball onto a scripted path; returns true if it did. */
  trigger?(ball: Ball, t: number): boolean
  build?(scene: Scene, mats: Materials): void
  /** Pose the meshes for time t. */
  update?(t: number): void
  /** A sound cue if one falls between t0 and t1. */
  cue?(t0: number, t1: number): 'creak' | undefined
}

const box = (x: number, z: number, hx: number, hz: number, angle: number, y0: number, y1: number, e = 0.7, vx = 0, vz = 0): Collider => ({
  x, z, hx, hz, c: Math.cos(angle), s: Math.sin(angle), r: 0, y0, y1, e, vx, vz, kick: 0,
})
const rad = (deg: number) => (deg * Math.PI) / 180
const ease = (u: number) => u * u * (3 - 2 * u)
const TAU = Math.PI * 2

/** A Babylon box mesh centred at (x, y, z), for parts that move. */
function block(scene: Scene, mats: Materials, mat: MaterialName, w: number, h: number, d: number, parent?: TransformNode) {
  const m = CreateBox(mat, { width: w, height: h, depth: d }, scene)
  m.material = mats[mat]
  m.isPickable = false
  if (parent) m.parent = parent
  return m
}

export function makeObstacle(def: ObstacleDef, f: HoleField): Obstacle {
  switch (def.kind) {
    case 'windmill': return new Windmill(def, f)
    case 'bumper': return new Bumper(def.at, f)
    case 'angled': return new Angled(def, f)
    case 'loop': return new Loop(def.at, f)
    case 'drawbridge': return new Drawbridge(def, f)
    case 'pipe': return new Pipe(def, f)
    case 'jump': return new Jump(def, f)
    case 'volcano': return new Volcano(def.at, f)
    case 'cube': return new CrazyCube(def, f)
  }
}

/** Sails turn in a vertical plane just west of the mill, sweeping across the tunnel mouth. */
class Windmill implements Obstacle {
  private hub: { x: number; y: number; z: number }
  private base: number
  private omega: number
  private sails?: TransformNode
  private f: HoleField
  static readonly L = 1.7
  static readonly W = 0.45

  constructor(d: Extract<ObstacleDef, { kind: 'windmill' }>, f: HoleField) {
    this.f = f
    const w = f.world(d.hub)
    this.base = f.ground(w.x - 0.3, w.z, 0).h
    this.hub = { x: w.x, y: this.base + d.height, z: w.z }
    this.omega = TAU / d.period
  }

  private angle(t: number) {
    return this.omega * t
  }

  colliders(t: number, out: Collider[], ball: Ball) {
    const v = ball.y + R - this.hub.y // ball centre, relative to the hub
    for (let i = 0; i < 4; i++) {
      const a = this.angle(t) + (i * Math.PI) / 2
      const [s, c] = [Math.sin(a), Math.cos(a)]
      // blade corners in (sideways, up) around the hub, then where its outline crosses the ball's height
      const p = [[0.2, -1], [Windmill.L, -1], [Windmill.L, 1], [0.2, 1]].map(([r, u]) => [r * s + u * c * Windmill.W * 0.5, -r * c + u * s * Windmill.W * 0.5])
      const hits: number[] = []
      for (let j = 0; j < 4; j++) {
        const [l0, v0] = p[j]
        const [l1, v1] = p[(j + 1) % 4]
        if ((v0 - v) * (v1 - v) <= 0 && v0 !== v1) hits.push(l0 + ((v - v0) / (v1 - v0)) * (l1 - l0))
      }
      if (hits.length < 2) continue
      const lo = Math.min(...hits)
      const hi = Math.max(...hits)
      // a sail knocks the ball back out towards the tee as well as sideways, so it never gets stuck under them
      const k = box(this.hub.x, this.hub.z + (lo + hi) / 2, 0.07, (hi - lo) / 2 + 0.02, 0, -Infinity, Infinity, 0.6, 0, -v * this.omega)
      k.hit = (_speed, b) => (b.vx = Math.min(b.vx, -0.6))
      out.push(k)
    }
  }

  cue(t0: number, t1: number) {
    const q = Math.PI / 2
    return Math.floor(this.angle(t1) / q) > Math.floor(this.angle(t0) / q) ? ('creak' as const) : undefined
  }

  build(scene: Scene, mats: Materials) {
    const m = new Mesher()
    const { ox, oz } = this.f
    const b = this.base
    const top = b + 3.2
    // brick tower over the 3 × 3 mill tiles, with the tunnel through the middle row
    m.box('brick', ox + 7, b, oz - 8, ox + 10, top, oz - 7)
    m.box('brick', ox + 7, b, oz - 10, ox + 10, top, oz - 9)
    m.box('brick', ox + 7, b + 0.6, oz - 9, ox + 10, top, oz - 8)
    for (let i = 0; i < 3; i++) m.box('planks', ox + 6.8 + i * 0.4, top + i * 0.4, oz - 10.2 + i * 0.4, ox + 10.2 - i * 0.4, top + (i + 1) * 0.4, oz - 6.8 - i * 0.4)
    m.build(scene, mats, 'mill')
    this.sails = new TransformNode('sails', scene)
    this.sails.position.set(this.hub.x - 0.05, this.hub.y, this.hub.z)
    block(scene, mats, 'planks', 0.3, 0.4, 0.4, this.sails)
    for (let i = 0; i < 4; i++) {
      const arm = new TransformNode('arm', scene)
      arm.parent = this.sails
      arm.rotation.x = (-i * Math.PI) / 2
      const blade = block(scene, mats, 'planks', 0.1, Windmill.L - 0.2, Windmill.W, arm)
      blade.position.y = -(Windmill.L + 0.2) / 2
      const rod = block(scene, mats, 'log', 0.12, Windmill.L, 0.08, arm)
      rod.position.y = -Windmill.L / 2
    }
  }

  update(t: number) {
    if (this.sails) this.sails.rotation.x = -this.angle(t)
  }
}

/** A pinball bumper: a post that kicks the ball away. */
class Bumper implements Obstacle {
  private x: number
  private z: number
  private base: number
  private mesh?: Mesh
  private flash = 0
  static readonly R = 0.3

  constructor(at: Pt, f: HoleField) {
    const w = f.world(at)
    this.x = w.x
    this.z = w.z
    this.base = f.ground(w.x, w.z, 0).h
  }

  colliders(_t: number, out: Collider[]) {
    out.push({ ...box(this.x, this.z, 0, 0, 0, -Infinity, this.base + 0.5, 0.9), r: Bumper.R, kick: 3.2, hit: () => (this.flash = 1) })
  }

  build(scene: Scene, mats: Materials) {
    this.mesh = CreateCylinder('bumper', { diameter: Bumper.R * 2, height: 0.45, tessellation: 8 }, scene)
    this.mesh.material = mats.bumper
    this.mesh.position.set(this.x, this.base + 0.225, this.z)
    const cap = CreateCylinder('cap', { diameter: Bumper.R * 1.4, height: 0.1, tessellation: 8 }, scene)
    cap.material = mats.white
    cap.parent = this.mesh
    cap.position.y = 0.27
  }

  update() {
    if (!this.mesh) return
    this.flash *= 0.85
    this.mesh.scaling.setAll(1 + this.flash * 0.25)
  }
}

/** A straight wall at an angle: the bank shot round the corner. */
class Angled implements Obstacle {
  private k: Collider
  private len: number
  private angle: number

  constructor(d: Extract<ObstacleDef, { kind: 'angled' }>, f: HoleField) {
    const w = f.world(d.at)
    const base = f.ground(w.x, w.z, 0).h
    this.len = d.length
    this.angle = rad(d.angle)
    this.k = box(w.x, w.z, d.length / 2, 0.25, this.angle, -Infinity, base + 0.5)
  }

  colliders(_t: number, out: Collider[]) {
    out.push(this.k)
  }

  build(scene: Scene, mats: Materials) {
    const m = block(scene, mats, 'stone', this.len, 0.5, 0.5)
    m.position.set(this.k.x, this.k.y1 - 0.25, this.k.z)
    m.rotation.y = -this.angle
  }
}

/** The slowest the ball goes round: anything that rolls onto the deck is carried round at least this fast. */
export const LOOP_SPEED = 2.64
/** Speed off the loop, however it went in: the ball stops short of the far wall, so it never bounces back into the water. */
export const LOOP_EXIT = 2.2
const LOOP_R = 0.8

/**
 * A loop-the-loop bridging the water, running south. The ball rolls off the block one metre north of `at` onto the
 * deck and always goes round: like a real loop it drifts one tile west as it turns, so it comes out on the block to the
 * west, one metre south, clear of the way in.
 */
class Loop implements Obstacle {
  private x: number
  /** world z of the loop's centre, the entry edge (north) and the exit edge (south) */
  private z: number
  private z0: number
  private z1: number
  private base: number
  /** gravity round the loop, chosen so LOOP_SPEED just reaches the top with contact */
  private g = (LOOP_SPEED * LOOP_SPEED) / (5 * LOOP_R)

  constructor(at: Pt, f: HoleField) {
    const w = f.world(at)
    this.x = w.x
    this.z = w.z
    this.z0 = w.z + 1
    this.z1 = w.z - 1
    this.base = f.ground(w.x, this.z0 + 0.5, 0).h
  }

  trigger(ball: Ball) {
    if (ball.state !== 'roll' || ball.vz >= 0 || Math.abs(ball.x - this.x) > 0.5 || ball.z > this.z0 + 0.02 || ball.z < this.z0 - 0.15) return false
    const vin = Math.max(ball.speed, LOOP_SPEED)
    const C = TAU * LOOP_R
    // distance along the track from the entry edge: one metre of deck, the circle, one more metre of deck
    let s = 0
    ball.follow({
      step: (b, dt) => {
        const turned = (s - 1) / LOOP_R
        s += (s > 1 && s < 1 + C ? Math.sqrt(vin * vin - 2 * this.g * LOOP_R * (1 - Math.cos(turned))) : vin) * dt
        if (s >= 2 + C) return b.release(this.x - 1, this.base, this.z1 - 0.05, 0, -LOOP_EXIT)
        const phi = Math.min(Math.max((s - 1) / LOOP_R, 0), TAU)
        b.x = this.x - phi / TAU
        b.z = s < 1 ? this.z0 - s : s > 1 + C ? this.z - (s - 1 - C) : this.z - LOOP_R * Math.sin(phi)
        b.y = this.base + LOOP_R * (1 - Math.cos(phi))
      },
    })
    return true
  }

  build(scene: Scene, mats: Materials) {
    const rr = LOOP_R + R + 0.05
    const cy = this.base + R + LOOP_R
    const n = 28
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      const seg = block(scene, mats, i % 2 ? 'yellow' : 'orange', 0.5, 0.08, (TAU * rr) / n + 0.02)
      seg.position.set(this.x - a / TAU, cy - (rr + 0.04) * Math.cos(a), this.z - (rr + 0.04) * Math.sin(a))
      seg.rotation.x = a
    }
    // a deck in from the north block and another out to the block west of it, each with rails
    for (const [x, z] of [[this.x, (this.z0 + this.z) / 2], [this.x - 1, (this.z + this.z1) / 2]]) {
      const deck = block(scene, mats, 'orange', 0.56, 0.08, 1)
      deck.position.set(x, this.base - 0.04, z)
      for (const dx of [-0.31, 0.31]) {
        const rail = block(scene, mats, 'yellow', 0.06, 0.1, 1)
        rail.position.set(x + dx, this.base + 0.01, z)
      }
    }
    // legs down into the water either side of the loop
    for (const x of [this.x + 0.4, this.x - 1.4]) {
      const post = block(scene, mats, 'log', 0.12, cy - this.base + 0.5, 0.12)
      post.position.set(x, this.base - 0.5 + (cy - this.base + 0.5) / 2, this.z)
    }
  }
}

/** A plank bridge over the moat, hinged at the castle gate, rising and falling on a steady beat. */
class Drawbridge implements Obstacle {
  private x0: number
  private x1: number
  private hinge: number
  private len: number
  private period: number
  private base: number
  private pivot?: TransformNode
  private f: HoleField

  constructor(d: Extract<ObstacleDef, { kind: 'drawbridge' }>, f: HoleField) {
    this.f = f
    this.x0 = f.ox + d.x0
    this.x1 = f.ox + d.x1
    this.hinge = f.oz - d.hinge
    this.len = d.length
    this.period = d.period
    this.base = f.ground((this.x0 + this.x1) / 2, this.hinge - 0.5, 0).h
  }

  /** Bridge angle: down 2.5 s, up 0.75 s, raised 2 s, down 0.75 s. */
  angle(t: number) {
    const u = ((t % this.period) + this.period) % this.period
    const UP = 1.4
    return u < 2.5 ? 0 : u < 3.25 ? UP * ease((u - 2.5) / 0.75) : u < 5.25 ? UP : UP * (1 - ease((u - 5.25) / 0.75))
  }

  ground(x: number, z: number, t: number): Ground | undefined {
    const a = this.angle(t)
    const along = z - this.hinge
    if (a > 1.2 || x < this.x0 || x > this.x1 || along < 0 || along > this.len * Math.cos(a)) return undefined
    const k = Math.tan(a)
    return { h: this.base + along * k, gx: 0, gz: k }
  }

  colliders(t: number, out: Collider[]) {
    if (this.angle(t) > 1.2) out.push(box((this.x0 + this.x1) / 2, this.hinge + 0.15, (this.x1 - this.x0) / 2, 0.15, 0, -Infinity, this.base + this.len))
  }

  build(scene: Scene, mats: Materials) {
    const { ox, oz } = this.f
    const m = new Mesher()
    // castle wall along rows 8–9 with battlements, towers either side of the gate and a lintel over it
    m.box('cobble', ox + 1, 0, oz - 10, ox + 11, 1.8, oz - 8)
    for (let x = 1; x < 11; x += 1) m.box('cobble', ox + x, 1.8, oz - 10, ox + x + 0.5, 2.3, oz - 8)
    for (const x of [10, 14]) {
      m.box('cobble', ox + x - 0.2, 0, oz - 10.2, ox + x + 1.2, 3, oz - 7.8)
      for (const [dx, dz] of [[0, 0], [0.9, 0], [0, 1.9], [0.9, 1.9]]) m.box('cobble', ox + x - 0.2 + dx, 3, oz - 10.2 + dz, ox + x + 0.3 + dx, 3.4, oz - 9.7 + dz)
    }
    m.box('cobble', ox + 11, 1.3, oz - 10, ox + 14, 2.3, oz - 8)
    m.build(scene, mats, 'castle')
    this.pivot = new TransformNode('bridge', scene)
    this.pivot.position.set((this.x0 + this.x1) / 2, this.base, this.hinge)
    const deck = block(scene, mats, 'planks', this.x1 - this.x0, 0.12, this.len, this.pivot)
    deck.position.set(0, -0.06, this.len / 2)
  }

  update(t: number) {
    if (this.pivot) this.pivot.rotation.x = -this.angle(t)
  }
}

/** A pipe mouth on the upper tier: swallows the ball and drops it out somewhere on the lower green. */
class Pipe implements Obstacle {
  private mouth: { x: number; y: number; z: number }
  private exit: { x: number; y: number; z: number }
  private heading: number
  private speed: number

  constructor(d: Extract<ObstacleDef, { kind: 'pipe' }>, f: HoleField) {
    const m = f.world(d.mouth)
    const e = f.world(d.exit)
    this.mouth = { ...m, y: f.ground(m.x, m.z, 0).h }
    this.exit = { ...e, y: f.ground(e.x, e.z, 0).h }
    this.heading = rad(d.heading)
    this.speed = d.speed
  }

  trigger(ball: Ball) {
    if (ball.state !== 'roll' || Math.abs(ball.x - this.mouth.x) > 0.5 || Math.abs(ball.z - this.mouth.z) > 0.5) return false
    ball.onEvent('pipe', 0)
    const { mouth: a, exit: b } = this
    const time = 0.6 + Math.hypot(b.x - a.x, b.z - a.z) / 8
    let u = 0
    ball.follow({
      hidden: true,
      step: (ball, dt) => {
        u += dt / time
        if (u >= 1) return ball.release(b.x, b.y, b.z, Math.cos(this.heading) * this.speed, Math.sin(this.heading) * this.speed)
        // down the shaft, then along under the green
        const k = Math.min(1, u / 0.3)
        const s = Math.max(0, (u - 0.3) / 0.7)
        ball.x = a.x + (b.x - a.x) * s
        ball.z = a.z + (b.z - a.z) * s
        ball.y = a.y + (b.y - 0.4 - a.y) * k
      },
    })
    return true
  }

  build(scene: Scene, mats: Materials) {
    const m = new Mesher()
    const { mouth: a, exit: b } = this
    // a dark hole with an iron rim, and an outlet where the ball comes out
    m.quad('basalt', [[a.x - 0.35, a.y + 0.01, a.z - 0.35], [a.x + 0.35, a.y + 0.01, a.z - 0.35], [a.x + 0.35, a.y + 0.01, a.z + 0.35], [a.x - 0.35, a.y + 0.01, a.z + 0.35]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], 0.3)
    for (const [x0, z0, x1, z1] of [[-0.5, -0.5, 0.5, -0.35], [-0.5, 0.35, 0.5, 0.5], [-0.5, -0.35, -0.35, 0.35], [0.35, -0.35, 0.5, 0.35]]) m.box('iron', a.x + x0, a.y, a.z + z0, a.x + x1, a.y + 0.12, a.z + z1)
    const bx = b.x - Math.cos(this.heading) * 0.35
    const bz = b.z - Math.sin(this.heading) * 0.35
    m.box('iron', bx - 0.3, b.y, bz - 0.3, bx + 0.3, b.y + 0.55, bz + 0.3)
    m.build(scene, mats, 'pipe')
  }
}

/** A plank kicker at the end of the ledge that launches the ball over the pond, and a padded wall behind the island. */
class Jump implements Obstacle {
  private x0: number
  private x1: number
  private lip: number
  private base: number
  private pad: Collider
  static readonly RISE = 0.3

  constructor(d: Extract<ObstacleDef, { kind: 'jump' }>, f: HoleField) {
    this.x0 = f.ox + d.x0
    this.x1 = f.ox + d.x1
    this.lip = f.oz - d.lip
    this.base = f.ground((this.x0 + this.x1) / 2, this.lip - 0.5, 0).h
    const island = f.ground((this.x0 + this.x1) / 2, f.oz - d.pad - 1, 0).h
    this.pad = box((this.x0 + this.x1) / 2 - 0.5, f.oz - d.pad - 0.1, (this.x1 - this.x0) / 2 + 0.5, 0.1, 0, island, island + 2.5, 0.1)
  }

  colliders(_t: number, out: Collider[]) {
    out.push(this.pad)
  }

  trigger(ball: Ball) {
    if (ball.state !== 'roll' || ball.vz < 0.2 || ball.x < this.x0 || ball.x > this.x1 || ball.z < this.lip - 1 || ball.z > this.lip - 0.85) return false
    const u = ball.vz
    const climb = u * u - 14 * Jump.RISE
    if (climb < 0.5) {
      // not enough to get up the kicker: it rolls back down
      ball.vz = -u * 0.6
      return false
    }
    const top = Math.sqrt(climb)
    const vx = ball.vx * 0.9
    const z0 = ball.z
    let s = 0
    ball.follow({
      step: (b, dt) => {
        s += (dt * (u + top)) / 2 / (this.lip - z0)
        if (s >= 1) return b.release(b.x, this.base + Jump.RISE, this.lip + 0.01, vx, top, top * 0.6)
        b.x += vx * dt
        b.z = z0 + (this.lip - z0) * s
        b.y = this.base + Jump.RISE * s * s
      },
    })
    return true
  }

  build(scene: Scene, mats: Materials) {
    const m = new Mesher()
    for (let i = 0; i < 3; i++) m.box('planks', this.x0, this.base, this.lip - 1 + i * 0.33, this.x1, this.base + 0.1 * (i + 1), this.lip)
    const p = this.pad
    for (let x = p.x - p.hx, i = 0; x < p.x + p.hx - 0.01; x += 0.5, i++) m.box(i % 2 ? 'white' : 'red', x, p.y0, p.z - p.hz, x + 0.5, p.y1, p.z + p.hz)
    m.build(scene, mats, 'jump')
  }
}

/** Smoke drifting up out of the volcano's crater. Scenery only: the cone and crater are rock and lane tiles in the map. */
class Volcano implements Obstacle {
  private x: number
  private z: number
  private y: number
  private puffs: Mesh[] = []
  static readonly RISE = 6

  constructor(at: Pt, f: HoleField) {
    // behind the cup, so the smoke never hides it from the tee
    const w = f.world([at[0], at[1] - 2])
    this.x = w.x
    this.z = w.z
    this.y = f.ground(w.x, w.z, 0).h + 1.2
  }

  build(scene: Scene, mats: Materials) {
    for (let i = 0; i < 5; i++) this.puffs.push(block(scene, mats, 'smoke', 0.8, 0.8, 0.8))
  }

  update(t: number) {
    this.puffs.forEach((m, i) => {
      const k = (t / 5 + i / this.puffs.length) % 1
      m.position.set(this.x + Math.sin(i * 2.4) * 0.5 + k * 0.8, this.y + k * Volcano.RISE, this.z + Math.cos(i * 1.7) * 0.4)
      m.scaling.setAll(0.6 + k * 1.4)
      m.visibility = 1 - k
    })
  }
}

/** The giant crazy cube: turns a quarter every 3 s. Three of its faces have an opening; the middle one leads straight to the cup. */
/** Door colour for each chute, in order: blue, gold (the cup), purple. */
const CHUTE_COLOURS: MaterialName[] = ['blue', 'yellow', 'purple']

class CrazyCube implements Obstacle {
  private x: number
  private z: number
  private half: number
  private base: number
  private chutes: (Pt | 'cup')[]
  private node?: TransformNode
  private f: HoleField
  static readonly STEP = 3
  static readonly TURN = 0.8
  /** opening on each face, as an offset along it (face 0 faces west at rest; 1 has none): all central */
  static readonly OPEN: readonly (number | null)[] = [0, null, 0, 0]
  /** which chute each opening takes: left, middle, right */
  private static readonly CHUTE = [0, -1, 2, 1]

  constructor(d: Extract<ObstacleDef, { kind: 'cube' }>, f: HoleField) {
    this.f = f
    const w = f.world(d.at)
    this.x = w.x
    this.z = w.z
    this.half = d.size / 2
    this.base = f.ground(w.x, w.z, 0).h
    this.chutes = d.chutes
  }

  angle(t: number) {
    const k = Math.floor(t / CrazyCube.STEP)
    return (k + ease(Math.min(1, (t - k * CrazyCube.STEP) / CrazyCube.TURN))) * (Math.PI / 2)
  }

  private spin(t: number) {
    const u = (t % CrazyCube.STEP) / CrazyCube.TURN
    return u < 1 ? ((Math.PI / 2) * 6 * u * (1 - u)) / CrazyCube.TURN : 0
  }

  colliders(t: number, out: Collider[], ball: Ball) {
    const w = this.spin(t)
    out.push(box(this.x, this.z, this.half, this.half, this.angle(t), -Infinity, this.base + this.half * 2, 0.6, -w * (ball.z - this.z), w * (ball.x - this.x)))
  }

  trigger(ball: Ball, t: number) {
    if (ball.state !== 'roll' || t % CrazyCube.STEP < CrazyCube.TURN) return false
    const th = this.angle(t)
    for (let k = 0; k < 4; k++) {
      const off = CrazyCube.OPEN[k]
      if (off === null) continue
      const a = th + Math.PI + (k * Math.PI) / 2
      const [nx, nz] = [Math.cos(a), Math.sin(a)]
      const dx = ball.x - this.x
      const dz = ball.z - this.z
      const out = dx * nx + dz * nz - this.half
      const along = dx * nz - dz * nx
      if (out > R + 0.04 || out < -0.3 || Math.abs(along - off) > 0.4 - R * 0.5 || ball.vx * nx + ball.vz * nz >= 0) continue
      this.swallow(ball, this.chutes[CrazyCube.CHUTE[k]])
      return true
    }
    return false
  }

  private swallow(ball: Ball, to: Pt | 'cup') {
    ball.onEvent('pipe', 0)
    const f = this.f
    const end = to === 'cup' ? { x: f.cup.x, z: f.cup.z } : f.world(to)
    const y = f.ground(end.x, end.z, 0).h
    const [sx, sz] = [ball.x, ball.z]
    let u = 0
    ball.follow({
      hidden: true,
      step: (b, dt) => {
        u += dt / 1.2
        if (u < 1) {
          b.x = sx + (end.x - sx) * u
          b.z = sz + (end.z - sz) * u
          return
        }
        if (to === 'cup') return b.sink(f)
        const toward = Math.atan2(f.cup.z - end.z, f.cup.x - end.x)
        b.release(end.x, y, end.z, Math.cos(toward) * 0.6, Math.sin(toward) * 0.6)
      },
    })
  }

  build(scene: Scene, mats: Materials) {
    // A shell of ½ m blocks. Each face is coloured by where its doorway leads (gold: the cup; blue and purple: the
    // side rooms, each marked by a hatch of the same colour); one face, plain iron, has no door.
    const m = new Mesher()
    const n = Math.round(this.half * 4)
    const colour = (k: number): MaterialName => CHUTE_COLOURS[CrazyCube.CHUTE[k]] ?? 'iron'
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        for (let k = 0; k < n; k++) {
          if (i > 0 && i < n - 1 && k > 0 && k < n - 1 && j > 0 && j < n - 1) continue
          const lx = -this.half + i * 0.5 + 0.25
          const lz = -this.half + k * 0.5 + 0.25
          // face: 0 west (−x), 1 south (−z), 2 east, 3 north
          const face = i === 0 ? 0 : k === 0 ? 1 : i === n - 1 ? 2 : k === n - 1 ? 3 : -1
          const along = [lz, -lx, -lz, lx][face] ?? 0
          const off = CrazyCube.OPEN[face] ?? null
          if (off !== null && Math.abs(along - off) < 0.5 && j <= 1) continue
          const edge = [i === 0 || i === n - 1, j === 0 || j === n - 1, k === 0 || k === n - 1].filter(Boolean).length > 1
          m.box(edge || face < 0 ? 'white' : colour(face), lx - 0.25, j * 0.5, lz - 0.25, lx + 0.25, j * 0.5 + 0.5, lz + 0.25)
        }
    // a point on face k: `along` it and `out` from it (negative is inside)
    const h = this.half
    const at = (k: number, along: number, out: number) => [[-h - out, along], [-along, -h - out], [h + out, -along], [along, h + out]][k]
    const slab = (mat: MaterialName, k: number, a0: number, a1: number, o0: number, o1: number, y0: number, y1: number) => {
      const [ax, az] = at(k, a0, o0)
      const [bx, bz] = at(k, a1, o1)
      m.box(mat, Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz))
    }
    // a dark tunnel behind each doorway, and a flag over the one that drops into the cup
    CrazyCube.OPEN.forEach((off, k) => off !== null && slab('black', k, off - 0.5, off + 0.5, -0.56, -0.5, 0, 1))
    const cupFace = CrazyCube.CHUTE.indexOf(1)
    const off = CrazyCube.OPEN[cupFace] ?? 0
    slab('white', cupFace, off - 0.05, off + 0.05, 0.01, 0.11, 1.05, 2.4)
    slab('flag', cupFace, off + 0.05, off + 0.6, 0.03, 0.09, 1.95, 2.4)
    this.node = new TransformNode('cube', scene)
    this.node.position.set(this.x, this.base, this.z)
    for (const mesh of m.build(scene, mats, 'crazy', this.node)) mesh.unfreezeWorldMatrix()

    // the hatches the side doors lead to, and a gold ring round the cup
    const f = this.f
    this.chutes.forEach((to, c) => {
      const p = to === 'cup' ? { x: f.cup.x, z: f.cup.z } : f.world(to)
      const y = f.ground(p.x, p.z, 0).h
      const [o, w] = to === 'cup' ? [0.42, 0.12] : [0.4, 0.1]
      const mat = CHUTE_COLOURS[c]
      m.box(mat, p.x - o, y, p.z - o, p.x + o, y + 0.03, p.z - o + w)
      m.box(mat, p.x - o, y, p.z + o - w, p.x + o, y + 0.03, p.z + o)
      m.box(mat, p.x - o, y, p.z - o + w, p.x - o + w, y + 0.03, p.z + o - w)
      m.box(mat, p.x + o - w, y, p.z - o + w, p.x + o, y + 0.03, p.z + o - w)
      if (to !== 'cup') m.box('black', p.x - o + w, y, p.z - o + w, p.x + o - w, y + 0.01, p.z + o - w)
    })
    m.build(scene, mats, 'hatches')
  }

  update(t: number) {
    if (this.node) this.node.rotation.y = -this.angle(t)
  }
}
