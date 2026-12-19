import { Engine } from '@babylonjs/core/Engines/engine.js'
import type { Texture } from '@babylonjs/core/Materials/Textures/texture.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js'
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { Scene } from '@babylonjs/core/scene.js'
import { buildCourse, HoleField, makeFields } from '../course/Course'
import { scenery } from '../course/Scenery'
import type { HoleDef } from '../course/Holes'
import { theme, type Theme } from '../course/Themes'
import { makeMaterials, type Materials } from '../course/Textures'
import { Ball, R, STEP, type BallEvent } from './Ball'
import { GolfCamera, type Pose } from './GolfCamera'
import { label, MAX_STROKES, Score } from './Score'
import { Shot } from './Shot'
import type { Sound } from './Sound'

export type Phase = 'menu' | 'flight' | 'play' | 'holed' | 'final'
export type Mode = 'round' | 'practice'

/** Everything the HUD shows. */
export interface Hud {
  phase: Phase
  mode: Mode
  /** 0–8 */
  hole: number
  name: string
  tip: string
  par: number
  strokes: number
  /** strokes per hole this round (null until played) */
  card: (number | null)[]
  pars: number[]
  total: number
  toPar: number
  paused: boolean
  muted: boolean
  overview: boolean
}

export type GameEvent =
  | { type: 'intro'; hole: number; name: string; par: number; tip?: string }
  | { type: 'holed'; hole: number; strokes: number; label: string; record: boolean }
  | { type: 'final'; total: number; toPar: number; best: boolean; card: (number | null)[] }
  | { type: 'penalty'; text: string }

const COURSE_VIEW = 78

/** Does the segment p–q pass through a world bounding box? (slab test) */
function crosses(p: Vector3, q: Vector3, box: { minimumWorld: Vector3; maximumWorld: Vector3 }) {
  let t0 = 0
  let t1 = 1
  for (const a of ['x', 'y', 'z'] as const) {
    const d = q[a] - p[a]
    const lo = box.minimumWorld[a]
    const hi = box.maximumWorld[a]
    if (Math.abs(d) < 1e-9) {
      if (p[a] < lo || p[a] > hi) return false
      continue
    }
    const u = (lo - p[a]) / d
    const v = (hi - p[a]) / d
    t0 = Math.max(t0, Math.min(u, v))
    t1 = Math.min(t1, Math.max(u, v))
    if (t0 > t1) return false
  }
  return true
}
/** Pause after holing out before moving on, and before a lost ball is put back. */
const AFTER_CUP = 1.6
const AFTER_LOSS = 1.1

export class Game {
  readonly engine: Engine
  readonly scene: Scene
  readonly fields: HoleField[]
  /** test-playing a designer draft: it takes the centre plot and no records are kept */
  readonly design: boolean
  readonly theme: Theme
  readonly ball = new Ball()
  readonly cam: GolfCamera
  readonly shot: Shot
  score: Score
  phase: Phase = 'menu'
  mode: Mode = 'round'
  hole = 0
  strokes = 0
  paused = false
  muted = false
  overview = false
  /** the course clock: every obstacle is a function of it */
  t = 0
  sound?: Sound
  onHud: (h: Hud) => void = () => {}
  onEvent: (e: GameEvent) => void = () => {}
  private mats: Materials
  private ballMesh: Mesh
  private shadow: Mesh
  private acc = 0
  private wait = 0
  private lastRest = { x: 0, y: 0, z: 0 }
  private resting = true
  private viewBeforeOverview?: Pose
  /** trees and obstacles, each a group of meshes that fades together when it hides the ball */
  private fades: AbstractMesh[][] = []

