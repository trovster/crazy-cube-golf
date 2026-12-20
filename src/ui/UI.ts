import { HOLES, PLOTS } from '../course/Holes'
import { COURSE_KEY, THEMES } from '../course/Themes'
import type { Game, GameEvent, Hud } from '../game/Game'
import { Designer } from './Designer'
import { COURSE_PAR, label, Score } from '../game/Score'

const BASE = import.meta.env.BASE_URL
const fmtPar = (n: number) => (n === 0 ? 'E' : n > 0 ? `+${n}` : `\u2212${-n}`)
const plural = (n: number) => `${n} stroke${n === 1 ? '' : 's'}`
/** Colour class for strokes against par: green under, white level, orange one over, red worse. */
const tone = (n: number, par: number) => 't-' + (n < par ? 'under' : n === par ? 'par' : n === par + 1 ? 'over' : 'bad')

const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
const SPEAKER = '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/>'
const LINES = (d: string) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.5"/>`
const ICONS = {
  overview: svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="3"/>'),
  on: svg(SPEAKER + LINES('M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12')),
  off: svg(SPEAKER + LINES('M15 9l6 6m0-6l-6 6')),
  pause: svg('<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>'),
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = '', parent?: HTMLElement) {
  const e = document.createElement(tag)
  e.className = cls
  e.innerHTML = html
  parent?.append(e)
  return e
}

function btn(html: string, cls: string, fn: () => void, parent: HTMLElement) {
  const b = el('button', cls, html, parent)
  b.type = 'button'
  b.onclick = fn
  return b
}

/** Nine hotbar slots: hole number, par, and (once played) strokes and label. */
function makeSlots(parent: HTMLElement) {
  return HOLES.map((_, i) => el('div', 'slot', `<i>${i + 1}</i><span></span><b></b><small></small><em class="tag fx"></em>`, parent))
}

function fillSlots(slots: HTMLElement[], card: (number | null)[], pars: number[], cur: number, only = false) {
  slots.forEach((s, i) => {
    const n = card[i]
    s.hidden = only && i !== cur
    s.className = 'slot' + (i === cur ? ' cur' : '') + (n === null ? '' : ` done ${tone(n, pars[i])}`)
    const [, par, strokes, name] = s.children
    par.textContent = `Par ${pars[i]}`
    strokes.textContent = n === null ? '' : String(n)
    name.textContent = n === null ? '' : label(n, pars[i])
  })
}

export class UI {
  private game: Game
  private designer: Designer
  private root: HTMLElement
  private picking = false
  private timers = new Map<HTMLElement, number>()
  private best: HTMLElement
  private grid: HTMLElement
  private line1: HTMLElement
  private line2: HTMLElement
  private tip: HTMLElement
  private ov: HTMLButtonElement
  private snd: HTMLButtonElement
  private slots: HTMLElement[]
  private intro: HTMLElement
  private toast: HTMLElement
  private result: HTMLElement
  private fslots: HTMLElement[]
  private fsum: HTMLElement

