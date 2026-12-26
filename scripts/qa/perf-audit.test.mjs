// F2: menjaga agar audit performa tetap berjalan di CI pada build produksi dengan metodologi yang dinyatakan.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const script = readFileSync(new URL('./perf-audit.mjs', import.meta.url), 'utf8')
const collector = readFileSync(new URL('./perf-page-sample.mjs', import.meta.url), 'utf8')
const workflow = readFileSync(new URL('../../.github/workflows/ux-audit-acceptance.yml', import.meta.url), 'utf8')

test('script measures the production build with cold contexts, mobile CPU throttling and named metrics', () => {
  assert.ok(script.includes('newContext') && /for \(let i = 0; i < N; i\+\+\)/.test(script), 'a fresh context per sample')
  assert.ok(script.includes('Emulation.setCPUThrottlingRate') && /cpu: 4/.test(script), 'mobile CPU throttling 4x')
  for (const m of ['largest-contentful-paint', 'layout-shift', 'longtask', 'first-contentful-paint', 'encodedBodySize']) assert.ok((script + collector).includes(m), `metric source ${m}`)
  for (const k of ['lcpMs', 'cls', 'tbtMs', 'bytesJs', 'requests']) assert.ok(script.includes(k), `reported metric ${k}`)
  assert.ok(script.includes('390') && script.includes('1440'), 'both viewports')
  for (const r of ["'#/harian'", "'#/chatbot'", "'#/clinical-hub'", "'#/health-data'"]) assert.ok(script.includes(r), `page ${r}`)
  assert.ok(script.includes('landing-anonim') && script.includes('beranda-pasien'), 'anonymous and signed-in landing')
})

test('script is honest about limits and fails closed for unmeasurable pages or CI timing/resource violations', () => {
  assert.ok(/BATAS: runner CI bukan perangkat pengguna/.test(script) && /bukan klaim pengalaman pengguna/.test(script), 'limits are stated in the script')
  assert.ok(/gagalUkur > 0/.test(script) && /process\.exit\(1\)/.test(script), 'unmeasurable page fails the run')
  assert.match(script, /const gerbangWaktu = evaluasiGerbangWaktu\(hasil, VIEWPORTS\.flatMap/);
  assert.match(script, /if \(!gerbang\.ok \|\| !gerbangWaktu\.ok\) process\.exit\(1\)/);
  assert.match(script, /ringkas\.gerbangWaktu = \{ diterapkan: Boolean\(process\.env\.PERF_BASELINE\)/);
  assert.ok(!/process\.exit\(0\)/.test(script) && !/ANGGARAN\.\w+ \* /.test(script), 'no invented thresholds or silent success')
})

test('workflow builds production output and runs audit on all main PRs', () => {
  assert.ok(/perf-audit:\n/.test(workflow), 'separate job')
  assert.ok(workflow.includes('VITE_API_URL=http://127.0.0.1:18790 npx vite build'), 'production build, not the dev server')
  assert.ok(workflow.includes('npx vite preview --host 127.0.0.1 --port 5191 --strictPort'), 'serves the production build')
  assert.ok(workflow.includes('node scripts/qa/perf-audit.mjs'))
  assert.match(script, /page\.evaluate\(collectPerfPageSample,/)
  assert.match(script, /if \(m\.galat\) \{ sampel\.push\(\{ galat: m\.galat \}\); continue \}/)
  assert.ok(workflow.includes('name: perf-evidence'), 'evidence uploaded')
  assert.equal((workflow.match(/scripts\/qa\/perf-audit\.mjs'/g) ?? []).length, 1, 'push watches perf audit')
  assert.equal((workflow.match(/scripts\/qa\/perf-stats\.mjs'/g) ?? []).length, 1, 'push watches perf stats')
  assert.match(workflow, /  pull_request:\n    branches: \[main\]\npermissions:/, 'PRs always run audit')
})

test('geometry audit uses fresh synthetic API and data after performance audit', () => {
  const job = workflow.split('\n  perf-audit:')[1]
  assert.ok(job.includes('exec node --import tsx src/index.ts'), 'track the actual server process')
  assert.match(job, /start_api "\$RUNNER_TEMP\/perf-data\.json"/)
  const perf = job.indexOf('node scripts/qa/perf-audit.mjs || rc=1')
  const stop = job.indexOf('kill "$api" 2>/dev/null || true', perf)
  const wait = job.indexOf('wait "$api" || true', stop)
  const fresh = job.indexOf('start_api "$RUNNER_TEMP/f2-geometry-data.json"', wait)
  const check = job.indexOf('node scripts/qa/home-hero-geometry.mjs || rc=1', fresh)
  assert.ok(perf >= 0 && stop > perf && wait > stop && fresh > wait && check > fresh)
  assert.match(job.slice(wait, fresh), /Previous synthetic API still responds/)
  assert.match(job.slice(fresh, check), /if wait_api; then/)
  assert.match(job.slice(check), /rc=1[\s\S]*exit \$rc/)
})

test('visibility and retention fixture runs after measured performance on a fresh synthetic API', () => {
  const job = workflow.split('\n  perf-audit:')[1]
  const prior = job.indexOf('node scripts/qa/home-hero-geometry.mjs || rc=1')
  const stop = job.indexOf('kill "$api" 2>/dev/null || true', prior)
  const wait = job.indexOf('wait "$api" || true', stop)
  const start = job.indexOf('start_api "$RUNNER_TEMP/f2-hero-visibility-data.json"', wait)
  const check = job.indexOf('node scripts/qa/home-hero-visibility.fixture.mjs || rc=1', start)
  const next = job.indexOf('start_api "$RUNNER_TEMP/f2-workspace-tabs-data.json"', check)
  assert.ok(prior >= 0 && stop > prior && wait > stop && start > wait && check > start && next > check)
  assert.match(job.slice(wait, start), /Previous synthetic geometry API still responds/)
  assert.match(job.slice(start, check), /if wait_api; then/)
  assert.match(job.slice(check, next), /Previous synthetic atlas visibility API still responds/)
  assert.ok(workflow.includes("'scripts/qa/home-hero-visibility.fixture.mjs'"))
  assert.ok(workflow.includes('home-hero-visibility-evidence.json'))
})
