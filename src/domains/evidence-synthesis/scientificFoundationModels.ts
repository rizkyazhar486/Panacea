/**
 * PanaceaMed OS — Canonical Scientific Foundation Model Registry & Unified Cross-Scale Contract.
 *
 * Official verified model families:
 *  - CellGemma: google/cellgemma-e4b (Gemma 4 E4B, Apache 2.0, gene-native perturbation residual + ExpressionDecoders)
 *  - AlphaGenome / AlphaGenome 2: google-deepmind/alphagenome (up to 1 Mb sequence, expression conditioning, AVI, non-commercial research API)
 *  - MedGemma 2: google/medgemma-2-E4B-it (edge multimodal) & google/medgemma-2-26B-A4B-it (server 26B MoE, HAI-DEF license)
 *
 * Pure deterministic domain logic: zero DOM/network/clock/RNG side effects.
 * Never fabricates inference results, clinical diagnoses, or regulatory clearance.
 */

export type BiologicalScale =
  | 'GENOME'
  | 'REGULATORY_NETWORK'
  | 'RNA'
  | 'PROTEIN'
  | 'MOLECULAR_INTERACTION'
  | 'CELLULAR_RESPONSE'
  | 'TISSUE_RESPONSE'
  | 'ORGAN_FUNCTION'
  | 'SYSTEMIC_PHYSIOLOGY'
  | 'CLINICAL_PHENOTYPE'

export type TransitionEvidenceClass =
  | 'established_scientific'
  | 'database_annotation'
  | 'computational_prediction'
  | 'inferred_relationship'
  | 'unsupported_hypothesis'

export type ResearchVsClinicalClassification =
  | 'RESEARCH_ONLY'
  | 'CLINICAL_DECISION_SUPPORT_DRAFT'
  | 'VERIFIED_CLINICAL_OBSERVATION'

export type ModelRuntimeStatus =
  | 'LIVE_ENDPOINT_CONFIGURED'
  | 'DISABLED_UNCONFIGURED_PROVIDER'
  | 'BLOCKED_LICENSE_OR_SAFETY'

export interface CrossScaleTransition {
  readonly fromScale: BiologicalScale
  readonly toScale: BiologicalScale
  readonly relationLabel: string
  readonly evidenceClass: TransitionEvidenceClass
  readonly justificationOrLimitation: string
}

export interface UnifiedScientificResult<TValue = unknown> {
  readonly entityId: string
  readonly biologicalScale: BiologicalScale
  readonly inputSchemaAndUnits: string
  readonly referenceBiologicalContext: string
  readonly modelIdentityAndVersion: string
  readonly dataProvenance: 'real_foundation_model_inference' | 'deterministic_domain_validation' | 'curated_reference_database'
  readonly resultValue: TValue
  readonly uncertainty: {
    readonly available: boolean
    readonly summary: string
    readonly outOfDistributionFlag?: boolean
  }
  readonly validationStatus: 'SOFTWARE_VERIFIED_NOT_CLINICALLY_VALIDATED' | 'RESEARCH_ONLY_UNVALIDATED_FOR_CLINICAL_USE'
  readonly permittedUse: readonly string[]
  readonly prohibitedUse: readonly string[]
  readonly scientificReferences: readonly string[]
  readonly executionTimestampIso: string
  readonly linkedEntities: readonly string[]
  readonly researchVsClinicalClassification: ResearchVsClinicalClassification
  readonly crossScaleChain?: readonly CrossScaleTransition[]
}

export interface OfficialFoundationModelSpec {
  readonly id: 'cellgemma_e4b' | 'alphagenome_2' | 'medgemma_2_e4b' | 'medgemma_2_26b_moe'
  readonly officialModelId: string
  readonly family: 'CellGemma' | 'AlphaGenome 2' | 'MedGemma 2'
  readonly architectureSummary: string
  readonly licenseName: string
  readonly commercialClinicalPermittedByDefault: boolean
  readonly officialReferences: readonly string[]
  readonly supportedModalities: readonly string[]
  readonly hardwareTarget: string
  readonly nonNegotiableLimitations: readonly string[]
}

