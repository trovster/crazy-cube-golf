import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import type { Scene } from '@babylonjs/core/scene.js'
import type { Ball } from '../game/Ball'
import { HOLES, PLOT, PLOTS, type HoleDef, type Pt } from './Holes'
import { makeObstacle, type Collider, type Obstacle } from './Obstacles'
import { rng, type MaterialName, type Materials } from './Textures'
import { theme, type Theme } from './Themes'

/** One height level in the maps, in metres. */
export const LEVEL = 0.25
/** Walls stand this far above the highest lane beside them. */
export const WALL = 0.5
/** Water and lava lie this far below the ground around them; the surface is drawn 0.15 m up. */
const BASIN = 0.3
/** Seaside: the beach runs this far out from the centre, then the sea. */
const BEACH = 38
export const SURFACE = 0.15

export type Kind = 'lane' | 'wall' | 'water' | 'lava' | 'rough' | 'rock'
/** A 1 m column. Slopes run h0 → h1 along x (axis 1, west → east) or along the rows (axis 2, north → south). */
export interface Tile { kind: Kind; h0: number; h1: number; axis: 0 | 1 | 2; tee?: boolean; cup?: boolean }
export interface Ground { h: number; gx: number; gz: number }
export interface V3 { x: number; y: number; z: number }

const isFlatLane = (c: string | undefined) => c !== undefined && (c === '.' || (c >= '0' && c <= '9'))

/** Turns a text map into tiles with heights. */
export function parseMap(map: string[]): Tile[] {
  const rows = map.length
  const at = (c: number, r: number) => (c < 0 || r < 0 || c >= PLOT || r >= rows ? undefined : map[r][c])
  const tiles: Tile[] = []
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < PLOT; c++) {
      const ch = at(c, r)!
      const rock = ch >= 'a' && ch <= 'i'
      const kind: Kind = ch === '#' ? 'wall' : ch === '~' ? 'water' : ch === 'L' ? 'lava' : ch === ',' ? 'rough' : rock ? 'rock' : 'lane'
      const level = ch >= '1' && ch <= '9' ? Number(ch) * LEVEL : rock ? (ch.charCodeAt(0) - 96) * LEVEL : 0
      const axis = ch === '<' || ch === '>' ? 1 : ch === '^' || ch === 'v' ? 2 : 0
      tiles.push({ kind, h0: level, h1: level, axis, tee: ch === 'T' || undefined, cup: ch === 'o' || undefined })
    }
  const tile = (c: number, r: number) => (c < 0 || r < 0 || c >= PLOT || r >= rows ? undefined : tiles[r * PLOT + c])
  // Tee and cup sit at the level of the flat lane beside them.
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < PLOT; c++) {
      const t = tile(c, r)!
      if (!t.tee && !t.cup) continue
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dc, dr]) => isFlatLane(at(c + dc, r + dr))).map(([dc, dr]) => tile(c + dc, r + dr)!.h0)
      t.h0 = t.h1 = beside.length ? Math.max(...beside) : 0
    }
  // Slopes run between the flat lane tiles at either end of their run.
  const flat = (t: Tile | undefined) => t && t.kind === 'lane' && t.axis === 0
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < PLOT; c++) {
      const t = tile(c, r)!
      if (!t.axis) continue
      const [dc, dr] = t.axis === 1 ? [1, 0] : [0, 1]
      let a = 1
      while (tile(c - dc * a, r - dr * a)?.axis === t.axis) a++
      let b = 1
      while (tile(c + dc * b, r + dr * b)?.axis === t.axis) b++
      const start = tile(c - dc * a, r - dr * a)
      const end = tile(c + dc * b, r + dr * b)
      const hs = flat(start) ? start!.h0 : flat(end) ? end!.h0 : 0
      const he = flat(end) ? end!.h0 : hs
      const n = a + b - 1
      t.h0 = hs + ((he - hs) * (a - 1)) / n
      t.h1 = hs + ((he - hs) * a) / n
    }
  // Walls stand above the highest lane around them; water and lava sink below the lowest ground around them.
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < PLOT; c++) {
      const t = tile(c, r)!
      if (t.kind === 'lane' || t.kind === 'rough' || t.kind === 'rock') continue
      const around: Tile[] = []
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (dc || dr) { const n = tile(c + dc, r + dr); if (n) around.push(n) }
      if (t.kind === 'wall') {
        const lanes = around.filter((n) => n.kind === 'lane').map((n) => Math.max(n.h0, n.h1))
        t.h0 = t.h1 = (lanes.length ? Math.max(...lanes) : 0) + WALL
      } else {
        const ground = around.filter((n) => n.kind === 'lane' || n.kind === 'rough' || n.kind === 'rock').map((n) => Math.min(n.h0, n.h1))
        t.h0 = t.h1 = (ground.length ? Math.min(...ground) : 0) - BASIN
      }
    }
  return tiles
}

