import './style.css'
import { ArcRotateCamera, Color3, Color4, Engine, HemisphericLight, MeshBuilder, Scene, StandardMaterial, Vector3 } from '@babylonjs/core'

const canvas = document.createElement('canvas')
document.querySelector('#app')!.append(canvas)

const engine = new Engine(canvas, true)
const scene = new Scene(engine)
scene.clearColor = new Color4(0.55, 0.82, 0.95, 1)
new HemisphericLight('sun', new Vector3(0.3, 1, 0.2), scene)

const paint = (name: string, hex: string) => Object.assign(new StandardMaterial(name, scene), { diffuseColor: Color3.FromHexString(hex) })

// Placeholder hole: one square green with walls, a ball and a cup. PLAN.md milestone 1 replaces this.
const green = MeshBuilder.CreateBox('green', { width: 8, depth: 8, height: 0.4 }, scene)
green.position.y = -0.2
green.material = paint('grass', '#3fae4f')
const wood = paint('wall', '#c8743a')
for (const [x, z, w, d] of [[0, 4.1, 8.4, 0.2], [0, -4.1, 8.4, 0.2], [4.1, 0, 0.2, 8], [-4.1, 0, 0.2, 8]]) {
  const wall = MeshBuilder.CreateBox('wall', { width: w, depth: d, height: 0.3 }, scene)
  wall.position.set(x, 0.15, z)
  wall.material = wood
}
const cup = MeshBuilder.CreateCylinder('cup', { diameter: 0.4, height: 0.01 }, scene)
cup.position.set(0, 0.005, 3)
cup.material = paint('cup', '#111111')
const ball = MeshBuilder.CreateSphere('ball', { diameter: 0.25 }, scene)
ball.position.set(0, 0.125, -3)
ball.material = paint('ball', '#ffffff')

// Behind the ball, looking at the cup. Drag to orbit, wheel/pinch to zoom.
const camera = new ArcRotateCamera('camera', -Math.PI / 2, 1, 9, ball.position, scene)
Object.assign(camera, { lowerBetaLimit: 0.2, upperBetaLimit: 1.4, lowerRadiusLimit: 3, upperRadiusLimit: 25 })
camera.attachControl(canvas, true)

engine.runRenderLoop(() => scene.render())
addEventListener('resize', () => engine.resize())

// Offline: sw.js (emitted by the build) precaches the whole game. Needs https or localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
