import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js'
import { Material } from '@babylonjs/core/Materials/material.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import type { Scene } from '@babylonjs/core/scene.js'
import { theme, type Theme } from './Themes'

/** Small seeded random numbers, so every texture and prop looks the same on every load. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296)
}

type RGB = [number, number, number]
type Px = RGB | [number, number, number, number]
type Paint = (x: number, y: number, r: () => number) => Px

const TAU = Math.PI * 2
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const shade = ([r, g, b]: RGB, k: number): RGB => [r * k, g * k, b * k]
const jitter = (c: string, r: () => number, amt = 0.05) => shade(hex(c), 1 - amt + r() * amt * 2)
/** A fixed 0–1 value per cell, so each brick, plank or clump keeps one tone. */
const hash = (a: number, b: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b ^ 0xc2b2ae35, 0x27d4eb2f)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}

/** A 16 × 16 pixel-art texture drawn into raw RGBA (no canvas, so it also works under NullEngine in tests). */
function pixels(scene: Scene, name: string, paint: Paint) {
  let seed = 7
  for (const ch of name) seed = Math.imul(seed, 31) + ch.charCodeAt(0)
  const r = rng(seed)
  const data = new Uint8Array(16 * 16 * 4)
  let alpha = false
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const [R, G, B, A = 255] = paint(x, y, r)
      if (A < 255) alpha = true
      data.set([byte(R), byte(G), byte(B), A], (y * 16 + x) * 4)
    }
  const tex = RawTexture.CreateRGBATexture(data, 16, 16, scene, true, false, Texture.NEAREST_NEAREST_MIPLINEAR)
  tex.name = name
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE
  tex.hasAlpha = alpha
  return tex
}

// ---- painters ---------------------------------------------------------------------------------------------

/** Turf: one tone with lighter blades and darker roots. */
const turf = (base: string, light: string, dark: string, pLight: number, pDark: number): Paint => (_x, _y, r) => {
  const v = r()
  return jitter(v < pDark ? dark : v > 1 - pLight ? light : base, r)
}
/** A side face: `top` for the first few rows with ragged drips, `below` underneath. */
const topped = (top: Paint, below: Paint, rows = 3): Paint => (x, y, r) =>
  y < rows + (hash(x, 5) < 0.4 ? 1 : 0) + (hash(x, 9) < 0.15 ? 1 : 0) ? top(x, y, r) : below(x, y, r)