  constructor(game: Game) {
    const g = (this.game = game)
    const root = (this.root = el('div', 'ui', '', document.body))
    this.designer = new Designer(root)

    // Landing page and hole picker
    const land = el('div', 'screen landing', `<img class="logo" src="${BASE}assets/ui/logo.webp" width="1100" height="560" alt="Crazy Cube Golf: square courses, chaos all round." />`, root)
    const row = el('div', 'row', '', land)
    btn('Play 9 holes', 'btn', () => g.playRound(), row)
    btn('Practise a hole', 'btn alt', () => this.pick(true), row)
    btn('Design a hole', 'btn alt', () => this.designer.open(), row)
    // The course: the same nine holes dressed differently. Choosing one reloads with it.
    const courses = el('div', 'row courses', '', land)
    courses.setAttribute('role', 'group')
    courses.setAttribute('aria-label', 'Course')
    for (const t of THEMES.filter((t) => !t.hidden)) {
      const b = btn(t.name, 'btn alt small', () => {
        localStorage.setItem(COURSE_KEY, t.id)
        location.href = location.pathname
      }, courses)
      b.title = t.blurb
      b.setAttribute('aria-pressed', String(t.id === g.theme.id))
    }
    this.best = el('p', 'best', '', land)

    const picker = el('div', 'screen picker', '', root)
    const pp = el('div', 'panel', '', picker)
    const head = el('div', 'head', '<h2>Practise a hole</h2>', pp)
    btn('Back', 'btn alt', () => this.pick(false), head)
    this.grid = el('div', 'grid', '', pp)

    // HUD
    const hud = el('div', 'hud', '', root)
    // one row, so a long hole name wraps instead of running under the buttons
    const top = el('div', 'hud-top', '', hud)
    const info = el('div', 'info panel', '', top)
    this.line1 = el('b', '', '', info)
    this.line2 = el('span', '', '', info)
    this.tip = el('small', 'tip', '', info)
    // the line along the bottom folds the panel down to just the line, and back
    const fold = btn('', 'fold', () => fold.setAttribute('aria-expanded', String(!info.classList.toggle('closed'))), info)
    fold.setAttribute('aria-label', 'Hole details')
    fold.setAttribute('aria-expanded', 'true')
    const tools = el('div', 'tools', '', top)
    // test-playing a draft: back to the designer at any time, finished or not
    const edit = () => void (location.search = 'designer')
    if (g.design) btn('Edit hole', 'btn alt edit', edit, tools)
    const tool = (name: string, icon: string, fn: () => void) => {
      const b = btn(icon, 'btn alt ib', fn, tools)
      b.setAttribute('aria-label', name)
      return b
    }
    this.ov = tool('Overview', ICONS.overview, () => g.toggleOverview())
    this.snd = tool('Sound', ICONS.on, () => g.setMuted())
    tool('Pause', ICONS.pause, () => g.pause(true))
    this.slots = makeSlots(el('div', 'slots bar', '', hud))
    this.intro = el('div', 'intro fx', '', hud)
    this.toast = el('div', 'toast fx', '', hud)

    // Practice: after holing out
    this.result = el('div', 'panel result', '<p></p>', hud)
    const rrow = el('div', 'row', '', this.result)
    btn('Play again', 'btn', () => g.practise(g.hole), rrow)
    const choose = btn('Choose hole', 'btn alt', () => {
      if (g.design) return edit()
      this.picking = true
      this.buildPicker()
      g.menu()
    }, rrow)
    btn('Menu', 'btn alt', () => this.quit(), rrow)

    // Pause
    const pause = el('div', 'screen pause', '', root)
    const pm = el('div', 'panel', '<h2>Paused</h2>', pause)
    btn('Resume', 'btn', () => g.pause(false), pm)
    if (g.design) btn('Edit hole', 'btn alt', edit, pm)
    // a round has no restart: only practice offers it
    btn('Restart hole', 'btn alt practice-only', () => (g.pause(false), g.practise(g.hole)), pm)
    btn('Quit to menu', 'btn alt', () => this.quit(), pm)

    // Final card
    const fin = el('div', 'screen final', '', root)
    const fp = el('div', 'panel', '<h2>Round complete</h2>', fin)
    this.fslots = makeSlots(el('div', 'slots', '', fp))
    this.fsum = el('p', 'sum', '', fp)
    const frow = el('div', 'row', '', fp)
    btn('Play again', 'btn', () => g.playRound(), frow)
    btn('Menu', 'btn alt', () => g.menu(), frow)

    // Buttons keep focus after a click, and Space (the shot key) would press them again.
    root.addEventListener('click', (e) => (e.target as Element).closest('button')?.blur())
    // a test-played draft has no menu to go back to: "Edit hole" returns to the designer
    if (g.design) choose.textContent = 'Edit hole'
    this.keys()
    if (new URLSearchParams(location.search).has('designer')) this.designer.open()
    g.onHud = (h) => this.render(h)
    g.onEvent = (e) => this.event(e)
    this.render(g.hud())
  }

