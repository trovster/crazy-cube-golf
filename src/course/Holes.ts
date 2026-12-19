/**
 * The nine holes. Each map is 16 tiles of 1 m wide and usually 16 deep, north at the top. One character per tile:
 *
 *   ,  rough (out of bounds)       #  wall (½ m above the highest lane beside it)
 *   .  lane at level 0             1–9  lane at that level (one level = ¼ m)
 *   ^ v  slope north–south         < >  slope west–east (heights run between the flat tiles at either end)
 *   ~  water (a stroke)            L  lava (out of bounds)
 *   a–i  rock at level 1–9 (out of bounds: scenery such as the volcano's cone)
 *   T  tee                         o  cup (both take the level of the flat lane beside them)
 *
 * Obstacle and shot positions use map units: x = columns from the west edge, z = rows from the north edge
 * (tile centres are on the halves). Moving obstacles are pure functions of the hole clock, so shots replay exactly.
 */

export type Pt = [x: number, z: number]

export type ObstacleDef =
  | { kind: 'windmill'; hub: Pt; height: number; period: number }
  | { kind: 'bumper'; at: Pt }
  | { kind: 'angled'; at: Pt; length: number; angle: number }
  | { kind: 'loop'; at: Pt }
  | { kind: 'drawbridge'; x0: number; x1: number; hinge: number; length: number; period: number }
  | { kind: 'pipe'; mouth: Pt; exit: Pt; heading: number; speed: number }
  | { kind: 'jump'; x0: number; x1: number; lip: number; pad: number }
  | { kind: 'volcano'; at: Pt }
  | { kind: 'cube'; at: Pt; size: number; chutes: (Pt | 'cup')[] }

/** A shot that the tests replay: aim in degrees (0 = east, 90 = north), power 0–1, and the earliest hole time to play it. */
export type RecordedShot = [angle: number, power: number, time: number]

export interface HoleDef {
  name: string
  /** one line on how to play it, shown on the intro card and under the hole's name */
  tip?: string
  par: number
  /** Which way the camera faces on the tee, in degrees (0 = east, 90 = north). */
  aim: number
  map: string[]
  /**
   * Rows the map starts north of its plot, reaching over rough in the plot beyond (which must be rough there). A map
   * may also run deeper than 16 rows, south into the next plot's rough.
   */
  north?: number
  obstacles: ObstacleDef[]
  shots: RecordedShot[]
}

const rough = ',,,,,,,,,,,,,,,,'