export function tileHeight(t: Tile, fx: number, fz: number) {
  return t.axis === 1 ? t.h0 + (t.h1 - t.h0) * fx : t.axis === 2 ? t.h0 + (t.h1 - t.h0) * fz : t.h0
}

/** One hole's physical world: its tiles placed in the course, its obstacles, tee and cup. Everything in world metres. */
export class HoleField {
  readonly def: HoleDef
  readonly index: number
  /** World x and z of the plot's north-west corner (map x grows east = +x, map rows grow south = -z). */
  readonly ox: number
  readonly oz: number
  readonly tiles: Tile[]
  /** map rows: 16, or more for a hole that reaches into the plot beyond */
  readonly rows: number
  readonly tee: V3
  readonly cup: V3
  readonly obstacles: Obstacle[] = []
  private list: Collider[] = []

  constructor(index: number, def = HOLES[index]) {
    this.def = def
    this.index = index
    const [px, pz] = PLOTS[index] ?? [1, 1]
    this.ox = px * PLOT - (PLOT * 3) / 2
    this.oz = (PLOT * 3) / 2 - pz * PLOT + (def.north ?? 0)
    this.tiles = parseMap(def.map)
    this.rows = def.map.length
    const find = (key: 'tee' | 'cup'): V3 => {
      const i = this.tiles.findIndex((t) => t[key])
      const { x, z } = this.world([(i % PLOT) + 0.5, Math.floor(i / PLOT) + 0.5])
      return { x, y: this.tiles[i]?.h0 ?? 0, z }
    }
    this.tee = find('tee')
    this.cup = find('cup')
    // one at a time: an obstacle may ask for the ground (and the ones already placed) as it is made
    for (const o of def.obstacles) this.obstacles.push(makeObstacle(o, this))
  }

  /** Map units (columns, rows) to world x/z. */
  world([x, z]: Pt) {
    return { x: this.ox + x, z: this.oz - z }
  }

  get centre() {
    return this.world([PLOT / 2, this.rows / 2])
  }

  tile(c: number, r: number): Tile | undefined {
    return c < 0 || r < 0 || c >= PLOT || r >= this.rows ? undefined : this.tiles[r * PLOT + c]
  }

  tileAt(x: number, z: number) {
    return this.tile(Math.floor(x - this.ox), Math.floor(this.oz - z))
  }

  /** Ground height and gradient (dh/dx, dh/dz) under a point, including moving ground such as the drawbridge. */
  ground(x: number, z: number, t: number): Ground {
    const c = Math.floor(x - this.ox)
    const r = Math.floor(this.oz - z)
    const tile = this.tile(c, r)
    let g: Ground = { h: 0, gx: 0, gz: 0 }
    if (tile) {
      const d = tile.h1 - tile.h0
      g = { h: tileHeight(tile, x - this.ox - c, this.oz - z - r), gx: tile.axis === 1 ? d : 0, gz: tile.axis === 2 ? -d : 0 }
    }
    for (const o of this.obstacles) {
      const m = o.ground?.(x, z, t)
      if (m && m.h > g.h) g = m
    }
    return g
  }

  /** Every obstacle collider at time t (reused array). */
  colliders(t: number, ball: Ball) {
    this.list.length = 0
    for (const o of this.obstacles) o.colliders?.(t, this.list, ball)
    return this.list
  }
}

/** All nine holes. */
export function makeFields() {
  return HOLES.map((_, i) => new HoleField(i))
}

// ---------------------------------------------------------------------------------------------------------
// Meshes

interface Batch { pos: number[]; nrm: number[]; uv: number[]; col: number[]; idx: number[] }

/** Collects quads per material and turns each material's quads into one mesh. */
export class Mesher {
  private batches = new Map<MaterialName, Batch>()

