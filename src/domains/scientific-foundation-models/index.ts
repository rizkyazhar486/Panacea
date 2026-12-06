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

/**
 * Six-level verification progression (never conflate transport with scientific or clinical validation).
 */
export type ModelReadinessState =
  | 'UNCONFIGURED'
  | 'CONFIGURED_NOT_VERIFIED'
  | 'TRANSPORT_VERIFIED'
  | 'MODEL_INFERENCE_VERIFIED'
  | 'SCIENTIFICALLY_EVALUATED'
  | 'CLINICALLY_VALIDATED'

export interface CrossScaleTransition {
  readonly fromScale: BiologicalScale
  readonly toScale: BiologicalScale
  readonly relationLabel: string
  readonly evidenceClass: TransitionEvidenceClass
  readonly justificationOrLimitation: string
}

export interface UnifiedScientificResult<TValue = unknown> {
  readonly entityId: string
  readonly resultId: string
  readonly requestId: string
  readonly biologicalScale: BiologicalScale
  readonly inputSchemaAndUnits: string
  readonly referenceBiologicalContext: string
  readonly modelIdentityAndVersion: string
  readonly modelRevision: string
  readonly providerIdentity: string
  readonly readinessState: Exclude<ModelReadinessState, 'CLINICALLY_VALIDATED'>
  readonly dataProvenance: 'real_foundation_model_inference' | 'deterministic_domain_validation' | 'curated_reference_database'
  readonly resultValue: TValue
  readonly scientificUnits: string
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
  readonly modelSupportedModalities: readonly string[]
  readonly softwareSupportedModalities: readonly string[]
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
    modelSupportedModalities: ['human_cell_sentence_expression', 'small_molecule_perturbation', 'genetic_crispr_perturbation', 'cytokine_perturbation'],
    softwareSupportedModalities: ['human_cell_sentence_expression_request_contract'],
    hardwareTarget: 'Single-GPU workstation or Vertex AI Model Garden',
    nonNegotiableLimitations: [
      'Research perturbation prediction only; never clinical treatment selection or patient diagnosis.',
      'Gene-native tokenizer covers ~20k human protein-coding genes; non-human species and deprecated identifiers are rejected.',
    ],
  },
  alphagenome_2: {
    id: 'alphagenome_2',
    officialModelId: 'google-deepmind/alphagenome',
    family: 'AlphaGenome 2',
    architectureSummary: 'Multi-modal DNA sequence-to-function architecture (up to 1 Mb sequence context, bulk & single-cell RNA, splicing, chromatin, expression conditioning, AVI scoring).',
    licenseName: 'AlphaGenome Non-Commercial Research Terms (commercial requires authorized Google Cloud access)',
    commercialClinicalPermittedByDefault: false,
    officialReferences: [
      'https://deepmind.google/science/alphagenome/',
      'https://google-deepmind-alphagenome.readthedocs-hosted.com/',
      'https://github.com/google-deepmind/alphagenome',
    ],
    modelSupportedModalities: ['dna_sequence_1mb', 'variant_effect_avi', 'gene_expression_bulk_sc', 'splicing', 'chromatin_accessibility', 'expression_conditioning'],
    softwareSupportedModalities: ['genomic_interval_validation_and_provenance_contract'],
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
    modelSupportedModalities: ['text', 'radiology', 'pathology', 'dermatology', 'ophthalmology', 'medical_audio'],
    softwareSupportedModalities: ['text'],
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
    modelSupportedModalities: ['text', 'radiology', 'pathology', 'dermatology', 'ophthalmology'],
    softwareSupportedModalities: ['text'],
    hardwareTarget: 'Private server / cloud GPU (A100 80GB / H100 class)',
    nonNegotiableLimitations: [
      'Requires private isolated inference for PHI; never bypasses clinical AI egress controls or clinician sign-off.',
      'Training exposure does not equal validated clinical accuracy on local cohorts.',
    ],
  },
}

// ── Versioned HGNC Curated Nomenclature Snapshot (Beyond Regex) ──────────────

export const HGNC_NOMENCLATURE_SNAPSHOT_VERSION = 'HGNC-curated-core-2026-12'

