# Agent Guidance: Bathroom Remodel Planner (Mission 1)

This file covers HOW workers execute the mission. For WHAT to build, see `mission.md` and `validation-contract.md`.
Re-read this file at the start of every session.

## Running the `missions` CLI (IMPORTANT)

This mission lives in `docs/mission-1`, not the CLI's default runs folder. **Every** `missions` invocation must set
the runs directory:

```sh
export MISSIONS_RUNS_DIR=/Users/craigkelley/Projects/Bathroom/docs
/Users/craigkelley/Projects/ads-agentic-skills/skills/mission-orchestrator/scripts/missions --mission mission-1 <subcommand> ...
```

If you leave the variable unset, the CLI reports "mission not found". Never run `missions use`: it writes
`docs/CURRENT`, and that file must not exist.

## Conventions

- **Stack:**
  - Vite + TypeScript with `strict: true`
  - no UI framework
  - SVG for 2D
  - Three.js for 3D, Milestone 5 only
  - Vitest for unit tests
  - Playwright (Chromium) for end-to-end tests
  - ESLint (flat config) with typescript-eslint
- **Layout:**
  - `src/model/`: pure data and logic. It must not touch the DOM.
  - `src/render/`: SVG rendering.
  - `src/ui/`: toolbar, panels, input handling.
  - `src/store/`: persistence.
  - `src/three/`: the 3D view (M5).
  - `tests/unit/`: Vitest.
  - `tests/e2e/`: Playwright.
  - See `architecture.md` for module ownership.
- **Units:**
  - All model geometry is in **inches** (numbers, floats allowed).
  - Never store pixels in the model. Converting to pixels happens only in `src/render/viewport.ts`.
  - Format values for display with `formatFtIn()` from `src/model/units.ts`.
- **Coordinates:**
  - The origin is the **interior north-west corner of the NW bedroom**.
  - +x is east and +y is south, the same as SVG.
  - Rotation is in degrees clockwise, in multiples of 90 for M2.
- **Measurements:**
  - Measured or estimated dimensions live **only** in `src/model/floorplan.ts`.
  - Each value is a named constant with a comment citing its source (`PDF wall-measurements`,
    `PDF central-measurements`, or `ESTIMATE`).
  - Never inline a magic dimension elsewhere.
- **State changes:**
  - Every user edit goes through the command/undo stack in `src/model/history.ts`.
  - Rendering is a pure function of `(plan, layout, viewState)`.
- **Tests:** every new model function gets Vitest coverage. Every user-visible behavior named in a fulfilled assertion
  gets a Playwright test.
- **Test hooks:**
  - Use `data-testid` attributes for e2e selectors, never CSS classes.
  - Every placed object's SVG group carries `data-testid="obj-<id>"`, `data-kind`, `data-cx`, `data-cy` (center), `data-w`,
    `data-d` and `data-rot`, with values in inches. Tests read geometry from these.
- **Commits:** small and focused. The message starts with the feature id, e.g. `FEAT-003: add snapping`. Commit on
  the `mission-1` branch (this mission's PR branch); never commit to `main` and don't create other branches.
- **Lint and types:** `npm run typecheck`, `npm run lint` and `npm test` must pass before handoff. Do not disable lint
  rules inline without a comment explaining why.

## Mission Boundaries

CRITICAL: workers must NEVER violate these boundaries.

- Ports:
  - The dev server uses **5317** and the preview server uses **5318**, both with `strictPort: true`.
  - Use no other ports.
  - Stop only servers you started.
- No backend, no network calls at runtime, no analytics, no CDN imports. Everything is bundled from npm.
- Persistence is `localStorage` only, and every key starts with `bathroom-planner:`.
- Runtime dependencies: only `three` (M5). Do not add others without orchestrator approval. Dev dependencies are
  limited to those listed in Conventions plus their `@types/*` packages.
- Never modify `docs/sources/`, `docs/project_design.md` or the user's `.idea/`.
- Never modify `docs/mission-1/` planning files (`mission.md`, `architecture.md`, `validation-contract.md`,
  `features.json`, `AGENTS.md`). Change mission state only through the `missions` CLI. You may add notes to
  `docs/mission-1/library/`.
- The sewer-stack ("red") wall is immutable by design. No code path, whether UI, import or undo, may move, resize or
  delete it.
- Do not push to any git remote, publish or deploy.

## Notes

- Source measurements are ±5%. When the PDFs and the markup sketch disagree, the PDFs win for dimensions and the sketch
  wins for intent. Record any judgment call in `docs/mission-1/library/measurements.md`.
- If a requirement is ambiguous, hand off with `--needs-orchestrator` rather than guessing.