  /** A quad from four corners (any winding); n is the outward normal; uv per corner; tint multiplies the texture. */
  quad(mat: MaterialName, p: number[][], n: number[], uv: number[][], tint = 1) {
    let b = this.batches.get(mat)
    if (!b) this.batches.set(mat, (b = { pos: [], nrm: [], uv: [], col: [], idx: [] }))
    const base = b.pos.length / 3
    for (let i = 0; i < 4; i++) {
      b.pos.push(...p[i])
      b.nrm.push(...n)
      b.uv.push(...uv[i])
      b.col.push(tint, tint, tint, 1)
    }
    // Babylon's front faces wind so that the plain cross product points away from the normal.
    const a = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]]
    const c = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]]
    const cross = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]]
    const flip = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] > 0
    b.idx.push(...(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((i) => i + base))
  }

  /** An axis-aligned box (all six faces) in world metres, textured 1 repeat per metre. */
  box(mat: MaterialName, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tint = 1, top: MaterialName = mat) {
    this.quad(top, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], tint)
    this.quad(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], tint * 0.6)
    this.side(mat, x0, z0, x1, z0, y0, y1, y0, y1, [0, 0, -1], tint)
    this.side(mat, x1, z1, x0, z1, y0, y1, y0, y1, [0, 0, 1], tint)
    this.side(mat, x0, z1, x0, z0, y0, y1, y0, y1, [-1, 0, 0], tint)
    this.side(mat, x1, z0, x1, z1, y0, y1, y0, y1, [1, 0, 0], tint)
  }

  /** A vertical face along the ground from (xa, za) to (xb, zb), bottom ya0/yb0, top ya1/yb1. Texture rows start at the top. */
  side(mat: MaterialName, xa: number, za: number, xb: number, zb: number, ya0: number, ya1: number, yb0: number, yb1: number, n: number[], tint = 1) {
    const len = Math.hypot(xb - xa, zb - za)
    const top = Math.max(ya1, yb1)
    const shadeBy = n[0] !== 0 ? 0.8 : 0.9 // cheap fake lighting: blocky faces read better with flat shading per side
    this.quad(mat, [[xa, ya0, za], [xb, yb0, zb], [xb, yb1, zb], [xa, ya1, za]], n, [[0, top - ya0], [len, top - yb0], [len, top - yb1], [0, top - ya1]], tint * shadeBy)
  }

  build(scene: Scene, mats: Materials, name: string, parent?: TransformNode) {
    const meshes: Mesh[] = []
    for (const [mat, b] of this.batches) {
      const mesh = new Mesh(`${name}-${mat}`, scene)
      const vd = new VertexData()
      Object.assign(vd, { positions: b.pos, normals: b.nrm, uvs: b.uv, colors: b.col, indices: b.idx })
      vd.applyToMesh(mesh)
      mesh.material = mats[mat]
      mesh.useVertexColors = true
      mesh.hasVertexAlpha = false
      mesh.isPickable = false
      if (parent) mesh.parent = parent
      mesh.freezeWorldMatrix()
      meshes.push(mesh)
    }
    this.batches.clear()
    return meshes
  }
}

const TOP: Record<Kind, MaterialName> = { lane: 'lane', wall: 'slab', water: 'water', lava: 'lava', rough: 'rough', rock: 'basalt' }
const SIDE: Record<Kind, MaterialName> = { lane: 'dirt', wall: 'stone', water: 'water', lava: 'lava', rough: 'bank', rock: 'basalt' }