const HGNC_APPROVED_CORE = new Set<string>([
  'TP53', 'BRCA1', 'BRCA2', 'STAT1', 'IRF1', 'ACE2', 'APOE', 'SCN5A', 'CFTR', 'HTT',
  'EGFR', 'ERBB2', 'KRAS', 'BRAF', 'CD274', 'PDCD1', 'CTLA4', 'MYC', 'PTEN', 'PIK3CA',
  'RB1', 'ATM', 'CHEK2', 'MLH1', 'MSH2', 'JAK2', 'CALR', 'MPL', 'ABL1', 'BCR', 'ALK',
  'IL4', 'IL4R', 'IL13', 'FCER1A', 'MS4A2', 'FCER1G', 'IGHE', 'HDC', 'TPSAB1', 'KIT',
  'TNF', 'IFNG', 'IL6', 'IL1B', 'IL10', 'VEGFA', 'TGFB1', 'NFKB1', 'RELA', 'MYD88',
  'TLR4', 'NLRP3', 'CASP1', 'CD4', 'CD8A', 'CD19', 'MS4A1', 'FOXP3', 'GATA3', 'TBX21',
  'INS', 'INSR', 'HBB', 'HBA1', 'ALB', 'CYP2D6', 'CYP2C19', 'VKORC1', 'SLCO1B1', 'PCSK9',
  'LDLR', 'ACTB', 'GAPDH', 'BCL2', 'BAX', 'CASP3', 'MTOR', 'AKT1', 'MAPK1', 'PPARG',
  'SIRT1', 'FOXO3', 'TERT', 'LMNA', 'SOD1', 'APP', 'PSEN1', 'MAPT', 'SNCA', 'LRRK2',
  'PRKN', 'DMD', 'SMN1', 'F8', 'F9', 'VWF', 'F5', 'F2', 'SERPINA1', 'HFE', 'ATP7B',
  'PAH', 'GBA1', 'HEXA', 'GLA', 'GAA', 'COL1A1', 'FBN1', 'FGFR3', 'SMAD4', 'APC', 'VHL',
  'KMT2A', 'TWNK', 'PCLAF', 'AMER1', 'SEPTIN1',
])

const HGNC_ALIAS_TO_APPROVED: Readonly<Record<string, string>> = {
  P53: 'TP53',
  HER2: 'ERBB2',
  PDL1: 'CD274',
  B7H1: 'CD274',
  PD1: 'PDCD1',
  CD20: 'MS4A1',
  ACEH: 'ACE2',
  CF: 'CFTR',
  HD: 'HTT',
  FCERI: 'FCER1A',
  GBA: 'GBA1',
  PARK2: 'PRKN',
}

const HGNC_DEPRECATED_TO_CURRENT: Readonly<Record<string, string>> = {
  MLL: 'KMT2A',
  C10ORF2: 'TWNK',
  KIAA0101: 'PCLAF',
  FAM123B: 'AMER1',
  SEPT1: 'SEPTIN1',
}

const HGNC_SYNTAX_RE = /^[A-Z][A-Z0-9-]{1,15}$/

export type HgncSymbolClassification =
  | { readonly status: 'approved_hgnc'; readonly input: string; readonly canonicalSymbol: string; readonly snapshotVersion: string }
  | { readonly status: 'alias_resolved'; readonly input: string; readonly canonicalSymbol: string; readonly snapshotVersion: string }
  | { readonly status: 'deprecated_symbol'; readonly input: string; readonly replacementSymbol: string; readonly snapshotVersion: string }
  | { readonly status: 'unverified_outside_curated_snapshot'; readonly input: string; readonly canonicalSymbol: string; readonly snapshotVersion: string }
  | { readonly status: 'invalid_syntax'; readonly input: string; readonly snapshotVersion: string }