const earth: Paint = (_x, _y, r) => {
  const v = r()
  return v < 0.12 ? hex('#6b4423') : v < 0.2 ? hex('#a1703f') : v > 0.985 ? hex('#8e8e8e') : jitter('#8a5a2e', r, 0.06)
}
const sandy = (base: string, dark: string, light: string): Paint => (_x, _y, r) => {
  const v = r()
  return v < 0.1 ? hex(dark) : v > 0.94 ? hex(light) : jitter(base, r, 0.04)
}
/** Staggered bricks h × w pixels, every other row shifted by off; a bevel lit from the top left. */
const bricks = (base: string, mortar: string, h: number, w: number, off: number, vary = 0.12): Paint => (x, y, r) => {
  const row = Math.floor(y / h)
  const sx = x + (row % 2) * off
  const bx = sx % w
  const by = y % h
  if (by === h - 1 || bx === w - 1) return jitter(mortar, r, 0.04)
  const k = 1 - vary + hash(row, Math.floor(sx / w) % (16 / w)) * vary * 2
  return shade(hex(base), k * (by === 0 || bx === 0 ? 1.12 : by === h - 2 || bx === w - 2 ? 0.9 : 1) * (0.96 + r() * 0.08))
}
/** Planks 4 px wide running across, with one butt joint each. */
const planks = (base: string, seam: string, vary = 0.2): Paint => (x, y, r) => {
  const row = y >> 2
  const joint = [5, 13, 2, 10][row]
  if (y % 4 === 3 || x === joint) return jitter(seam, r)
  const k = 1 - vary / 2 + hash(row, x > joint ? 1 : 0) * vary
  return shade(hex(base), k * (y % 4 === 0 ? 1.07 : 1) * (r() < 0.15 ? 0.9 : 1) * (0.97 + r() * 0.06))
}
/** A plate with a bevelled border and four rivets; spots for patina. */
const metal = (base: string, dark: string, spots?: string): Paint => (x, y, r) => {
  if ((x === 2 || x === 13) && (y === 2 || y === 13)) return hex(dark)
  if (spots && hash(x >> 2, y >> 2) < 0.22 && r() < 0.65) return jitter(spots, r, 0.1)
  const edge = x === 0 || y === 0 ? 1.15 : x === 15 || y === 15 ? 0.7 : 1
  return shade(hex(base), edge * ((x + y) % 7 === 0 ? 1.07 : 1) * (0.95 + r() * 0.06))
}
const wool = (c: string): Paint => (x, y, r) => shade(hex(c), ((x + 2 * y) % 5 === 0 ? 0.95 : 1) * (0.95 + r() * 0.08))
const foliage = (base: string, light: string, dark: string): Paint => (x, y, r) => {
  const clump = hash(x >> 1, y >> 1)
  return r() < 0.07 ? shade(hex(dark), 0.72) : jitter(clump < 0.3 ? dark : clump > 0.8 ? light : base, r, 0.06)
}
/** Light stone with a 1 px darker border: wall tops read as a row of blocks from above. */
const slab = (base: string, edge: string): Paint => (x, y, r) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return jitter(edge, r)
  return shade(hex(base), (x === 1 || y === 1 ? 1.07 : x === 14 || y === 14 ? 0.93 : 1) * (0.96 + r() * 0.08))
}
/** Cobbles: a wrapped Voronoi of rounded stones with dark gaps. */
const cobble = (base: string, gap: string, n = 9): Paint => {
  const r0 = rng(99)
  const pts = Array.from({ length: n }, () => [r0() * 16, r0() * 16, 0.78 + r0() * 0.36])
  return (x, y, r) => {
    let [d1, d2, k] = [99, 99, 1]
    for (const [px, py, t] of pts)
      for (const ox of [-16, 0, 16])
        for (const oy of [-16, 0, 16]) {
          const d = Math.hypot(x + 0.5 - px - ox, y + 0.5 - py - oy)
          if (d < d1) [d2, d1, k] = [d1, d, t]
          else if (d < d2) d2 = d
        }
    if (d2 - d1 < 1.1) return jitter(gap, r, 0.06)
    return shade(hex(base), k * (d1 < 1.6 ? 1.1 : 1) * (0.94 + r() * 0.12))
  }
}
/** Pixel sprites with transparency, 8 × 8 each in a 2 × 2 sheet: grass tuft, red, yellow and blue flowers. */
const SPRITES = [
  ['........', '...G....', '.G.g..G.', '.g.gG.g.', '.gGg.gG.', 'gG.gGgG.', '.gGGgg..', '..gGG...'],
  ['........', '..rrr...', '.rryrr..', '..rrr...', '...g....', '.g.g....', '..gg.g..', '...gg...'],
  ['........', '...YY...', '..YoY...', '...YY...', '...g....', '...g.g..', '.g.gg...', '..gg....'],
  ['........', '..b.b...', '...w....', '..b.b...', '...g....', '..gg.g..', '...gg...', '...g....'],
]
const INK: Record<string, string> = { g: '#5cb343', G: '#3e8a2e', r: '#e0362c', y: '#ffd93d', Y: '#ffd02a', o: '#f08a24', b: '#5b7fe6', w: '#ffffff' }
const flora: Paint = (x, y) => {
  const ch = SPRITES[(x >> 3) + 2 * (y >> 3)][y & 7][x & 7]
  return ch === '.' ? [70, 140, 50, 0] : hex(INK[ch])
}
/** Glowing cracks wandering through dark rock. */
const magma: Paint = (() => {
  const r = rng(5)
  const lit = new Set<number>()
  for (let k = 0; k < 4; k++) {
    let [x, y] = [Math.floor(r() * 16), Math.floor(r() * 16)]
    for (let s = 0; s < 12; s++) {
      lit.add(((y + 16) % 16) * 16 + ((x + 16) % 16))
      if (r() < 0.55) x += r() < 0.5 ? 1 : -1
      else y++
    }
  }
  return (x, y, rr) => (lit.has(y * 16 + x) ? hex(rr() < 0.4 ? '#ffd24a' : '#ff7a1c') : jitter('#2f2a34', rr, 0.12))
})()

