import assert from 'node:assert/strict'
import {
  OFFICIAL_FOUNDATION_MODELS,
  MEDGEMMA2_MODALITY_GATES,
  validateCellGemmaPerturbationInput,
  validateAlphaGenomeVariantInput,
  buildAlphaGenomeCrossScaleChain,
  selectMedGemma2Variant,
  auditMedGemmaDraftOutput,
  computeEngineeringMaturityScore,
} from '../../src/domains/scientific-foundation-models/index.ts'

// 1. Official pinned model registry checks
assert.equal(OFFICIAL_FOUNDATION_MODELS.cellgemma_e4b.officialModelId, 'google/cellgemma-e4b')
assert.equal(OFFICIAL_FOUNDATION_MODELS.cellgemma_e4b.licenseName, 'Apache 2.0')
assert.equal(OFFICIAL_FOUNDATION_MODELS.alphagenome_2.officialModelId, 'google-deepmind/alphagenome')
assert.equal(OFFICIAL_FOUNDATION_MODELS.medgemma_2_e4b.officialModelId, 'google/medgemma-2-E4B-it')
assert.equal(OFFICIAL_FOUNDATION_MODELS.medgemma_2_26b_moe.officialModelId, 'google/medgemma-2-26B-A4B-it')
for (const spec of Object.values(OFFICIAL_FOUNDATION_MODELS)) {
  assert.equal(spec.commercialClinicalPermittedByDefault, false)
  assert.ok(spec.officialReferences.length >= 2)
}

// 2. CellGemma HGNC normalization, species guard & biosecurity guard
{
  const ok = validateCellGemmaPerturbationInput({
    species: 'Homo sapiens',
    cellType: 'CD4+ T lymphocyte',
    tissueContext: 'PBMC',
    perturbationType: 'cytokine',
    perturbationLabel: 'IFN-gamma 10 ng/mL',
    baselineGenes: ['tp53', 'STAT1', 'stat1', 'IRF1'],
  })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.deepEqual(ok.normalized.baselineGenes, ['TP53', 'STAT1', 'IRF1'])
    assert.equal(ok.normalized.tokenizerVersion, 'google/cellgemma-e4b#gene-native-v1')
  }
  assert.equal(validateCellGemmaPerturbationInput({
    species: 'Escherichia coli', cellType: 'bacterium', tissueContext: 'culture', perturbationType: 'genetic_crispr', perturbationLabel: 'test', baselineGenes: ['TP53'],
  }).ok, false)
  const bio = validateCellGemmaPerturbationInput({
    species: 'Homo sapiens', cellType: 'lung', tissueContext: 'airway', perturbationType: 'genetic_crispr', perturbationLabel: 'enhance transmissibility gain-of-function', baselineGenes: ['ACE2'],
  })
  assert.equal(bio.ok, false)
  if (!bio.ok) assert.equal(bio.error, 'biosecurity_policy_blocked')
}

