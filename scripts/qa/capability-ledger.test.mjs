// Capability evidence ledger (L0-L6): the committed ledger may never claim a higher level than the evidence
// supports when rebuilt from the repository, and the level rules themselves are pinned with positive and
// negative cases. The gate deliberately does not demand byte equality, so an unrelated PR that moves an
// import does not fail here; it only fails when a level would be promoted without evidence.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildLedger, computeLevel, maturityScore, npmRunSteps, resolveImport, ROOT } from '../ledger/capability-ledger.mjs'

const committed = JSON.parse(readFileSync(new URL('../../governance/CAPABILITY_EVIDENCE_LEDGER.json', import.meta.url), 'utf8'))
const seed = JSON.parse(readFileSync(new URL('../../governance/CAPABILITY_EVIDENCE_SEED.json', import.meta.url), 'utf8'))

test('no committed level is higher than a rebuild from evidence', () => {
  const rebuilt = new Map(buildLedger(ROOT).capabilities.map((c) => [c.id, c]))
  for (const c of committed.capabilities) {
    const r = rebuilt.get(c.id)
    assert.ok(r, `${c.id} is in the ledger but not in the seed`)
    assert.ok(c.level <= r.level, `${c.id}: committed L${c.level} but evidence supports L${r.level} (${r.nextLevelBlockedBy.join('; ')})`)
  }
  assert.deepEqual(committed.capabilities.map((c) => c.id).sort(), seed.capabilities.map((c) => c.id).sort())
})

test('the seed never states a level; only the builder does', () => {
  for (const c of seed.capabilities) {
    assert.equal('level' in c, false, `${c.id} must not carry a hand-written level`)
    assert.ok(c.modules.length > 0 && c.tests.length > 0, `${c.id} needs modules and tests`)
  }
})

test('nothing is at L4 or above while production is unverified', () => {
  const prodOk = committed.evidence.production?.conclusion === 'success' && committed.evidence.production?.deployedSha === committed.baselineSha
  if (!prodOk) assert.equal(committed.capabilities.filter((c) => c.level >= 4).length, 0)
})

const SHA = 'a'.repeat(40)
const cap = { id: 'x', modules: ['m.ts'], tests: ['scripts/uji/t.mts'] }
const evidence = (over = {}) => ({
  baselineSha: SHA,
  exists: () => true,
  reachable: () => true,
  ciRunner: () => ['.github/workflows/w.yml'],
  localRun: { sha: SHA, results: { 'scripts/uji/t.mts': 'pass' } },
  ciRun: { runs: [{ workflow: '.github/workflows/w.yml', sha: SHA, conclusion: 'success' }] },
  production: { conclusion: 'success', deployedSha: SHA },
  attestations: [],
  ...over,
})

test('level rules: each missing piece of evidence caps the level', () => {
  assert.equal(computeLevel(cap, evidence({ exists: (p) => p !== 'm.ts' })).level, 0)
  assert.equal(computeLevel(cap, evidence({ reachable: () => false })).level, 1)
  assert.equal(computeLevel(cap, evidence({ localRun: { sha: 'b'.repeat(40), results: { 'scripts/uji/t.mts': 'pass' } } })).level, 1, 'a local run at another SHA does not count')
  assert.equal(computeLevel(cap, evidence({ localRun: { sha: SHA, results: { 'scripts/uji/t.mts': 'fail' } } })).level, 1)
  assert.equal(computeLevel(cap, evidence({ ciRunner: () => [] })).level, 2, 'a test no workflow runs stops at L2')
  assert.equal(computeLevel(cap, evidence({ ciRun: { runs: [{ workflow: '.github/workflows/w.yml', sha: SHA, conclusion: 'failure' }] } })).level, 2)
  assert.equal(computeLevel(cap, evidence({ production: { conclusion: 'failure', deployedSha: null } })).level, 3)
  assert.equal(computeLevel(cap, evidence({ production: { conclusion: 'success', deployedSha: 'c'.repeat(40) } })).level, 3, 'production must serve the baseline SHA')
  assert.equal(computeLevel(cap, evidence()).level, 4)
  assert.equal(computeLevel(cap, evidence({ attestations: [{ capability: 'x', reviewer: 'R', independent: false, sha: SHA }] })).level, 4, 'self-review does not count')
  assert.equal(computeLevel(cap, evidence({ attestations: [{ capability: 'x', reviewer: 'R', independent: true, sha: SHA }] })).level, 5)
  assert.equal(computeLevel(cap, evidence({ attestations: [{ capability: 'x', reviewer: 'R', independent: true, sha: SHA, authorization: 'permit-1' }] })).level, 6)
})

test('maturity score follows M = 100 * sum(w * L / 6) / sum(w)', () => {
  assert.equal(maturityScore([{ weight: 1, level: 6 }, { weight: 1, level: 0 }]), 50)
  assert.equal(maturityScore([{ weight: 3, level: 3 }, { weight: 1, level: 6 }]), 62.5)
  assert.equal(maturityScore([]), 0)
})

test('CI step detection tells root steps from server steps', () => {
  const wfs = [{ file: 'a.yml', text: '      - name: x\n        run: npm run uji\n      - name: y\n        working-directory: server\n        run: npm run uji\n' }]
  assert.deepEqual(npmRunSteps(wfs).map((s) => s.dir), ['root', 'server'])
})

test('import resolution follows relative paths only', () => {
  assert.equal(resolveImport(ROOT, 'src/main.tsx', 'react'), null)
  assert.equal(resolveImport(ROOT, 'scripts/qa/capability-ledger.test.mjs', '../ledger/capability-ledger.mjs'), 'scripts/ledger/capability-ledger.mjs')
})
