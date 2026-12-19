import './style.css'
import { Game } from './game/Game'
import { UI } from './ui/UI'
import { loadDesign } from './ui/Designer'
import { COURSE_KEY, theme } from './course/Themes'

const canvas = document.createElement('canvas')
canvas.id = 'game'
document.querySelector('#app')!.append(canvas)

// ?design test-plays the designer's draft in the centre plot
const params = new URLSearchParams(location.search)
const design = params.has('design') ? loadDesign() : null
// the course chosen on the landing page (or ?course=night)
const course = theme(params.get('course') ?? localStorage.getItem(COURSE_KEY))
const game = new Game(canvas, { design: design ?? undefined, course })
new UI(game)

game.engine.runRenderLoop(() => {
  game.update(game.engine.getDeltaTime() / 1000)
  game.scene.render()
})
addEventListener('resize', () => game.engine.resize())
// iPad Safari ignores user-scalable=no: stop a pinch on the HUD zooming the page (the camera handles its own pinch)
for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, (e) => e.preventDefault())

// Loading screen (inline in index.html): fill its bar and fade it out once the first frames are up.
const splash = document.getElementById('splash')
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    document.getElementById('splash-fill')?.style.setProperty('width', '100%')
    setTimeout(() => {
      splash?.style.setProperty('opacity', '0')
      setTimeout(() => splash?.remove(), 350)
    }, 250)
  }),
)

// Dev shortcuts: ?hole=3 practises a hole straight away; ?round starts a round.
if (design) game.practise(8)
else if (params.has('hole')) game.practise(Math.max(0, Math.min(8, Number(params.get('hole')) - 1)))
else if (params.has('round')) game.playRound()

// Dev only: lets test scripts inspect and steer the game.
if (import.meta.env.DEV) Object.assign(window, { game })

// Offline: sw.js (emitted by the build) precaches the whole game. Needs https or localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
