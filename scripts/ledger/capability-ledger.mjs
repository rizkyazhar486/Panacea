#!/usr/bin/env node
// Capability evidence ledger (L0-L6). Levels are computed from evidence, never typed by hand:
//   governance/CAPABILITY_EVIDENCE_SEED.json  - curated capabilities: modules, tests, intended use, blockers
//   governance/CAPABILITY_EVIDENCE_RUNS.json  - recorded runs: local test run, CI run, production check, attestations
//   -> governance/CAPABILITY_EVIDENCE_LEDGER.json (machine-readable) and docs/governance/CAPABILITY_EVIDENCE_LEDGER.md
//
//   node scripts/ledger/capability-ledger.mjs             write both outputs
//   node scripts/ledger/capability-ledger.mjs --check     exit 1 if the committed outputs differ from a rebuild
//   node scripts/ledger/capability-ledger.mjs --run-local run every listed test here and record the result for HEAD
//
// No network access. A level is only as high as the weakest evidence for it; nothing is promoted silently.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const ROOT = process.env.LEDGER_ROOT ? resolve(process.env.LEDGER_ROOT) : resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SEED = 'governance/CAPABILITY_EVIDENCE_SEED.json'
const RUNS = 'governance/CAPABILITY_EVIDENCE_RUNS.json'
const OUT_JSON = 'governance/CAPABILITY_EVIDENCE_LEDGER.json'
const OUT_MD = 'docs/governance/CAPABILITY_EVIDENCE_LEDGER.md'

const baca = (root, rel) => readFileSync(join(root, rel), 'utf8')
const ada = (root, rel) => existsSync(join(root, rel))

// ---------- import graph (reachability) ----------
const EKSTENSI = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '/index.ts', '/index.tsx', '/index.js']
const POLA_IMPOR = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g

function tanpaKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

export function resolveImport(root, fromRel, spec) {
  if (!spec.startsWith('.')) return null
  const dasar = join(dirname(fromRel), spec).replace(/\\/g, '/')
  const tanpaJs = dasar.replace(/\.js$/, '')
  for (const b of [dasar, tanpaJs]) {
    for (const e of EKSTENSI) {
      const p = b + e
      if (ada(root, p) && statSync(join(root, p)).isFile()) return p
    }
  }
  return null
}

export function importsOf(root, rel) {
  const src = tanpaKomentar(baca(root, rel))
  const out = new Set()
  for (const m of src.matchAll(POLA_IMPOR)) {
    const r = resolveImport(root, rel, m[1] ?? m[2] ?? m[3])
    if (r) out.add(r)
  }
  return [...out]
}

export function reachableFrom(root, entries) {
  const seen = new Set()
  const antrian = [...entries]
  while (antrian.length) {
    const f = antrian.pop()
    if (seen.has(f) || !ada(root, f)) continue
    seen.add(f)
    for (const n of importsOf(root, f)) if (!seen.has(n)) antrian.push(n)
  }
  return seen
}

/** Route path -> file of its element, read from <Route path="..." element={<X />}> in src/main.tsx. */
export function routeEntries(root, mainRel = 'src/main.tsx') {
  const src = baca(root, mainRel)
  const impor = new Map()
  for (const m of src.matchAll(/import\s+(?:\{([^}]+)\}|(\w+))\s+from\s+['"]([^'"]+)['"]/g)) {
    const file = resolveImport(root, mainRel, m[3])
    if (!file) continue
    if (m[2]) impor.set(m[2], file)
    for (const n of (m[1] ?? '').split(',').map((s) => s.trim().split(/\s+as\s+/).pop()).filter(Boolean)) impor.set(n, file)
  }
  for (const m of src.matchAll(/const\s+(\w+)\s*=\s*(?:lazy|lazyRoute|lazyWithRetry)\(\s*\(\)\s*=>\s*import\(\s*['"]([^'"]+)['"]/g)) {
    const file = resolveImport(root, mainRel, m[2])
    if (file) impor.set(m[1], file)
  }
  const rute = new Map()
  for (const m of src.matchAll(/<Route\s+path="([^"]+)"\s+element=\{<(\w+)/g)) {
    const file = impor.get(m[2])
    if (file) rute.set(m[1], file)
  }
  return rute
}

// ---------- CI coverage ----------
function workflows(root) {
  const dir = join(root, '.github/workflows')
  return readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).map((f) => ({ file: `.github/workflows/${f}`, text: readFileSync(join(dir, f), 'utf8') }))
}

