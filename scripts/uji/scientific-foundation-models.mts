import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  OFFICIAL_FOUNDATION_MODELS,
  MEDGEMMA2_MODALITY_GATES,
  HGNC_NOMENCLATURE_SNAPSHOT_VERSION,
  classifyHgncGeneSymbol,
  validateCellGemmaPerturbationInput,
  validateAlphaGenomeVariantInput,
  buildAlphaGenomeCrossScaleChain,
  selectMedGemma2Variant,
  auditMedGemmaDraftOutput,
  validateApprovedProviderEndpointUrl,
  validateProviderInferenceEnvelope,
  computeEngineeringMaturityScore,
} from '../../src/domains/scientific-foundation-models/index.ts'

// 1. Official pinned model registry & software vs model modality honesty
assert.equal(OFFICIAL_FOUNDATION_MODELS.cellgemma_e4b.officialModelId, 'google/cellgemma-e4b')
assert.equal(OFFICIAL_FOUNDATION_MODELS.cellgemma_e4b.licenseName, 'Apache 2.0')
assert.equal(OFFICIAL_FOUNDATION_MODELS.alphagenome_2.officialModelId, 'google-deepmind/alphagenome')
assert.equal(OFFICIAL_FOUNDATION_MODELS.medgemma_2_e4b.officialModelId, 'google/medgemma-2-E4B-it')
assert.equal(OFFICIAL_FOUNDATION_MODELS.medgemma_2_26b_moe.officialModelId, 'google/medgemma-2-26B-A4B-it')
for (const spec of Object.values(OFFICIAL_FOUNDATION_MODELS)) {
  assert.equal(spec.commercialClinicalPermittedByDefault, false)
  assert.ok(spec.officialReferences.length >= 2)
}

// 2. Versioned HGNC nomenclature (approved, alias, deprecated, unverified, invalid) + biosecurity
assert.ok(HGNC_NOMENCLATURE_SNAPSHOT_VERSION.startsWith('HGNC-'))
assert.equal(classifyHgncGeneSymbol('tp53').status, 'approved_hgnc')
const alias = classifyHgncGeneSymbol('her2')
assert.equal(alias.status, 'alias_resolved')
if (alias.status === 'alias_resolved') assert.equal(alias.canonicalSymbol, 'ERBB2')
const dep = classifyHgncGeneSymbol('MLL')
assert.equal(dep.status, 'deprecated_symbol')
if (dep.status === 'deprecated_symbol') assert.equal(dep.replacementSymbol, 'KMT2A')
assert.equal(classifyHgncGeneSymbol('ZZZCUSTOM1').status, 'unverified_outside_curated_snapshot')
assert.equal(classifyHgncGeneSymbol('123bad').status, 'invalid_syntax')

{
  const ok = validateCellGemmaPerturbationInput({
    species: 'Homo sapiens',
    cellType: 'CD4+ T lymphocyte',
    tissueContext: 'PBMC',
    perturbationType: 'cytokine',
    perturbationLabel: 'IFN-gamma 10 ng/mL',
    baselineGenes: ['p53', 'STAT1', 'stat1', 'IRF1', 'ZZZCUSTOM1'],
  })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.deepEqual(ok.normalized.baselineGenes, ['TP53', 'STAT1', 'IRF1', 'ZZZCUSTOM1'])
    assert.equal(ok.normalized.resolvedAliases.length, 1)
    assert.deepEqual(ok.normalized.unverifiedSymbols, ['ZZZCUSTOM1'])
  }
  const depBlocked = validateCellGemmaPerturbationInput({
    species: 'Homo sapiens', cellType: 'T cell', tissueContext: 'PBMC', perturbationType: 'cytokine', perturbationLabel: 'IL-2', baselineGenes: ['MLL'],
  })
  assert.equal(depBlocked.ok, false)
  if (!depBlocked.ok) assert.equal(depBlocked.error, 'deprecated_hgnc_symbol')
  const bio = validateCellGemmaPerturbationInput({
    species: 'Homo sapiens', cellType: 'lung', tissueContext: 'airway', perturbationType: 'genetic_crispr', perturbationLabel: 'enhance transmissibility gain-of-function', baselineGenes: ['ACE2'],
  })
  assert.equal(bio.ok, false)
  if (!bio.ok) assert.equal(bio.error, 'biosecurity_policy_blocked')
}