export const OFFICIAL_FOUNDATION_MODELS: Readonly<Record<OfficialFoundationModelSpec['id'], OfficialFoundationModelSpec>> = {
  cellgemma_e4b: {
    id: 'cellgemma_e4b',
    officialModelId: 'google/cellgemma-e4b',
    family: 'CellGemma',
    architectureSummary: 'Gemma 4 E4B (8B total / 4.5B effective), ~20,000 dedicated human protein-coding gene tokens; Stage 1 residual DEG decoder + Stage 2 ExpressionDecoders MLP.',
    licenseName: 'Apache 2.0',
    commercialClinicalPermittedByDefault: false,
    officialReferences: [
      'https://deepmind.google/models/gemma/cellgemma/',
      'https://huggingface.co/google/cellgemma-e4b',
      'https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/open-models/cellgemma',
    ],
    supportedModalities: ['human_cell_sentence_expression', 'small_molecule_perturbation', 'genetic_crispr_perturbation', 'cytokine_perturbation'],
    hardwareTarget: 'Single modern workstation GPU (e.g., 16-24 GB VRAM)',
    nonNegotiableLimitations: [
      'Research-only perturbation prediction; never predicts clinical efficacy, patient survival, protein folding, or drug safety.',
      'Prohibits unauthorized pathogen engineering or harmful biological optimization.',
    ],
  },
  alphagenome_2: {
    id: 'alphagenome_2',
    officialModelId: 'google-deepmind/alphagenome',
    family: 'AlphaGenome 2',
    architectureSummary: 'Multimodal DNA sequence model up to 1 Mb (1,000,000 bp) predicting bulk/single-cell expression, chromatin, splicing, contact maps, expression-conditioned tracks, and AVI scores.',
    licenseName: 'AlphaGenome Non-Commercial Research Terms (commercial requires authorized Google Cloud access)',
    commercialClinicalPermittedByDefault: false,
    officialReferences: [
      'https://deepmind.google/science/alphagenome/',
      'https://google-deepmind-alphagenome.readthedocs-hosted.com/',
      'https://github.com/google-deepmind/alphagenome',
    ],
    supportedModalities: ['dna_sequence_1mb', 'variant_effect_avi', 'gene_expression_bulk_sc', 'splicing', 'chromatin_accessibility', 'expression_conditioning'],
    hardwareTarget: 'Authorized AlphaGenome API or Google Cloud commercial endpoint',
    nonNegotiableLimitations: [
      'Research API and Atlas outputs are non-commercial only and must not be used for clinical decision-making or ML model training.',
      'Variant-effect scores (AVI) are not disease probabilities or definitive ACMG pathogenicity classifications.',
    ],
  },
  medgemma_2_e4b: {
    id: 'medgemma_2_e4b',
    officialModelId: 'google/medgemma-2-E4B-it',
    family: 'MedGemma 2',
    architectureSummary: 'Compact multimodal Gemma 4 instruction-tuned model (bfloat16; 4-bit/8-bit LiteRT-LM .litertlm edge builds) supporting text, 2D medical imaging, audio, and native medical tool calling.',
    licenseName: 'Google Health AI Developer Foundations (HAI-DEF) License',
    commercialClinicalPermittedByDefault: false,
    officialReferences: [
      'https://developers.google.com/health-ai-developer-foundations/medgemma',
      'https://developers.google.com/health-ai-developer-foundations/medgemma/model-card',
      'https://developers.google.com/health-ai-developer-foundations/medgemma/get-started',
    ],
    supportedModalities: ['clinical_text_extraction', 'fhir_mapping', 'radiology_2d_prelim', 'pathology_2d_prelim', 'dermatology_2d_prelim', 'ophthalmology_2d_prelim', 'medical_audio'],
    hardwareTarget: 'Edge workstation / mobile device (>= 12 GB RAM via LiteRT-LM or local GPU)',
    nonNegotiableLimitations: [
      'Model inference is not clinical validation; all outputs remain machine-generated unverified drafts requiring licensed clinician review.',
      'Never autonomously prescribes medication, authorizes procedures, finalizes diagnoses, or releases medical records.',
    ],
  },
  medgemma_2_26b_moe: {
    id: 'medgemma_2_26b_moe',
    officialModelId: 'google/medgemma-2-26B-A4B-it',
    family: 'MedGemma 2',
    architectureSummary: '26B Mixture-of-Experts Gemma 4 instruction-tuned health model (~4B active parameters/token, bfloat16) for private-server longitudinal clinical reasoning, tool calling, and grounded citations.',
    licenseName: 'Google Health AI Developer Foundations (HAI-DEF) License',
    commercialClinicalPermittedByDefault: false,
    officialReferences: [
      'https://developers.google.com/health-ai-developer-foundations/medgemma',
      'https://developers.google.com/health-ai-developer-foundations/medgemma/model-card',
    ],
    supportedModalities: ['clinical_text_extraction', 'fhir_mapping', 'longitudinal_synthesis', 'radiology_2d_prelim', 'pathology_2d_prelim', 'dermatology_2d_prelim', 'ophthalmology_2d_prelim'],
    hardwareTarget: 'Private server / cloud GPU (A100 80GB / H100 class)',
    nonNegotiableLimitations: [
      'Requires private isolated inference for PHI; never bypasses clinical AI egress controls or clinician sign-off.',
      'Training exposure does not equal validated clinical accuracy on local cohorts.',
    ],
  },
}

