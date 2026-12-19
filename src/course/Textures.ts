import { Color3, RawTexture, Scene, StandardMaterial, Texture } from '@babylonjs/core'

/** Small seeded random numbers, so every texture and prop looks the same on every load. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296)
}

type Paint = (x: number, y: number, r: () => number) => [number, number, number]

const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const shade = ([r, g, b]: [number, number, number], k: number): [number, number, number] => [r * k, g * k, b * k]

/** A 16 × 16 pixel-art texture drawn into raw RGBA (no canvas, so it also works under NullEngine in tests). */
function pixels(scene: Scene, name: string, seed: number, paint: Paint) {
  const r = rng(seed)
  const data = new Uint8Array(16 * 16 * 4)
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const [R, G, B] = paint(x, y, r)
      data.set([Math.min(255, R), Math.min(255, G), Math.min(255, B), 255], (y * 16 + x) * 4)
    }
  const tex = RawTexture.CreateRGBATexture(data, 16, 16, scene, true, false, Texture.NEAREST_NEAREST_MIPLINEAR)
  tex.name = name
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE
  return tex
}

/** Speckled noise around a base colour. */
const speckle = (base: string, amount = 0.18): Paint => (_x, _y, r) => shade(hex(base), 1 - amount + r() * amount * 2)

const PAINTS: Record<string, Paint> = {
  lane: speckle('#6cc04a', 0.12),
  rough: (_x, _y, r) => (r() < 0.08 ? hex('#3f8f2f') : shade(hex('#5aa83c'), 0.85 + r() * 0.3)),
  dirt: (_x, y, r) => (y < 3 + (r() < 0.5 ? 1 : 0) ? shade(hex('#5aa83c'), 0.85 + r() * 0.25) : shade(hex('#8a5a35'), 0.8 + r() * 0.35)),
  soil: speckle('#8a5a35', 0.2),
  stone: (x, y, r) => {
    // stone bricks: mortar lines every 8 pixels, staggered rows
    const mortar = y % 8 === 7 || (x + (y < 8 ? 0 : 4)) % 8 === 7
    return mortar ? shade(hex('#6b6b6b'), 0.9 + r() * 0.1) : shade(hex('#a3a3a3'), 0.88 + r() * 0.2)
  },
  brick: (x, y, r) => {
    const mortar = y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 7
    return mortar ? shade(hex('#c9c1b4'), 0.9 + r() * 0.1) : shade(hex('#a5523c'), 0.85 + r() * 0.25)
  },
  planks: (x, y, r) => {
    const seam = y % 4 === 3 || (y % 8 < 4 ? x === 5 : x === 13)
    return seam ? shade(hex('#7a5a30'), 0.9) : shade(hex('#b8925a'), 0.9 + r() * 0.15)
  },
  cobble: (_x, _y, r) => (r() < 0.25 ? shade(hex('#5d5d5d'), 0.9 + r() * 0.2) : shade(hex('#8d8d8d'), 0.85 + r() * 0.3)),
  water: (x, y, r) => shade(hex('#3a78d8'), 0.85 + 0.1 * Math.sin((x + y * 0.5) * 0.9) + r() * 0.08),
  lava: (x, y, r) => (Math.sin(x * 0.8 + y * 1.3) + r() * 0.8 > 0.9 ? hex('#ffd34a') : shade(hex('#e8561e'), 0.85 + r() * 0.3)),
  basalt: (_x, y, r) => shade(hex('#3b3640'), 0.8 + r() * 0.3 + (y % 5 === 0 ? -0.1 : 0)),
  sand: speckle('#e3d08f', 0.12),
  iron: (x, y, r) => (x % 15 === 0 || y % 15 === 0 ? shade(hex('#8a8f96'), 0.9) : shade(hex('#c9ced6'), 0.92 + r() * 0.12)),
  leaves: (_x, _y, r) => (r() < 0.15 ? hex('#2d6b23') : shade(hex('#3f9a2f'), 0.8 + r() * 0.35)),
  log: (x, _y, r) => shade(hex('#6b4a2b'), (x % 4 === 0 ? 0.75 : 0.95) + r() * 0.15),
  red: speckle('#d23a32', 0.1),
  white: speckle('#f2f2f2', 0.05),
  yellow: speckle('#f2c230', 0.1),
  blue: speckle('#3a6fd8', 0.1),
  purple: speckle('#8a4ad0', 0.1),
  orange: speckle('#f08a24', 0.1),
}

export type MaterialName = keyof typeof PAINTS

/** One material per block type, shared by every mesh that uses it. */
export function makeMaterials(scene: Scene) {
  const mats = {} as Record<MaterialName, StandardMaterial>
  let seed = 1
  for (const [name, paint] of Object.entries(PAINTS)) {
    const m = new StandardMaterial(name, scene)
    m.diffuseTexture = pixels(scene, name, seed++ * 7919, paint)
    m.specularColor = Color3.Black()
    mats[name as MaterialName] = m
  }
  mats.water.alpha = 0.85
  mats.lava.emissiveColor = new Color3(0.8, 0.35, 0.1)
  return mats
}

export type Materials = ReturnType<typeof makeMaterials>