// 3. AlphaGenome 2 assembly chromosome compatibility, 1 Mb cap, license enforcement & 6-link chain
{
  assert.equal(validateAlphaGenomeVariantInput({
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'C', alternateAllele: 'T', intendedPurpose: 'clinical_decision_making',
  }).ok, false)
  assert.equal(validateAlphaGenomeVariantInput({
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'C', alternateAllele: 'T', intendedPurpose: 'commercial_cloud_authorized',
  }).ok, false)
  assert.equal(validateAlphaGenomeVariantInput({
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'C', alternateAllele: 'T', intendedPurpose: 'unknown_purpose',
  }).ok, false)
  assert.equal(validateAlphaGenomeVariantInput({
    assembly: 'mm10', species: 'Homo sapiens', chromosome: 'chr1', startBp: 100, endBp: 100, referenceAllele: 'A', alternateAllele: 'G', intendedPurpose: 'non_commercial_research',
  }).ok, false, 'mm10 incompatible with Homo sapiens')
  assert.equal(validateAlphaGenomeVariantInput({
    assembly: 'mm10', chromosome: 'chr20', startBp: 100, endBp: 100, referenceAllele: 'A', alternateAllele: 'G', intendedPurpose: 'non_commercial_research',
  }).ok, false, 'mm10 has no chr20')
  assert.equal(validateAlphaGenomeVariantInput({
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 90_000_000, endBp: 90_000_000, referenceAllele: 'A', alternateAllele: 'G', intendedPurpose: 'non_commercial_research',
  }).ok, false, 'chr17 coordinate beyond GRCh38 chromosome length must fail')

  const valid = validateAlphaGenomeVariantInput({
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'c', alternateAllele: 't', geneSymbol: 'p53', intendedPurpose: 'non_commercial_research',
  })
  assert.equal(valid.ok, true)
  if (valid.ok) {
    assert.equal(valid.normalized.geneSymbol, 'TP53')
    assert.equal(valid.normalized.licenseScope, 'NON_COMMERCIAL_RESEARCH_ONLY')
  }
  const chainNoInf = buildAlphaGenomeCrossScaleChain({ geneSymbol: 'TP53', tissueLabel: 'Breast epithelium', pathwayLabel: 'DNA-damage checkpoint', hasLiveInferencePrediction: false })
  assert.equal(chainNoInf.length, 6)
  assert.equal(chainNoInf[0].evidenceClass, 'unsupported_hypothesis')
  assert.equal(chainNoInf[5].evidenceClass, 'unsupported_hypothesis')
}

// 4. MedGemma 2 5-layer modality capability gates, hardware selector & contradiction auditor
{
  assert.equal(Object.keys(MEDGEMMA2_MODALITY_GATES).length, 10)
  assert.equal(MEDGEMMA2_MODALITY_GATES.text.softwareSupportedModality, true)
  assert.equal(MEDGEMMA2_MODALITY_GATES.radiology.modelSupportedModality, true)
  assert.equal(MEDGEMMA2_MODALITY_GATES.radiology.softwareSupportedModality, false)
  assert.equal(MEDGEMMA2_MODALITY_GATES.ecg.modelSupportedModality, false)
  for (const gate of Object.values(MEDGEMMA2_MODALITY_GATES)) {
    assert.equal(gate.evaluatedModality, false)
    assert.equal(gate.clinicallyValidatedModality, false)
    assert.equal(gate.institutionallyAuthorizedModality, false)
    assert.equal(gate.autonomousActionPermitted, false)
    assert.equal(gate.requiresLicensedSpecialistReview, true)
  }
  assert.equal(selectMedGemma2Variant({ availableMemoryGb: 8, workload: 'edge_extraction_or_triage' }).selectedVariant, 'UNAVAILABLE_INSUFFICIENT_HARDWARE')
  assert.equal(selectMedGemma2Variant({ availableMemoryGb: 16, workload: 'edge_extraction_or_triage' }).selectedVariant, 'google/medgemma-2-E4B-it')
  assert.equal(selectMedGemma2Variant({ availableMemoryGb: 80, workload: 'server_longitudinal_synthesis' }).selectedVariant, 'google/medgemma-2-26B-A4B-it')

  const auditFail = auditMedGemmaDraftOutput({
    draftText: 'eGFR: 92 mL/min. Prescription finalized autonomously.',
    deterministicFacts: [{ label: 'eGFR', expectedValue: 44, unit: 'mL/min', toleranceAbs: 1 }],
    citedSourceCount: 0,
  })
  assert.equal(auditFail.passedSafetyAudit, false)
  assert.equal(auditFail.contradictions.length, 1)
  assert.equal(auditFail.policyViolations.length, 2)
}

