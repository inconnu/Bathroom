# Bathroom

Remodel Time!

**Bathroom Remodel Planner** — a static, browser-only web app (Vite + strict TypeScript, no framework, no backend)
that shows a measured top-down plan of the 2nd floor and lets you plan the bathroom remodel. Planning docs live in
`docs/mission-1/`.

## Requirements

- Node.js 20+ and npm

## Setup

```sh
npm install
npx playwright install chromium   # browser for end-to-end tests
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on http://localhost:5317 (strict port) |
| `npm run build` | Type-check and build static files into `dist/` |
| `npm run preview` | Serve the production build on http://localhost:5318 (strict port) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (flat config, typescript-eslint) |
| `npm test` | Vitest unit tests (`tests/unit/`) |
| `npm run test:e2e` | Playwright (Chromium) tests (`tests/e2e/`) against the preview build on port 5318 |

`dist/` is built with a relative base, so it can be served from any static host.

## Layout

- `src/` — app source (`model/`, `render/`, `ui/`, `store/` as they are added)
- `tests/unit/` — Vitest
- `tests/e2e/` — Playwright