export function classifyHgncGeneSymbol(raw: string): HgncSymbolClassification {
  const clean = raw.trim().toUpperCase()
  if (!HGNC_SYNTAX_RE.test(clean)) {
    return { status: 'invalid_syntax', input: raw, snapshotVersion: HGNC_NOMENCLATURE_SNAPSHOT_VERSION }
  }
  if (HGNC_APPROVED_CORE.has(clean)) {
    return { status: 'approved_hgnc', input: raw, canonicalSymbol: clean, snapshotVersion: HGNC_NOMENCLATURE_SNAPSHOT_VERSION }
  }
  if (Object.prototype.hasOwnProperty.call(HGNC_DEPRECATED_TO_CURRENT, clean)) {
    return { status: 'deprecated_symbol', input: raw, replacementSymbol: HGNC_DEPRECATED_TO_CURRENT[clean], snapshotVersion: HGNC_NOMENCLATURE_SNAPSHOT_VERSION }
  }
  if (Object.prototype.hasOwnProperty.call(HGNC_ALIAS_TO_APPROVED, clean)) {
    return { status: 'alias_resolved', input: raw, canonicalSymbol: HGNC_ALIAS_TO_APPROVED[clean], snapshotVersion: HGNC_NOMENCLATURE_SNAPSHOT_VERSION }
  }
  return { status: 'unverified_outside_curated_snapshot', input: raw, canonicalSymbol: clean, snapshotVersion: HGNC_NOMENCLATURE_SNAPSHOT_VERSION }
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
        readonly nomenclatureVersion: string
        readonly resolvedAliases: readonly { readonly from: string; readonly to: string }[]
        readonly unverifiedSymbols: readonly string[]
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
  if (cellType.length > 160 || tissueContext.length > 160 || perturbationLabel.length > 240) {
    return { ok: false, status: 400, error: 'field_length_exceeded', reason: 'Cellular context fields exceed bounded request length limits.' }
  }
  if (CELLGEMMA_BIOSECURITY_BLOCK_RE.test(`${cellType} ${tissueContext} ${perturbationLabel}`)) {
    return { ok: false, status: 403, error: 'biosecurity_policy_blocked', reason: 'Unauthorized pathogen enhancement or hazardous biological optimization is prohibited.' }
  }
  if (input.baselineGenes.length === 0 || input.baselineGenes.length > 2000) {
    return { ok: false, status: 400, error: 'invalid_gene_list_size', reason: 'Provide between 1 and 2000 HGNC gene symbols for cell-sentence baseline context.' }
  }

  const resolvedAliases: Array<{ from: string; to: string }> = []
  const unverifiedSymbols: string[] = []
  const normalizeList = (rawList: readonly string[], errKind: 'invalid_hgnc_gene_symbol' | 'invalid_target_gene_symbol') => {
    const out: string[] = []
    for (const raw of rawList) {
      if (!raw.trim()) continue
      const cls = classifyHgncGeneSymbol(raw)
      if (cls.status === 'invalid_syntax') {
        return { ok: false as const, error: errKind, reason: `Invalid HGNC gene identifier: ${raw}` }
      }
      if (cls.status === 'deprecated_symbol') {
        return { ok: false as const, error: 'deprecated_hgnc_symbol', reason: `Deprecated HGNC symbol ${raw.trim().toUpperCase()} must be updated to ${cls.replacementSymbol} (${cls.snapshotVersion}).` }
      }
      if (cls.status === 'alias_resolved') {
        resolvedAliases.push({ from: raw.trim().toUpperCase(), to: cls.canonicalSymbol })
      } else if (cls.status === 'unverified_outside_curated_snapshot') {
        unverifiedSymbols.push(cls.canonicalSymbol)
      }
      if (!out.includes(cls.canonicalSymbol)) out.push(cls.canonicalSymbol)
    }
    return { ok: true as const, symbols: out }
  }

  const baseNorm = normalizeList(input.baselineGenes, 'invalid_hgnc_gene_symbol')
  if (!baseNorm.ok) return { ok: false, status: 400, error: baseNorm.error, reason: baseNorm.reason }
  if (baseNorm.symbols.length === 0) {
    return { ok: false, status: 400, error: 'invalid_gene_list_size', reason: 'At least one non-empty HGNC gene symbol is required.' }
  }
  const targetNorm = normalizeList(input.targetGenes ?? [], 'invalid_target_gene_symbol')
  if (!targetNorm.ok) return { ok: false, status: 400, error: targetNorm.error, reason: targetNorm.reason }

  return {
    ok: true,
    normalized: {
      species: 'Homo sapiens',
      cellType,
      tissueContext,
      perturbationType: input.perturbationType,
      perturbationLabel,
      baselineGenes: baseNorm.symbols,
      targetGenes: targetNorm.symbols,
      nomenclatureVersion: HGNC_NOMENCLATURE_SNAPSHOT_VERSION,
      resolvedAliases,
      unverifiedSymbols: [...new Set(unverifiedSymbols)],
      tokenizerVersion: 'google/cellgemma-e4b#gene-native-v1',
    },
  }
}

// ── A2. AlphaGenome 2 Assembly-Aware Genomic Validator & Cross-Scale Chain ───

