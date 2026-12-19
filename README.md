# Crazy Cube Golf (CCG)

**Square courses, chaos all round.**

Crazy Cube Golf (CCG) is a Babylon.js crazy golf game: nine classic holes on square plots. Run `npm ci` and `npm run dev` with Node 24 (`.nvmrc`). `npm test` checks gameplay regressions; `npm run build` runs TypeScript and produces `dist/`.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` builds the game and deploys it to GitHub Pages. Set the repository's Pages source to **GitHub Actions**. A push to `main`, or a manual workflow run, builds and deploys `dist/`. `VITE_SITE_URL` supplies the absolute social-sharing URL and defaults to `https://trovster.github.io/ccg/`; GitHub Actions supplies the actual Pages URL automatically.
