// Public API of the governance domain for other domains (the architecture lint allows cross-domain imports only
// through a domain's index.ts). Export what another domain actually consumes; nothing here may import a package
// or a .tsx module, because plain Node loads it in the build's QA step and in the dependency-free omnicausalis gate.
export { sanitizeTelemetryValue } from "./universal-crash-shield.ts";
export {
  validateDatasetProvenance,
  validateDatasetProvenanceRegistry,
  DATASET_TRUTH_CLASSES,
  CONSENT_OR_LICENCE_KINDS,
  PROVENANCE_GATE_LIMIT
} from "./datasetProvenanceGate.ts";
export {
  validateDomainManifest,
  validateDomainManifestCatalog,
  EVIDENCE_LEVELS
} from "./domainManifest.ts";
export {
  validateSurveillanceContract,
  SURVEILLANCE_LANES
} from "./surveillanceContract.ts";
export { evaluateBlindSpots } from "./blindSpotRegistry.ts";
export {
  releaseAggregateCounts,
  canRecoverSuppressedSingleCell,
  MIN_ALLOWED_CELL_SIZE
} from "./aggregateReleaseGate.ts";
export {
  createEmptySafetyLedger,
  appendPredictionOutcome,
  computeCalibrationReport,
  recordSafetyEvent,
  markSafetyEventReviewed,
  SAFETY_EVENT_SEVERITIES,
  SAFETY_EVENT_STATUSES
} from "./systemSafetyLedger.ts";