const grass = turf('#72c64a', '#8ad662', '#5fb03c', 0.12, 0.08)
const meadow = turf('#4d9a35', '#63b043', '#3a8029', 0.12, 0.22)
const sideGrass = turf('#5aa83c', '#6cbb48', '#4a9431', 0.15, 0.15)

const PAINTS = {
  // ground
  lane: grass,
  rough: meadow,
  dirt: topped(sideGrass, earth),
  /** the sides of rough ground (banks of ponds, the island's edge) */
  bank: topped(sideGrass, earth),
  soil: earth,
  rock: (x, y, r) => {
    const blot = hash(x >> 2, (y + (x >> 2) * 3) >> 2)
    return r() < 0.08 ? hex('#5b5b5b') : shade(hex('#868686'), (0.82 + blot * 0.3) * (0.94 + r() * 0.1))
  },
  sand: sandy('#e6d396', '#cdb878', '#f5eac2'),
  mat: (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? hex('#f4f4f4') : shade(hex('#2f7d32'), (x + y) % 2 ? 0.94 : 1.03)),
  // walls and buildings
  stone: bricks('#9d9d9d', '#5e5e5e', 8, 16, 8),
  slab: slab('#b4b4b4', '#7c7c7c'),
  cobble: cobble('#8e8e8e', '#4f4f4f'),
  brick: bricks('#a84f38', '#cbbda6', 4, 8, 4, 0.14),
  planks: planks('#b88d55', '#6b4c2a'),
  roof: (x, y, r) => {
    const row = y >> 2
    if (y % 4 === 3) return jitter('#55271a', r)
    return shade(hex('#9a4430'), ((x + row * 2) % 4 === 0 ? 0.84 : 1) * (y % 4 === 0 ? 1.1 : 1) * (0.92 + r() * 0.14))
  },
  window: (x, y, r) => {
    if (x < 2 || y < 2 || x > 13 || y > 13 || x === 7 || x === 8 || y === 7 || y === 8) return jitter('#6b4a2a', r, 0.08)
    return (x + y) % 9 < 2 ? hex('#cfe8ff') : jitter('#33507e', r)
  },
  banner: (x, y, r) => {
    const d = Math.abs(x - 7.5) + Math.abs(y - 6.5)
    return x === 0 || x === 15 || y === 0 || (d > 2 && d < 4) ? hex('#f2c230') : jitter('#c42b2b', r, 0.04)
  },
  // hazards
  water: (x, y, r) => {
    const w = Math.sin(((x + 2.5 * Math.sin((y / 16) * TAU * 2)) / 16) * TAU * 2)
    return w > 0.92 ? hex('#a6d4ff') : shade(hex('#3a7fe0'), 0.9 + w * 0.07 + r() * 0.05)
  },
  lava: (x, y, r) => {
    const v = Math.sin((x / 16) * TAU * 2 + Math.sin((y / 16) * TAU) * 2) + Math.cos((y / 16) * TAU * 2 + Math.sin((x / 16) * TAU) * 1.5)
    return v > 1.25 ? hex('#ffe66e') : v > 0.5 ? jitter('#ffa42c', r) : v < -1.3 ? jitter('#8d260c', r, 0.1) : jitter('#e9561d', r, 0.06)
  },
  basalt: (x, y, r) => {
    const col = x >> 2
    if (x % 4 === 3 || (y + Math.floor(hash(col, 7) * 16)) % 16 === 0) return jitter('#25212a', r, 0.1)
    return shade(hex('#47414f'), (0.86 + hash(col, 3) * 0.24) * (x % 4 === 0 ? 1.12 : 1) * (0.93 + r() * 0.14))
  },
  magma,
  // metals
  iron: metal('#bcc2ca', '#5f656e'),
  copper: metal('#c9733c', '#7a3f1c', '#4fa38c'),
  gold: metal('#f2bd2c', '#a8770f'),
  // plants
  leaves: foliage('#3e9a30', '#5cb745', '#2c7623'),
  leavesLight: foliage('#7cc443', '#9bd65e', '#5ea533'),
  pine: foliage('#2f6e3c', '#3f8a4d', '#21502b'),
  log: (x, y, r) => shade(hex('#6b4a2b'), (x % 4 === 0 ? 0.7 : x % 4 === 2 ? 1.08 : 1) * (hash(x, y >> 2) < 0.1 ? 0.8 : 1) * (0.92 + r() * 0.12)),
  birch: (x, y, r) => (hash(x >> 2, y) < 0.12 || (y % 7 === 3 && hash(x >> 1, y) < 0.5) ? hex('#2e2e2e') : jitter('#e9e5d8', r)),
  palm: (_x, y, r) => shade(hex('#a2794a'), (y % 4 === 3 ? 0.7 : y % 4 === 0 ? 1.1 : 1) * (0.92 + r() * 0.12)),
  flora,
  // cloth and paint
  red: wool('#d8413a'),
  white: wool('#f1f1f1'),
  yellow: wool('#f6c531'),
  blue: wool('#3c74d9'),
  purple: wool('#8a4bd2'),
  orange: wool('#f28a28'),
  green: wool('#46b04a'),
  smoke: wool('#9c9a98'),
  black: (_x, _y, r) => jitter('#161616', r, 0.15),
  flag: (x, _y, r) => shade(hex('#e2352c'), [1.1, 1.05, 1, 0.92, 0.86, 0.92, 1, 1.05][x >> 1] * (0.97 + r() * 0.06)),
  pad: (x, y, r) => {
    const base = hex(x < 8 ? '#d93a31' : '#f0f0f0')
    const lx = x % 8
    if (lx === 0 || lx === 7) return shade(base, 0.72)
    return shade(base, ((lx + y) % 6 === 0 || (lx - y + 18) % 6 === 0 ? 0.82 : 1) * (0.96 + r() * 0.06))
  },
  bumper: (_x, y, r) => shade(hex((y >> 2) % 2 ? '#f4f4f4' : '#dc302a'), (y % 4 === 0 ? 1.1 : y % 4 === 3 ? 0.82 : 1) * (0.96 + r() * 0.08)),
  // light sources (unlit)
  cloud: () => [255, 255, 255],
  glow: () => [255, 255, 255],
  lamp: (x, y) => {
    if (x < 2 || y < 2 || x > 13 || y > 13) return hex('#3a3a3a')
    const d = Math.hypot(x - 7.5, y - 7.5)
    return hex(d < 2.5 ? '#fffbe6' : d < 4.5 ? '#ffe08a' : '#ffc14d')
  },
} satisfies Record<string, Paint>

