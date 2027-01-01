#!/usr/bin/env node
// Read-only V5 external-gate & live-production readiness preflight.
// Never modifies data, never sends credentials, and never marks human/device
// gates as passed. Intended for founders/CTOs to see the exact remaining
// external actions alongside live deployment parity in one command.
//
// Usage:
//   node scripts/ops/v5-gate-preflight.mjs                 # live + repo audit
//   node scripts/ops/v5-gate-preflight.mjs --offline       # repo audit only
//   node scripts/ops/v5-gate-preflight.mjs --json          # machine-readable
//   node scripts/ops/v5-gate-preflight.mjs --target <sha>  # require both frontend hosts to serve this SHA
//   node scripts/ops/v5-gate-preflight.mjs --backend-target <sha> # require this backend SHA

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const defaultRoot = path.resolve(__dirname, '../..')

export const V5_DEVICE_AND_COMMERCIAL_GATES = Object.freeze([
  {
    id: 'V5-APPLE-WATCH-S9',
    owner: 'device-owner',
    status: 'PENDING_PHYSICAL_DEVICE',
    blocker: 'Requires real Apple Watch Series 9 workout/HR webhook delivery via Health Auto Export (#3325).',
    evidenceNeeded: 'Timestamped delivery payload check (no raw PHI committed) + UI readback on signed-in test account.',
  },
  {
    id: 'V5-PHONE-GPS-PACE4',
    owner: 'device-owner',
    status: 'PENDING_PHYSICAL_DEVICE',
    blocker: 'Requires real-phone outdoor GPS run and Pace-4 adaptation check (#3425-#3430 merged first).',
    evidenceNeeded: 'Measured route distance/duration, GPS conflict check, and easy-session adaptation note on physical phone.',
  },
  {
    id: 'V5-PNC-MONGO-GOLIVE',
    owner: 'founder-and-security-reviewer',
    status: 'PENDING_CI_WIRING_AND_SIGNOFF',
    blocker: 'Live PNC sales stay paused (503) until #3432 replica-set CI passes 9/9, split-brain-safe store.ts/index.ts wiring merges, staging replica-set smoke passes, and founder enables PNC_MONGO_SALES_ENABLED=1.',
    evidenceNeeded: 'Exact-head CI link for mongo-subscription-settlement (9/9) + staging rollback test + signed founder approval.',
  },
  {
    id: 'V5-INDEPENDENT-SIGNOFF',
    owner: 'clinical-pharmacist-legal',
    status: 'PENDING_HUMAN_REVIEW',
    blocker: 'Requires independent physician/pharmacist/UU PDP counsel/security sign-off (e.g. EXT-* and clinical calculators/cds).',
    evidenceNeeded: 'Dated reviewer decision records with reviewer name, qualification, and exact reviewed commit SHA.',
  },
])

export function auditExternalGates(repoRoot = defaultRoot) {
  const acceptancePath = path.join(repoRoot, 'governance/ACCEPTANCE_V2.json')
  const externalMdPath = path.join(repoRoot, 'docs/governance/EXTERNAL_GATES.md')
  const acceptance = JSON.parse(readFileSync(acceptancePath, 'utf8'))
  const externalMd = readFileSync(externalMdPath, 'utf8')

  const linkById = new Map()
  for (const line of externalMd.split('\n')) {
    const m = line.match(/\|\s*\*\*(EXT-[A-Z0-9-]+)\*\*.*?\(([^)]+\.md)\)/)
    if (m) linkById.set(m[1], m[2].replace(/^\.\.\/\.\.\//, ''))
  }

  const gates = (acceptance.externalGates ?? []).map((g) => {
    const relPath = linkById.get(g.id) ?? null
    const artifactExists = relPath ? existsSync(path.join(repoRoot, relPath)) : false
    return {
      id: g.id,
      owner: g.owner,
      status: g.status,
      artifactPath: relPath,
      artifactExists,
    }
  })

  const missingArtifacts = gates.filter((g) => !g.artifactExists).map((g) => g.id)
  const deferredCount = gates.filter((g) => g.status === 'DEFERRED_FINAL_STAGE').length

  return {
    totalExternalGates: gates.length,
    deferredCount,
    missingArtifacts,
    gates,
    v5Pending: V5_DEVICE_AND_COMMERCIAL_GATES,
  }
}

async function fetchJson(url, timeoutMs = 10_000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } })
    const text = await res.text()
    let data = null
    try { data = JSON.parse(text) } catch { /* non-JSON body */ }
    return { ok: res.ok, status: res.status, data }
  } catch (err) {
    return { ok: false, status: 0, error: (err instanceof Error ? err.message : String(err)) }
  } finally {
    clearTimeout(timer)
  }
}

const isCommitSha = (value) => typeof value === 'string' && /^[0-9a-f]{40}$/i.test(value)

export function backendHealthProblems(health) {
  const problems = []
  if (health?.ok !== true || !isCommitSha(health?.build?.commit) || !['mongo', 'berkas'].includes(health?.penyimpanan) || typeof health?.penyimpananSehat !== 'boolean' || !Number.isSafeInteger(health?.http?.s5xx) || health.http.s5xx < 0) {
    problems.push('backend health schema invalid or incomplete')
  }
  if (health?.penyimpananSehat === false) problems.push('backend reports penyimpananSehat=false')
  if (typeof health?.http?.s5xx === 'number' && health.http.s5xx > 0) {
    problems.push(`backend reports http.s5xx=${health.http.s5xx}`)
  }
  return problems
}

