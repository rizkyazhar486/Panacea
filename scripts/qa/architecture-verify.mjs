import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..', '..')

function walkTsFiles(relDir) {
  const dir = join(ROOT, relDir)
  if (!existsSync(dir)) return []
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...walkTsFiles(join(relDir, entry.name)))
    } else if (/\.(ts|tsx|mjs|js)$/.test(entry.name) && !/\.(test|uji)\./.test(entry.name)) {
      out.push(join(relDir, entry.name))
    }
  }
  return out
}

export function checkForYouIsolation(files = [
  ...walkTsFiles('src/components/foryou'),
  ...walkTsFiles('src/pages/social'),
  ...(existsSync(join(ROOT, 'src/pages/HomeSocialWorkspace.tsx')) ? ['src/pages/HomeSocialWorkspace.tsx'] : []),
], readFile = (rel) => readFileSync(join(ROOT, rel), 'utf8')) {
  const forbidden = [
    /satusehat/i,
    /pages\/clinical/i,
    /rekamKlinis/i,
    /\bCareEpisode\b/,
    /\bLabResultReview\b/,
    /\/api\/clinical\b/,
    /\/api\/satusehat\b/,
    /\/api\/ai\/codemax\b/,
  ]
  const violations = []
  for (const rel of files) {
    const src = readFile(rel)
    for (const re of forbidden) {
      if (re.test(src)) {
        violations.push(`${rel} matched forbidden nonclinical-isolation rule ${re}`)
      }
    }
  }
  return violations
}