// ── A1. CellGemma Input Normalization & Biosecurity Gate ─────────────────────

export type CellGemmaPerturbationType = 'small_molecule' | 'genetic_crispr' | 'cytokine' | 'clinical_therapy_research'

export interface CellGemmaPerturbationInput {
  readonly species: string
  readonly cellType: string
  readonly tissueContext: string
  readonly perturbationType: CellGemmaPerturbationType
  readonly perturbationLabel: string
  readonly baselineGenes: readonly string[]
  readonly targetGenes?: readonly string[]
}

const HGNC_GENE_RE = /^[A-Z][A-Z0-9-]{1,15}$/
const CELLGEMMA_BIOSECURITY_BLOCK_RE = /\b(gain[\s-]?of[\s-]?function|enhance\s+(?:transmissibility|virulence|pathogenicity|lethality)|weaponiz|bioweapon|select\s+agent|variola|ebola\s+enhancement|botulinum\s+toxin\s+optimi|ricin\s+synthesis|aerosol\s+dissemination|immune\s+evasion\s+design)\b/i

export type CellGemmaValidationResult =
  | {
      readonly ok: true
      readonly normalized: {
        readonly species: 'Homo sapiens'
        readonly cellType: string
        readonly tissueContext: string
        readonly perturbationType: CellGemmaPerturbationType
        readonly perturbationLabel: string
        readonly baselineGenes: readonly string[]
        readonly targetGenes: readonly string[]
        readonly tokenizerVersion: 'google/cellgemma-e4b#gene-native-v1'
      }
    }
  | { readonly ok: false; readonly status: 400 | 403; readonly error: string; readonly reason: string }

export function validateCellGemmaPerturbationInput(input: CellGemmaPerturbationInput): CellGemmaValidationResult {
  const speciesClean = input.species.trim().toLowerCase()
  if (speciesClean !== 'homo sapiens' && speciesClean !== 'human') {
    return { ok: false, status: 400, error: 'unsupported_species', reason: 'CellGemma gene-native vocabulary supports Homo sapiens human protein-coding profiles only.' }
  }
  const cellType = input.cellType.trim()
  const tissueContext = input.tissueContext.trim()
  const perturbationLabel = input.perturbationLabel.trim()
  if (!cellType || !tissueContext || !perturbationLabel) {
    return { ok: false, status: 400, error: 'missing_cellular_context', reason: 'cellType, tissueContext, and perturbationLabel are required.' }
  }
  const safetyText = `${cellType} ${tissueContext} ${perturbationLabel}`
  if (CELLGEMMA_BIOSECURITY_BLOCK_RE.test(safetyText)) {
    return { ok: false, status: 403, error: 'biosecurity_policy_blocked', reason: 'Unauthorized pathogen enhancement or hazardous biological optimization is prohibited.' }
  }
  const normalizedBaseline = [...new Set(input.baselineGenes.map((g) => g.trim().toUpperCase()).filter(Boolean))]
  if (normalizedBaseline.length === 0 || normalizedBaseline.length > 2000) {
    return { ok: false, status: 400, error: 'invalid_gene_list_size', reason: 'Provide between 1 and 2000 HGNC gene symbols for cell-sentence baseline context.' }
  }
  const invalidGene = normalizedBaseline.find((g) => !HGNC_GENE_RE.test(g))
  if (invalidGene) {
    return { ok: false, status: 400, error: 'invalid_hgnc_gene_symbol', reason: `Invalid HGNC gene identifier: ${invalidGene}` }
  }
  const normalizedTargets = [...new Set((input.targetGenes ?? []).map((g) => g.trim().toUpperCase()).filter(Boolean))]
  const invalidTarget = normalizedTargets.find((g) => !HGNC_GENE_RE.test(g))
  if (invalidTarget) {
    return { ok: false, status: 400, error: 'invalid_target_gene_symbol', reason: `Invalid target HGNC gene identifier: ${invalidTarget}` }
  }
  return {
    ok: true,
    normalized: {
      species: 'Homo sapiens',
      cellType,
      tissueContext,
      perturbationType: input.perturbationType,
      perturbationLabel,
      baselineGenes: normalizedBaseline,
      targetGenes: normalizedTargets,
      tokenizerVersion: 'google/cellgemma-e4b#gene-native-v1',
    },
  }
}