  constructor(canvas: HTMLCanvasElement, { engine, design, course = theme() }: { engine?: Engine; design?: HoleDef; course?: Theme } = {}) {
    this.theme = course
    this.score = new Score(course.store)
    this.ball.grip = course.grip
    this.engine = engine ?? new Engine(canvas, true, { stencil: false, preserveDrawingBuffer: false }, true)
    const scene = (this.scene = new Scene(this.engine))
    this.mats = makeMaterials(scene, course)
    this.fields = makeFields()
    this.design = !!design
    if (design) this.fields[8] = new HoleField(8, design)
    buildCourse(scene, this.mats, this.fields, course)
    scenery(scene, this.mats, course)
    scene.skipPointerMovePicking = true

    this.ballMesh = CreateSphere('ball', { diameter: R * 2, segments: 8 }, scene)
    const white = new StandardMaterial('ball', scene)
    white.diffuseColor = new Color3(1, 1, 1)
    white.emissiveColor = new Color3(0.25, 0.25, 0.25)
    this.ballMesh.material = white
    this.shadow = CreateDisc('shadow', { radius: R * 1.1, tessellation: 12 }, scene)
    this.shadow.rotation.x = Math.PI / 2
    const dark = new StandardMaterial('shadow', scene)
    dark.diffuseColor = Color3.Black()
    dark.alpha = 0.3
    dark.disableLighting = true
    this.shadow.material = dark

    this.cam = new GolfCamera(scene, canvas)
    // The camera stays above the terrain and above the tall obstacles (their meshes' footprints).
    const tall = scene.meshes
      .filter((m) => !/^(course|props|clouds|ball|shadow|cup|shaft|head|tree|smoke|hatches)/.test(m.name))
      .map((m) => (m.computeWorldMatrix(true), m.getBoundingInfo().boundingBox))
      .filter((b) => b.maximumWorld.x - b.minimumWorld.x < 30 && b.maximumWorld.z - b.minimumWorld.z < 30)
      .map((b) => [b.minimumWorld.x, b.minimumWorld.z, b.maximumWorld.x, b.maximumWorld.z, b.maximumWorld.y])
    this.cam.ground = (x, z) => {
      let h = this.fields.find((f) => f.tileAt(x, z))?.ground(x, z, this.t).h ?? 0
      for (const [x0, z0, x1, z1, top] of tall) if (x > x0 && x < x1 && z > z0 && z < z1 && top > h) h = top
      return h
    }
    const groups = new Map<string, AbstractMesh[]>()
    for (const m of scene.meshes) if (m.metadata?.fade) groups.set(m.metadata.fade, [...(groups.get(m.metadata.fade) ?? []), m])
    this.fades = [...groups.values()]
    this.cam.orbit(Vector3.Zero(), COURSE_VIEW)
    this.shot = new Shot(scene, this.cam.camera, canvas, () => this.ballMesh.position.subtract(new Vector3(0, R, 0)))
    this.shot.onShoot = (a, p) => this.shoot(a, p)
    this.shot.onOrbit = () => {
      if (this.phase === 'flight') this.cam.skip()
      else this.cam.moved = true
    }
    this.ball.onEvent = (e, v) => this.ballEvent(e, v)
    this.place()
  }

  get field() {
    return this.fields[this.hole]
  }

  hud(): Hud {
    const f = this.field
    return {
      phase: this.phase,
      mode: this.mode,
      hole: this.hole,
      name: f.def.name,
      tip: f.def.tip ?? '',
      par: f.def.par,
      strokes: this.strokes,
      card: [...this.score.holes],
      pars: this.fields.map((f) => f.def.par),
      total: this.score.total,
      toPar: this.score.toPar,
      paused: this.paused,
      muted: this.muted,
      overview: this.overview,
    }
  }

  private changed() {
    this.onHud(this.hud())
  }

  /** Start a full round of nine holes, flying down from the course view to the first tee. */
  playRound() {
    this.mode = 'round'
    this.score = new Score(this.theme.store)
    this.startHole(0)
  }

  /** Play one hole on its own. */
  practise(hole: number) {
    this.mode = 'practice'
    this.score = new Score(this.theme.store)
    this.startHole(hole)
  }

  /** Back to the landing page: the camera circles the course. */
  menu() {
    this.phase = 'menu'
    this.paused = false
    this.overview = false
    this.shot.cancel()
    this.shot.enabled = false
    this.cam.fly([{ to: { target: Vector3.Zero(), alpha: this.cam.camera.alpha - 0.6, beta: 0.95, radius: COURSE_VIEW }, time: 1.6 }], () => this.cam.orbit(Vector3.Zero(), COURSE_VIEW))
    this.changed()
  }

