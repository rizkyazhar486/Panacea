import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { startIsolatedServer } from './support/isolatedServer.ts'
import {
  executeVerifiedProviderCall,
  isApprovedHttpsProviderUrl,
  validateProviderDestinationUrl,
  validateStrictProviderResponse,
} from '../src/modules/scientificModels/foundationModelBroker.js'

// Unit verification of approved TLS egress allowlist & strict response validator
assert.equal(isApprovedHttpsProviderUrl('http://127.0.0.1:8080/predict'), false)
assert.equal(isApprovedHttpsProviderUrl('https://169.254.169.254/latest'), false)
assert.equal(isApprovedHttpsProviderUrl('https://us-central1-aiplatform.googleapis.com/v1/predict'), true)
assert.equal(
  validateStrictProviderResponse({
    providerKey: 'alphagenome',
    expectedModelId: 'google-deepmind/alphagenome',
    requestId: 'r1',
    rawByteLength: 200,
    isLocalStub: true,
    payload: {
      modelId: 'google-deepmind/alphagenome', modelRevision: 'v2.0', resultId: 'ag-1', requestId: 'r1',
      modality: 'variant_effect_avi', scientificUnits: 'AVI_zscore', executionTimestampIso: '2026-12-06T09:00:00.000Z',
      aviScore: 1.25, tracks: [{ trackId: 'rna_seq', value: 0.42, unit: 'log2_cpm' }],
    },
  }).ok,
  true,
)
assert.equal(
  validateStrictProviderResponse({
    providerKey: 'alphagenome',
    expectedModelId: 'google-deepmind/alphagenome',
    requestId: 'r1',
    rawByteLength: 200,
    isLocalStub: false,
    payload: { modelId: 'google-deepmind/alphagenome', error: 'upstream_failed' },
  }).ok,
  false,
)

