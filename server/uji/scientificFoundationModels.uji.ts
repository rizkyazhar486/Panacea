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
  assert.equal(status.body.providers.cellgemma.status, 'UNCONFIGURED')
  assert.equal(status.body.providers.alphagenome.modelId, 'google-deepmind/alphagenome')
  assert.equal(status.body.providers.alphagenome.status, 'UNCONFIGURED')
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
  assert.deepEqual(status.body.providers.medgemma2.acceptedInputModalities, [])
  const imageRequest = await srv.call('POST', '/api/scientific-models/medgemma/assist', doc.token, {
    workflow: 'clinical_document_extraction', modality: 'radiology', prompt: 'Extract a teaching-case result.',
  })
  assert.equal(imageRequest.status, 400)
  assert.equal(imageRequest.body.error, 'unsupported_clinical_modality')
  const mgUnconf = await srv.call('POST', '/api/scientific-models/medgemma/assist', doc.token, {
    workflow: 'clinical_document_extraction', modality: 'text', prompt: 'Extract fields from a teaching case.',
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

// A configured address, API key or commercial flag cannot confer entitlement or authorize egress.
let upstreamRequests = 0
const upstream = createServer((_req, res) => {
  upstreamRequests++
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ invalidProviderPayload: true }))
})
await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve))
const url = `http://127.0.0.1:${(upstream.address() as { port: number }).port}/predict`
const env = {
  CELLGEMMA_ENDPOINT_URL: url,
  ALPHAGENOME_ENDPOINT_URL: url,
  ALPHAGENOME_API_KEY: 'test-only',
  ALPHAGENOME_COMMERCIAL_AUTHORIZED: 'true',
  MEDGEMMA2_ENDPOINT_URL: url,
  MEDGEMMA2_API_KEY: 'test-only',
}
const original = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]))
Object.assign(process.env, env)
try {
  const srvConfigured = await startIsolatedServer('sci-models-unverified', 'owner@example.test')
  try {
    const owner = await srvConfigured.call('POST', '/api/auth/dev-login', undefined, { email: 'owner@example.test', role: 'owner', name: 'Owner' })
    const doc = await srvConfigured.call('POST', '/api/auth/dev-login', undefined, { email: 'clinician@example.test', role: 'dokter', name: 'Clinician' })
    assert.equal((await srvConfigured.call('POST', `/api/doctors/${doc.body.user.id}/verify`, owner.body.token, { status: 'verified' })).status, 200)
    const token = doc.body.token as string
    const status = await srvConfigured.call('GET', '/api/scientific-models/status', token)
    const keys = ['cellgemma', 'alphagenome', 'medgemma2']
    for (const key of keys) {
      assert.equal(status.body.providers[key].configured, true)
      assert.equal(status.body.providers[key].status, 'CONFIGURED_NOT_VERIFIED')
    }
    assert.equal(status.body.providers.alphagenome.commercialAuthorized, false)
    const interval = { assembly: 'GRCh38', chromosome: 'chr1', startBp: 10, endBp: 10, referenceAllele: 'C', alternateAllele: 'T' }
    const cases = [
      ['cellgemma/perturb', { species: 'human', cellType: 'teaching reference', tissueContext: 'reference tissue', perturbationLabel: 'teaching case', baselineGenes: ['TP53'] }],
      ['alphagenome/predict', interval],
      ['medgemma/assist', { workflow: 'clinical_document_extraction', prompt: 'Extract fields from a teaching case.' }],
    ] as const
    for (const [route, payload] of cases) {
      const response = await srvConfigured.call('POST', '/api/scientific-models/' + route, token, payload)
      assert.equal(response.status, 503)
      assert.equal(response.body.error, 'provider_adapter_not_verified')
      assert.equal(response.body.dataProvenance, undefined)
      assert.equal(response.body.resultValue, undefined)
    }
    for (const [intendedPurpose, expected] of [['commercial_cloud_authorized', 403], ['anything', 400]] as const) {
      const response = await srvConfigured.call('POST', '/api/scientific-models/alphagenome/predict', token, { ...interval, intendedPurpose })
      assert.equal(response.status, expected)
    }
    assert.equal(upstreamRequests, 0)
  } finally {
    await srvConfigured.stop()
  }
} finally {
  await new Promise<void>((resolve, reject) => upstream.close(error => error ? reject(error) : resolve()))
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

console.log('scientificFoundationModels.uji: authentication, draft policy and configured-provider egress denial passed')
