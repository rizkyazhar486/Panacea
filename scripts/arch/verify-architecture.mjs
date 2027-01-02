#!/usr/bin/env node
/**
 * PanaceaMed OS — Canonical Architecture & Security Invariant Verification (ARTICLE XII).
 * Executable, deterministic, exits nonzero on any mandatory invariant violation.
 * Never prints secrets or touches production patient data.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'

const ROOT = process.cwd()
const failures = []
const checks = []

function check(id, fn) {
  try {
    fn()
    checks.push({ id, ok: true })
  } catch (err) {
    checks.push({ id, ok: false, error: err instanceof Error ? err.message : String(err) })
    failures.push(`[FAIL] ${id}: ${err instanceof Error ? err.message : String(err)}`)
  }
}

function read(rel) {
  const full = resolve(ROOT, rel)
  if (!existsSync(full)) throw new Error(`missing required file: ${rel}`)
  return readFileSync(full, 'utf8')
}

function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) walkFiles(full, out)
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(full)
  }
  return out
}

// 1. Protected Clinical AI Egress Guard wired at policy + transport boundary
check('security.ai-egress-guard', () => {
  const guard = read('server/src/domains/security/clinicalAiEgressGuard.ts')
  if (!guard.includes('inspectExternalAiEgress')) throw new Error('missing inspectExternalAiEgress export')
  const policy = read('server/src/aiRequestPolicy.ts')
  if (!policy.includes('inspectExternalAiEgress(')) throw new Error('aiRequestPolicy.ts does not enforce inspectExternalAiEgress')
  const ai = read('server/src/ai.ts')
  if (!ai.includes('inspectExternalAiEgress(system, messages)')) throw new Error('ai.ts callAnthropic missing defense-in-depth egress guard')
})

// 2. SATUSEHAT credential & error isolation
check('security.satusehat-isolation', () => {
  const srv = read('server/src/index.ts')
  const shIdx = srv.indexOf("app.post('/api/satusehat/encounter'")
  if (shIdx === -1) throw new Error('missing /api/satusehat/encounter route')
  const block = srv.slice(shIdx, shIdx + 1100)
  // Stricter than the earlier "doctor or owner" check: only a doctor with a verified licence sends a record.
  if (!block.startsWith("app.post('/api/satusehat/encounter', requireAuth, requireVerifiedDoctor, ")) throw new Error('SATUSEHAT encounter must run requireAuth and then requireVerifiedDoctor')
  const auth = read('server/src/auth.ts')
  const gate = auth.slice(auth.indexOf('export function requireVerifiedDoctor('), auth.indexOf('export const devLoginEnabled'))
  if (!gate.includes('if (!isVerifiedDoctor(getUser(id), getSettings(id))) return res.status(403)')) throw new Error('requireVerifiedDoctor must refuse anyone who is not a verified doctor')
  if (block.includes('detail: String(e)')) throw new Error('SATUSEHAT encounter leaks raw exception detail')
  const statusIdx = srv.indexOf("app.get('/api/satusehat/status'")
  const statusBlock = srv.slice(statusIdx, statusIdx + 400)
  if (!statusBlock.includes("u.role !== 'dokter'")) throw new Error('SATUSEHAT status must require dokter/owner role')
})

// 3. For You nonclinical domain isolation (no clinical EMR / SATUSEHAT imports)
check('boundary.for-you-isolation', () => {
  const forYouFiles = [
    ...walkFiles(resolve(ROOT, 'src/pages/social')),
    resolve(ROOT, 'src/pages/HomeSocialWorkspace.tsx'),
  ].filter((f) => existsSync(f))
  const forbiddenImport = /from\s+['"][^'"]*(?:\/clinical\/EMR|\/satusehat|\/bodyDigitalTwinEmrBus)['"]/
  for (const f of forYouFiles) {
    const txt = readFileSync(f, 'utf8')
    if (forbiddenImport.test(txt)) throw new Error(`For You file imports clinical/EMR module: ${f}`)
  }
})

// 4. No committed production secret literals in src/ or server/src/
check('security.no-hardcoded-secrets', () => {
  const secretPatterns = [
    /sk-ant-api03-[A-Za-z0-9_-]{20,}/,
    /sk-or-v1-[A-Za-z0-9_-]{24,}/,
    /-----BEGIN\s+(?:RSA\s+|EC\s+)?PRIVATE KEY-----/,
  ]
  const files = [...walkFiles(resolve(ROOT, 'src')), ...walkFiles(resolve(ROOT, 'server/src'))]
  for (const f of files) {
    if (f.endsWith('clinicalAiEgressGuard.ts')) continue
    const txt = readFileSync(f, 'utf8')
    for (const pat of secretPatterns) {
      if (pat.test(txt)) throw new Error(`potential secret literal in ${f}`)
    }
  }
})

// 5. Non-autonomous surgical robotics & anesthesia safety boundary
check('safety.non-autonomous-actuation', () => {
  const eng = read('src/domains/body-exposure/engine/roboticsAnesthesiaEngine.ts')
  if (!eng.includes('liveActuatorConnected: false')) throw new Error('robotics engine must keep liveActuatorConnected: false')
  if (!eng.includes('clinicallyAuthorizedDosing: false')) throw new Error('anesthesia engine must keep clinicallyAuthorizedDosing: false')
})

// 6. Asset provenance & canonical acceptance governance files present
check('governance.provenance-and-ledgers', () => {
  for (const rel of [
    'CREDITS.txt',
    'governance/ACCEPTANCE_V2.json',
    'governance/PUBLIC_ASSET_PROVENANCE_BASELINE.json',
    'governance/PR_SHAPE_POLICY.json',
    'AGENTS.md',
  ]) {
    if (!existsSync(resolve(ROOT, rel))) throw new Error(`missing canonical governance file: ${rel}`)
  }
})

for (const c of checks) {
  console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.id}${c.ok ? '' : ` — ${c.error}`}`)
}
if (failures.length > 0) {
  console.error(`\narchitecture:verify FAILED (${failures.length}/${checks.length} checks failed)`)
  process.exit(1)
}
console.log(`\narchitecture:verify PASSED (${checks.length}/${checks.length} invariants verified)`)