/** Builds the whole 3 × 3 course: tile columns with only their visible faces, the ground around it, cups, flags and trees. */
export function buildCourse(scene: Scene, mats: Materials, fields: HoleField[], course: Theme = theme()) {
  const m = new Mesher()
  const half = (PLOT * 3) / 2
  // The tile that shows at a point. A hole may reach into the plot beside it, over that plot's rough: its tile wins.
  const cover = (x: number, z: number) => {
    let shown: { f: HoleField; t: Tile } | undefined
    for (const f of fields) {
      const t = f.tileAt(x, z)
      if (t && (!shown || shown.t.kind === 'rough')) shown = { f, t }
    }
    return shown
  }
  // Height of any tile edge in the course, for culling faces between neighbours (outside the course: flat ground at 0).
  const topAt = (x: number, z: number) => {
    const shown = cover(x, z)
    if (!shown) return 0
    const { f, t } = shown
    const c = Math.floor(x - f.ox)
    const r = Math.floor(f.oz - z)
    return visTop(t, Math.min(1, Math.max(0, x - f.ox - c)), Math.min(1, Math.max(0, f.oz - z - r)))
  }
  const visTop = (t: Tile, fx: number, fz: number) => tileHeight(t, fx, fz) + (t.kind === 'water' || t.kind === 'lava' ? SURFACE : 0)

  for (const f of fields)
    for (let r = 0; r < f.rows; r++)
      for (let c = 0; c < PLOT; c++) {
        const t = f.tile(c, r)!
        const x0 = f.ox + c
        const x1 = x0 + 1
        const z0 = f.oz - r // north edge
        if (cover(x0 + 0.5, z0 - 0.5)?.t !== t) continue
        const z1 = z0 - 1 // south edge
        const h = (fx: number, fz: number) => visTop(t, fx, fz)
        const tint = t.kind === 'lane' ? ((c + r) % 2 ? 1 : 0.88) * (t.tee ? 1.12 : 1) : 1
        // slopes get their own normal so humps and ramps catch the light
        const gx = t.axis === 1 ? t.h1 - t.h0 : 0
        const gz = t.axis === 2 ? -(t.h1 - t.h0) : 0
        const len = Math.hypot(gx, 1, gz)
        m.quad(t.tee ? 'mat' : TOP[t.kind], [[x0, h(0, 0), z0], [x1, h(1, 0), z0], [x1, h(1, 1), z1], [x0, h(0, 1), z1]], [-gx / len, 1 / len, -gz / len], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], tint)
        // Sides where this column stands above its neighbour (sampled just across the edge).
        const e = 1e-3
        const sides: [number, number, number, number, number[], [number, number], [number, number]][] = [
          [x0, z0, x1, z0, [0, 0, 1], [0, 0], [1, 0]], // north
          [x1, z1, x0, z1, [0, 0, -1], [1, 1], [0, 1]], // south
          [x0, z1, x0, z0, [-1, 0, 0], [0, 1], [0, 0]], // west
          [x1, z0, x1, z1, [1, 0, 0], [1, 0], [1, 1]], // east
        ]
        for (const [xa, za, xb, zb, n, fa, fb] of sides) {
          const ya = h(...fa)
          const yb = h(...fb)
          // just across the edge, nudged in from each end so a diagonal tile is never sampled
          const na = topAt(xa + n[0] * e + (xb - xa) * e, za + n[2] * e + (zb - za) * e)
          const nb = topAt(xb + n[0] * e - (xb - xa) * e, zb + n[2] * e - (zb - za) * e)
          if (ya > na + 1e-4 || yb > nb + 1e-4) m.side(SIDE[t.kind], xa, za, xb, zb, Math.min(na, ya), ya, Math.min(nb, yb), yb, n)
        }
      }
  // The ground around the course: meadow, floor or (by the sea) a beach and then open water.
  const far = 160
  const ring = (mat: MaterialName, a: number, b: number, y: number) => {
    for (const [x0, z0, x1, z1] of [[-b, a, b, b], [-b, -b, b, -a], [-b, -a, -a, a], [a, -a, b, a]])
      m.quad(mat, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]])
  }
  if (course.id === 'seaside') {
    ring('rough', half, BEACH, 0)
    ring('water', BEACH, far, -BASIN + SURFACE)
  } else ring('rough', half, far, 0)
  const meshes = m.build(scene, mats, 'course')

  // Cups and flags.
  const hole = new StandardMaterial('hole', scene)
  hole.diffuseColor = new Color3(0.05, 0.05, 0.05)
  hole.specularColor = Color3.Black()
  for (const f of fields) {
    const cup = CreateCylinder(`cup${f.index}`, { diameter: 0.5, height: 0.01, tessellation: 16 }, scene)
    cup.position.set(f.cup.x, f.cup.y + 0.006, f.cup.z)
    cup.material = hole
    m.box('white', f.cup.x - 0.03, f.cup.y, f.cup.z - 0.03, f.cup.x + 0.03, f.cup.y + 1.4, f.cup.z + 0.03)
    m.box('flag', f.cup.x + 0.03, f.cup.y + 1.05, f.cup.z - 0.02, f.cup.x + 0.5, f.cup.y + 1.38, f.cup.z + 0.02)
  }
  if (course.id !== 'carpet') scatterTrees(scene, mats, m, fields, topAt, cover, course.id === 'seaside')
  // Night: a lamp post wherever four plots meet on open ground.
  if (course.id === 'night')
    for (let i = 0; i <= 3; i++)
      for (let j = 0; j <= 3; j++) {
        const x = i * PLOT - half
        const z = j * PLOT - half
        if ([[-0.5, -0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]].some(([dx, dz]) => (cover(x + dx, z + dz)?.t.kind ?? 'rough') !== 'rough')) continue
        m.box('iron', x - 0.08, 0, z - 0.08, x + 0.08, 2.4, z + 0.08)
        m.box('lamp', x - 0.25, 2.4, z - 0.25, x + 0.25, 2.9, z + 0.25)
      }
  meshes.push(...m.build(scene, mats, 'props'))
  // Each obstacle's meshes make one fade group: the game sees through the whole thing when it hides the ball.
  for (const f of fields)
    f.obstacles.forEach((o, i) => {
      const before = scene.meshes.length
      o.build?.(scene, mats)
      // smoke animates its own visibility, so it stays out
      for (const mesh of scene.meshes.slice(before)) if (mesh.name !== 'smoke') mesh.metadata = { fade: `${f.index}-${i}` }
    })
  return meshes
}

