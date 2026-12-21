import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const evidenceSrc = readFileSync(new URL('../../src/lib/evidence.ts', import.meta.url), 'utf8')
const pageSrc = readFileSync(new URL('../../src/pages/medstudy/ClinicalEvidence.tsx', import.meta.url), 'utf8')

// Client-side localStorage must never mint lifetime "founding user" entitlements.
assert.doesNotMatch(evidenceSrc, /FOUNDER_KEY\s*=\s*'pmd_evidence_founder_v1'/, 'evidence.ts must not grant founder slots from localStorage')
assert.doesNotMatch(evidenceSrc, /SLOTS_KEY\s*=\s*'pmd_evidence_slots_v1'/, 'evidence.ts must not track global founder slots in browser localStorage')
assert.match(evidenceSrc, /export function isEvidenceFounder\(\): boolean \{\s*(?:\/\/[^\n]*\n\s*)*return false\s*\}/, 'isEvidenceFounder must fail closed')
assert.match(evidenceSrc, /export function claimFounderIfEligible\(\): boolean \{\s*(?:\/\/[^\n]*\n\s*)*return false\s*\}/, 'claimFounderIfEligible must fail closed')

assert.doesNotMatch(pageSrc, /unlimited free forever/i, 'ClinicalEvidence.tsx must not promise unlimited free forever from client state')
assert.doesNotMatch(pageSrc, /≈ Rp150,000/, 'ClinicalEvidence.tsx must not present simulated local wallet PNC as live Rp150,000 billing')

// Debit must occur strictly after await askClinicalEvidence(...) succeeds, never before.
const askCallIdx = pageSrc.indexOf('await askClinicalEvidence(')
const spendCallIdx = pageSrc.indexOf('spendPnc(')
const catchIdx = pageSrc.indexOf('} catch (e) {', askCallIdx)
assert.ok(askCallIdx > 0 && spendCallIdx > 0 && catchIdx > 0, 'ClinicalEvidence.tsx must invoke askClinicalEvidence and spendPnc inside try/catch')
assert.ok(
  spendCallIdx > askCallIdx && spendCallIdx < catchIdx,
  'ClinicalEvidence.tsx must debit spendPnc ONLY after await askClinicalEvidence succeeds (before catch)',
)

console.log('clinical-evidence-gate: fail-closed founder entitlement & post-success debit contract PASS')
