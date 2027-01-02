#!/usr/bin/env bash
# Records the tutorial video on this computer: local server, local build, synthetic accounts, nothing is pushed or deployed.
# Needs Node 22.12+ or 24, ffmpeg, `npm ci` here and in server/, and Google Chrome (or CHROME=/path/to/chromium).
# Playwright is not a project dependency: npm install --no-save --no-package-lock playwright@1.55.0, then run npm ci again afterwards.
# Usage: bash scripts/media/record-local.sh [output folder]
set -euo pipefail
cd "$(dirname "$0")/../.."
# The addresses and the account are fixed here; anything set in the caller's shell is checked and refused if it is not local.
export QA_API="${QA_API:-http://127.0.0.1:18790}" QA_URL="${QA_URL:-http://localhost:5190/}"
node scripts/media/record-guard.mjs
OUT="${1:-$PWD/tutorial-out}"; mkdir -p "$OUT"; TMP="$(mktemp -d)"
command -v ffmpeg >/dev/null || { echo 'ffmpeg is missing'; exit 1; }
[ -d node_modules ] && [ -d server/node_modules ] || { echo 'Run npm ci here and in server/ first'; exit 1; }
[ -n "${PLAYWRIGHT_MODULE:-}" ] || node -e "import('playwright').catch(()=>process.exit(1))" || { echo 'Playwright is missing; see the note at the top of this script'; exit 1; }
MAC_CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if [ -z "${CHROME:-}" ] && [ -x "$MAC_CHROME" ]; then export CHROME="$MAC_CHROME"; fi
VITE_API_URL=http://127.0.0.1:18790 npx vite build --outDir "$TMP/dist"
# The server starts with an empty environment and without server/.env, so no real key, database or mail service can reach it.
(cd server && exec env -i PATH="$PATH" HOME="$TMP" TMPDIR="$TMP" DOTENV_CONFIG_PATH=/dev/null NODE_ENV=test OWNER_EMAIL=owner-video@example.com ALLOW_DEV_LOGIN=true CORS_ORIGINS=http://localhost:5190 \
  PANACEA_DATA_FILE="$TMP/video-data.json" PORT=18790 node --import tsx src/index.ts > "$TMP/server.log" 2>&1) & SERVER=$!
node node_modules/vite/bin/vite.js preview --outDir "$TMP/dist" --host localhost --port 5190 --strictPort > "$TMP/preview.log" 2>&1 & PREVIEW=$!
trap 'kill $SERVER $PREVIEW 2>/dev/null || true' EXIT
ready=''
for _ in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:18790/api/health >/dev/null 2>&1 && curl -fsS http://localhost:5190/ >/dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
[ -n "$ready" ] || { echo "The server or the app did not start; see $TMP"; tail -5 "$TMP"/*.log; exit 1; }
OUT="$OUT" node scripts/media/record-tutorial.mjs
echo "Done: $OUT/tutorial-video.mp4 (check report.json: problems must be empty)"