/** Steps that run `npm run <cmd>`, split by whether the step runs in server/ or at the repo root. */
export function npmRunSteps(wfs) {
  const out = []
  for (const w of wfs) {
    const lines = w.text.split('\n')
    lines.forEach((line, i) => {
      const m = /^\s*(?:-\s*)?run:\s*npm run ([\w:.-]+)\s*$/.exec(line)
      if (!m) return
      const sebelum = lines.slice(Math.max(0, i - 3), i).join('\n')
      out.push({ workflow: w.file, cmd: m[1], dir: /working-directory:\s*server\b/.test(sebelum) ? 'server' : 'root' })
    })
  }
  return out
}

/** Every workflow file that runs this test ([] if none). Mirrors how the repo runs its suites. */
export function ciRunnerFor(root, test, wfs = workflows(root)) {
  const rootPkg = JSON.parse(baca(root, 'package.json')).scripts ?? {}
  const serverPkg = ada(root, 'server/package.json') ? JSON.parse(baca(root, 'server/package.json')).scripts ?? {} : {}
  const steps = npmRunSteps(wfs)
  const all = (dir, cmd) => [...new Set(steps.filter((s) => s.dir === dir && s.cmd === cmd).map((s) => s.workflow))].sort()
  if (/^scripts\/uji\/[^/]+\.mts$/.test(test) && /jalankan\.mjs/.test(rootPkg.uji ?? '')) return all('root', 'uji')
  if (/^scripts\/qa\/[^/]+\.test\.mjs$/.test(test) && /node --test scripts\/qa\/\*\.test\.mjs/.test(rootPkg.build ?? '')) return all('root', 'build')
  const m = /^server\/(uji\/[^/]+\.uji\.ts)$/.exec(test)
  if (m) {
    const hasil = new Set()
    for (const [nama, cmd] of Object.entries(serverPkg)) {
      if (!new RegExp(`\\b${m[1].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\b`).test(cmd)) continue
      for (const w of all('server', nama)) hasil.add(w)
    }
    return [...hasil].sort()
  }
  return []
}

// ---------- level computation ----------
export function computeLevel(c, ev) {
  const reasons = []
  const missingModules = c.modules.filter((m) => !ev.exists(m))
  if (missingModules.length) return { level: 0, reasons: [`missing module: ${missingModules.join(', ')}`] }
  let level = 1
  const reach = c.modules.some((m) => ev.reachable(m))
  const missingTests = c.tests.filter((t) => !ev.exists(t))
  const local = ev.localRun
  const failedLocal = local ? c.tests.filter((t) => local.results?.[t] !== 'pass') : c.tests
  if (!reach) reasons.push('no module is reachable from a registered route or the server entry')
  if (!c.tests.length) reasons.push('no tests listed')
  if (missingTests.length) reasons.push(`missing test: ${missingTests.join(', ')}`)
  if (!local || local.sha !== ev.baselineSha) reasons.push('no recorded local run at the baseline SHA')
  else if (failedLocal.length) reasons.push(`local run did not pass: ${failedLocal.join(', ')}`)
  if (reasons.length) return { level, reasons }
  level = 2
  const notInCi = c.tests.filter((t) => !ev.ciRunner(t).length)
  const ci = ev.ciRun
  if (notInCi.length) reasons.push(`not executed by any CI workflow: ${notInCi.join(', ')}`)
  const greenFiles = new Set((ci?.runs ?? []).filter((r) => r.sha === ev.baselineSha && r.conclusion === 'success').map((r) => r.workflow))
  const notGreen = c.tests.filter((t) => ev.ciRunner(t).length && !ev.ciRunner(t).some((w) => greenFiles.has(w)))
  if (notGreen.length) reasons.push(`no successful CI run at the baseline SHA of a workflow that runs: ${notGreen.join(', ')}`)
  if (reasons.length) return { level, reasons }
  level = 3
  const prod = ev.production
  if (!prod || prod.deployedSha !== ev.baselineSha || prod.conclusion !== 'success') {
    return { level, reasons: [`production not verified: ${prod ? `${prod.conclusion}; deployed SHA ${prod.deployedSha ?? 'unknown'}${prod.note ? `; ${prod.note}` : ''}` : 'no production check recorded'}`] }
  }
  level = 4
  const att = (ev.attestations ?? []).filter((a) => a.capability === c.id && a.reviewer && a.independent === true && a.sha === ev.baselineSha)
  if (!att.length) return { level, reasons: ['no independent validation attestation'] }
  level = 5
  if (!att.some((a) => a.authorization)) return { level, reasons: ['no clinical or regulatory authorization on file'] }
  return { level: 6, reasons: [] }
}