export function evaluateLiveSnapshot(snapshot, targetSha = null, backendTargetSha = null) {
  const problems = []
  const apexSha = snapshot.apex?.data?.commitSha ?? null
  const wwwSha = snapshot.www?.data?.commitSha ?? null
  const backendSha = snapshot.backend?.data?.build?.commit ?? null

  if (!snapshot.apex?.ok || !isCommitSha(apexSha) || snapshot.apex?.data?.dirty !== false) problems.push(`apex build-info unreadable (HTTP ${snapshot.apex?.status ?? 0})`)
  if (!snapshot.www?.ok || !isCommitSha(wwwSha) || snapshot.www?.data?.dirty !== false) problems.push(`www build-info unreadable (HTTP ${snapshot.www?.status ?? 0})`)
  if (isCommitSha(apexSha) && isCommitSha(wwwSha) && apexSha !== wwwSha) problems.push(`apex/www SHA mismatch (${apexSha.slice(0, 9)} vs ${wwwSha.slice(0, 9)})`)
  if (targetSha && apexSha !== targetSha) problems.push('apex does not serve --target')
  if (targetSha && wwwSha !== targetSha) problems.push('www does not serve --target')
  if (backendTargetSha && backendSha !== backendTargetSha) problems.push('backend does not serve --backend-target')
  if (!snapshot.backend?.ok) problems.push(`backend /api/health unreadable (HTTP ${snapshot.backend?.status ?? 0})`)
  problems.push(...backendHealthProblems(snapshot.backend?.data))

  return {
    apexSha,
    wwwSha,
    backendSha,
    apexDirty: snapshot.apex?.data?.dirty ?? null,
    wwwDirty: snapshot.www?.data?.dirty ?? null,
    storageMode: snapshot.backend?.data?.penyimpanan ?? null,
    storageHealthy: snapshot.backend?.data?.penyimpananSehat ?? null,
    s5xx: snapshot.backend?.data?.http?.s5xx ?? null,
    matchesTarget: targetSha || backendTargetSha ? {
      apex: targetSha ? apexSha === targetSha : null,
      www: targetSha ? wwwSha === targetSha : null,
      backend: backendTargetSha ? backendSha === backendTargetSha : null,
    } : null,
    problems,
  }
}

export async function runPreflight(args = []) {
  const offline = args.includes('--offline')
  const asJson = args.includes('--json')
  const readTarget = (flag) => {
    const index = args.indexOf(flag)
    if (index < 0) return null
    if (offline || args.lastIndexOf(flag) !== index || !isCommitSha(args[index + 1])) {
      throw new Error(`${flag} requires one full commit SHA and a live check`)
    }
    return args[index + 1].toLowerCase()
  }
  const targetSha = readTarget('--target')
  const backendTargetSha = readTarget('--backend-target')

  const audit = auditExternalGates(defaultRoot)
  let live = null
  if (!offline) {
    const [apex, www, backend] = await Promise.all([
      fetchJson('https://panaceamed.id/build-info.json'),
      fetchJson('https://www.panaceamed.id/build-info.json'),
      fetchJson('https://panaceamed-backend.onrender.com/api/health'),
    ])
    live = evaluateLiveSnapshot({ apex, www, backend }, targetSha, backendTargetSha)
  }

  const exitCode = audit.missingArtifacts.length > 0 || (live ? live.problems.length > 0 : false) ? 1 : 0
  const report = {
    schema: 'panacea-v5-preflight/v1',
    checkedAt: new Date().toISOString(),
    offline,
    targetSha,
    backendTargetSha,
    audit,
    live,
    exitCode,
  }

  if (asJson) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log(`PanaceaMed V5 Gate Preflight (${offline ? 'offline' : 'live+repo'})`)
    console.log(`External gates: ${audit.totalExternalGates} total, ${audit.deferredCount} DEFERRED_FINAL_STAGE, ${audit.missingArtifacts.length} missing artifacts`)
    if (audit.missingArtifacts.length) {
      console.log(`  MISSING: ${audit.missingArtifacts.join(', ')}`)
    }
    if (live) {
      console.log(`Live apex:    ${live.apexSha ?? 'UNKNOWN'} (dirty=${live.apexDirty})`)
      console.log(`Live www:     ${live.wwwSha ?? 'UNKNOWN'} (dirty=${live.wwwDirty})`)
      console.log(`Live backend: ${live.backendSha ?? 'UNKNOWN'} (storage=${live.storageMode}, healthy=${live.storageHealthy}, s5xx=${live.s5xx})`)
      if (live.problems.length) {
        console.log(`Live problems: ${live.problems.join('; ')}`)
      }
    }
    console.log('Pending V5 human/device/commercial gates (never auto-passed by code):')
    for (const g of audit.v5Pending) {
      console.log(`  - [${g.status}] ${g.id} (${g.owner}): ${g.blocker}`)
    }
  }
  return report
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runPreflight(process.argv.slice(2)).then((r) => {
    process.exitCode = r.exitCode
  }).catch((err) => {
    console.error(err.message)
    process.exitCode = 1
  })
}