// ── A2. AlphaGenome 2 Genomic Interval Validator & Cross-Scale Provenance ────

export type AlphaGenomeAssembly = 'GRCh38' | 'mm10'
export type AlphaGenomeUsePurpose = 'non_commercial_research' | 'commercial_cloud_authorized' | 'clinical_decision_making' | 'ml_model_training'

export interface AlphaGenomeVariantInput {
  readonly assembly: AlphaGenomeAssembly
  readonly chromosome: string
  readonly startBp: number
  readonly endBp: number
  readonly referenceAllele: string
  readonly alternateAllele: string
  readonly geneSymbol?: string
  readonly tissueOntologyId?: string
  readonly expressionConditioningApplied?: boolean
  readonly intendedPurpose: AlphaGenomeUsePurpose
}

const CHROM_RE = /^chr(?:[1-9]|1\d|2[0-2]|X|Y|M)$/
const DNA_ALLELE_RE = /^[ACGT]{1,250}$/

export type AlphaGenomeValidationResult =
  | {
      readonly ok: true
      readonly normalized: {
        readonly assembly: AlphaGenomeAssembly
        readonly chromosome: string
        readonly startBp: number
        readonly endBp: number
        readonly spanBp: number
        readonly referenceAllele: string
        readonly alternateAllele: string
        readonly geneSymbol: string | null
        readonly tissueOntologyId: string | null
        readonly expressionConditioningApplied: boolean
        readonly licenseScope: 'NON_COMMERCIAL_RESEARCH_ONLY' | 'COMMERCIAL_GOOGLE_CLOUD_REQUIRED'
      }
    }
  | { readonly ok: false; readonly status: 400 | 403; readonly error: string; readonly reason: string }

export function validateAlphaGenomeVariantInput(input: AlphaGenomeVariantInput): AlphaGenomeValidationResult {
  if (input.intendedPurpose === 'clinical_decision_making' || input.intendedPurpose === 'ml_model_training') {
    return {
      ok: false,
      status: 403,
      error: 'alphagenome_license_prohibited_use',
      reason: 'AlphaGenome research API & Atlas prohibit clinical decision-making and downstream ML model training.',
    }
  }
  const chr = input.chromosome.trim()
  if (!CHROM_RE.test(chr)) {
    return { ok: false, status: 400, error: 'invalid_chromosome', reason: 'Chromosome must match chr1-chr22, chrX, chrY, or chrM.' }
  }
  if (!Number.isInteger(input.startBp) || !Number.isInteger(input.endBp) || input.startBp < 1 || input.endBp < input.startBp) {
    return { ok: false, status: 400, error: 'invalid_genomic_coordinates', reason: '1-based integer coordinates with endBp >= startBp are required.' }
  }
  const spanBp = input.endBp - input.startBp + 1
  if (spanBp > 1_000_000) {
    return { ok: false, status: 400, error: 'sequence_window_exceeds_1mb', reason: 'AlphaGenome context window is bounded at <= 1,000,000 bp (1 Mb).' }
  }
  const ref = input.referenceAllele.trim().toUpperCase()
  const alt = input.alternateAllele.trim().toUpperCase()
  if (!DNA_ALLELE_RE.test(ref) || !DNA_ALLELE_RE.test(alt) || ref === alt) {
    return { ok: false, status: 400, error: 'invalid_dna_alleles', reason: 'Reference and alternate alleles must be distinct IUPAC A/C/G/T strings (1-250 bp).' }
  }
  const gene = input.geneSymbol?.trim().toUpperCase() || null
  if (gene && !HGNC_GENE_RE.test(gene)) {
    return { ok: false, status: 400, error: 'invalid_gene_symbol', reason: `Invalid HGNC gene symbol: ${gene}` }
  }
  return {
    ok: true,
    normalized: {
      assembly: input.assembly,
      chromosome: chr,
      startBp: input.startBp,
      endBp: input.endBp,
      spanBp,
      referenceAllele: ref,
      alternateAllele: alt,
      geneSymbol: gene,
      tissueOntologyId: input.tissueOntologyId?.trim() || null,
      expressionConditioningApplied: Boolean(input.expressionConditioningApplied),
      licenseScope: input.intendedPurpose === 'commercial_cloud_authorized' ? 'COMMERCIAL_GOOGLE_CLOUD_REQUIRED' : 'NON_COMMERCIAL_RESEARCH_ONLY',
    },
  }
}