export type MaterialName = keyof typeof PAINTS

/** What each name looks like on the other courses; anything missing keeps the meadow look. */
const LOOKS: Record<Theme['id'], Partial<Record<MaterialName, Paint>>> = {
  classic: {},
  night: {},
  carpet: {
    // short-pile carpet on plywood, oak floorboards, white skirting with a varnished rail
    lane: (x, y, r) => shade(hex('#2e9e5b'), ((x * 3 + y * 5) % 4 === 0 ? 0.9 : 1) * (0.94 + r() * 0.08)),
    rough: (x, y, r) => {
      const b = x >> 2
      if (x % 4 === 3 || (y + Math.floor(hash(b, 1) * 16)) % 16 === 0) return jitter('#6e4524', r)
      return shade(hex('#c48a4e'), (0.88 + hash(b, 2) * 0.2) * (r() < 0.12 ? 0.92 : 1) * (0.96 + r() * 0.06))
    },
    dirt: topped((x, y, r) => shade(hex('#2e9e5b'), ((x * 3 + y * 5) % 4 === 0 ? 0.85 : 0.95) * (0.94 + r() * 0.08)), (_x, y, r) => jitter(y % 3 ? '#d2ab78' : '#b08a5a', r, 0.04), 2),
    bank: (_x, y, r) => jitter(y % 3 ? '#d2ab78' : '#b08a5a', r, 0.04),
    soil: (_x, y, r) => jitter(y % 3 ? '#d2ab78' : '#b08a5a', r, 0.04),
    stone: (x, y, r) => (y === 2 || y === 13 || x === 15 ? jitter('#b9b2a6', r) : shade(hex('#eeeae2'), (y < 2 ? 1.04 : 1) * (0.97 + r() * 0.05))),
    slab: (x, y, r) => shade(hex('#8a4b2a'), (x === 0 || y === 0 ? 1.18 : x === 15 || y === 15 ? 0.75 : 1) * ((x + y * 3) % 11 === 0 ? 0.9 : 1) * (0.95 + r() * 0.08)),
  },
  seaside: {
    // sand, weathered boardwalk walls, turquoise water
    rough: sandy('#ecdca4', '#d6c286', '#fbf3d8'),
    dirt: topped(sideGrass, sandy('#d9c48a', '#c2ac72', '#e8d8a6')),
    bank: sandy('#e3d297', '#cdb878', '#f5eac2'),
    soil: sandy('#d9c48a', '#c2ac72', '#e8d8a6'),
    stone: planks('#a88d6e', '#5e4a38', 0.25),
    slab: planks('#b89d7c', '#6a5440', 0.25),
    water: (x, y, r) => {
      const w = Math.sin(((x + 2.5 * Math.sin((y / 16) * TAU * 2)) / 16) * TAU * 2)
      return w > 0.9 ? hex('#d6fbff') : shade(hex('#22aec4'), 0.9 + w * 0.07 + r() * 0.05)
    },
  },
}

