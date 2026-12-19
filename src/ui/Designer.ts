import { PLOT, type HoleDef, type ObstacleDef } from '../course/Holes'

/** localStorage key for the single current draft (a HoleDef as JSON). */
export const DESIGN_KEY = 'ccg:design'

const CHARS = ',#.123456789^v<>~LToabcdefghi'
const isFlat = (ch: string | undefined) => !!ch && (ch === '.' || (ch >= '1' && ch <= '9'))
/** Ground a bumper or wall may stand on: anything that is not rough, wall, water or lava. */
const isLane = (ch: string | undefined) => !!ch && !',#~Labcdefghi'.includes(ch)

/** The error text for the player, or null when the hole is playable. Never throws. */
export function validate(def: HoleDef): string | null {
  const map = def?.map
  if (!Array.isArray(map) || map.length !== PLOT || map.some((r) => typeof r !== 'string' || r.length !== PLOT)) return `The map must be ${PLOT} rows of ${PLOT} tiles.`
  const at = (c: number, r: number) => map[r]?.[c]
  if (map.some((r) => [...r].some((ch) => !CHARS.includes(ch)))) return 'The map has a tile the game does not know.'
  for (const [ch, name] of [['T', 'tee'], ['o', 'cup']]) {
    const spots = map.flatMap((row, r) => [...row].flatMap((x, c) => (x === ch ? [[c, r]] : [])))
    if (spots.length !== 1) return spots.length ? `Place only one ${name}.` : `Place a ${name}.`
    const [c, r] = spots[0]
    if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => isFlat(at(c + dc, r + dr)))) return `The ${name} needs a flat lane tile beside it.`
  }
  if (typeof def.name !== 'string' || !def.name.trim()) return 'Give the hole a name.'
  if (!Number.isInteger(def.par) || def.par < 2 || def.par > 6) return 'Par must be a whole number from 2 to 6.'
  if (!Array.isArray(def.obstacles)) return 'The obstacles are missing.'
  for (const o of def.obstacles) {
    if (o.kind !== 'bumper' && o.kind !== 'angled') continue
    if (!isLane(at(Math.floor(o.at?.[0]), Math.floor(o.at?.[1])))) return 'Bumpers and angled walls must stand on lane tiles.'
  }
  return null
}

/** A fresh hole: rough border, a ring of walls, lane inside, tee at the bottom and cup at the top. */
export function starter(): HoleDef {
  const map = Array.from({ length: PLOT }, (_, r) =>
    Array.from({ length: PLOT }, (_, c) => {
      const edge = Math.min(r, c, PLOT - 1 - r, PLOT - 1 - c)
      return edge === 0 ? ',' : edge === 1 ? '#' : r === 12 && c === 8 ? 'T' : r === 3 && c === 8 ? 'o' : '.'
    }).join(''),
  )
  return { name: 'My hole', par: 3, aim: 90, map, obstacles: [], shots: [] }
}

/** The saved draft if present and valid, else null. */
export function loadDesign(): HoleDef | null {
  try {
    const def = JSON.parse(localStorage.getItem(DESIGN_KEY) ?? 'null') as HoleDef | null
    return def && !validate(def) ? def : null
  } catch {
    return null
  }
}

type Ob = Extract<ObstacleDef, { kind: 'bumper' | 'angled' }>
type Tool = { label: string; key: string; cls?: string }
const TOOLS: Tool[] = [
  { label: 'Lane', key: '.' },
  { label: 'Raised 1', key: '1' },
  { label: 'Raised 2', key: '2' },
  { label: 'Raised 3', key: '3' },
  { label: 'Raised 4', key: '4' },
  { label: 'Slope \u2191', key: '^' },
  { label: 'Slope \u2193', key: 'v' },
  { label: 'Slope \u2190', key: '<' },
  { label: 'Slope \u2192', key: '>' },
  { label: 'Wall', key: '#' },
  { label: 'Rough', key: ',' },
  { label: 'Water', key: '~' },
  { label: 'Lava', key: 'L' },
  { label: 'Tee', key: 'T' },
  { label: 'Cup', key: 'o' },
  { label: 'Bumper', key: 'bumper' },
  { label: 'Angled wall', key: 'angled' },
]
const GLYPH: Record<string, string> = { '^': '\u2191', v: '\u2193', '<': '\u2190', '>': '\u2192', T: 'T', o: '\u25cf' }