export type AlphaGenomeAssembly = 'GRCh38' | 'mm10'
export type AlphaGenomeUsePurpose = 'non_commercial_research' | 'commercial_cloud_authorized' | 'clinical_decision_making' | 'ml_model_training'

export const GRCH38_CHROM_LENGTHS: Readonly<Record<string, number>> = {
  chr1: 248_956_422, chr2: 242_193_529, chr3: 198_295_559, chr4: 190_214_555, chr5: 181_538_259,
  chr6: 170_805_979, chr7: 159_345_973, chr8: 145_138_636, chr9: 138_394_717, chr10: 133_797_422,
  chr11: 135_086_622, chr12: 133_275_309, chr13: 114_364_328, chr14: 107_043_718, chr15: 101_991_189,
  chr16: 90_338_345, chr17: 83_257_441, chr18: 80_373_285, chr19: 58_617_616, chr20: 64_444_167,
  chr21: 46_709_983, chr22: 50_818_468, chrX: 156_040_895, chrY: 57_227_415, chrM: 16_569,
}

export const MM10_CHROM_LENGTHS: Readonly<Record<string, number>> = {
  chr1: 195_471_971, chr2: 182_113_224, chr3: 160_039_680, chr4: 156_508_116, chr5: 151_834_684,
  chr6: 149_736_546, chr7: 145_441_459, chr8: 129_401_213, chr9: 124_595_110, chr10: 130_694_993,
  chr11: 122_082_543, chr12: 120_129_022, chr13: 120_421_639, chr14: 124_902_244, chr15: 104_043_685,
  chr16: 98_207_768, chr17: 94_987_271, chr18: 90_702_639, chr19: 61_431_566,
  chrX: 171_031_299, chrY: 91_744_698, chrM: 16_299,
}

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
  readonly intendedPurpose: AlphaGenomeUsePurpose | string
}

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
        readonly licenseScope: 'NON_COMMERCIAL_RESEARCH_ONLY'
      }
    }
  | { readonly ok: false; readonly status: 400 | 403; readonly error: string; readonly reason: string }