/** Blocky trees on open rough, away from the lanes, and in the meadow around the course. */
function scatterTrees(scene: Scene, mats: Materials, m: Mesher, fields: HoleField[], topAt: (x: number, z: number) => number, cover: (x: number, z: number) => { t: Tile } | undefined, palms = false) {
  const r = rng(42)
  const tree = (x: number, z: number, m: Mesher) => {
    if (palms) {
      // a tall thin trunk and a flat cross of fronds
      const h = 3 + Math.floor(r() * 2)
      m.box('palm', x + 0.35, 0, z + 0.35, x + 0.65, h, z + 0.65)
      m.box('leavesLight', x - 1.2, h, z + 0.2, x + 2.2, h + 0.4, z + 0.8)
      m.box('leavesLight', x + 0.2, h, z - 1.2, x + 0.8, h + 0.4, z + 2.2)
      m.box('leavesLight', x, h + 0.4, z, x + 1, h + 0.8, z + 1)
      return
    }
    const trunk = 2 + Math.floor(r() * 2)
    m.box('log', x + 0.3, 0, z + 0.3, x + 0.7, trunk, z + 0.7)
    m.box('leaves', x - 1, trunk - 0.5, z - 1, x + 2, trunk + 1, z + 2)
    m.box('leaves', x - 0.2, trunk + 1, z - 0.2, x + 1.2, trunk + 1.8, z + 1.2)
  }
  for (const f of fields)
    for (let row = 1; row < f.rows - 2; row++)
      for (let col = 1; col < PLOT - 2; col++) {
        let clear = true
        for (let dr = -2; dr <= 3 && clear; dr++)
          for (let dc = -2; dc <= 3 && clear; dc++)
            if (f.tile(col + dc, row + dr)?.kind !== 'rough' || cover(f.ox + col + dc + 0.5, f.oz - row - dr - 0.5)?.t.kind !== 'rough') clear = false
        if (!clear || r() >= 0.12) continue
        // trees on the course are meshes of their own, so one can fade when it stands between the camera and the ball
        const own = new Mesher()
        tree(f.ox + col, f.oz - row - 1, own)
        const name = `tree${f.index}-${row}-${col}`
        for (const mesh of own.build(scene, mats, name)) mesh.metadata = { fade: name }
      }
  const half = (PLOT * 3) / 2
  for (let i = 0; i < 90; i++) {
    const a = r() * Math.PI * 2
    const d = half * 1.45 + r() * 40
    const x = Math.round(Math.cos(a) * d)
    const z = Math.round(Math.sin(a) * d)
    const onLand = !palms || Math.max(Math.abs(x), Math.abs(z)) < BEACH - 2
    if (onLand && topAt(x, z) === 0 && (Math.abs(x) > half + 3 || Math.abs(z) > half + 3)) tree(x, z, m)
  }
}
