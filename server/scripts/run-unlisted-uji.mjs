#!/usr/bin/env node
// Runs every server test in uji/ that the long "uji" script does not reach, so a new test can never be left out.
// Reached means named there, or imported by a test that is (rekamEncounter.uji.ts, for one, starts many others).
// npm starts it by itself after `npm run uji` (script "postuji"), which is what the CI gates and the release run.
//
//   node scripts/run-unlisted-uji.mjs          run them, each in its own process with its own data file
//   node scripts/run-unlisted-uji.mjs --list   print where every test file runs, and run nothing
//
// A test that needs something else (a real MongoDB, the MCP suite) belongs in ELSEWHERE, with the file that runs it.
// That claim is checked: if the named file does not run the test, this script fails.
import { spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const server = join(dirname(fileURLToPath(import.meta.url)), '..')
const workflow = (name) => readFileSync(join(server, '..', '.github', 'workflows', name), 'utf8')
const scripts = JSON.parse(readFileSync(join(server, 'package.json'), 'utf8')).scripts
const named = (text) => [...text.matchAll(/uji\/([\w.-]+\.uji\.(?:ts|mjs))/g)].map((m) => m[1])
const imported = (file) => [...readFileSync(join(server, 'uji', file), 'utf8').matchAll(/import\s*\(?[^'"\n]*['"]\.\/([\w.-]+\.uji)(?:\.(?:js|ts|mjs))?['"]/g)].map((m) => `${m[1]}.ts`)
const reachedFrom = (start) => {
  const seen = new Set(start)
  for (const file of seen) for (const next of imported(file)) seen.add(next)
  return seen
}

const ELSEWHERE = [
  { match: /mongo/i, needs: 'a real MongoDB', where: '.github/workflows/mongo-persistence.yml', runs: () => named(workflow('mongo-persistence.yml')) },
  { match: /^mcp/, needs: 'the MCP suite', where: '.github/workflows/mcp-phase-a.yml (npm run uji:mcp)', runs: () => (workflow('mcp-phase-a.yml').includes('npm run uji:mcp') ? named(scripts['uji:mcp']) : []) },
  { match: /^(csrfOrigin|jwtAlgPin)\./, needs: 'the sign-in suite', where: '.github/workflows/server-ci.yml (npm run uji:auth-access)', runs: () => (workflow('server-ci.yml').includes('npm run uji:auth-access') ? named(scripts['uji:auth-access']) : []) },
]
const TIMEOUT_MS = 180_000
const PARALLEL = 3

const problems = []
const main = named(scripts.uji)
for (const f of new Set(main.filter((f, i) => main.indexOf(f) !== i))) problems.push(`${f} is named twice in "uji"`)
const reached = reachedFrom(main)
const files = readdirSync(join(server, 'uji')).filter((f) => /\.uji\.(ts|mjs)$/.test(f)).sort()
const plan = files.map((file) => {
  if (reached.has(file)) return { file, where: 'npm run uji' }
  const other = ELSEWHERE.find((e) => e.match.test(file))
  if (!other) return { file, where: 'here' }
  if (!other.runs().includes(file)) problems.push(`${file} needs ${other.needs}, but ${other.where} does not run it`)
  return { file, where: other.where }
})
const here = plan.filter((p) => p.where === 'here').map((p) => p.file)

if (process.argv.includes('--list')) {
  for (const p of plan) console.log(`${p.where}\t${p.file}`)
} else {
  const run = (file) => new Promise((resolve) => {
    const home = mkdtempSync(join(tmpdir(), 'panacea-uji-'))
    const args = file.endsWith('.ts') ? ['--import', 'tsx', join('uji', file)] : ['--test', join('uji', file)]
    const child = spawn(process.execPath, args, { cwd: server, env: { ...process.env, PANACEA_DATA_FILE: join(home, 'data.json') } })
    let out = ''
    let late = false
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { out += d })
    const timer = setTimeout(() => { late = true; child.kill('SIGKILL') }, TIMEOUT_MS)
    child.on('close', (code) => {
      clearTimeout(timer)
      rmSync(home, { recursive: true, force: true })
      const ok = code === 0
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${basename(file)}${late ? ` (stopped after ${TIMEOUT_MS / 1000} s)` : ''}`)
      if (!ok) { console.log(out.slice(-6000)); problems.push(`${file} failed`) }
      resolve()
    })
  })
  const queue = [...here]
  await Promise.all(Array.from({ length: PARALLEL }, async () => { for (let f = queue.shift(); f; f = queue.shift()) await run(f) }))
  console.log(`${here.length} server tests that "uji" does not reach were run`)
}
if (problems.length) { console.error(problems.map((p) => `- ${p}`).join('\n')); process.exit(1) }