export function validateAlphaGenomeVariantInput(input: AlphaGenomeVariantInput): AlphaGenomeValidationResult {
  if (
    input.intendedPurpose === 'clinical_decision_making' ||
    input.intendedPurpose === 'ml_model_training' ||
    input.intendedPurpose === 'commercial_cloud_authorized'
  ) {
    return {
      ok: false,
      status: 403,
      error: 'alphagenome_license_prohibited_use',
      reason: 'AlphaGenome non-commercial research scope prohibits clinical decision-making, ML training, and unentitled commercial access.',
    }
  }
  if (input.intendedPurpose !== 'non_commercial_research') {
    return {
      ok: false,
      status: 400,
      error: 'unsupported_intended_purpose',
      reason: 'Only verified non_commercial_research purpose is accepted until contractual commercial entitlement is provisioned.',
    }
  }
  const chromMap = input.assembly === 'GRCh38' ? GRCH38_CHROM_LENGTHS : input.assembly === 'mm10' ? MM10_CHROM_LENGTHS : null
  if (!chromMap) {
    return { ok: false, status: 400, error: 'unsupported_genome_assembly', reason: 'Supported assemblies are GRCh38 (human) and mm10 (mouse).' }
  }
  const chr = input.chromosome.trim()
  const maxChromLen = chromMap[chr]
  if (!maxChromLen) {
    return { ok: false, status: 400, error: 'incompatible_assembly_chromosome', reason: `Chromosome ${chr || '(empty)'} is not valid in ${input.assembly}.` }
  }
  if (!Number.isSafeInteger(input.startBp) || !Number.isSafeInteger(input.endBp) || input.startBp < 1 || input.endBp < input.startBp) {
    return { ok: false, status: 400, error: 'invalid_genomic_coordinates', reason: '1-based integer coordinates with endBp >= startBp are required.' }
  }
  if (input.endBp > maxChromLen) {
    return { ok: false, status: 400, error: 'coordinate_out_of_chromosome_bounds', reason: `Coordinate ${input.endBp} exceeds ${input.assembly} ${chr} length (${maxChromLen} bp).` }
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
  let gene: string | null = null
  if (input.geneSymbol?.trim()) {
    const cls = classifyHgncGeneSymbol(input.geneSymbol)
    if (cls.status === 'invalid_syntax') {
      return { ok: false, status: 400, error: 'invalid_gene_symbol', reason: `Invalid HGNC gene symbol: ${input.geneSymbol}` }
    }
    if (cls.status === 'deprecated_symbol') {
      return { ok: false, status: 400, error: 'deprecated_hgnc_symbol', reason: `Deprecated symbol ${input.geneSymbol.toUpperCase()}; use ${cls.replacementSymbol}.` }
    }
    gene = cls.canonicalSymbol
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
      licenseScope: 'NON_COMMERCIAL_RESEARCH_ONLY',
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
        : 'Pending verified AlphaGenome adapter; coordinate validated against GRCh38/mm10 reference bounds only.',
    },
    {
      fromScale: 'REGULATORY_NETWORK',
      toScale: 'RNA',
      relationLabel: `Regulatory element -> predicted transcript abundance (${params.tissueLabel})`,
      evidenceClass: predClass,
      justificationOrLimitation: 'Tissue-conditioned RNA prediction is not an observed patient RNA-seq measurement.',
    },
    {
      fromScale: 'RNA',
      toScale: 'PROTEIN',
      relationLabel: `Transcript consequence -> curated UniProt / AlphaFold DB reference (${params.geneSymbol})`,
      evidenceClass: 'database_annotation',
      justificationOrLimitation: 'Structural mapping cites deposited PDB / AlphaFold DB coordinates; binding or stability effects require experimental verification.',
    },
    {
      fromScale: 'PROTEIN',
      toScale: 'CELLULAR_RESPONSE',
      relationLabel: `Molecular state -> pathway perturbation (${params.pathwayLabel})`,
      evidenceClass: 'inferred_relationship',
      justificationOrLimitation: 'Cellular phenotype requires perturbation confirmation (e.g. CellGemma research hypothesis or wet-lab assay).',
    },
    {
      fromScale: 'CELLULAR_RESPONSE',
      toScale: 'ORGAN_FUNCTION',
      relationLabel: `Cellular state -> organ physiology (${params.tissueLabel})`,
      evidenceClass: 'inferred_relationship',
      justificationOrLimitation: 'Multi-cell integration is non-linear and context-dependent; not a deterministic organ-failure predictor.',
    },
    {
      fromScale: 'ORGAN_FUNCTION',
      toScale: 'CLINICAL_PHENOTYPE',
      relationLabel: 'Mechanistic disease hypothesis (ClinVar / clinical context required)',
      evidenceClass: 'unsupported_hypothesis',
      justificationOrLimitation: 'Variant-effect scores are NOT clinical diagnoses or ACMG pathogenicity calls; requires geneticist/clinician review.',
    },
  ]
}

// ── A3. MedGemma 2 Five-Layer Modality Capability Gates & Contradiction Audit ─

export type ClinicalModalityId =
  | 'text'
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
  readonly modelSupportedModality: boolean
  readonly softwareSupportedModality: boolean
  readonly evaluatedModality: false
  readonly clinicallyValidatedModality: false
  readonly institutionallyAuthorizedModality: false
  readonly requiresLicensedSpecialistReview: true
  readonly autonomousActionPermitted: false
  readonly limitationNote: string
}