const div = (cls: string, parent?: HTMLElement) => {
  const e = document.createElement('div')
  e.className = cls
  parent?.append(e)
  return e
}

export class Designer {
  private root: HTMLElement
  private grid: HTMLElement
  private name: HTMLInputElement
  private par: HTMLSelectElement
  private msg: HTMLElement
  private copy: HTMLTextAreaElement
  private cells: HTMLElement[] = []
  private tools = new Map<string, HTMLButtonElement>()
  private tool = '.'
  private map: string[][]
  private obstacles: Ob[]
  private painting = false
  private last = -1

  constructor(parent: HTMLElement) {
    const d = loadDesign() ?? starter()
    this.map = d.map.map((r) => [...r])
    this.obstacles = d.obstacles.filter((o): o is Ob => o.kind === 'bumper' || o.kind === 'angled')

    const root = (this.root = div('screen designer', parent))
    root.hidden = true
    const panel = div('panel', root)
    const head = div('head', panel)
    head.innerHTML = '<h2>Design a hole</h2>'
    const button = (label: string, cls: string, fn: () => void, to: HTMLElement) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = cls
      b.textContent = label
      b.onclick = fn
      to.append(b)
      return b
    }
    button('Back', 'btn alt', () => this.close(), head)

    const body = div('dz-body', panel)
    this.grid = div('dz-grid', body)
    for (let i = 0; i < PLOT * PLOT; i++) {
      const c = div('dz-tile', this.grid)
      c.dataset.i = String(i)
      this.cells.push(c)
    }
    // touch-action: none is in the CSS; elementFromPoint because touch keeps sending moves to the first target
    this.grid.onpointerdown = (e) => {
      e.preventDefault()
      this.painting = true
      this.last = -1
      this.paint(e.target as Element)
    }
    this.grid.onpointermove = (e) => this.painting && this.paint(document.elementFromPoint(e.clientX, e.clientY))
    const stop = () => (this.painting = false)
    addEventListener('pointerup', stop)
    addEventListener('pointercancel', stop)

    const side = div('dz-side', body)
    const pal = div('dz-palette', side)
    pal.setAttribute('role', 'group')
    pal.setAttribute('aria-label', 'Tools')
    for (const t of TOOLS) this.tools.set(t.key, button(t.label, 'btn alt', () => this.pick(t.key), pal))

    const field = (label: string, input: HTMLElement) => {
      const l = document.createElement('label')
      l.textContent = label
      l.append(input)
      side.append(l)
    }
    this.name = document.createElement('input')
    this.name.maxLength = 24
    this.name.value = d.name
    this.name.oninput = () => this.save()
    field('Name', this.name)
    this.par = document.createElement('select')
    for (let n = 2; n <= 6; n++) this.par.add(new Option(String(n), String(n)))
    this.par.value = String(d.par)
    this.par.onchange = () => this.save()
    field('Par', this.par)

    const row = div('row', side)
    button('Test play', 'btn', () => this.test(), row)
    button('Copy as text', 'btn alt', () => void this.copyText(), row)
    button('Clear', 'btn alt', () => this.clear(), row)
    this.msg = div('dz-msg', side)
    this.msg.setAttribute('role', 'status')
    this.copy = document.createElement('textarea')
    this.copy.className = 'dz-copy'
    this.copy.readOnly = true
    this.copy.hidden = true
    this.copy.setAttribute('aria-label', 'Hole as text')
    side.append(this.copy)

