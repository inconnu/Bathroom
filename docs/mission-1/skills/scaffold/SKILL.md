---
name: scaffold
description: Create or extend the project's build, lint and test tooling (Vite, TypeScript, ESLint, Vitest, Playwright) for the Bathroom Remodel Planner.
---

# Feature type: scaffold

Use this for tooling and infrastructure features. It does not cover product behavior.

## Procedure

1. Check the existing state: `package.json`, `tsconfig*.json`, `vite.config.ts`, `eslint.config.js` and
   `playwright.config.ts`. Extend what is there; don't replace it.
2. Create or update `package.json`. It must have exactly these scripts, because `services.yaml` depends on them:
   - `dev`: `vite`
   - `build`: `tsc --noEmit && vite build`
   - `preview`: `vite preview`
   - `typecheck`: `tsc --noEmit`
   - `lint`: `eslint .`
   - `test`: `vitest run`
   - `test:e2e`: `playwright test`
3. Configure the tools:
   - **Vite:** set `server.port = 5317` and `preview.port = 5318`, both with `strictPort: true`. Set `base: './'` so
     `dist/` works from any static host.
   - **TypeScript:** `strict`, `noUncheckedIndexedAccess`, `moduleResolution: bundler` and DOM libraries.
   - **Vitest:** `tests/unit/**/*.test.ts`, jsdom only if a test needs it. Model tests run in the node environment.
   - **Playwright:** `testDir: tests/e2e`, Chromium only, `baseURL: http://localhost:5318`, and
     `webServer: { command: 'npm run build && npm run preview -- --port 5318 --strictPort', port: 5318,
     reuseExistingServer: true }`.
   - **ESLint:** a flat config with `typescript-eslint` recommended. Ignore `dist/`, `node_modules/`, `docs/` and
     `playwright-report/`.
4. Add `.gitignore` entries for `test-results/` and `playwright-report/`. Keep the existing entries.
5. Add a minimal `index.html` and `src/main.ts` that mounts an app shell (`<div id="app">`), plus one smoke unit test
   and one smoke e2e test (the page loads and the title contains "Bathroom").
6. Run every command in `services.yaml` (`install`, `typecheck`, `lint`, `test`, `build`, `test_e2e`). All must pass.
7. Update the repo `README.md` with the setup and run commands.

## Done when

- All `services.yaml` commands pass from a clean clone.
- No ports other than 5317 and 5318 are used.
- There are no runtime dependencies.