export const MEDGEMMA2_MODALITY_GATES: Readonly<Record<ClinicalModalityId, ModalityCapabilityGate>> = {
  text: { modality: 'text', modelSupportedModality: true, softwareSupportedModality: true, evaluatedModality: false, clinicallyValidatedModality: false, institutionallyAuthorizedModality: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Text extraction & draft schema contract implemented; external inference remains fail-closed until verified provider adapter is provisioned.' },
  radiology: { modality: 'radiology', modelSupportedModality: true, softwareSupportedModality: false, evaluatedModality: false, clinicallyValidatedModality: false, institutionallyAuthorizedModality: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Model card supports 2D radiographs, but software binary/DICOM inference ingestion is NOT yet enabled; never replaces radiologist read.' },
  pathology: { modality: 'pathology', modelSupportedModality: true, softwareSupportedModality: false, evaluatedModality: false, clinicallyValidatedModality: false, institutionallyAuthorizedModality: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Whole-slide / tile ingestion adapter not enabled; definitive diagnosis requires anatomical pathologist.' },
  dermatology: { modality: 'dermatology', modelSupportedModality: true, softwareSupportedModality: false, evaluatedModality: false, clinicallyValidatedModality: false, institutionallyAuthorizedModality: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: '2D image adapter not enabled; lighting, skin tone calibration and biopsy govern diagnostic accuracy.' },
  ophthalmology: { modality: 'ophthalmology', modelSupportedModality: true, softwareSupportedModality: false, evaluatedModality: false, clinicallyValidatedModality: false, institutionallyAuthorizedModality: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Fundus image ingestion adapter not enabled; requires ophthalmologist confirmation.' },
  ecg: { modality: 'ecg', modelSupportedModality: false, softwareSupportedModality: false, evaluatedModality: false, clinicallyValidatedModality: false, institutionallyAuthorizedModality: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Waveform intervals must be computed by deterministic signal algorithms and verified by a physician.' },
  ct: { modality: 'ct', modelSupportedModality: false, softwareSupportedModality: false, evaluatedModality: false, clinicallyValidatedModality: false, institutionallyAuthorizedModality: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Volumetric 3D CT series require PACS viewer review and radiologist sign-off; not 2D-native.' },
  mri: { modality: 'mri', modelSupportedModality: false, softwareSupportedModality: false, evaluatedModality: false, clinicallyValidatedModality: false, institutionallyAuthorizedModality: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Multi-sequence volumetric MRI interpretation is not validated for standalone AI triage.' },
  ultrasound: { modality: 'ultrasound', modelSupportedModality: false, softwareSupportedModality: false, evaluatedModality: false, clinicallyValidatedModality: false, institutionallyAuthorizedModality: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Operator-dependent cine sweeps require real-time sonographer/physician evaluation.' },
  surgical_video: { modality: 'surgical_video', modelSupportedModality: false, softwareSupportedModality: false, evaluatedModality: false, clinicallyValidatedModality: false, institutionallyAuthorizedModality: false, requiresLicensedSpecialistReview: true, autonomousActionPermitted: false, limitationNote: 'Video pipeline not enabled; zero intraoperative autonomous control.' },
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

// ── Strict Provider Egress Destination & Response Envelope Verification ──────

export const MAX_PROVIDER_RESPONSE_BYTES = 2 * 1024 * 1024

const APPROVED_PROVIDER_HOST_PATTERNS: readonly RegExp[] = [
  /\.googleapis\.com$/i,
  /^alphagenome\.deepmind\.google$/i,
  /\.run\.app$/i,
  /\.panaceamed\.id$/i,
]

const PRIVATE_OR_LOOPBACK_HOST_RE = /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?|\[?fc|\[?fd|\[?fe80)/i

export function validateApprovedProviderEndpointUrl(rawUrl: string): { readonly ok: true; readonly hostname: string } | { readonly ok: false; readonly error: string } {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    return { ok: false, error: 'invalid_provider_url' }
  }
  if (parsed.protocol !== 'https:') return { ok: false, error: 'provider_tls_https_required' }
  if (parsed.username || parsed.password) return { ok: false, error: 'provider_url_credentials_forbidden' }
  const host = parsed.hostname.toLowerCase()
  if (PRIVATE_OR_LOOPBACK_HOST_RE.test(host)) return { ok: false, error: 'provider_private_network_ssrf_blocked' }
  if (!APPROVED_PROVIDER_HOST_PATTERNS.some((re) => re.test(host))) {
    return { ok: false, error: 'provider_host_not_in_approved_allowlist' }
  }
  return { ok: true, hostname: host }
}

export interface ProviderResponseValidationInput {
  readonly providerKey: 'cellgemma' | 'alphagenome' | 'medgemma2'
  readonly expectedModelId: string
  readonly requestId: string
  readonly rawByteLength: number
  readonly isLocalStub: boolean
  readonly payload: unknown
}

export type ProviderResponseValidationResult =
  | {
      readonly ok: true
      readonly readinessState: 'TRANSPORT_VERIFIED' | 'MODEL_INFERENCE_VERIFIED'
      readonly modelRevision: string
      readonly resultId: string
      readonly scientificUnits: string
      readonly modality: string
    }
  | { readonly ok: false; readonly error: string; readonly reason: string }

export function validateProviderInferenceEnvelope(input: ProviderResponseValidationInput): ProviderResponseValidationResult {
  if (!Number.isSafeInteger(input.rawByteLength) || input.rawByteLength <= 0 || input.rawByteLength > MAX_PROVIDER_RESPONSE_BYTES) {
    return { ok: false, error: 'provider_response_size_violation', reason: `Response bytes must be 1..${MAX_PROVIDER_RESPONSE_BYTES}.` }
  }
  if (!input.payload || typeof input.payload !== 'object' || Array.isArray(input.payload)) {
    return { ok: false, error: 'provider_response_schema_invalid', reason: 'Provider payload must be a JSON object.' }
  }
  const obj = input.payload as Record<string, unknown>
  if (obj.error != null || obj.errors != null) {
    return { ok: false, error: 'provider_error_payload_rejected', reason: 'Upstream payload contains an error field.' }
  }
  const modelId = typeof obj.modelId === 'string' ? obj.modelId.trim() : ''
  const modelRevision = typeof obj.modelRevision === 'string' ? obj.modelRevision.trim() : ''
  const resultId = typeof obj.resultId === 'string' ? obj.resultId.trim() : ''
  const modality = typeof obj.modality === 'string' ? obj.modality.trim() : ''
  const units = typeof obj.scientificUnits === 'string' ? obj.scientificUnits.trim() : ''
  const timestamp = typeof obj.executionTimestampIso === 'string' ? obj.executionTimestampIso.trim() : ''
  if (modelId !== input.expectedModelId) {
    return { ok: false, error: 'provider_model_id_mismatch', reason: `Expected modelId ${input.expectedModelId}, received ${modelId || '(missing)'}.` }
  }
  if (!modelRevision || !resultId || !modality || !units || !timestamp || Number.isNaN(Date.parse(timestamp))) {
    return { ok: false, error: 'provider_missing_provenance_metadata', reason: 'modelRevision, resultId, modality, scientificUnits, and valid executionTimestampIso are required.' }
  }
  if (obj.requestId != null && String(obj.requestId) !== input.requestId) {
    return { ok: false, error: 'provider_request_correlation_mismatch', reason: 'Upstream requestId does not match broker requestId.' }
  }

  if (input.providerKey === 'cellgemma') {
    const deg = obj.rankedResidualDeg
    if (!Array.isArray(deg) || deg.length === 0) {
      return { ok: false, error: 'cellgemma_missing_deg_output', reason: 'rankedResidualDeg array is required.' }
    }
    for (const row of deg) {
      const r = row as Record<string, unknown>
      if (!r || typeof r.gene !== 'string' || typeof r.deltaLog2FoldChange !== 'number' || !Number.isFinite(r.deltaLog2FoldChange)) {
        return { ok: false, error: 'cellgemma_nonfinite_or_invalid_deg_row', reason: 'Every DEG row requires finite numeric deltaLog2FoldChange and gene string.' }
      }
    }
  } else if (input.providerKey === 'alphagenome') {
    if (typeof obj.aviScore !== 'number' || !Number.isFinite(obj.aviScore) || !Array.isArray(obj.tracks) || obj.tracks.length === 0) {
      return { ok: false, error: 'alphagenome_invalid_track_payload', reason: 'Finite aviScore and non-empty tracks array are required.' }
    }
    for (const tr of obj.tracks) {
      const t = tr as Record<string, unknown>
      if (!t || typeof t.trackId !== 'string' || typeof t.value !== 'number' || !Number.isFinite(t.value) || typeof t.unit !== 'string' || !t.unit.trim()) {
        return { ok: false, error: 'alphagenome_nonfinite_or_unitless_track', reason: 'Every track requires trackId, finite value, and explicit unit.' }
      }
    }
  } else if (input.providerKey === 'medgemma2') {
    if (modality !== 'text') {
      return { ok: false, error: 'medgemma_unsupported_software_modality', reason: 'Only text draft modality is currently software-enabled.' }
    }
    if (typeof obj.draftText !== 'string' || !obj.draftText.trim() || obj.machineGeneratedUnverified !== true) {
      return { ok: false, error: 'medgemma_invalid_draft_payload', reason: 'Non-empty draftText and machineGeneratedUnverified=true are required.' }
    }
  }

  return {
    ok: true,
    // Never assign MODEL_INFERENCE_VERIFIED to a local stub!
    readinessState: input.isLocalStub ? 'TRANSPORT_VERIFIED' : 'MODEL_INFERENCE_VERIFIED',
    modelRevision,
    resultId,
    scientificUnits: units,
    modality,
  }
}

// ── Section 18 / 24: Evidence-Based Engineering Maturity Formula ─────────────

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
