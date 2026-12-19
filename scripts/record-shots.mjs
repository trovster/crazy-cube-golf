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
for (let depth = 1; depth <= par; depth++) {
  const wins = []
  const next = []
  for (const node of beam) {
    const waits = period ? Array.from({ length: Math.round(period / 0.25) }, (_, i) => i * 0.25) : [0]
    for (const angle of aims(node.ball))
      for (let power = 0.1; power <= 1.0001; power += 0.05)
        for (const w of waits) {
          const shots = [...node.shots, [angle, round(power), round(node.t + w)]]
          const r = replay(hole, shots)
          if (r.holed && r.strokes <= par) wins.push({ shots, strokes: r.strokes })
          else if (!r.holed && r.strokes === depth) next.push({ shots, ball: { x: r.ball.x, y: r.ball.y, z: r.ball.z }, t: r.t, d: Math.hypot(r.ball.x - hole.cup.x, r.ball.z - hole.cup.z) + Math.abs(r.ball.y - hole.cup.y) * 4 })
        }
  }
  if (wins.length) {
    const best = wins.map((w) => ({ ...w, score: robustness(w.shots) * 10 - w.strokes })).sort((a, b) => b.score - a.score)[0]
    console.log(`// ${name}: ${best.strokes} strokes (par ${par}), ${wins.length} winning lines, robustness ${Math.floor(best.score / 10)}/4`)
    console.log(`    shots: ${JSON.stringify(best.shots)},`)
    await server.close()
    process.exit(0)
  }
  // keep the closest distinct spots
  const seen = new Set()
  beam = next.sort((a, b) => a.d - b.d).filter((n) => {
    const key = `${Math.round(n.ball.x * 3)},${Math.round(n.ball.z * 3)}`
    return !seen.has(key) && seen.add(key)
  }).slice(0, BEAM)
  console.error(`depth ${depth}: no hole-out; best spots ${beam.map((n) => n.d.toFixed(2)).join(' ')}`)
}
console.log(`// ${name}: no line within par found`)
await server.close()
process.exit(1)
