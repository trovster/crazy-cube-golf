/**
 * Finds recorded shots for a hole: a small beam search over aim, power and waiting time (for moving obstacles) that
 * sinks the ball within par, preferring shots whose near neighbours also go in. Prints a `shots:` line for Holes.ts.
 *
 *   node scripts/record-shots.mjs <hole 1–9> [period s, 0 = nothing moves] [aim spread °] [aim step °]
 */
import { createServer } from 'vite'

const [hole1, period = 0, spread = 70, step = 2] = process.argv.slice(2).map(Number)
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
const { HoleField } = await server.ssrLoadModule('/src/course/Course.ts')
const { replay } = await server.ssrLoadModule('/src/game/Ball.ts')
const hole = new HoleField(hole1 - 1)
const { par, aim, name } = hole.def
const BEAM = 8
const round = (v, k = 100) => Math.round(v * k) / k

/** Aims to try from a spot: round the hole's direction and round the line to the cup. */
function aims(ball) {
  const toCup = (Math.atan2(hole.cup.z - ball.z, hole.cup.x - ball.x) * 180) / Math.PI
  const set = new Set()
  for (const c of [aim, toCup]) for (let d = -spread; d <= spread; d += step) set.add(round(((c + d + 540) % 360) - 180, 10))
  return [...set]
}

function robustness(shots) {
  const [a, p, t] = shots.at(-1)
  return [[1, 0], [-1, 0], [0, 0.01], [0, -0.01]].filter(([da, dp]) => replay(hole, [...shots.slice(0, -1), [a + da, p + dp, t]]).holed).length
}

let beam = [{ shots: [], ball: { ...hole.tee }, t: 0 }]
let best
for (let depth = 1; depth <= par; depth++) {
  const wins = []
  const next = []
  for (const node of beam) {
    // only the first shot is timed: later ones are played past the moving obstacle
    const waits = period && depth === 1 ? Array.from({ length: Math.round(period / 0.25) }, (_, i) => i * 0.25) : [0]
    for (const angle of aims(node.ball))
      for (let power = 0.1; power <= 1.0001; power += 0.05)
        for (const w of waits) {
          const shots = [...node.shots, [angle, round(power), round(node.t + w)]]
          const r = replay(hole, shots)
          if (r.holed && r.strokes <= par) wins.push({ shots, strokes: r.strokes })
          else if (!r.holed && r.strokes === depth) next.push({ shots, ball: { x: r.ball.x, y: r.ball.y, z: r.ball.z }, t: r.t, d: Math.hypot(r.ball.x - hole.cup.x, r.ball.z - hole.cup.z) + Math.abs(r.ball.y - hole.cup.y) * 4 })
        }
  }
  // the sturdiest line (its neighbours go in too), then the fewest strokes; a fragile one keeps the search going
  for (const w of wins.sort((a, b) => a.strokes - b.strokes).slice(0, 400)) {
    w.robust = robustness(w.shots)
    if (!best || w.robust > best.robust) best = { ...w, count: wins.length }
    if (best.robust === 4) break
  }
  if (best?.robust >= 3) break
  // keep the closest distinct spots
  const seen = new Set()
  beam = next.sort((a, b) => a.d - b.d).filter((n) => {
    const key = `${Math.round(n.ball.x * 3)},${Math.round(n.ball.z * 3)}`
    return !seen.has(key) && seen.add(key)
  }).slice(0, BEAM)
  console.error(`depth ${depth}: ${wins.length} hole-outs, sturdiest ${best?.robust ?? '-'}/4; best spots ${beam.map((n) => n.d.toFixed(2)).join(' ')}`)
}
if (best) {
  console.log(`// ${name}: ${best.strokes} strokes (par ${par}), ${best.count} winning lines, robustness ${best.robust}/4`)
  console.log(`    shots: ${JSON.stringify(best.shots)},`)
  await server.close()
  process.exit(0)
}
console.log(`// ${name}: no line within par found`)
await server.close()
process.exit(1)