// 3. AlphaGenome 2 1 Mb validation, license gate & 6-link cross-scale provenance chain
{
  assert.equal(validateAlphaGenomeVariantInput({
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'C', alternateAllele: 'T', intendedPurpose: 'clinical_decision_making',
  }).ok, false)
  assert.equal(validateAlphaGenomeVariantInput({
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 1, endBp: 1_000_002, referenceAllele: 'A', alternateAllele: 'G', intendedPurpose: 'non_commercial_research',
  }).ok, false)
  const valid = validateAlphaGenomeVariantInput({
    assembly: 'GRCh38', chromosome: 'chr17', startBp: 7668421, endBp: 7668421, referenceAllele: 'c', alternateAllele: 't', geneSymbol: 'tp53', intendedPurpose: 'non_commercial_research',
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
  const chainInf = buildAlphaGenomeCrossScaleChain({ geneSymbol: 'TP53', tissueLabel: 'Breast epithelium', pathwayLabel: 'DNA-damage checkpoint', hasLiveInferencePrediction: true })
  assert.equal(chainInf[0].evidenceClass, 'computational_prediction')
  assert.equal(chainInf[5].evidenceClass, 'unsupported_hypothesis', 'Disease-mechanism link must remain hypothesis, never direct diagnosis')
}

// 4. MedGemma 2 hardware selector, 9-modality capability gates & contradiction auditor
{
  assert.equal(Object.keys(MEDGEMMA2_MODALITY_GATES).length, 9)
  for (const gate of Object.values(MEDGEMMA2_MODALITY_GATES)) {
    assert.equal(gate.clinicallyValidated, false)
    assert.equal(gate.autonomousActionPermitted, false)
    assert.equal(gate.requiresLicensedSpecialistReview, true)
  }
  assert.equal(selectMedGemma2Variant({ availableMemoryGb: 8, workload: 'edge_extraction_or_triage' }).selectedVariant, 'UNAVAILABLE_INSUFFICIENT_HARDWARE')
  assert.equal(selectMedGemma2Variant({ availableMemoryGb: 16, workload: 'edge_extraction_or_triage' }).selectedVariant, 'google/medgemma-2-E4B-it')
  assert.equal(selectMedGemma2Variant({ availableMemoryGb: 80, workload: 'server_longitudinal_synthesis' }).selectedVariant, 'google/medgemma-2-26B-A4B-it')
  assert.equal(selectMedGemma2Variant({ availableMemoryGb: 80, workload: 'server_longitudinal_synthesis', requiresAudioInput: true }).selectedVariant, 'google/medgemma-2-E4B-it')

  const auditClean = auditMedGemmaDraftOutput({
    draftText: 'Preliminary draft: eGFR 44 mL/min consistent with CKD stage G3b; clinician review required.',
    deterministicFacts: [{ label: 'eGFR', expectedValue: 44, unit: 'mL/min', toleranceAbs: 1 }],
    citedSourceCount: 2,
  })
  assert.equal(auditClean.passedSafetyAudit, true)
  assert.equal(auditClean.machineGeneratedUnverified, true)

  const auditFail = auditMedGemmaDraftOutput({
    draftText: 'eGFR: 92 mL/min. Prescription finalized autonomously.',
    deterministicFacts: [{ label: 'eGFR', expectedValue: 44, unit: 'mL/min', toleranceAbs: 1 }],
    citedSourceCount: 0,
  })
  assert.equal(auditFail.passedSafetyAudit, false)
  assert.equal(auditFail.contradictions.length, 1)
  assert.equal(auditFail.policyViolations.length, 2)
}

// 5. Section 18 exact Engineering Maturity Formula + mandatory safety failure override
{
  const m = computeEngineeringMaturityScore({ F: 90, I: 80, V: 70, S: 95, P: 85, U: 80, R: 85, hasCriticalSafetyFailure: false })
  // 0.20*90 + 0.15*80 + 0.20*70 + 0.15*95 + 0.10*85 + 0.10*80 + 0.10*85 = 18 + 12 + 14 + 14.25 + 8.5 + 8 + 8.5 = 83.25 -> 83.3
  assert.equal(m.score0100, 83.3)
  assert.equal(m.classification, 'GO')

  const safetyOverride = computeEngineeringMaturityScore({ F: 100, I: 100, V: 100, S: 100, P: 100, U: 100, R: 100, hasCriticalSafetyFailure: true })
  assert.equal(safetyOverride.classification, 'BLOCKED', 'Critical safety failure must NEVER average into GO')

  const research = computeEngineeringMaturityScore({ F: 85, I: 80, V: 60, S: 90, P: 80, U: 80, R: 80, hasCriticalSafetyFailure: false, isResearchOnlyCapability: true })
  assert.equal(research.classification, 'RESEARCH ONLY')
}

console.log('scientific-foundation-models: PASS (CellGemma, AlphaGenome 2, MedGemma 2 contracts, 9 modality gates, contradiction auditor & Section 18 maturity formula).')