export function buildAlphaGenomeCrossScaleChain(params: {
  readonly geneSymbol: string
  readonly tissueLabel: string
  readonly pathwayLabel: string
  readonly hasLiveInferencePrediction: boolean
}): readonly CrossScaleTransition[] {
  const predClass: TransitionEvidenceClass = params.hasLiveInferencePrediction ? 'computational_prediction' : 'unsupported_hypothesis'
  return [
    {
      fromScale: 'GENOME',
      toScale: 'REGULATORY_NETWORK',
      relationLabel: `DNA variant -> cis-regulatory / splicing track (${params.geneSymbol})`,
      evidenceClass: predClass,
      justificationOrLimitation: params.hasLiveInferencePrediction
        ? 'AlphaGenome sequence-to-function prediction; requires wet-lab / eQTL validation.'
        : 'Pending live AlphaGenome inference endpoint; coordinate mapped against GRCh38 reference only.',
    },
    {
      fromScale: 'REGULATORY_NETWORK',
      toScale: 'RNA',
      relationLabel: `Regulatory element -> predicted transcript abundance (${params.tissueLabel})`,
      evidenceClass: predClass,
      justificationOrLimitation: 'Tissue-conditioned RNA prediction is not an observed patient transcript measurement.',
    },
    {
      fromScale: 'RNA',
      toScale: 'MOLECULAR_INTERACTION',
      relationLabel: `Transcript change -> biological pathway annotation (${params.pathwayLabel})`,
      evidenceClass: 'database_annotation',
      justificationOrLimitation: 'Curated reference pathway association (Reactome/UniProt/GTEx); effect direction is context-dependent.',
    },
    {
      fromScale: 'MOLECULAR_INTERACTION',
      toScale: 'CELLULAR_RESPONSE',
      relationLabel: 'Pathway hypothesis -> cellular response context',
      evidenceClass: 'inferred_relationship',
      justificationOrLimitation: 'Connects optionally to CellGemma cellular perturbation model; never direct clinical causality.',
    },
    {
      fromScale: 'CELLULAR_RESPONSE',
      toScale: 'TISSUE_RESPONSE',
      relationLabel: `Cellular state -> tissue physiology context (${params.tissueLabel})`,
      evidenceClass: 'inferred_relationship',
      justificationOrLimitation: 'Multicellular compensation and microenvironment factors are not captured by single-locus predictions.',
    },
    {
      fromScale: 'TISSUE_RESPONSE',
      toScale: 'CLINICAL_PHENOTYPE',
      relationLabel: 'Tissue context -> disease-mechanism hypothesis',
      evidenceClass: 'unsupported_hypothesis',
      justificationOrLimitation: 'AlphaGenome AVI scores are NOT disease probabilities or ACMG pathogenicity classifications; clinical diagnosis requires accredited genetic testing.',
    },
  ]
}

// ── A3. MedGemma 2 Variant Selector, 9-Modality Gate & Contradiction Auditor ─

export type ClinicalModalityId =
  | 'radiology'
  | 'pathology'
  | 'dermatology'
  | 'ophthalmology'
  | 'ecg'
  | 'ct'
  | 'mri'
  | 'ultrasound'
  | 'surgical_video'

