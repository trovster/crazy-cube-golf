/** The same nine holes dressed four ways. Only grip changes how the ball plays. */
export interface Theme {
  id: 'classic' | 'carpet' | 'night' | 'seaside'
  name: string
  blurb: string
  /** rolling resistance multiplier: below 1 plays faster */
  grip: number
  /** localStorage key for this course's records */
  store: string
}

export const THEMES: Theme[] = [
  { id: 'classic', name: 'Meadow', blurb: 'The original nine on grass', grip: 1, store: 'ccg' },
  { id: 'carpet', name: 'Carpet', blurb: 'Indoors on fast carpet', grip: 0.6, store: 'ccg:carpet' },
  { id: 'night', name: 'Night', blurb: 'Lit holes under the stars', grip: 1, store: 'ccg:night' },
  { id: 'seaside', name: 'Seaside', blurb: 'Sand, sea and boardwalks', grip: 1, store: 'ccg:seaside' },
]

/** The course chosen last time (kept under "ccg:course"), or the meadow. */
export const COURSE_KEY = 'ccg:course'

export function theme(id?: string | null) {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]
}
