import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { NullEngine, Scene } from '@babylonjs/core'

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
const { HOLES } = await server.ssrLoadModule('/src/course/Holes.ts')
const { HoleField, makeFields, buildCourse, parseMap } = await server.ssrLoadModule('/src/course/Course.ts')
const { makeMaterials } = await server.ssrLoadModule('/src/course/Textures.ts')
const { Ball, STEP, CUP_SPEED, R, replay } = await server.ssrLoadModule('/src/game/Ball.ts')
const { powerFor, band } = await server.ssrLoadModule('/src/game/Shot.ts')
const { validate, starter } = await server.ssrLoadModule('/src/ui/Designer.ts')
const { label, MAX_STROKES } = await server.ssrLoadModule('/src/game/Score.ts')
after(() => server.close())

/** A ball on a hole's tee (or a given spot), stepped until it settles. */
function roll(hole, angle, power, { at = hole.tee, t = 0, seconds = 20, grip = 1 } = {}) {
  const ball = new Ball()
  ball.grip = grip
  const events = []
  ball.onEvent = (e) => events.push(e)
  ball.place(at.x, at.y, at.z)
  ball.shoot((angle * Math.PI) / 180, power)
  const path = []
  for (let n = 0; n < seconds / STEP && !ball.atRest && !['cup', 'water', 'out'].includes(ball.state); n++) {
    ball.step(hole, (t += STEP))
    path.push([ball.x, ball.z, ball.state])
  }
  return { ball, events, path }
}

test('pull length gives the power and its colour band', () => {
  const side = 800 // shorter screen side
  assert.equal(powerFor(0, 1200, side), 0)
  assert.equal(powerFor(0.35 * side, 1200, side), 1)
  assert.equal(powerFor(0.35 * side * 3, 1200, side), 1, 'capped at 100%')
  assert.equal(powerFor(0.35 * side * 0.5, side, 1200), 0.5, 'uses the shorter side either way round')
  assert.equal(band(0.1), 'green')
  assert.equal(band(0.4), 'green')
  assert.equal(band(0.41), 'yellow')
  assert.equal(band(0.75), 'yellow')
  assert.equal(band(0.76), 'red')
  assert.equal(band(1), 'red')
})

