import { SURFACE, type Ground, type HoleField } from '../course/Course'

/** Ball radius and cup radius, in metres. */
export const R = 0.125
export const CUP_R = 0.25
export const GRAVITY = 9.81
/** Gravity along a slope for a rolling ball (5/7 g). */
const ROLL = 7
/** Rolling resistance (m/s²) and extra slowing per m/s: a putt eases off gently instead of sliding. */
const FRICTION = 0.35
const DRAG = 0.2
/** Full-power shot speed, and a cap for bumper kicks (a fixed 120 Hz step moves under one ball radius). */
export const VMAX = 10
const VCAP = 12
export const STEP = 1 / 120
const BOUNCE = 0.7
/** Steps up to this height are climbed; anything taller is a wall. */
const STEP_UP = 0.1
/** Slower than this over the cup drops in; faster lips out. */
export const CUP_SPEED = 1.6

export type BallState = 'roll' | 'air' | 'script' | 'cup' | 'water' | 'out'
export type BallEvent = 'knock' | 'bump' | 'cup' | 'water' | 'out' | 'lip' | 'pipe'

/** A scripted path (loop, pipe, ramp, chute) that moves the ball itself until it hands back. */
export interface Script {
  hidden?: boolean
  step(ball: Ball, dt: number, t: number): void
}

/** Arcade ball physics on the tile heightfield: roll, bounce, slopes, jumps and the cup. Deterministic for a given hole and clock. */
export class Ball {
  x = 0
  y = 0
  z = 0
  vx = 0
  vy = 0
  vz = 0
  /** position before the last step, for crossing tests */
  px = 0
  pz = 0
  state: BallState = 'roll'
  script: Script | null = null
  /** seconds without moving */
  still = 0
  /** rolling resistance multiplier for the course surface: below 1 (carpet) rolls further */
  grip = 1
  private lipped = false
  onEvent: (e: BallEvent, v: number) => void = () => {}

  place(x: number, y: number, z: number) {
    Object.assign(this, { x, y, z, px: x, pz: z, vx: 0, vy: 0, vz: 0, state: 'roll', script: null, still: 1, lipped: false })
  }

  get speed() {
    return Math.hypot(this.vx, this.vz)
  }

  get atRest() {
    return this.state === 'roll' && this.still >= 0.3
  }

  get hidden() {
    return this.state === 'cup' || (this.state === 'script' && !!this.script?.hidden)
  }

  /** Strike the ball: angle in radians (0 = east, π/2 = north), power 0–1. */
  shoot(angle: number, power: number) {
    const v = Math.max(0, Math.min(1, power)) * VMAX
    this.vx = Math.cos(angle) * v
    this.vz = Math.sin(angle) * v
    this.state = 'roll'
    this.still = 0
  }

  /** Hand the ball to a scripted path. */
  follow(script: Script) {
    this.script = script
    this.state = 'script'
    this.vy = 0
  }

  /** Back to rolling (or flying) from a script at a given spot and velocity. */
  release(x: number, y: number, z: number, vx: number, vz: number, vy = 0) {
    Object.assign(this, { x, y, z, px: x, pz: z, vx, vy, vz, script: null, still: 0, state: vy ? 'air' : 'roll' })
  }

  sink(hole: HoleField) {
    Object.assign(this, { x: hole.cup.x, y: hole.cup.y - 0.3, z: hole.cup.z, vx: 0, vy: 0, vz: 0, script: null, state: 'cup' })
    this.onEvent('cup', 0)
  }

  step(hole: HoleField, t: number, dt = STEP) {
    if (this.state === 'script') return this.script!.step(this, dt, t)
    if (this.state !== 'roll' && this.state !== 'air') return
    this.px = this.x
    this.pz = this.z
    for (const o of hole.obstacles) if (o.trigger?.(this, t)) return

    if (this.state === 'roll') {
      const g = hole.ground(this.x, this.z, t)
      const k = (ROLL / (1 + g.gx * g.gx + g.gz * g.gz)) * dt
      this.vx -= g.gx * k
      this.vz -= g.gz * k
      const sp = this.speed
      const slow = (FRICTION * this.grip + DRAG * sp) * dt
      const f = sp <= slow ? 0 : (sp - slow) / sp
      this.vx *= f
      this.vz *= f
    } else this.vy -= GRAVITY * dt

    let [nx, nz] = this.collide(hole, t, this.x + this.vx * dt, this.z + this.vz * dt)
    const sp = this.speed
    if (sp > VCAP) {
      this.vx *= VCAP / sp
      this.vz *= VCAP / sp
      ;[nx, nz] = [this.x + this.vx * dt, this.z + this.vz * dt]
    }
    const g = hole.ground(nx, nz, t)
    if (this.state === 'roll') {
      const vy = (g.h - this.y) / dt
      // The ground falls away faster than gravity could follow (a crest or a ledge): take off.
      if ((vy - this.vy) / dt < -GRAVITY) {
        this.state = 'air'
        this.vy -= GRAVITY * dt
        this.y += this.vy * dt
      } else {
        this.y = g.h
        this.vy = vy
      }
    } else {
      this.y += this.vy * dt
      if (this.y <= g.h) this.land(g)
    }
    this.x = nx
    this.z = nz
    this.hazards(hole)
    this.still = this.state === 'roll' && this.vx === 0 && this.vz === 0 ? this.still + dt : 0
  }