  private startHole(i: number) {
    const from = this.phase
    this.hole = i
    this.strokes = 0
    this.overview = false
    this.paused = false
    this.place()
    const f = this.field
    const tee = this.teePose()
    const high: Pose = { target: new Vector3(f.centre.x, 0, f.centre.z), alpha: tee.alpha, beta: 0.75, radius: 26 }
    const intro = () => this.onEvent({ type: 'intro', hole: i, name: f.def.name, par: f.def.par, tip: f.def.tip })
    this.phase = 'flight'
    this.shot.cancel()
    this.shot.enabled = false
    this.sound?.whoosh(from === 'menu' ? 2.5 : 1.5)
    this.cam.fly(
      [
        { to: high, time: from === 'menu' ? 2 : 1.3 },
        { to: high, time: 0.9, start: intro },
        { to: tee, time: 1.2 },
      ],
      () => this.ready(),
    )
    this.changed()
  }

  private teePose() {
    const f = this.field
    const tee = new Vector3(f.tee.x, f.tee.y + R, f.tee.z)
    // the usual view, or nearer and higher ones when a wall or a neighbour's obstacle is in the way
    const poses = [[10, 0.88], [7.5, 0.7], [10, 0.55], [6.25, 0.45], [5, 0.3]].map(([r, b]) => GolfCamera.behind(tee, (f.def.aim * Math.PI) / 180, r, b))
    return poses.find((p) => this.cam.clear(p)) ?? poses[poses.length - 1]
  }

  private place() {
    const { tee } = this.field
    this.ball.place(tee.x, tee.y, tee.z)
    this.lastRest = { ...tee }
    this.resting = true
  }

  private ready() {
    this.phase = 'play'
    this.shot.enabled = true
    this.changed()
  }

  private shoot(angle: number, power: number) {
    if (this.phase !== 'play' || !this.ball.atRest) return
    this.strokes++
    this.resting = false
    this.shot.enabled = false
    this.cam.shot()
    this.ball.shoot(angle, power)
    this.sound?.putt(power)
    this.changed()
  }

  private ballEvent(e: BallEvent, v: number) {
    const s = this.sound
    if (e === 'knock') s?.knock(v)
    else if (e === 'bump') s?.bumper()
    else if (e === 'pipe') s?.whoosh(0.8)
    else if (e === 'cup') this.holed()
    else if (e === 'water' || e === 'out') {
      if (e === 'water') s?.splash()
      this.wait = AFTER_LOSS
      this.onEvent({ type: 'penalty', text: e === 'water' ? 'Splash! +1 stroke' : 'Out of bounds! +1 stroke' })
    }
  }

  private holed() {
    if (this.phase !== 'play') return
    const f = this.field
    this.sound?.cup()
    this.sound?.cheer(this.strokes === 1 || this.strokes < f.def.par)
    this.finish(this.strokes)
  }

  private finish(strokes: number) {
    const f = this.field
    this.phase = 'holed'
    this.shot.enabled = false
    const record = !this.design && this.score.finish(this.hole, strokes)
    this.onEvent({ type: 'holed', hole: this.hole, strokes, label: label(strokes, f.def.par), record })
    this.wait = AFTER_CUP
    this.changed()
  }

  /** After the pause at the cup: the next hole, the final card, or (practice) wait for the player. */
  private afterHole() {
    if (this.mode === 'practice') return
    if (this.hole < this.fields.length - 1) return this.startHole(this.hole + 1)
    this.phase = 'final'
    const best = this.score.finishRound()
    this.onEvent({ type: 'final', total: this.score.total, toPar: this.score.toPar, best, card: [...this.score.holes] })
    this.cam.fly([{ to: { target: Vector3.Zero(), alpha: this.cam.camera.alpha, beta: 0.95, radius: COURSE_VIEW }, time: 2.5 }], () => this.cam.orbit(Vector3.Zero(), COURSE_VIEW))
    this.changed()
  }

  pause(on = !this.paused) {
    if (this.phase === 'menu' || this.phase === 'final') on = false
    this.paused = on
    if (on) this.shot.cancel()
    this.sound?.setPaused(on)
    this.changed()
  }

  setMuted(muted = !this.muted) {
    this.muted = muted
    this.sound?.setMuted(muted)
    this.changed()
  }

