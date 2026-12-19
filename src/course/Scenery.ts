import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Mesher } from './Course'
import { rng, type Materials } from './Textures'
import { theme, type Theme } from './Themes'

interface Look {
  /** sky colours straight up, at the horizon and straight down */
  sky: [string, string, string]
  fog: { density: number } | { start: number; end: number }
  light: { sky: string; ground: string; intensity: number }
  clouds: 'all' | 'high' | 'none'
  stars?: boolean
}

const LOOKS: Record<Theme['id'], Look> = {
  classic: { sky: ['#2f86e0', '#a9d8fb', '#4a9ee8'], fog: { density: 0.004 }, light: { sky: '#ffffff', ground: '#737a8a', intensity: 1.05 }, clouds: 'all' },
  seaside: { sky: ['#1f8fe6', '#c4ecff', '#6cc4ee'], fog: { density: 0.0035 }, light: { sky: '#fffaf0', ground: '#8a8a80', intensity: 1.1 }, clouds: 'high' },
  night: { sky: ['#050918', '#1b2a58', '#0a1233'], fog: { density: 0.006 }, light: { sky: '#8fa6ff', ground: '#1a1a33', intensity: 0.5 }, clouds: 'none', stars: true },
  // indoors: a warm dim room; the floor fades into it
  carpet: { sky: ['#1c120c', '#2e2016', '#2e2016'], fog: { start: 85, end: 175 }, light: { sky: '#fff0d8', ground: '#5a4030', intensity: 1 }, clouds: 'none' },
}

const color = (h: string) => Color3.FromHexString(h)

/** Sky (or room), light, fog, flat blocky clouds and stars. */
export function scenery(scene: Scene, mats: Materials, course: Theme = theme()) {
  const look = LOOKS[course.id]
  const [zenith, horizon, nadir] = look.sky.map(color)
  scene.clearColor = Color4.FromColor3(horizon)
  scene.fogColor = horizon
  if ('density' in look.fog) {
    scene.fogMode = Scene.FOGMODE_EXP2
    scene.fogDensity = look.fog.density
  } else {
    scene.fogMode = Scene.FOGMODE_LINEAR
    scene.fogStart = look.fog.start
    scene.fogEnd = look.fog.end
  }
  const light = new HemisphericLight('sun', new Vector3(0.35, 1, -0.25), scene)
  light.diffuse = color(look.light.sky)
  light.groundColor = color(look.light.ground)
  light.intensity = look.light.intensity

  // A sky dome shaded from the zenith through a pale horizon to the deep blue below the island.
  const dome = CreateSphere('sky', { diameter: 800, segments: 12, sideOrientation: Mesh.BACKSIDE }, scene)
  const pos = dome.getVerticesData(VertexBuffer.PositionKind)!
  const cols: number[] = []
  for (let i = 0; i < pos.length; i += 3) {
    const y = pos[i + 1] / 400
    const c = y >= 0 ? Color3.Lerp(horizon, zenith, Math.min(1, y * 2.2)) : Color3.Lerp(horizon, nadir, Math.min(1, -y * 3))
    cols.push(c.r, c.g, c.b, 1)
  }
  dome.setVerticesData(VertexBuffer.ColorKind, cols)
  const sky = new StandardMaterial('sky', scene)
  sky.disableLighting = true
  sky.emissiveColor = Color3.White()
  sky.diffuseColor = Color3.Black()
  dome.material = sky
  dome.infiniteDistance = true
  dome.applyFog = false
  dome.isPickable = false

  const r = rng(7)
  if (look.clouds !== 'none') {
    // Flat clouds of blocks: a high layer far out, and (round the floating island) a layer drifting below it.
    const m = new Mesher()
    for (let i = 0; i < 34; i++) {
      const low = look.clouds === 'all' && i % 2 === 1
      const a = r() * Math.PI * 2
      const d = low ? 40 + r() * 120 : 100 + r() * 140
      const [x, z] = [Math.cos(a) * d, Math.sin(a) * d]
      const y = low ? -14 - r() * 26 : 34 + r() * 24
      const n = 2 + Math.floor(r() * 3)
      for (let j = 0; j < n; j++) {
        const w = 2 * Math.round(3 + r() * 6)
        const dd = 2 * Math.round(2 + r() * 4)
        const dx = 2 * Math.round((r() - 0.5) * 6)
        const dz = 2 * Math.round((r() - 0.5) * 4)
        m.box('cloud', x + dx, y, z + dz, x + dx + w, y + 1.5 + (j === 0 ? 0.5 : 0), z + dz + dd)
      }
    }
    m.build(scene, mats, 'clouds')
  }
  if (look.stars) {
    const m = new Mesher()
    for (let i = 0; i < 320; i++) {
      // even over the sphere; a few bigger ones
      const y = r() * 2 - 1
      const a = r() * Math.PI * 2
      const k = Math.sqrt(1 - y * y) * 300
      const s = r() < 0.1 ? 1.6 : 0.9
      m.box('glow', Math.cos(a) * k, y * 300, Math.sin(a) * k, Math.cos(a) * k + s, y * 300 + s, Math.sin(a) * k + s, 0.7 + r() * 0.3)
    }
    for (const mesh of m.build(scene, mats, 'clouds-stars')) {
      mesh.infiniteDistance = true
      mesh.applyFog = false
    }
  }
}