export function maturityScore(rows) {
  const w = rows.reduce((s, r) => s + r.weight, 0)
  if (!w) return 0
  return Math.round((100 * rows.reduce((s, r) => s + r.weight * (r.level / 6), 0) / w) * 10) / 10
}

export function buildLedger(root = ROOT) {
  const seed = JSON.parse(baca(root, SEED))
  const runs = JSON.parse(baca(root, RUNS))
  const wfs = workflows(root)
  const rute = routeEntries(root)
  const serverEntry = ada(root, 'server/src/index.ts') ? ['server/src/index.ts'] : []
  const reachClient = new Map()
  const reachAll = new Set(reachableFrom(root, serverEntry))
  for (const [path, file] of rute) {
    for (const f of reachableFrom(root, [file])) {
      reachAll.add(f)
      if (!reachClient.has(f)) reachClient.set(f, [])
      reachClient.get(f).push(path)
    }
  }
  const ev = {
    baselineSha: runs.baselineSha,
    exists: (p) => ada(root, p),
    reachable: (p) => reachAll.has(p),
    ciRunner: (t) => ciRunnerFor(root, t, wfs),
    localRun: runs.localRun,
    ciRun: runs.ciRun,
    production: runs.production,
    attestations: runs.attestations,
  }
  const capabilities = seed.capabilities.map((c) => {
    const { level, reasons } = computeLevel(c, ev)
    const routes = [...new Set(c.modules.flatMap((m) => reachClient.get(m) ?? []))].sort().slice(0, 6)
    return {
      id: c.id,
      name: c.name,
      weight: c.weight,
      level,
      nextLevelBlockedBy: reasons,
      routes,
      serverReachable: c.modules.some((m) => m.startsWith('server/') && reachAll.has(m)),
      modules: c.modules,
      tests: c.tests.map((t) => ({ path: t, ciWorkflows: ev.ciRunner(t), local: runs.localRun?.results?.[t] ?? 'not-run' })),
      intendedUse: c.intendedUse,
      competitor: c.competitor,
      externalBlockers: c.externalBlockers,
    }
  })
  return {
    schema: 'panacea-capability-evidence-ledger/v1',
    generatedBy: 'scripts/ledger/capability-ledger.mjs',
    baselineSha: runs.baselineSha,
    maturityScore: { formula: 'M = 100 * sum(w * L / 6) / sum(w)', value: maturityScore(capabilities) },
    levelCounts: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((l) => [`L${l}`, capabilities.filter((c) => c.level === l).length])),
    evidence: { localRun: runs.localRun && { sha: runs.localRun.sha, command: runs.localRun.command, at: runs.localRun.at }, ciRun: runs.ciRun, production: runs.production },
    capabilities,
  }
}

export function renderMarkdown(l) {
  const baris = l.capabilities.map((c) => `| ${c.name} | L${c.level} | ${c.routes.length ? c.routes.map((r) => `\`${r}\``).join(' ') : c.serverReachable ? 'server' : '-'} | ${c.nextLevelBlockedBy.join('; ') || '-'} | ${c.externalBlockers.join('; ') || '-'} |`)
  const pesaing = l.capabilities.filter((c) => c.competitor).map((c) => `| ${c.competitor.name}: ${c.competitor.claim} | ${c.name} (L${c.level}) | ${c.externalBlockers.join('; ') || '-'} |`)
  return `# Capability evidence ledger (L0-L6)