export const HOLES: HoleDef[] = [
  {
    name: 'Tee Off',
    tip: 'Press on the ball, pull back to aim, let go.',
    par: 2,
    aim: 0,
    map: [
      rough, rough, rough, rough, rough, rough,
      ',##############,',
      ',#.....>1<.#..#,',
      ',#.T...>1<..o.#,',
      ',#..#..>1<....#,',
      ',##############,',
      rough, rough, rough, rough, rough,
    ],
    obstacles: [],
    shots: [[0, 0.4, 0]],
  },
  {
    name: 'The Windmill',
    tip: 'Time your putt to slip between the turning sails.',
    par: 3,
    aim: 0,
    map: [
      rough, rough, rough, rough, rough,
      ',,,,,,,,,,#####,',
      ',#########....#,',
      ',#44444###....#,',
      ',#4T444444...o#,',
      ',#44444###....#,',
      ',#########....#,',
      ',,,,,,,,,,#####,',
      rough, rough, rough, rough,
    ],
    obstacles: [{ kind: 'windmill', hub: [6.85, 8.5], height: 1.75, period: 8 }],
    shots: [[0, 0.45, 0]],
  },
  {
    name: 'Corner Pocket',
    tip: 'Bank off the angled wall into the long lane.',
    par: 3,
    aim: 0,
    map: [
      rough,
      ',##############,',
      ',#............#,',
      ',#T...........#,',
      ',#............#,',
      ',##########...#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#.o.#,',
      ',,,,,,,,,,#####,',
      rough,
    ],
    obstacles: [
      { kind: 'angled', at: [13, 3], length: 3.4, angle: -45 },
      { kind: 'bumper', at: [11.4, 4.1] },
      { kind: 'bumper', at: [13.1, 6.6] },
      { kind: 'bumper', at: [11.6, 9.2] },
    ],
    shots: [[-54, 1, 0], [-14, 0.25, 7.96]],
  },
  {
    name: 'Loop-the-Loop',
    tip: 'Roll onto the loop and it carries you round to the right.',
    par: 3,
    aim: -90,
    map: [
      ',,,,,,,,,,#####,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#.T.#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,##.##,',
      ',,,,,,,,,,#~~~#,',
      ',,,,,,,,,,#~~~#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#.#.#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#..o#,',
      ',,,,,,,,,,#####,',
      rough,
    ],
    obstacles: [{ kind: 'loop', at: [12.5, 8] }],
    shots: [[-90, 0.45, 0], [-41, 0.2, 12]],
  },
  {
    name: 'The Drawbridge',
    tip: 'Cross while the drawbridge is down.',
    par: 3,
    aim: -90,
    map: [
      ',,,,,,,,,,#####,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#.T.#,',
      ',,,,,,,,,,#...#,',
      ',,,,,,,,,,#...#,',
      ',##########...#,',
      ',#~~~~~~~~~~~~#,',
      ',#~~~~~~~~~~~~#,',
      ',##########...#,',
      ',##########...#,',
      ',#............#,',
      ',#............#,',
      ',#.o..........#,',
      ',#............#,',
      ',##############,',
      rough,
    ],
    obstacles: [{ kind: 'drawbridge', x0: 11, x1: 14, hinge: 8, length: 2, period: 6 }],
    shots: [[-56, 0.95, 0], [-146, 0.3, 7.6]],
  },
  {
    name: 'Pipe Dream',
    tip: 'The middle pipe comes out right by the cup.',
    par: 3,
    aim: 180,
    map: [
      rough,
      ',##############,',
      ',#............#,',
      ',#............#,',
      ',#.....########,',
      ',#.....6666666#,',
      ',#.....#666666#,',
      ',#.o...66666T6#,',
      ',#.....#666666#,',
      ',#.....6666666#,',
      ',#.....########,',
      ',#............#,',
      ',#............#,',
      ',#............#,',
      ',##############,',
      rough,
    ],
    obstacles: [
      { kind: 'pipe', mouth: [7.5, 5.5], exit: [12.5, 2.5], heading: 180, speed: 1.4 },
      { kind: 'pipe', mouth: [7.5, 7.5], exit: [5.6, 7.5], heading: 180, speed: 1.3 },
      { kind: 'pipe', mouth: [7.5, 9.5], exit: [12.5, 12.5], heading: 180, speed: 1.4 },
    ],
    shots: [[126, 0.4, 0], [156, 0.1, 7.02]],
  },
  {
    name: 'The Big Jump',
    tip: 'Full power off the ramp to clear the water.',
    par: 3,
    aim: 90,
    // the landing green runs three rows into the volcano's plot, leaving a row of rough below the volcano
    north: 4,
    map: [
      rough,
      ',,,,,,,,#######,',
      ',,,,,,,,#22222#,',
      ',,,,,,,,#22222#,',
      ',,,,,,,,#22222#,',
      ',,,,,,,,#22o22#,',
      ',,,,,,,,#22222#,',
      ',,,,,,,,#22222#,',
      ',,,~~~~~~~~~~~~,',
      ',,,~~~~~~~~~~~~,',
      ',,,~~~~~~~~~~~~,',
      ',,,,,,,,,#4444#,',
      ',,,,,,,,,#4444#,',
      ',,,,,,,,,#4444#,',
      ',,,,,,,,,#4444#,',
      ',,,,,,,,,#4444#,',
      ',,,,,,,,,#44T4#,',
      ',,,,,,,,,######,',
      rough, rough,
    ],
    obstacles: [{ kind: 'jump', x0: 10, x1: 14, lip: 11, pad: 2 }],
    shots: [[90, 1, 0], [-113, 0.19, 8]],
  },
  {
    name: 'The Volcano',
    tip: 'Climb to the crater. Too soft rolls back down.',
    par: 3,
    aim: 90,
    // four rows into the first hole's plot: one row of rough from its wall
    north: 4,
    map: [
      ',,,abbccLccbba,,',
      ',,abcddeLeddcba,',
      ',,bcde#####edcb,',
      ',abdef#888#fedba',
      ',bcdfg#^^^#gfdcb',
      ',bcefh#^^^#hfecb',
      'LLLLLL#4o4#LLLLL',
      ',bcefh#vvv#hfecb',
      ',bcdfg#666#gfdcb',
      ',abdef#^^^#fedba',
      ',,bcde#^^^#edcb,',
      ',,abcd#^^^#dcba,',
      ',,,abb#^^^#bba,,',
      ',,,,,a#...#a,,,,',
      ',,,,,,#.T.#,,,,,',
      ',,,,,,#####,,,,,',
    ],
    obstacles: [{ kind: 'volcano', at: [8.5, 6.5] }],
    shots: [[42, 0.9, 0]],
  },
  {
    name: 'The Crazy Cube',
    tip: 'Wait for the gold door: it drops straight into the cup.',
    par: 3,
    aim: 0,
    map: [
      rough,
      ',,,,,,,,,,,#####',
      ',,,,,,,,,,,#...#',
      ',,,,,,,,,,,#...#',
      ',,,,,,,,,,,#...#',
      ',,,,,#######.#.#',
      '######.....#...#',
      '#..........#...#',
      '#.T........#.o.#',
      '#..........#...#',
      '######.....#...#',
      ',,,,,#######.#.#',
      ',,,,,,,,,,,#...#',
      ',,,,,,,,,,,#...#',
      ',,,,,,,,,,,#...#',
      ',,,,,,,,,,,#####',
    ],
    obstacles: [{ kind: 'cube', at: [8.5, 8.5], size: 3, chutes: [[13.5, 2.6], 'cup', [13.5, 14.4]] }],
    shots: [[-3, 0.25, 10.5]],
  },
]

/** Where each hole's plot sits in the 3 × 3 course: a clockwise spiral that finishes in the middle. */
export const PLOTS: Pt[] = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1], [1, 1]]
export const PLOT = 16