    this.pick('.')
    this.render()
  }

  get isOpen() {
    return !this.root.hidden
  }

  open() {
    this.root.hidden = false
  }

  close() {
    this.root.hidden = true
  }

  private pick(key: string) {
    this.tool = key
    for (const [k, b] of this.tools) b.setAttribute('aria-pressed', String(k === key))
  }

  private def(): HoleDef {
    const map = this.map.map((r) => r.join(''))
    const find = (ch: string) => {
      const i = map.findIndex((r) => r.includes(ch))
      return [map[i]?.indexOf(ch) ?? 0, i] as const
    }
    const [tc, tr] = find('T')
    const [cc, cr] = find('o')
    return {
      name: this.name.value.trim(),
      par: Number(this.par.value),
      aim: Math.round((Math.atan2(tr - cr, cc - tc) * 180) / Math.PI),
      map,
      obstacles: this.obstacles.map((o) => structuredClone(o)),
      shots: [],
    }
  }

  private save() {
    try {
      localStorage.setItem(DESIGN_KEY, JSON.stringify(this.def()))
    } catch {
      // private mode or full: the draft lives on in memory
    }
    this.msg.textContent = ''
  }

  private paint(target: Element | null) {
    const i = Number((target?.closest('[data-i]') as HTMLElement | null)?.dataset.i ?? -1)
    if (i < 0 || i === this.last) return
    this.last = i
    const [c, r] = [i % PLOT, Math.floor(i / PLOT)]
    const here = this.obstacles.findIndex((o) => Math.floor(o.at[0]) === c && Math.floor(o.at[1]) === r)
    // replace, add (here < 0) or remove (no `ob`) the obstacle on this tile
    const put = (ob?: Ob) => this.obstacles.splice(here < 0 ? this.obstacles.length : here, here < 0 ? 0 : 1, ...(ob ? [ob] : []))
    const t = this.tool
    if (t === 'bumper' || t === 'angled') {
      const ch = this.map[r][c]
      if (!isLane(ch) || ch === 'T' || ch === 'o') return
      const old = this.obstacles[here]
      const at: [number, number] = [c + 0.5, r + 0.5]
      if (t === 'bumper') put(old?.kind === 'bumper' ? undefined : { kind: 'bumper', at })
      else if (old?.kind === 'angled' && old.angle === 45) old.angle = -45
      else put(old?.kind === 'angled' ? undefined : { kind: 'angled', at, length: 2, angle: 45 })
    } else {
      // one tee and one cup: painting it elsewhere turns the old one back into lane
      if (t === 'T' || t === 'o') this.map.forEach((row, y) => row.forEach((x, k) => x === t && (this.map[y][k] = '.')))
      this.map[r][c] = t
      if (here >= 0 && (!isLane(t) || t === 'T' || t === 'o')) put()
    }
    this.render()
    this.save()
  }

  private render() {
    this.map.forEach((row, r) =>
      row.forEach((ch, c) => {
        const e = this.cells[r * PLOT + c]
        e.dataset.t = ch
        e.textContent = GLYPH[ch] ?? ''
        e.style.background = ch >= '1' && ch <= '9' ? `hsl(100 50% ${54 + Number(ch) * 8}%)` : ''
      }),
    )
    this.grid.querySelectorAll('.dz-ob').forEach((e) => e.remove())
    for (const o of this.obstacles) {
      const e = div(o.kind === 'bumper' ? 'dz-ob dz-bumper' : 'dz-ob dz-angled', this.grid)
      e.style.left = `${(o.at[0] / PLOT) * 100}%`
      e.style.top = `${(o.at[1] / PLOT) * 100}%`
      if (o.kind === 'angled') e.style.rotate = `${-o.angle}deg`
    }
  }

  private test() {
    this.msg.textContent = ''
    const def = this.def()
    const err = validate(def)
    if (err) {
      this.msg.textContent = err
      return
    }
    this.save()
    location.search = 'design'
  }

  private async copyText() {
    // pretty JSON: every map row and every [x, z] pair stays on one line
    const text = JSON.stringify(this.def(), null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]')
    try {
      await navigator.clipboard.writeText(text)
      this.copy.hidden = true
      this.msg.textContent = 'Copied.'
    } catch {
      this.copy.hidden = false
      this.copy.value = text
      this.copy.select()
      this.msg.textContent = 'Could not copy: select the text below and copy it.'
    }
  }

  private clear() {
    if (!confirm('Clear this hole and start again?')) return
    const d = starter()
    this.map = d.map.map((r) => [...r])
    this.obstacles = []
    this.name.value = d.name
    this.par.value = String(d.par)
    this.copy.hidden = true
    this.render()
    this.save()
  }
}