  private land(g: Ground) {
    this.y = g.h
    const len = Math.hypot(g.gx, 1, g.gz)
    const [nx, ny, nz] = [-g.gx / len, 1 / len, -g.gz / len]
    const vn = this.vx * nx + this.vy * ny + this.vz * nz
    if (vn < -1.5) {
      // bounce, losing most of it into the turf
      this.vx = (this.vx - 1.35 * vn * nx) * 0.8
      this.vy -= 1.35 * vn * ny
      this.vz = (this.vz - 1.35 * vn * nz) * 0.8
      this.onEvent('knock', -vn * 0.5)
      return
    }
    this.vx = (this.vx - vn * nx) * 0.85
    this.vz = (this.vz - vn * nz) * 0.85
    this.vy = g.gx * this.vx + g.gz * this.vz
    this.state = 'roll'
  }

  /** Water, out of bounds and the cup. */
  private hazards(hole: HoleField) {
    const tile = hole.tileAt(this.x, this.z)
    if (!tile || tile.kind === 'wall' || tile.kind === 'rough' || tile.kind === 'rock') {
      if (this.state === 'roll') {
        this.state = 'out'
        this.onEvent('out', 0)
      }
      return
    }
    if ((tile.kind === 'water' || tile.kind === 'lava') && this.y < tile.h0 + SURFACE - 0.05) {
      this.state = tile.kind === 'water' ? 'water' : 'out'
      this.onEvent(this.state, 0)
      return
    }
    const d = Math.hypot(this.x - hole.cup.x, this.z - hole.cup.z)
    if (d > CUP_R + R) this.lipped = false
    if (this.state !== 'roll' || d > CUP_R || Math.abs(this.y - hole.cup.y) > 0.1) return
    const sp = this.speed
    const over = d < CUP_R - R * 0.4
    if ((over && sp < CUP_SPEED) || sp < 0.5) return this.sink(hole)
    if (!over || this.lipped) return
    // Too fast: hop over the rim, turned a little away from the middle.
    this.lipped = true
    const side = Math.sign(this.vx * (hole.cup.z - this.z) - this.vz * (hole.cup.x - this.x)) || 1
    const a = side * 0.25
    const [c, s] = [Math.cos(a) * 0.8, Math.sin(a) * 0.8]
    ;[this.vx, this.vz] = [this.vx * c - this.vz * s, this.vx * s + this.vz * c]
    this.vy = 0.5 + sp * 0.08
    this.state = 'air'
    this.onEvent('lip', sp)
  }

