import { Color3, Color4, HemisphericLight, Scene, Vector3 } from '@babylonjs/core'
import { Mesher } from './Course'
import { rng, type Materials } from './Textures'

const SKY = new Color3(0.53, 0.78, 0.98)

/** Sky, light, fog and flat blocky clouds drifting high over the course. */
export function scenery(scene: Scene, mats: Materials) {
  scene.clearColor = new Color4(SKY.r, SKY.g, SKY.b, 1)
  scene.fogMode = Scene.FOGMODE_EXP2
  scene.fogDensity = 0.0045
  scene.fogColor = SKY
  const light = new HemisphericLight('sun', new Vector3(0.35, 1, -0.25), scene)
  light.groundColor = new Color3(0.45, 0.45, 0.5)
  light.intensity = 1.05

  const m = new Mesher()
  const r = rng(7)
  for (let i = 0; i < 26; i++) {
    const x = (r() - 0.5) * 260
    const z = (r() - 0.5) * 260
    const y = 42 + r() * 10
    for (let j = 0; j < 4; j++) {
      const w = 6 + r() * 10
      const d = 4 + r() * 8
      const dx = (r() - 0.5) * 12
      const dz = (r() - 0.5) * 8
      m.box('white', x + dx, y, z + dz, x + dx + w, y + 2, z + dz + d)
    }
  }
  for (const mesh of m.build(scene, mats, 'clouds')) mesh.applyFog = false
}