  /** Top-down view of the whole hole, and back. */
  toggleOverview() {
    if (this.phase !== 'play' && this.phase !== 'holed') return
    this.overview = !this.overview
    const f = this.field
    if (this.overview) {
      this.viewBeforeOverview = this.cam.pose
      this.cam.fly([{ to: { target: new Vector3(f.centre.x, 0, f.centre.z), alpha: -Math.PI / 2, beta: 0.12, radius: 24 }, time: 0.7 }])
    } else this.cam.fly([{ to: this.viewBeforeOverview ?? this.teePose(), time: 0.7 }])
    this.changed()
  }

  skip() {
    this.cam.skip()
  }

  /** Called every frame with the real time since the last one. */
  update(dt: number) {
    dt = Math.min(dt, 0.1)
    if (!this.paused) {
      this.acc += dt
      const t0 = this.t
      while (this.acc >= STEP) {
        this.acc -= STEP
        this.t += STEP
        if (this.phase === 'play' || this.phase === 'holed') this.ball.step(this.field, this.t)
      }
      for (const f of this.fields) for (const o of f.obstacles) o.update?.(this.t)
      if (this.phase !== 'menu') for (const o of this.field.obstacles) if (o.cue?.(t0, this.t) === 'creak') this.sound?.creak()
      this.afterStep(dt)
    }
    this.shot.update(dt)
    const b = this.ball
    this.ballMesh.position.set(b.x, b.y + R, b.z)
    this.ballMesh.setEnabled(!b.hidden && b.state !== 'water' && this.phase !== 'menu')
    const g = this.field.ground(b.x, b.z, this.t)
    this.shadow.position.set(b.x, g.h + 0.012, b.z)
    this.shadow.setEnabled(this.ballMesh.isEnabled() && b.y - g.h < 3)
    this.cam.update(dt, this.phase === 'play' && !this.overview ? this.ballMesh.position : undefined)
    this.seeThrough(dt)
    ;(this.mats.water.diffuseTexture as Texture).uOffset = (this.t * 0.04) % 1
    ;(this.mats.lava.diffuseTexture as Texture).vOffset = (this.t * 0.02) % 1
  }

  /** While the camera follows the ball, fade any tree or obstacle standing between them. */
  private seeThrough(dt: number) {
    const following = (this.phase === 'play' || this.phase === 'holed') && !this.overview && this.cam.mode === 'follow'
    const eye = this.cam.camera.position
    const to = this.ballMesh.position.subtract(eye)
    const len = to.length()
    // stop short of the ball, so things it merely rolls past or under stay solid
    const end = eye.add(to.scaleInPlace(Math.max(0, len - 0.35) / (len || 1)))
    const k = Math.min(1, dt * 8)
    for (const group of this.fades) {
      const hidden = following && group.some((m) => m.isEnabled() && crosses(eye, end, m.getBoundingInfo().boundingBox))
      const target = hidden ? 0.25 : 1
      for (const m of group) m.visibility = Math.abs(target - m.visibility) < 0.02 ? target : m.visibility + (target - m.visibility) * k
    }
  }

  private afterStep(dt: number) {
    if (this.wait > 0) {
      this.wait -= dt
      if (this.wait > 0) return
      if (this.phase === 'holed') return this.afterHole()
      if (this.ball.state === 'water' || this.ball.state === 'out') {
        // lost ball: a penalty stroke, back to where it last stopped
        this.strokes++
        this.ball.place(this.lastRest.x, this.lastRest.y, this.lastRest.z)
        this.changed()
      }
    }
    if (this.phase !== 'play' || this.resting || !this.ball.atRest) return
    // The ball has stopped.
    this.resting = true
    const b = this.ball
    if (this.field.tileAt(b.x, b.z)?.kind === 'lane') this.lastRest = { x: b.x, y: b.y, z: b.z }
    if (this.strokes >= MAX_STROKES) return this.finish(MAX_STROKES + 1)
    this.shot.enabled = true
    const cup = this.field.cup
    this.cam.face(Math.atan2(cup.z - b.z, cup.x - b.x))
    this.changed()
  }

  /** Start audio: must be called from a tap or key press. */
  async startSound() {
    if (this.sound) return
    const { Sound } = await import('./Sound')
    this.sound = new Sound()
    this.sound.setMuted(this.muted)
  }
}
