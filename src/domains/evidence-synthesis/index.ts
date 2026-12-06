// API publik domain: satu-satunya pintu impor dari luar.
export { synthesize, EVIDENCE_KINDS, SYNTHESIS_BOUNDARY, MAX_QUESTION_CHARS, MAX_SOURCES, MAX_CLAIMS } from './engine/synthesize'
export type {
  AttributedClaim, AttributedTeaching, Certainty, ClaimRecord, Rejection, RejectReason, SourceKind, SourceRecord, Stance,
  StanceGroup, Synthesis, SynthesisInput, SynthesisResult,
} from './model/types'
export {
  OFFICIAL_FOUNDATION_MODELS,
  MEDGEMMA2_MODALITY_GATES,
  validateCellGemmaPerturbationInput,
  validateAlphaGenomeVariantInput,
  buildAlphaGenomeCrossScaleChain,
  selectMedGemma2Variant,
  auditMedGemmaDraftOutput,
  computeEngineeringMaturityScore,
} from './scientificFoundationModels'
export type {
  BiologicalScale,
  TransitionEvidenceClass,
  ResearchVsClinicalClassification,
  ModelRuntimeStatus,
  CrossScaleTransition,
  UnifiedScientificResult,
  OfficialFoundationModelSpec,
  CellGemmaPerturbationType,
  CellGemmaPerturbationInput,
  CellGemmaValidationResult,
  AlphaGenomeAssembly,
  AlphaGenomeUsePurpose,
  AlphaGenomeVariantInput,
  AlphaGenomeValidationResult,
  ClinicalModalityId,
  ModalityCapabilityGate,
  MedGemmaDraftAuditResult,
  MaturityScoreInput,
  MaturityScoreOutput,
} from './scientificFoundationModels'