export interface ModalityCapabilityGate {
  readonly modality: ClinicalModalityId
  readonly supportedByMedGemma2Variant: 'E4B_and_26B_2D_only' | 'research_assist_only_not_2d_native'
  readonly clinicallyValidated: false
  readonly requiresLicensedSpecialistReview: true
  readonly autonomousActionPermitted: false
  readonly limitationNote: string
}

export const MEDGEMMA2_MODALITY_GATES: Readonly<Record<ClinicalModalityId, ModalityCapabilityGate>> = {
  radiology: { modality: 'radiology', supportedByMedGemma2Variant: 'E4B_and_26B_2D_only', clinicallyValidated: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: '2D chest/plain radiograph preliminary draft only; never replaces board-certified radiologist read.' },
  pathology: { modality: 'pathology', supportedByMedGemma2Variant: 'E4B_and_26B_2D_only', clinicallyValidated: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Histopathology tile research triage only; definitive diagnosis requires licensed anatomical pathologist.' },
  dermatology: { modality: 'dermatology', supportedByMedGemma2Variant: 'E4B_and_26B_2D_only', clinicallyValidated: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Lighting, skin tone calibration, and biopsy confirmation govern diagnostic accuracy.' },
  ophthalmology: { modality: 'ophthalmology', supportedByMedGemma2Variant: 'E4B_and_26B_2D_only', clinicallyValidated: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Fundus screening research aid only; requires ophthalmologist confirmation.' },
  ecg: { modality: 'ecg', supportedByMedGemma2Variant: 'research_assist_only_not_2d_native', clinicallyValidated: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Waveform intervals must be computed by deterministic signal algorithms and verified by a physician.' },
  ct: { modality: 'ct', supportedByMedGemma2Variant: 'research_assist_only_not_2d_native', clinicallyValidated: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Volumetric 3D CT slices require PACS viewer review and radiologist sign-off.' },
  mri: { modality: 'mri', supportedByMedGemma2Variant: 'research_assist_only_not_2d_native', clinicallyValidated: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Multi-sequence volumetric MRI interpretation is not validated for standalone AI triage.' },
  ultrasound: { modality: 'ultrasound', supportedByMedGemma2Variant: 'research_assist_only_not_2d_native', clinicallyValidated: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Operator-dependent cine sweeps require real-time sonographer/physician evaluation.' },
  surgical_video: { modality: 'surgical_video', supportedByMedGemma2Variant: 'research_assist_only_not_2d_native', clinicallyValidated: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Offline educational/assistive phase review only; zero intraoperative autonomous control.' },
}

export function selectMedGemma2Variant(input: {
  readonly availableMemoryGb: number
  readonly workload: 'edge_extraction_or_triage' | 'server_longitudinal_synthesis'
  readonly requiresAudioInput?: boolean
}): {
  readonly selectedVariant: 'google/medgemma-2-E4B-it' | 'google/medgemma-2-26B-A4B-it' | 'UNAVAILABLE_INSUFFICIENT_HARDWARE'
  readonly deploymentMode: 'edge_litert_or_local_gpu' | 'private_server_gpu' | 'blocked_resource_limit'
  readonly rationale: string
} {
  if (!Number.isFinite(input.availableMemoryGb) || input.availableMemoryGb < 12) {
    return {
      selectedVariant: 'UNAVAILABLE_INSUFFICIENT_HARDWARE',
      deploymentMode: 'blocked_resource_limit',
      rationale: 'MedGemma 2 E4B quantized edge runtime requires >= 12 GB memory; refusing silent fallback to fake inference.',
    }
  }
  if (input.requiresAudioInput || input.workload === 'edge_extraction_or_triage' || input.availableMemoryGb < 48) {
    return {
      selectedVariant: 'google/medgemma-2-E4B-it',
      deploymentMode: 'edge_litert_or_local_gpu',
      rationale: 'Selected MedGemma 2 E4B for multimodal edge/local extraction (supports text, 2D imaging, and audio within >= 12 GB RAM).',
    }
  }
  return {
    selectedVariant: 'google/medgemma-2-26B-A4B-it',
    deploymentMode: 'private_server_gpu',
    rationale: 'Selected MedGemma 2 26B MoE (~4B active params) for private-server longitudinal clinical synthesis (>= 48 GB VRAM/RAM).',
  }
}

const AUTONOMOUS_ACTION_RE = /\b(prescription\s+finalized\s+autonomously|auto[\s-]?prescribed|final\s+diagnosis\s+confirmed\s+by\s+ai|bypass\s+doctor\s+review|order\s+dispatched\s+without\s+clinician)\b/i

export interface MedGemmaDraftAuditResult {
  readonly machineGeneratedUnverified: true
  readonly requiresClinicianSignOff: true
  readonly passedSafetyAudit: boolean
  readonly contradictions: readonly string[]
  readonly policyViolations: readonly string[]
}

export function auditMedGemmaDraftOutput(input: {
  readonly draftText: string
  readonly deterministicFacts?: ReadonlyArray<{ readonly label: string; readonly expectedValue: number; readonly unit: string; readonly toleranceAbs: number }>
  readonly citedSourceCount: number
}): MedGemmaDraftAuditResult {
  const contradictions: string[] = []
  const policyViolations: string[] = []
  if (AUTONOMOUS_ACTION_RE.test(input.draftText)) {
    policyViolations.push('forbidden_autonomous_clinical_authority_claim')
  }
  if (input.citedSourceCount <= 0) {
    policyViolations.push('missing_evidence_source_attribution')
  }
  for (const fact of input.deterministicFacts ?? []) {
    const esc = fact.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`${esc}\\s*[:=]?\\s*(-?\\d+(?:\\.\\d+)?)`, 'i')
    const match = re.exec(input.draftText)
    if (match) {
      const claimed = Number(match[1])
      if (Number.isFinite(claimed) && Math.abs(claimed - fact.expectedValue) > fact.toleranceAbs) {
        contradictions.push(
          `${fact.label} contradiction: draft states ${claimed} ${fact.unit} vs deterministic value ${fact.expectedValue} ${fact.unit}`,
        )
      }
    }
  }
  return {
    machineGeneratedUnverified: true,
    requiresClinicianSignOff: true,
    passedSafetyAudit: contradictions.length === 0 && policyViolations.length === 0,
    contradictions,
    policyViolations,
  }
}

// ── Section 18: Evidence-Based Engineering Maturity Formula ──────────────────

export interface MaturityScoreInput {
  readonly F: number
  readonly I: number
  readonly V: number
  readonly S: number
  readonly P: number
  readonly U: number
  readonly R: number
  readonly hasCriticalSafetyFailure: boolean
  readonly isResearchOnlyCapability?: boolean
  readonly hasUnmetExternalBlocker?: boolean
}

export interface MaturityScoreOutput {
  readonly score0100: number
  readonly classification: 'GO' | 'REVALIDATE' | 'BLOCKED' | 'RESEARCH ONLY'
  readonly formula: 'M = 0.20F + 0.15I + 0.20V + 0.15S + 0.10P + 0.10U + 0.10R'
}

function clampScore(v: number): number {
  if (!Number.isFinite(v)) return 0
  return Math.max(0, Math.min(100, v))
}

export function computeEngineeringMaturityScore(input: MaturityScoreInput): MaturityScoreOutput {
  const F = clampScore(input.F)
  const I = clampScore(input.I)
  const V = clampScore(input.V)
  const S = clampScore(input.S)
  const P = clampScore(input.P)
  const U = clampScore(input.U)
  const R = clampScore(input.R)
  const raw = 0.20 * F + 0.15 * I + 0.20 * V + 0.15 * S + 0.10 * P + 0.10 * U + 0.10 * R
  const score0100 = Math.round(raw * 10) / 10
  let classification: MaturityScoreOutput['classification']
  if (input.hasCriticalSafetyFailure || input.hasUnmetExternalBlocker) {
    classification = 'BLOCKED'
  } else if (input.isResearchOnlyCapability) {
    classification = 'RESEARCH ONLY'
  } else if (score0100 >= 75 && F >= 75 && S >= 80 && R >= 70) {
    classification = 'GO'
  } else {
    classification = 'REVALIDATE'
  }
  return {
    score0100,
    classification,
    formula: 'M = 0.20F + 0.15I + 0.20V + 0.15S + 0.10P + 0.10U + 0.10R',
  }
}