  private keys() {
    const g = this.game
    // iOS only starts audio inside a gesture: the first tap or key press will do.
    const once = new AbortController()
    const start = () => {
      once.abort()
      void g.startSound()
    }
    addEventListener('pointerdown', start, { capture: true, signal: once.signal })
    addEventListener('keydown', start, { capture: true, signal: once.signal })
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (this.designer.isOpen) {
        if (e.key === 'Escape') this.designer.close()
        return
      }
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return
      const k = e.key.toLowerCase()
      if (k === 'c') g.toggleOverview()
      else if (k === 'm') g.setMuted()
      else if (k === 'escape' && this.picking) this.pick(false)
      else if (k === 'p' || k === 'escape') g.pause(!g.paused)
    })
  }

  /** Back to the menu: a test-played draft has none, so reload cleanly instead. */
  private quit() {
    if (this.game.design) location.href = location.pathname
    else this.game.menu()
  }

  private pick(on: boolean) {
    this.picking = on
    if (on) this.buildPicker()
    this.render(this.game.hud())
  }

  /** The nine holes laid out as they sit on the course, with saved bests. */
  private buildPicker() {
    const saved = new Score(this.game.theme.store).saved.holes
    this.grid.replaceChildren()
    HOLES.forEach((h, i) => {
      const [col, row] = PLOTS[i]
      const best = saved[i]
      const c = btn(`<span class="top"><b>${i + 1}</b><span>${h.name}</span></span><small>Par ${h.par}${best ? ` \u00b7 Best <i class="${tone(best, h.par)}">${best}</i>` : ''}</small>`, 'cell', () => this.game.practise(i), this.grid)
      c.style.gridArea = `${row + 1} / ${col + 1}`
    })
  }

  private render(h: Hud) {
    if (h.phase !== 'menu') this.picking = false
    const d = this.root.dataset
    d.screen = h.phase === 'menu' ? (this.picking ? 'picker' : 'landing') : h.phase === 'final' ? 'final' : 'hud'
    d.phase = h.phase
    d.mode = h.mode
    d.paused = String(h.paused)

    const best = new Score(this.game.theme.store).saved.best
    this.best.textContent = best === undefined ? '' : `Best round: ${best} (${fmtPar(best - COURSE_PAR)})`
    this.line1.textContent = this.game.design ? h.name : `Hole ${h.hole + 1} \u00b7 ${h.name}`
    this.line2.textContent = `Par ${h.par} \u00b7 Stroke ${h.strokes}`
    this.tip.textContent = h.tip
    this.ov.classList.toggle('on', h.overview)
    this.ov.setAttribute('aria-pressed', String(h.overview))
    this.ov.disabled = h.phase === 'flight'
    this.snd.innerHTML = h.muted ? ICONS.off : ICONS.on
    this.snd.setAttribute('aria-pressed', String(!h.muted))
    fillSlots(this.slots, h.card, h.pars, h.hole, h.mode === 'practice')
  }

  /** Show `e` for `ms` (the CSS animation fades it out), restarting if it is already up. */
  private flash(e: HTMLElement, html: string, ms: number, kind = '') {
    e.innerHTML = html
    e.dataset.kind = kind
    e.style.animationDuration = `${ms}ms`
    e.classList.remove('show')
    void e.offsetWidth
    e.classList.add('show')
    clearTimeout(this.timers.get(e))
    this.timers.set(e, window.setTimeout(() => e.classList.remove('show'), ms))
  }

  private event(e: GameEvent) {
    if (e.type === 'intro') {
      this.flash(this.intro, `<b>${e.name}</b><span>${this.game.design ? 'Your hole' : `Hole ${e.hole + 1}`} \u00b7 Par ${e.par}</span>${e.tip ? `<small>${e.tip}</small>` : ''}`, e.tip ? 2600 : 1800)
    } else if (e.type === 'penalty') {
      this.flash(this.toast, `<b>${e.text}</b>`, 1600, 'pen')
    } else if (e.type === 'holed') {
      const record = e.record ? '<span>New hole record</span>' : ''
      this.flash(this.toast, `<b>${e.label}</b>${record}`, 1600, 'big')
      this.flash(this.slots[e.hole].querySelector<HTMLElement>('.tag')!, e.label, 3000)
      this.result.firstElementChild!.innerHTML = `<b>${e.label}</b> ${plural(e.strokes)}${record}`
    } else {
      fillSlots(this.fslots, e.card, this.game.hud().pars, -1)
      const win = e.best ? '<span class="new">New best round!</span>' : ''
      this.fsum.innerHTML = `<b>${e.total}</b> strokes \u00b7 <b>${fmtPar(e.toPar)}</b> against par${win}`
    }
  }
}