Generated by \`node scripts/ledger/capability-ledger.mjs\` from \`governance/CAPABILITY_EVIDENCE_SEED.json\` and \`governance/CAPABILITY_EVIDENCE_RUNS.json\`. Do not edit by hand. \`scripts/qa/capability-ledger.test.mjs\` fails if a committed level is higher than the evidence supports.

Baseline main SHA: \`${l.baselineSha}\`

Weighted maturity: **${l.maturityScore.value} / 100** (${l.maturityScore.formula}).

Levels: ${Object.entries(l.levelCounts).map(([k, v]) => `${k} ${v}`).join(', ')}.

L0 concept only; L1 implementation exists; L2 reachable and its tests pass locally at the baseline SHA; L3 those tests run in CI and CI is green at that SHA; L4 production verified at that SHA; L5 independently validated; L6 clinical and regulatory readiness. A level is never raised by hand.

What these levels do not say: the listed tests are mostly contract and engine tests run in Node, plus some browser smokes; L3 means those pass in CI, not that a person completed the flow. Only the capabilities in the seed are classified; everything else in the repository is unclassified (unknown), not L0. No capability has clinical validation: \`clinically_reviewed\` is false on every clinical content entry in the repository.

Production: ${l.evidence.production ? `${l.evidence.production.conclusion}, deployed SHA ${l.evidence.production.deployedSha ?? 'unknown'} (${l.evidence.production.source}). ${l.evidence.production.note ?? ''}` : 'no check recorded'}

| Capability | Level | Reachable from | Why not higher | External blockers |
| --- | --- | --- | --- | --- |
${baris.join('\n')}

## Competitor claims compared

Competitor rows are what the competitor states in its own posts, not verified performance.

| Competitor claim | PanaceaMed counterpart | Gap |
| --- | --- | --- |
${pesaing.join('\n')}
`
}

function runLocal(root) {
  const seed = JSON.parse(baca(root, SEED))
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8' }).trim()
  const tests = [...new Set(seed.capabilities.flatMap((c) => c.tests))].sort()
  const results = {}
  const tmp = mkdtempSync(join(tmpdir(), 'ledger-'))
  for (const t of tests) {
    let r
    if (t.startsWith('scripts/uji/')) {
      const major = Number(process.versions.node.split('.')[0])
      r = spawnSync(process.execPath, [...(major < 26 ? ['--experimental-transform-types'] : []), `--import=${pathToFileURL(join(root, 'scripts/uji/typescript-resolver.mjs')).href}`, t], { cwd: root, encoding: 'utf8', timeout: 300000 })
    } else if (t.startsWith('scripts/qa/')) {
      r = spawnSync(process.execPath, ['--test', t], { cwd: root, encoding: 'utf8', timeout: 300000 })
    } else if (t.startsWith('server/')) {
      r = spawnSync(join(root, 'server/node_modules/.bin/tsx'), [t.replace(/^server\//, '')], { cwd: join(root, 'server'), encoding: 'utf8', timeout: 300000, env: { ...process.env, PANACEA_DATA_FILE: join(tmp, `${t.replace(/\W/g, '_')}.json`) } })
    }
    results[t] = r && r.status === 0 ? 'pass' : 'fail'
    console.log(`${results[t]}  ${t}`)
  }
  const localRun = { sha, cleanTrackedTree: dirty === '', command: 'node scripts/ledger/capability-ledger.mjs --run-local', at: new Date().toISOString(), results }
  const target = process.env.LEDGER_RUNS_OUT ?? join(root, RUNS)
  const runs = existsSync(target) ? JSON.parse(readFileSync(target, 'utf8')) : {}
  runs.localRun = localRun
  writeFileSync(target, `${JSON.stringify(runs, null, 2)}\n`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2]
  if (arg === '--run-local') { runLocal(ROOT); process.exit(0) }
  const l = buildLedger(ROOT)
  const json = `${JSON.stringify(l, null, 2)}\n`
  const md = renderMarkdown(l)
  if (arg === '--check') {
    const okJson = ada(ROOT, OUT_JSON) && baca(ROOT, OUT_JSON) === json
    const okMd = ada(ROOT, OUT_MD) && baca(ROOT, OUT_MD) === md
    if (!okJson || !okMd) { console.error('capability ledger is stale: run node scripts/ledger/capability-ledger.mjs'); process.exit(1) }
    console.log(`capability ledger OK: M=${l.maturityScore.value}`)
  } else {
    mkdirSync(join(ROOT, dirname(OUT_MD)), { recursive: true })
    writeFileSync(join(ROOT, OUT_JSON), json)
    writeFileSync(join(ROOT, OUT_MD), md)
    console.log(`wrote ${OUT_JSON} and ${OUT_MD}: M=${l.maturityScore.value}, ${JSON.stringify(l.levelCounts)}`)
    for (const c of l.capabilities) console.log(`L${c.level} ${c.id}: ${c.nextLevelBlockedBy[0] ?? ''}`)
  }
}
export { relative }