test('every hole map is 16 wide and at least 16 deep, with exactly one tee and one cup', () => {
  assert.equal(HOLES.length, 9)
  for (const h of HOLES) {
    assert(h.map.length >= 16, h.name)
    for (const row of h.map) assert.equal(row.length, 16, `${h.name}: "${row}"`)
    const all = h.map.join('')
    assert.equal(all.split('T').length - 1, 1, `${h.name} tees`)
    assert.equal(all.split('o').length - 1, 1, `${h.name} cups`)
    assert.match(all, /^[,#.1-9^v<>~LToa-i]+$/, `${h.name} uses only map characters`)
  }
})

test('the holes cover the 3 × 3 course without gaps, overlap only over rough, and never touch', () => {
  const fields = makeFields()
  const shown = (x, z) => {
    const here = fields.flatMap((f) => (f.tileAt(x, z) ? [{ f, t: f.tileAt(x, z) }] : []))
    return here.find(({ t }) => t.kind !== 'rough') ?? here[0]
  }
  for (let x = -23.5; x < 24; x++)
    for (let z = -23.5; z < 24; z++) {
      const here = fields.filter((f) => f.tileAt(x, z))
      assert(here.length, `nothing at ${x}, ${z}`)
      assert(here.filter((f) => f.tileAt(x, z).kind !== 'rough').length <= 1, `two holes at ${x}, ${z}`)
      const s = shown(x, z)
      if (s.t.kind === 'rough') continue
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = shown(x + dx, z + dz)
        assert(!n || n.t.kind === 'rough' || n.f === s.f, `${s.f.def.name} touches ${n?.f.def.name} at ${x}, ${z}`)
      }
    }
})

test('slopes run between the flat lanes at either end; walls stand above the lanes beside them', () => {
  const tiles = parseMap([',#.>>4#,', ...Array(15).fill(',,,,,,,,,,,,,,,,')].map((r) => r.padEnd(16, ',')))
  const [wall, flat, a, b, top, wall2] = tiles.slice(1, 7)
  assert.equal(flat.h0, 0)
  assert.deepEqual([a.h0, a.h1, b.h0, b.h1], [0, 0.5, 0.5, 1])
  assert.equal(top.h0, 1)
  assert.equal(wall.h0, 0.5)
  assert.equal(wall2.h0, 1.5)
})

test('a ball on flat ground slows to a stop', () => {
  const hole = new HoleField(0)
  const { ball } = roll(hole, 0, 0.2)
  assert(ball.atRest)
  assert(ball.x > hole.tee.x + 1, 'it travelled')
})

test('carpet (less grip) rolls further than grass', () => {
  const hole = new HoleField(0)
  const grass = roll(hole, 0, 0.12).ball.x
  const carpet = roll(hole, 0, 0.12, { grip: 0.6 }).ball.x
  assert(carpet > grass + 0.3, `carpet ${carpet} vs grass ${grass}`)
})

test('a red-power shot never passes through a wall', () => {
  // Full power at every angle from the first tee: the ball must stay inside the walled lane.
  const hole = new HoleField(0)
  for (let a = 0; a < 360; a += 7) {
    const { path } = roll(hole, a, 1, { seconds: 8 })
    for (const [x, z, state] of path) {
      if (state === 'cup') break
      const tile = hole.tileAt(x, z)
      assert(tile && tile.kind === 'lane', `angle ${a}: ball reached ${tile?.kind ?? 'nothing'} at ${(x - hole.ox).toFixed(2)}, ${(hole.oz - z).toFixed(2)}`)
    }
  }
})

test('the loop always carries the ball round to the block west of the way in, and it stays out of the water', () => {
  const hole = new HoleField(3)
  for (const power of [0.3, 0.45, 0.7, 1]) {
    const { ball, path } = roll(hole, -90, power)
    assert(path.some(([, , s]) => s === 'script'), `power ${power} reached the loop`)
    const [x, z] = [ball.x - hole.ox, hole.oz - ball.z]
    assert(ball.atRest && ball.state !== 'water', `power ${power} ended ${ball.state}`)
    assert(x > 11 && x < 12 && z > 9 && z < 14, `power ${power} came to rest at ${x.toFixed(2)}, ${z.toFixed(2)}`)
  }
})

test('a slow ball drops into the cup; a fast one lips out', () => {
  const hole = new HoleField(0)
  const { cup } = hole
  for (const [speed, sinks] of [[CUP_SPEED * 0.6, true], [CUP_SPEED * 2.2, false]]) {
    const ball = new Ball()
    const events = []
    ball.onEvent = (e) => events.push(e)
    ball.place(cup.x - 0.6, cup.y, cup.z)
    ball.vx = speed
    let t = 0
    // no friction-free tricks: roll straight over the middle of the cup
    for (let n = 0; n < 240 && ball.state !== 'cup'; n++) ball.step(hole, (t += STEP))
    assert.equal(ball.state === 'cup', sinks, `${speed.toFixed(2)} m/s`)
    if (!sinks) assert(events.includes('lip'))
  }
})

test('the drawbridge carries the ball when down and drops it in the moat when up', () => {
  const hole = new HoleField(4)
  const [down, up] = [0, 3.5]
  const deck = hole.world([12.5, 7])
  assert.equal(hole.ground(deck.x, deck.z, down).h, 0)
  assert(hole.ground(deck.x, deck.z, up).h < -0.2)
})

test('the crazy cube only swallows the ball while its middle opening faces the tee', () => {
  const hole = new HoleField(8)
  const [, , time] = hole.def.shots[0]
  assert(replay(hole, [[-3, 0.25, time]]).holed)
  assert(!replay(hole, [[-3, 0.25, time + 3]]).holed, 'a quarter turn later the opening has gone')
})

test('recorded shots sink every hole within par', () => {
  for (const [i, h] of HOLES.entries()) {
    assert(h.shots.length > 0, `${h.name} has recorded shots`)
    const r = replay(new HoleField(i), h.shots)
    assert(r.holed, `${h.name}: not holed after ${r.strokes} strokes`)
    assert(r.strokes <= h.par, `${h.name}: ${r.strokes} strokes, par ${h.par}`)
  }
})

test('score labels and the ten-stroke limit', () => {
  assert.equal(label(1, 3), 'Hole in one!')
  assert.equal(label(2, 3), 'Birdie')
  assert.equal(label(3, 3), 'Par')
  assert.equal(label(5, 3), 'Double bogey')
  assert.equal(label(MAX_STROKES + 1, 3), 'Picked up')
})

test('the whole course builds under NullEngine', () => {
  const engine = new NullEngine()
  try {
    const scene = new Scene(engine)
    const fields = makeFields()
    const meshes = buildCourse(scene, makeMaterials(scene), fields)
    assert(meshes.length > 5)
    assert(scene.meshes.length < 400, `${scene.meshes.length} meshes: keep draw calls low`)
    assert.equal(R, 0.125)
  } finally {
    engine.dispose()
  }
})

test('the designer accepts every real hole that fits one plot and the starter, and rejects broken maps', () => {
  for (const h of HOLES.filter((h) => h.map.length === 16)) assert.equal(validate(h), null, h.name)
  assert.equal(validate(starter()), null)
  const bad = (edit) => validate({ ...starter(), map: starter().map.map(edit) })
  assert.match(bad((r, i) => (i === 5 ? r.replace('.', 'T') : r)), /only one tee/)
  assert.match(bad((r) => r.replace('o', '#')), /Place a cup/)
  // the cup is at column 8 of row 3: wall in all four tiles beside it
  const boxed = starter().map.map((r, i) => (i === 3 ? r.slice(0, 7) + '#o#' + r.slice(10) : i === 2 || i === 4 ? r.slice(0, 8) + '#' + r.slice(9) : r))
  assert.match(validate({ ...starter(), map: boxed }), /cup needs a flat lane/)
  assert.match(validate({ ...starter(), name: ' ' }), /name/)
  assert.match(validate({ ...starter(), obstacles: [{ kind: 'bumper', at: [0.5, 0.5] }] }), /lane tiles/)
})
