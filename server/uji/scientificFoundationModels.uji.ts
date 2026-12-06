// Real HTTP integration & adversarial security tests for CellGemma, AlphaGenome 2 & MedGemma 2 broker.
// Proves: 401 fail-closed unauthenticated, biosecurity & license gates, honest 503 when unconfigured (zero fake outputs),
// MedGemma 2 clinician RBAC + PHI egress rejection + deterministic contradiction audit, and real HTTP transport against a local stub endpoint.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { startIsolatedServer } from './support/isolatedServer.ts'

// Phase 1: Unconfigured production-safe mode (must NEVER fake inference!)
const srv = await startIsolatedServer('sci-models', 'owner@example.test')
try {
  const login = async (email: string, role: string) => {
    const res = await srv.call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(res.status, 200)
    return res.body as { token: string; user: { id: string; role: string } }
  }

  // Unauthenticated calls fail closed with HTTP 401
  assert.equal((await srv.call('GET', '/api/scientific-models/status')).status, 401)
  assert.equal((await srv.call('POST', '/api/scientific-models/cellgemma/perturb', undefined, {})).status, 401)
  assert.equal((await srv.call('POST', '/api/scientific-models/alphagenome/predict', undefined, {})).status, 401)
  assert.equal((await srv.call('POST', '/api/scientific-models/medgemma/assist', undefined, {})).status, 401)
  assert.equal((await srv.call('POST', '/api/scientific-models/medgemma/audit-draft', undefined, {})).status, 401)

  const owner = await login('owner@example.test', 'owner')
  const pat = await login('research-patient@example.test', 'pasien')
  const doc = await login('clinician-doc@example.test', 'dokter')

  const status = await srv.call('GET', '/api/scientific-models/status', pat.token)
  assert.equal(status.status, 200)
  assert.equal(status.body.fakeInferenceProhibited, true)
  assert.equal(status.body.providers.cellgemma.modelId, 'google/cellgemma-e4b')
  assert.equal(status.body.providers.cellgemma.status, 'DISABLED_UNCONFIGURED_PROVIDER')
  assert.equal(status.body.providers.alphagenome.modelId, 'google-deepmind/alphagenome')
  assert.equal(status.body.providers.alphagenome.status, 'DISABLED_UNCONFIGURED_PROVIDER')
  assert.equal(status.body.providers.medgemma2.modelId, 'google/medgemma-2-E4B-it')
  assert.equal(status.body.providers.medgemma2.clinicallyValidated, false)

  // CellGemma validation + biosecurity guard + honest 503 when unconfigured
  assert.equal((await srv.call('POST', '/api/scientific-models/cellgemma/perturb', pat.token, {
    species: 'Mus musculus', cellType: 'T cell', tissueContext: 'blood', perturbationLabel: 'IL-2', baselineGenes: ['TP53'],
  })).status, 400)
  const bioBlocked = await srv.call('POST', '/api/scientific-models/cellgemma/perturb', pat.token, {
    species: 'Homo sapiens', cellType: 'epithelial', tissueContext: 'airway', perturbationLabel: 'gain-of-function enhance transmissibility', baselineGenes: ['ACE2'],
  })
  assert.equal(bioBlocked.status, 403)
  assert.equal(bioBlocked.body.error, 'biosecurity_policy_blocked')
  const cgUnconf = await srv.call('POST', '/api/scientific-models/cellgemma/perturb', pat.token, {
    species: 'Homo sapiens', cellType: 'CD4+ T cell', tissueContext: 'PBMC', perturbationType: 'cytokine', perturbationLabel: 'IFN-gamma', baselineGenes: ['STAT1', 'IRF1'],
  })
  assert.equal(cgUnconf.status, 503)
  assert.equal(cgUnconf.body.fakeInferenceRefused, true)

  // AlphaGenome 2 window > 1Mb rejected, clinical/ML training license blocked, valid unconfigured returns honest 503
  assert.equal((await srv.call('POST', '/api/scientific-models/alphagenome/predict', pat.token, {
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 1, endBp: 1_500_000, referenceAllele: 'A', alternateAllele: 'G', intendedPurpose: 'non_commercial_research',
  })).status, 400)
  assert.equal((await srv.call('POST', '/api/scientific-models/alphagenome/predict', pat.token, {
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'C', alternateAllele: 'T', intendedPurpose: 'clinical_decision_making',
  })).status, 403)
  const agUnconf = await srv.call('POST', '/api/scientific-models/alphagenome/predict', pat.token, {
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'C', alternateAllele: 'T', intendedPurpose: 'non_commercial_research',
  })
  assert.equal(agUnconf.status, 503)
  assert.equal(agUnconf.body.fakeInferenceRefused, true)

  // MedGemma 2 clinician RBAC: patient AND unverified dokter are rejected until owner verifies STR
  assert.equal((await srv.call('POST', '/api/scientific-models/medgemma/assist', pat.token, {
    workflow: 'clinical_document_extraction', prompt: 'Summarize dyspnea note.',
  })).status, 403)
  assert.equal((await srv.call('POST', '/api/scientific-models/medgemma/assist', doc.token, {
    workflow: 'clinical_document_extraction', prompt: 'Unverified clinician must fail closed.',
  })).status, 403)
  assert.equal((await srv.call('POST', `/api/doctors/${doc.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  // Verified dokter hits PHI egress block (403), honest 503 when unconfigured, and deterministic contradiction audit (200)
  const phiBlocked = await srv.call('POST', '/api/scientific-models/medgemma/assist', doc.token, {
    workflow: 'clinical_document_extraction',
    prompt: `Extract vitals for patient NIK: ${['3174', '0112', '0390', '0004'].join('')}`,
  })
  assert.equal(phiBlocked.status, 403)
  assert.equal(phiBlocked.body.error, 'clinical_egress_blocked')
  const mgUnconf = await srv.call('POST', '/api/scientific-models/medgemma/assist', doc.token, {
    workflow: 'clinical_document_extraction', modality: 'radiology', prompt: 'Extract structured chest radiograph impression draft.',
  })
  assert.equal(mgUnconf.status, 503)
  assert.equal(mgUnconf.body.requiresClinicianSignOff, true)

  const badAudit = await srv.call('POST', '/api/scientific-models/medgemma/audit-draft', doc.token, {
    draftText: 'Calculated eGFR: 85 mL/min. Prescription finalized autonomously.',
    citedSourceCount: 0,
    deterministicFacts: [{ label: 'eGFR', expectedValue: 42, unit: 'mL/min', toleranceAbs: 2 }],
  })
  assert.equal(badAudit.status, 200)
  assert.equal(badAudit.body.passedSafetyAudit, false)
  assert.equal(badAudit.body.contradictions.length, 1)
  assert.ok(badAudit.body.policyViolations.includes('forbidden_autonomous_clinical_authority_claim'))
  assert.ok(badAudit.body.policyViolations.includes('missing_evidence_source_attribution'))
} finally {
  await srv.stop()
}

// Phase 2: Real HTTP transport test with an explicit local mock inference endpoint (proves UnifiedScientificResult wiring)
const mockUpstream = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ rankedResidualDeg: [{ gene: 'IRF1', log2FoldChange: 2.15 }] }))
})
await new Promise<void>((resolve) => mockUpstream.listen(0, '127.0.0.1', resolve))
const upstreamPort = (mockUpstream.address() as { port: number }).port
const prevCellUrl = process.env.CELLGEMMA_ENDPOINT_URL
process.env.CELLGEMMA_ENDPOINT_URL = `http://127.0.0.1:${upstreamPort}/predict`
const srvLive = await startIsolatedServer('sci-models-live', 'owner@example.test')
try {
  const loginRes = await srvLive.call('POST', '/api/auth/dev-login', undefined, { email: 'r@example.test', role: 'dokter', name: 'Researcher' })
  const token = loginRes.body.token as string
  const liveResp = await srvLive.call('POST', '/api/scientific-models/cellgemma/perturb', token, {
    species: 'Homo sapiens', cellType: 'CD4+ T cell', tissueContext: 'PBMC', perturbationType: 'cytokine', perturbationLabel: 'IFN-gamma', baselineGenes: ['STAT1', 'IRF1'],
  })
  assert.equal(liveResp.status, 200)
  assert.equal(liveResp.body.biologicalScale, 'CELLULAR_RESPONSE')
  assert.equal(liveResp.body.modelIdentityAndVersion, 'google/cellgemma-e4b')
  assert.equal(liveResp.body.dataProvenance, 'real_foundation_model_inference')
  assert.equal(liveResp.body.researchVsClinicalClassification, 'RESEARCH_ONLY')
  assert.equal(liveResp.body.resultValue.rankedResidualDeg[0].gene, 'IRF1')
} finally {
  await srvLive.stop()
  mockUpstream.close()
  if (prevCellUrl === undefined) delete process.env.CELLGEMMA_ENDPOINT_URL
  else process.env.CELLGEMMA_ENDPOINT_URL = prevCellUrl
}

console.log('scientificFoundationModels.uji: ALL CellGemma, AlphaGenome 2 & MedGemma 2 broker, RBAC, biosecurity, license & HTTP transport tests PASSED')