/** Self-lighting per material and course: 0 is lit only by the sun, 1 shows the texture at full brightness. */
const GLOW: Record<Theme['id'], Partial<Record<MaterialName, number>>> = {
  classic: { lava: 0.9, magma: 1, cloud: 0.55 },
  seaside: { lava: 0.9, magma: 1, cloud: 0.55 },
  carpet: { lava: 0.9, magma: 1, gold: 0.15 },
  // night: the holes are lit, everything else falls back into the dark
  night: { lava: 1, magma: 1, lane: 0.5, mat: 0.5, white: 0.45, flag: 0.5, water: 0.3, gold: 0.4, bumper: 0.35, slab: 0.12, window: 0.6, cloud: 0.2 },
}

/** One material per block type, shared by every mesh that uses it. The course theme decides what each looks like. */
export function makeMaterials(scene: Scene, course: Theme = theme()) {
  const paints: Record<MaterialName, Paint> = { ...PAINTS, ...LOOKS[course.id] }
  const mats = {} as Record<MaterialName, StandardMaterial>
  for (const [name, paint] of Object.entries(paints) as [MaterialName, Paint][]) {
    const m = new StandardMaterial(name, scene)
    m.diffuseTexture = pixels(scene, name, paint)
    m.specularColor = Color3.Black()
    const k = GLOW[course.id][name]
    if (k) m.emissiveColor = new Color3(k, k, k)
    mats[name] = m
  }
  mats.water.alpha = course.id === 'seaside' ? 0.9 : 0.85
  for (const name of ['glow', 'lamp'] as const) {
    mats[name].disableLighting = true
    mats[name].emissiveColor = Color3.White()
  }
  mats.flora.transparencyMode = Material.MATERIAL_ALPHATEST
  mats.flora.backFaceCulling = false
  mats.smoke.alpha = 0.8
  return mats
}

export type Materials = ReturnType<typeof makeMaterials>