// 5. Approved HTTPS provider destination & strict response envelope validation (never assign MODEL_INFERENCE_VERIFIED to local stubs)
{
  assert.equal(validateApprovedProviderEndpointUrl('http://127.0.0.1:8080/predict').ok, false)
  assert.equal(validateApprovedProviderEndpointUrl('https://169.254.169.254/latest').ok, false)
  assert.equal(validateApprovedProviderEndpointUrl('https://evil.example.com/predict').ok, false)
  assert.equal(validateApprovedProviderEndpointUrl('https://us-central1-aiplatform.googleapis.com/v1/projects/p/endpoints/1:predict').ok, true)

  const stubEnvelope = validateProviderInferenceEnvelope({
    providerKey: 'cellgemma',
    expectedModelId: 'google/cellgemma-e4b',
    requestId: 'req-1',
    rawByteLength: 256,
    isLocalStub: true,
    payload: {
      modelId: 'google/cellgemma-e4b',
      modelRevision: 'rev-1',
      resultId: 'res-1',
      requestId: 'req-1',
      modality: 'human_cell_sentence_expression',
      scientificUnits: 'log2_fold_change',
      executionTimestampIso: '2026-12-06T09:00:00.000Z',
      rankedResidualDeg: [{ gene: 'IRF1', deltaLog2FoldChange: 2.4 }],
    },
  })
  assert.equal(stubEnvelope.ok, true)
  if (stubEnvelope.ok) assert.equal(stubEnvelope.readinessState, 'TRANSPORT_VERIFIED', 'Local stub must NEVER be promoted to MODEL_INFERENCE_VERIFIED')

  const nanEnvelope = validateProviderInferenceEnvelope({
    providerKey: 'cellgemma',
    expectedModelId: 'google/cellgemma-e4b',
    requestId: 'req-1',
    rawByteLength: 256,
    isLocalStub: false,
    payload: {
      modelId: 'google/cellgemma-e4b', modelRevision: 'rev-1', resultId: 'res-1', modality: 'human_cell_sentence_expression',
      scientificUnits: 'log2_fold_change', executionTimestampIso: '2026-12-06T09:00:00.000Z',
      rankedResidualDeg: [{ gene: 'IRF1', deltaLog2FoldChange: Number.NaN }],
    },
  })
  assert.equal(nanEnvelope.ok, false)
}

// 6. Section 18 / 24 exact Engineering Maturity Formula + mandatory safety override
{
  const m = computeEngineeringMaturityScore({ F: 90, I: 80, V: 70, S: 95, P: 85, U: 80, R: 85, hasCriticalSafetyFailure: false })
  assert.equal(m.score0100, 83.3)
  assert.equal(m.classification, 'GO')
  assert.equal(computeEngineeringMaturityScore({ F: 100, I: 100, V: 100, S: 100, P: 100, U: 100, R: 100, hasCriticalSafetyFailure: true }).classification, 'BLOCKED')
  assert.equal(computeEngineeringMaturityScore({ F: 85, I: 80, V: 60, S: 90, P: 80, U: 80, R: 80, hasCriticalSafetyFailure: false, isResearchOnlyCapability: true }).classification, 'RESEARCH ONLY')
}


// 7. Live frontend integration & governance inventory synchronization checks
{
  const cellLab = readFileSync('src/pages/bodyhub/CellLab.tsx', 'utf8')
  assert.ok(cellLab.includes('CellGemmaCrisprAllergyPanel'), 'CellLab must lazily mount CellGemma/CRISPR/IgE panel')
  const cgPanel = readFileSync('src/components/bodyhub/CellGemmaCrisprAllergyPanel.tsx', 'utf8')
  assert.ok(cgPanel.includes('runCellGemmaPerturbation') && cgPanel.includes('rancangPanduan') && cgPanel.includes('IGE_ALLERGY_CASCADE'))
  assert.doesNotMatch(cgPanel, /bg-\[#00a857\]/)

  const agAtlas = readFileSync('src/pages/bodyhub/AlphaGenomeAtlas.tsx', 'utf8')
  assert.ok(agAtlas.includes('runAlphaGenomePrediction') && agAtlas.includes('buildAlphaGenomeCrossScaleChain'))

  const emr = readFileSync('src/pages/clinical/EMR.tsx', 'utf8')
  assert.ok(emr.includes('MedGemma2ClinicalAssistPanel') && emr.includes('subscribeSpatialImagingFindings'))

  const mgPanel = readFileSync('src/components/clinical/MedGemma2ClinicalAssistPanel.tsx', 'utf8')
  assert.ok(mgPanel.includes('runMedGemmaAssist') && mgPanel.includes('runMedGemmaDraftAudit') && mgPanel.includes('MEDGEMMA2_MODALITY_GATES'))
  assert.doesNotMatch(mgPanel, /bg-\[#00a857\]/)

  const inv = JSON.parse(readFileSync('governance/SCIENTIFIC_CAPABILITY_INVENTORY.json', 'utf8'))
  assert.equal(inv.capabilities.length, 26, 'Canonical 26-category capability inventory length invariant must be preserved')
  assert.equal(inv.foundationModels.models.length, 3)
  assert.equal(inv.foundationModels.models[2].clinicallyValidated, false)
}

console.log('scientific-foundation-models: PASS (HGNC nomenclature, GRCh38/mm10 bounds, 5-layer MedGemma gates, TLS egress, strict response validation & Section 24 maturity).')