export function scanForLiveSecrets(files = [...walkTsFiles('src'), ...walkTsFiles('server/src')], readFile = (rel) => readFileSync(join(ROOT, rel), 'utf8')) {
  const secretPatterns = [
    /\bsk-ant-[A-Za-z0-9_-]{12,}\b/,
    /\bsk-or-v1-[A-Za-z0-9_-]{12,}\b/,
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
    /\bmongodb\+srv:\/\/[^\s'"]+:[^\s'"]+@/i,
  ]
  const hits = []
  for (const rel of files) {
    // Do not flag the security detector file itself which intentionally lists test regex literals.
    if (rel === 'server/src/domains/security/clinicalAiEgressGuard.ts') continue
    const src = readFile(rel)
    for (const re of secretPatterns) {
      if (re.test(src)) hits.push(`${rel} matched secret pattern ${re}`)
    }
  }
  return hits
}

export function checkClientServerSecretBoundary(readFile = (rel) => readFileSync(join(ROOT, rel), 'utf8')) {
  const violations = []
  for (const rel of walkTsFiles('src')) {
    const src = readFile(rel)
    for (const forbidden of [
      /\bSATUSEHAT_CLIENT_SECRET\b/,
      /\bANTHROPIC_API_KEY\b/,
      /\bOPENROUTER_API_KEY\b/,
      /api\.anthropic\.com/,
      /openrouter\.ai\/api/,
      /api-satusehat(?:-stg)?\.(?:kemkes|dto\.kemkes)\.go\.id/,
    ]) {
      if (forbidden.test(src)) violations.push(`${rel} exposed server-only secret/endpoint ${forbidden}`)
    }
  }

  const aiSrc = readFile('server/src/ai.ts')
  if (!aiSrc.includes('evaluateClinicalAiEgress')) {
    violations.push('server/src/ai.ts missing evaluateClinicalAiEgress enforcement')
  }
  for (const fn of ['export async function aiVision', 'export async function aiMessages', 'export async function aiConsult', 'export async function panggilModel']) {
    const start = aiSrc.indexOf(fn)
    if (start === -1) {
      violations.push(`server/src/ai.ts missing ${fn}`)
      continue
    }
    const slice = aiSrc.slice(start, start + 1400)
    if (!slice.includes('evaluateClinicalAiEgress')) {
      violations.push(`${fn} does not call evaluateClinicalAiEgress before external inference`)
    }
  }

  const aiPolicySrc = readFile('server/src/aiRequestPolicy.ts')
  if (!aiPolicySrc.includes('evaluateClinicalAiEgress')) {
    violations.push('server/src/aiRequestPolicy.ts missing evaluateClinicalAiEgress enforcement')
  }

  const serverIndex = readFile('server/src/index.ts')
  if (!serverIndex.includes('sanitizeSatusehatError')) {
    violations.push('server/src/index.ts missing sanitizeSatusehatError on SATUSEHAT error responses')
  }
  const statusStart = serverIndex.indexOf("app.get('/api/satusehat/status'")
  if (statusStart === -1 || !serverIndex.slice(statusStart, statusStart + 350).includes("u.role !== 'dokter'")) {
    violations.push('server/src/index.ts GET /api/satusehat/status missing clinician/owner role enforcement')
  }
  return violations
}

function runStep(label, cmd, cwd = ROOT) {
  process.stdout.write(`==> [architecture:verify] ${label}... `)
  execSync(cmd, { cwd, stdio: 'pipe' })
  console.log('OK')
}

function main() {
  const forYouViolations = checkForYouIsolation()
  if (forYouViolations.length) throw new Error(`For You isolation violated:\n  ${forYouViolations.join('\n  ')}`)
  console.log('==> [architecture:verify] For You nonclinical isolation: OK')

  const boundaryViolations = checkClientServerSecretBoundary()
  if (boundaryViolations.length) throw new Error(`Client/Server secret & AI egress boundary violated:\n  ${boundaryViolations.join('\n  ')}`)
  console.log('==> [architecture:verify] AI egress & SATUSEHAT secret isolation: OK')

  const secretHits = scanForLiveSecrets()
  if (secretHits.length) throw new Error(`Potential committed secrets detected:\n  ${secretHits.join('\n  ')}`)
  console.log('==> [architecture:verify] Static secret scan: OK')

  if (!existsSync(join(ROOT, 'architecture.cmd')) || statSync(join(ROOT, 'architecture.cmd')).size === 0) {
    throw new Error('Missing cross-platform architecture.cmd wrapper at repo root')
  }
  console.log('==> [architecture:verify] architecture.cmd wrapper present: OK')

  runStep('architecture ratchet', 'node scripts/arch/ratchet.mjs')
  runStep('dependency-cruiser layer boundaries', 'npx depcruise src server/src --config .dependency-cruiser.cjs --ignore-known')
  runStep('source registry provenance', 'node scripts/qa/validate-source-registry.mjs')
  runStep('clinical claim guard', 'node scripts/qa/claim-guard.mjs')
  runStep('architecture verify unit tests', 'node --test scripts/qa/architecture-verify.test.mjs')

  if (existsSync(join(ROOT, 'server/node_modules/.bin/tsx'))) {
    const tmpData = `/tmp/panacea-arch-verify-${process.pid}.json`
    const envCmd = `PANACEA_DATA_FILE="${tmpData}"`
    runStep('server clinical AI egress & prompt-injection guard', `${envCmd} ./node_modules/.bin/tsx uji/clinicalAiEgressGuard.uji.ts`, join(ROOT, 'server'))
    runStep('server AI proxy request policy', `${envCmd} ./node_modules/.bin/tsx uji/aiRequestPolicy.uji.ts`, join(ROOT, 'server'))
    runStep('server clinical patient access isolation', `${envCmd} ./node_modules/.bin/tsx uji/aksesKlinis.uji.ts`, join(ROOT, 'server'))
    runStep('server SATUSEHAT boundary', `${envCmd} ./node_modules/.bin/tsx uji/satusehat.uji.ts`, join(ROOT, 'server'))
  }

  console.log('PANACEA ARCHITECTURE VERIFY: ALL INVARIANTS PASS')
}

const isEntry = process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)
if (isEntry) main()