  /** Pushes the ball out of taller tiles and obstacles and bounces it off them. Returns the corrected position. */
  private collide(hole: HoleField, t: number, nx: number, nz: number): [number, number] {
    const c0 = Math.floor(nx - R - hole.ox)
    const c1 = Math.floor(nx + R - hole.ox)
    const r0 = Math.floor(hole.oz - nz - R)
    const r1 = Math.floor(hole.oz - nz + R)
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        if (!hole.tile(c, r)) continue
        const xa = hole.ox + c
        const za = hole.oz - r - 1
        const cx = Math.min(Math.max(nx, xa), xa + 1)
        const cz = Math.min(Math.max(nz, za), za + 1)
        const d = Math.hypot(nx - cx, nz - cz)
        if (d >= R) continue
        // The tile's top where the ball touches it (moving ground such as the drawbridge counts too).
        const top = hole.ground(Math.min(Math.max(cx, xa + 1e-4), xa + 1 - 1e-4), Math.min(Math.max(cz, za + 1e-4), za + 1 - 1e-4), t).h
        if (top <= this.y + STEP_UP) continue
        if (d > 1e-6) [nx, nz] = this.bounce(nx, nz, (nx - cx) / d, (nz - cz) / d, R - d, BOUNCE)
        else {
          // centre inside the tile: leave through the nearest edge
          const [[gap, ex, ez]] = ([[nx - xa, -1, 0], [xa + 1 - nx, 1, 0], [nz - za, 0, -1], [za + 1 - nz, 0, 1]] as const).toSorted((a, b) => a[0] - b[0])
          ;[nx, nz] = this.bounce(nx, nz, ex, ez, R + gap, BOUNCE)
        }
      }
    for (const k of hole.colliders(t, this)) {
      if (this.y + 2 * R < k.y0 || this.y > k.y1) continue
      const before = this.speed
      if (k.r) {
        const d = Math.hypot(nx - k.x, nz - k.z)
        if (d >= k.r + R) continue
        ;[nx, nz] = this.bounce(nx, nz, (nx - k.x) / (d || 1), (nz - k.z) / (d || 1), k.r + R - d, k.e, k.vx, k.vz, k.kick)
      } else {
        // in the box's own frame
        const dx = nx - k.x
        const dz = nz - k.z
        const lx = k.c * dx + k.s * dz
        const lz = -k.s * dx + k.c * dz
        const ox = lx - Math.min(Math.max(lx, -k.hx), k.hx)
        const oz = lz - Math.min(Math.max(lz, -k.hz), k.hz)
        const d = Math.hypot(ox, oz)
        if (d >= R) continue
        // outside: away from the nearest point; inside: out through the nearest side
        const inX = k.hx - Math.abs(lx) < k.hz - Math.abs(lz)
        const [mx, mz, pen] = d > 1e-6 ? [ox / d, oz / d, R - d] : inX ? [Math.sign(lx) || 1, 0, R + k.hx - Math.abs(lx)] : [0, Math.sign(lz) || 1, R + k.hz - Math.abs(lz)]
        ;[nx, nz] = this.bounce(nx, nz, k.c * mx - k.s * mz, k.s * mx + k.c * mz, pen, k.e, k.vx, k.vz, k.kick)
      }
      k.hit?.(before, this)
    }
    return [nx, nz]
  }

  /** Moves the ball out along the normal (ex, ez) and reflects its velocity relative to a surface moving at (ux, uz); a kick sends it off at least that fast. */
  private bounce(nx: number, nz: number, ex: number, ez: number, pen: number, e: number, ux = 0, uz = 0, kick = 0): [number, number] {
    const vn = (this.vx - ux) * ex + (this.vz - uz) * ez
    if (vn < 0) {
      this.vx -= (1 + e) * vn * ex
      this.vz -= (1 + e) * vn * ez
      this.onEvent(kick ? 'bump' : 'knock', -vn)
    }
    const after = (this.vx - ux) * ex + (this.vz - uz) * ez
    if (kick && after < kick) {
      this.vx += (kick - after) * ex
      this.vz += (kick - after) * ez
    }
    this.still = 0
    return [nx + ex * pen, nz + ez * pen]
  }
}

/**
 * Plays recorded shots on a hole from its tee, as the game does: wait until the ball rests and the clock reaches each
 * shot's time, then strike. A lost ball costs a stroke and goes back to where it last rested. For tests and the recorder.
 */
export function replay(hole: HoleField, shots: [angle: number, power: number, time: number][], start = 0) {
  const ball = new Ball()
  let { x, y, z } = hole.tee
  ball.place(x, y, z)
  let t = start
  let strokes = 0
  let lost = false
  ball.onEvent = (e) => (lost ||= e === 'water' || e === 'out')
  for (const [angle, power, at] of shots) {
    for (let n = 0; (t < at || !ball.atRest) && n < 6000; n++) ball.step(hole, (t += STEP))
    strokes++
    ball.shoot((angle * Math.PI) / 180, power)
    for (let n = 0; n < 6000 && !ball.atRest && ball.state !== 'cup' && !lost; n++) ball.step(hole, (t += STEP))
    if (ball.state === 'cup') return { strokes, holed: true, ball, t }
    if (lost) {
      strokes++
      lost = false
      ball.place(x, y, z)
    } else if (hole.tileAt(ball.x, ball.z)?.kind === 'lane') ({ x, y, z } = ball)
  }
  return { strokes, holed: false, ball, t }
}
