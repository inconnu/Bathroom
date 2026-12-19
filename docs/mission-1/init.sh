#!/usr/bin/env bash
# Idempotent per-session setup for mission-1. Safe to run repeatedly.
set -euo pipefail
REPO=/Users/craigkelley/Projects/Bathroom
cd "$REPO"

# The mission lives in docs/, not the CLI default runs dir.
echo "Reminder: export MISSIONS_RUNS_DIR=$REPO/docs before any 'missions' command."

command -v node >/dev/null || { echo "init.sh: node not found (need Node 20+)" >&2; exit 1; }
node -e 'process.exit(parseInt(process.versions.node)>=20?0:1)' || { echo "init.sh: Node 20+ required" >&2; exit 1; }

if [[ ! -f package.json ]]; then
  echo "init.sh: no package.json yet — FEAT-001 (scaffold) creates it. Nothing else to do."
  exit 0
fi

if [[ ! -d node_modules || package.json -nt node_modules ]]; then
  npm install
  touch node_modules
fi

# Playwright browser (no-op if already installed)
if grep -q '"@playwright/test"' package.json; then
  npx playwright install chromium >/dev/null
fi
echo "init.sh: ready."
