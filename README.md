![Crazy Cube Golf — Square courses, chaos all round.](public/assets/img/og-image.jpg)

# Crazy Cube Golf

> **Square courses, chaos all round.**

Crazy Cube Golf is a Babylon.js crazy golf game: nine classic holes on square plots, played as one 3 × 3 course. Run `npm ci` and `npm run dev` with Node 24 (`.nvmrc`). `npm test` checks gameplay regressions; `npm run build` runs TypeScript and produces `dist/`.

## Playing

- **Shoot:** press on the ball and pull back, away from where you want it to go. The arrow turns green, yellow then red as the power rises; let go to shoot, or let go back on the ball to cancel.
- **Look around:** drag anywhere else to orbit; pinch or scroll to zoom. Tap during a camera flight to skip it. Trees and obstacles fade while they stand between the camera and the ball.
- **Keyboard:** arrows or A/D aim, hold Space to charge (the power rises and falls) and release to shoot; C toggles the overview, P or Escape pauses, M mutes.

Each hole has a par; after ten strokes the ball is picked up and the hole scores 11. Water or out of bounds costs a stroke and puts the ball back where it last stopped. Each hole shows a one-line tip as it starts.

The landing page offers two courses, the same nine holes by **Day** or by **Night**. Best rounds and hole records are kept in `localStorage` per course: `ccg` for the day, `ccg:night` for the night. (Carpet and Seaside dressings are in `src/course/Themes.ts` but hidden for now.)

**Design a hole** opens the hole designer. Paint the 16 × 16 plot tile by tile (lanes, raised lanes, slopes, walls, water, lava, tee and cup), then drop in bumpers and angled walls. **Test play** puts your draft in the middle of the course; scores from a draft are never saved, and **Edit hole** (on screen or in the pause menu) goes back to the designer at any time. **Copy as text** gives the hole in the same format as `src/course/Holes.ts`. The draft is kept under `ccg:design`.

## Developing

- `?hole=3` practises a hole straight away; `?round` starts a round; `?course=night` picks the night course; `?designer` opens the designer and `?design` test-plays its draft. In development `window.game` is exposed for scripts.
- To try it on an iPad, run `npm run dev -- --host 0.0.0.0` and open the **Network** address in Safari.
- Headless touch tests: Chrome's touch emulation reports one touch point, so Babylon ignores a second finger. Send `Emulation.setTouchEmulationEnabled` with `maxTouchPoints: 5` before testing a pinch.
- Holes are text maps in `src/course/Holes.ts` (the legend is at the top of the file). Moving obstacles are pure functions of the clock, so play is deterministic.
- Each hole keeps **recorded shots** that sink it within par; `npm test` replays them, so a physics or layout change that makes a hole unwinnable fails the tests. After changing a hole, find new ones with `node scripts/record-shots.mjs <hole> [period]` (the period, in seconds, of its moving obstacle, if any) and paste the printed line into the hole.
- Artwork (logo, icons, social card, launch images) is described in `docs/artwork.md`.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` builds the game and deploys it to GitHub Pages. Set the repository's Pages source to **GitHub Actions**. A push to `main`, or a manual workflow run, builds and deploys `dist/`. `VITE_SITE_URL` supplies the absolute social-sharing URL and defaults to `https://trovster.github.io/ccg/`; GitHub Actions supplies the actual Pages URL automatically.
