import { HOLES } from '../course/Holes'

/** After this many strokes the ball is picked up and the hole scores one more. */
export const MAX_STROKES = 10

/** The name for a hole's score against its par. */
export function label(strokes: number, par: number) {
  if (strokes > MAX_STROKES) return 'Picked up'
  if (strokes === 1) return 'Hole in one!'
  const d = strokes - par
  const names: Record<number, string> = { [-3]: 'Albatross!', [-2]: 'Eagle!', [-1]: 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' }
  return names[d] ?? `+${d}`
}

const PAR = HOLES.map((h) => h.par)
export const COURSE_PAR = PAR.reduce((a, b) => a + b, 0)

interface Saved {
  best?: number
  holes: Record<number, number>
}

function load(key: string): Saved {
  try {
    return { holes: {}, ...JSON.parse(localStorage.getItem(key) ?? '{}') }
  } catch {
    return { holes: {} }
  }
}

/** One round's card, plus best rounds and per-hole records kept in localStorage ("ccg" for the meadow course). */
export class Score {
  /** strokes per hole (null until played) */
  holes: (number | null)[] = PAR.map(() => null)
  readonly key: string
  saved: Saved

  constructor(key = 'ccg') {
    this.key = key
    this.saved = load(key)
  }

  get total() {
    return this.holes.reduce<number>((a, b) => a + (b ?? 0), 0)
  }

  /** Total against par for the holes played so far. */
  get toPar() {
    return this.holes.reduce<number>((a, b, i) => a + (b === null ? 0 : b - PAR[i]), 0)
  }

  /** Record a finished hole; returns true for a new hole record. */
  finish(hole: number, strokes: number) {
    this.holes[hole] = strokes
    const best = this.saved.holes[hole]
    const record = best === undefined || strokes < best
    if (record) this.saved.holes[hole] = strokes
    this.save()
    return record
  }

  /** At the end of a full round: true for a new best round. */
  finishRound() {
    const record = this.saved.best === undefined || this.total < this.saved.best
    if (record) this.saved.best = this.total
    this.save()
    return record
  }

  private save() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.saved))
    } catch {
      // private browsing or storage full: records are a bonus
    }
  }
}