// Phase 1: Unconfigured production-safe mode (must NEVER fake inference, must enforce RBAC & PHI egress on ALL 3 models)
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

  // Patient caller status shows researchAccessGranted=false and is blocked with 403 across ALL model endpoints
  const patStatus = await srv.call('GET', '/api/scientific-models/status', pat.token)
  assert.equal(patStatus.status, 200)
  assert.equal(patStatus.body.fakeInferenceProhibited, true)
  assert.equal(patStatus.body.callerEntitlement.researchAccessGranted, false)
  assert.equal(patStatus.body.callerEntitlement.clinicalAssistGranted, false)
  assert.equal(patStatus.body.providers.cellgemma.status, 'UNCONFIGURED')
  assert.equal(patStatus.body.providers.alphagenome.status, 'UNCONFIGURED')
  assert.equal(patStatus.body.providers.medgemma2.clinicallyValidated, false)
  assert.equal(patStatus.body.providers.medgemma2.modalityGates.radiology.softwareSupported, false)

  assert.equal((await srv.call('POST', '/api/scientific-models/cellgemma/perturb', pat.token, {
    species: 'Homo sapiens', cellType: 'CD4+ T cell', tissueContext: 'PBMC', perturbationLabel: 'IFN-gamma', baselineGenes: ['TP53'],
  })).status, 403)
  assert.equal((await srv.call('POST', '/api/scientific-models/alphagenome/predict', pat.token, {
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'C', alternateAllele: 'T', intendedPurpose: 'non_commercial_research',
  })).status, 403)
  assert.equal((await srv.call('POST', '/api/scientific-models/medgemma/assist', pat.token, {
    workflow: 'clinical_document_extraction', prompt: 'Summarize lab findings.',
  })).status, 403)

  // Unverified self-registered dokter is ALSO rejected until Owner verifies STR
  assert.equal((await srv.call('POST', '/api/scientific-models/medgemma/assist', doc.token, {
    workflow: 'clinical_document_extraction', prompt: 'Summarize lab findings.',
  })).status, 403)
  assert.equal((await srv.call('POST', `/api/doctors/${doc.user.id}/verify`, owner.token, { status: 'verified' })).status, 200)

  // CellGemma: species guard, deprecated HGNC block, PHI egress block, biosecurity block & honest 503
  assert.equal((await srv.call('POST', '/api/scientific-models/cellgemma/perturb', doc.token, {
    species: 'Mus musculus', cellType: 'T cell', tissueContext: 'blood', perturbationLabel: 'IL-2', baselineGenes: ['TP53'],
  })).status, 400)
  const depBlocked = await srv.call('POST', '/api/scientific-models/cellgemma/perturb', doc.token, {
    species: 'Homo sapiens', cellType: 'T cell', tissueContext: 'PBMC', perturbationLabel: 'IL-2', baselineGenes: ['MLL'],
  })
  assert.equal(depBlocked.status, 400)
  assert.equal(depBlocked.body.error, 'deprecated_hgnc_symbol')
  assert.equal(depBlocked.body.replacementSymbol, 'KMT2A')

  const cgPhiBlocked = await srv.call('POST', '/api/scientific-models/cellgemma/perturb', doc.token, {
    species: 'Homo sapiens', cellType: 'PBMC', tissueContext: 'NIK: 3171234567890001', perturbationLabel: 'IFN-gamma', baselineGenes: ['TP53'],
  })
  assert.equal(cgPhiBlocked.status, 403)
  assert.equal(cgPhiBlocked.body.error, 'clinical_egress_blocked')
  const cgTenantBlocked = await srv.call('POST', '/api/scientific-models/cellgemma/perturb', doc.token, {
    species: 'Homo sapiens', cellType: 'PBMC', tissueContext: 'PBMC', perturbationLabel: 'IFN-gamma', patientUserId: 'pt-secret-1', baselineGenes: ['TP53'],
  })
  assert.equal(cgTenantBlocked.status, 403)
  assert.equal(cgTenantBlocked.body.error, 'cross_tenant_or_phi_subject_blocked')

  const bioBlocked = await srv.call('POST', '/api/scientific-models/cellgemma/perturb', doc.token, {
    species: 'Homo sapiens', cellType: 'epithelial', tissueContext: 'airway', perturbationLabel: 'gain-of-function enhance transmissibility', baselineGenes: ['ACE2'],
  })
  assert.equal(bioBlocked.status, 403)
  assert.equal(bioBlocked.body.error, 'biosecurity_policy_blocked')

  const cgUnconf = await srv.call('POST', '/api/scientific-models/cellgemma/perturb', doc.token, {
    species: 'Homo sapiens', cellType: 'CD4+ T cell', tissueContext: 'PBMC', perturbationType: 'cytokine', perturbationLabel: 'IFN-gamma', baselineGenes: ['P53', 'STAT1', 'IRF1'],
  })
  assert.equal(cgUnconf.status, 503)
  assert.equal(cgUnconf.body.fakeInferenceRefused, true)
  assert.equal(cgUnconf.body.resolvedAliases[0].to, 'TP53')

  // AlphaGenome 2: PHI egress block, assembly chromosome mismatch, out-of-bounds coord, 1Mb cap, license block, honest 503
  assert.equal((await srv.call('POST', '/api/scientific-models/alphagenome/predict', doc.token, {
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'C', alternateAllele: 'T', tissueOntologyId: 'MRN: RM-998877', intendedPurpose: 'non_commercial_research',
  })).status, 403)
  assert.equal((await srv.call('POST', '/api/scientific-models/alphagenome/predict', doc.token, {
    assembly: 'mm10', chromosome: 'chr20', startBp: 100, endBp: 100, referenceAllele: 'A', alternateAllele: 'G', intendedPurpose: 'non_commercial_research',
  })).status, 400)
  assert.equal((await srv.call('POST', '/api/scientific-models/alphagenome/predict', doc.token, {
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 99_000_000, endBp: 99_000_000, referenceAllele: 'A', alternateAllele: 'G', intendedPurpose: 'non_commercial_research',
  })).status, 400)
  assert.equal((await srv.call('POST', '/api/scientific-models/alphagenome/predict', doc.token, {
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 1, endBp: 1_500_000, referenceAllele: 'A', alternateAllele: 'G', intendedPurpose: 'non_commercial_research',
  })).status, 400)
  assert.equal((await srv.call('POST', '/api/scientific-models/alphagenome/predict', doc.token, {
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'C', alternateAllele: 'T', intendedPurpose: 'clinical_decision_making',
  })).status, 403)
  const agUnconf = await srv.call('POST', '/api/scientific-models/alphagenome/predict', doc.token, {
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'C', alternateAllele: 'T', intendedPurpose: 'non_commercial_research',
  })
  assert.equal(agUnconf.status, 503)
  assert.equal(agUnconf.body.fakeInferenceRefused, true)

  // MedGemma 2: non-text modality rejected, PHI egress blocked, honest 503, deterministic audit catches contradictions
  assert.equal((await srv.call('POST', '/api/scientific-models/medgemma/assist', doc.token, {
    workflow: 'imaging', modality: 'radiology', prompt: 'Describe chest film.',
  })).status, 400)
  const phiBlocked = await srv.call('POST', '/api/scientific-models/medgemma/assist', doc.token, {
    workflow: 'clinical_document_extraction', prompt: 'Patient NIK: 3171234567890001 MRN: RM-998877 needs discharge summary.',
  })
  assert.equal(phiBlocked.status, 403)
  assert.equal(phiBlocked.body.error, 'clinical_egress_blocked')
  const mgUnconf = await srv.call('POST', '/api/scientific-models/medgemma/assist', doc.token, {
    workflow: 'clinical_document_extraction', prompt: 'Extract structured problem list from anonymized teaching note.',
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

// Phase 2: Configured address, API key or commercial flag cannot confer entitlement or authorize unverified egress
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
    for (const key of ['cellgemma', 'alphagenome', 'medgemma2'] as const) {
      assert.equal(status.body.providers[key].configured, true)
      assert.equal(status.body.providers[key].status, 'CONFIGURED_NOT_VERIFIED')
      assert.equal(status.body.providers[key].endpointTlsApproved, false, 'Loopback HTTP endpoint must be flagged endpointTlsApproved=false')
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
      assert.ok(typeof response.body.requestId === 'string' && response.body.requestId.length >= 8)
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

// Phase 3: Verified transport helper (SSRF rejection + schema-checked loopback assigns TRANSPORT_VERIFIED, NEVER MODEL_INFERENCE_VERIFIED)
{
  let stubMode: 'invalid' | 'nan' | 'valid' = 'invalid'
  const stub = createServer((req, res) => {
    const corr = String(req.headers['x-correlation-id'] ?? 'r1')
    res.writeHead(200, { 'content-type': 'application/json' })
    if (stubMode === 'invalid') res.end(JSON.stringify({ invalid: true }))
    else if (stubMode === 'nan') res.end(`{"modelId":"google/cellgemma-e4b","modelRevision":"e4b-r1","resultId":"res-n","requestId":"${corr}","modality":"human_cell_sentence_expression","scientificUnits":"log2FC","executionTimestampIso":"2026-12-06T09:00:00.000Z","rankedResidualDeg":[{"gene":"IRF1","deltaLog2FoldChange":1e999}]}`)
    else res.end(JSON.stringify({ modelId: 'google/cellgemma-e4b', modelRevision: 'e4b-2026-10', resultId: 'res-ok', requestId: corr, modality: 'human_cell_sentence_expression', scientificUnits: 'log2FC', executionTimestampIso: '2026-12-06T09:00:00.000Z', rankedResidualDeg: [{ gene: 'IRF1', deltaLog2FoldChange: 2.15 }] }))
  })
  await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve))
  const stubUrl = `http://127.0.0.1:${(stub.address() as { port: number }).port}/predict`
  try {
    assert.equal(validateProviderDestinationUrl('http://169.254.169.254/latest', [], true).ok, false)
    assert.equal(validateProviderDestinationUrl(stubUrl, [], false).ok, false)
    assert.equal((await executeVerifiedProviderCall({ providerKey: 'cellgemma', endpointUrl: stubUrl, headers: {}, payload: { baselineGenes: ['TP53'] }, expectedModelId: 'google/cellgemma-e4b', allowLocalLoopback: true })).ok, false)
    stubMode = 'nan'
    assert.equal((await executeVerifiedProviderCall({ providerKey: 'cellgemma', endpointUrl: stubUrl, headers: {}, payload: { baselineGenes: ['TP53'] }, expectedModelId: 'google/cellgemma-e4b', allowLocalLoopback: true })).ok, false)
    stubMode = 'valid'
    const okCall = await executeVerifiedProviderCall({ providerKey: 'cellgemma', endpointUrl: stubUrl, headers: {}, payload: { baselineGenes: ['IRF1'] }, expectedModelId: 'google/cellgemma-e4b', allowLocalLoopback: true })
    assert.equal(okCall.ok, true)
    if (okCall.ok) {
      assert.equal(okCall.readinessState, 'TRANSPORT_VERIFIED')
      assert.notEqual(okCall.readinessState, 'MODEL_INFERENCE_VERIFIED')
      assert.equal(okCall.providerIdentity, '127.0.0.1')
      assert.equal(okCall.modelRevision, 'e4b-2026-10')
      assert.equal(okCall.payloadDigest.length, 24)
    }
  } finally {
    await new Promise<void>((resolve, reject) => stub.close(error => error ? reject(error) : resolve()))
  }
}

console.log('scientificFoundationModels.uji: ALL RBAC, PHI egress, tenant isolation, HGNC/GRCh38 validation, TLS allowlist, transport & unverified-provider denial tests PASSED')
