// ============================================================================
// PANACEAMED — BODY EXPOSURE PUBLIC DOMAIN API (CURATED SINGLE ENTRYPOINT)
// ============================================================================

// ── MODEL ──────────────────────────────────────────────
export {
  ORGAN_FACT_REGISTRY,
  SHIPPED_Z_ANATOMY_GLB_LAYERS,
  ATLAS_REGION_NAMES,
  P0_HONEST_COVERAGE_GAPS,
  type OrganFactCandidate,
  type CalonOrgan,
  type LayerPeelState,
  type CanonicalStructureKind,
  type CanonicalAnatomicalRegionId,
  type ReferenceBodySexMode
} from "./engine/structureAtlas.ts";

// ── ENGINE: GROSS ANATOMY ────────────────────────────────
export {
  atlasEnvelope,
  selubungAtlas,
  toggleOrPeelAtlasLayer,
  organFactIndex,
  faktaMilikOrgan,
  organFactKey,
  kunciMilikOrgan,
  firstSentence,
  kalimatPertama,
  structureKindFromName,
  jenisDariNamaStruktur,
  atlasRegionNames,
  namaBagianAtlas,
  searchStructures,
  FRAME_BUDGET_MS,
  nextAutoPreset,
  computeSemanticZoomRatio,
  createSceneShellLifecycleManager,
  probeWebGpuPhaseZeroCapability,
  type StructureSearchResult,
  type QualityPresetId
} from "./engine/structureAtlas.ts";

export { getDeepSystemSpecById } from "./engine/bodyExposureTotalMultiscaleAtlasEngine.ts";
export { findClearStructureCard } from "./data/zAnatomyClearIndonesianAtlas.ts";

// ── ENGINE: IMAGING ────────────────────────────────────
export {
  diagnosticImagingEngine,
  kaloLumenDicomEngine,
  createDefaultImagingState,
  createDefaultKaloLumenState,
  type DiagnosticImagingState
} from "./engine/structureAtlas.ts";

// ── ENGINE: PHYSIOLOGY ─────────────────────────────────
export { evaluateCardiopulmonaryCouplingDeck, type CardiopulmonaryCouplingInput } from "./engine/cardiopulmonaryCouplingEngine.ts";
export { computeAlveolarGasAndAaGradient } from "./omnicausalis-multiscale-bridge.ts";
export { computeWiggersCardiacCyclePressure, computeKroghCylinderOxygenDiffusion } from "./engine/wiggersAndKroghPhysiologyEngine.ts";
export { simulateRenalAutoregulationAndCountercurrent } from "./engine/renalNephronAutoregulationEngine.ts";
export { executeCrossOrganCoupledSimulation } from "./engine/crossOrganPhysiologicalCouplingEngine.ts";
export { simulateHepatobiliaryPancreaticPostprandialDynamics } from "./engine/hepatobiliaryPancreaticAndLaparoscopicEngine.ts";

// ── ENGINE: CLINICAL CORRELATION ───────────────────────
// Single unified vascularTerritoryEngine block (Zero Duplicate Exports)
export {
  AHA17_SEGMENT_COUNT,
  ATLAS_REFERENCE_LABEL,
  AHA17_CORONARY_TERRITORY_SOURCE,
  AHA17_LIMITATIONS,
  AHA17_TERRITORY_LIMITATIONS,
  AHA17_SOURCES,
  DOMINANCE_PREVALENCE,
  AHA17_RINGS,
  AHA17_SEGMENT_NAMES,
  AHA17_CORONARY_TERRITORY_TABLE,
  branchForSegment,
  territoryForArtery,
  mapCoronaryToAHA17,
  evaluateAHA17PerfusionBurden
} from "./engine/clinical/vascularTerritoryUnified.ts";
export { evaluateCabgEducationalSurgicalSimulation } from "./engine/universalSurgicalCabgAndProceduralEngine.ts";
export { evaluateLaparoscopicCholecystectomyCriticalViewOfSafety } from "./engine/hepatobiliaryPancreaticAndLaparoscopicEngine.ts";
export {
  simulatePink1ParkinMitophagyAndProtonMotiveForce,
  mapVisceralOrganToReferredPainDermatome,
  bindAuthorizedPatientBiometricToOrganOverlay,
  verifyCrossEngineCardiopulmonaryConsistency
} from "./engine/tenMergedPillarsUnifiedWorkbenchEngine.ts";

// ── ENGINE: BIOMECHANICS & GAIT ────────────────────────
export {
  executeTrack4WearablesSensoriumAnd3DBiomechanics,
  executeSourceBackedMultiscaleGapHandoff,
  type MultiscaleHandoffDomain,
  type SourceBackedMultiscaleHandoffResult
} from "./engine/structureAtlas.ts";

// ── ADAPTERS ───────────────────────────────────────────
export {
  evaluateHraFemaleV15AdmissionGate,
  getHonestGapBadgeForContext,
  verifyAndAdmitHraFemaleV15FromRepoArtifacts,
  executeTrack3AutophagyMitophagyAndDeNovoTherapeutics,
  buildClinicalReviewPacketForH3Signoff
} from "./engine/structureAtlas.ts";

// ── UI (cross-domain only) ───────────────────────────────
// @internal studio decks (KaloLumenVolumetricStudio, ReferredPainDermatomeStudio,
// CardiopulmonaryCouplingDeck, SoftTissueBiomechanicsDeck, FiveStageVisualAtlas,
// OrganBiometricOverlayCard) are reachable from BodyExposureAtlasHome depth panels,
// and are intentionally excluded from the domain public API under those names.
// The one exception is the radiology MPR studio, offered to other domains under its
// descriptive name as a code-split loader (below), for React's lazy().
// The index imports no package and no .tsx module, so plain Node (the build's QA step and
// the dependency-free omnicausalis gate) can load it; the import runs only when called.
export const loadDiagnosticImagingVolumetricStudio = () =>
  import("./ui/KaloLumenVolumetricStudio.tsx").then((module) => ({ default: module.DiagnosticImagingVolumetricStudio }));
export const loadBodyExposureLocalHub = () =>
  import("./ui/BodyExposureLocalHub.tsx").then((module) => ({ default: module.BodyExposureLocalHub }));
export {
  BodyExposureAtlasHome,
  PRIMARY_VIEWPORT_CONTROLS,
  createInitialAtlasHomeState,
  pickStructureInCanonicalScene,
  transitionAtlasStage,
  resolveLegacyStudioRouteRedirect,
  type AtlasStageId,
  type BodyExposureAtlasHomeState
} from "./ui/BodyExposureAtlasHome.ts";
export {
  resolveUnifiedBodyNavigation,
  type UnifiedBodyNavigationTarget
} from "./ui/bodyExposureReactBridge.ts";
// ── ENGINE: VIRTUAL ENDOSCOPY (centre line inside the reference mesh) ──
export {
  lumenPath,
  landmarkAt,
  segmentCentreline,
  type LumenSlice,
  type LumenPathResult,
  type LumenSegmentInput,
  anteriorMap,
} from "./engine/endoscopy/lumenPath.ts";
export {
  routeProfile,
  radiusAt,
  openFactor,
  initialScope,
  stepScope,
  wallFold,
  SCOPE,
  type RouteProfile,
  type ScopeState,
  type ScopeInput,
  type WallPattern,
  type WallFold,
} from "./engine/endoscopy/scopeSim.ts";
export {
  buildAirwayTree,
  branchDirection,
  chooseChild,
  airwayPath,
  airwayCapsules,
  nearestCapsules,
  capsuleAxisDistance,
  type AirwayBranch,
  type AirwayBranchDef,
  type AirwayCapsule,
  type AirwayTreeResult,
} from "./engine/endoscopy/airwayTree.ts";
export {
  airwayRoute,
  indexPath,
  nextAirwayPath,
  routeBranchAt,
  type AirwayRoute,
} from "./engine/endoscopy/airwayNav.ts";
export {
  meshIslands,
  islandTree,
  withSubsegments,
  type IslandPiece,
} from "./engine/endoscopy/airwayIslands.ts";
export { BRONCHIAL_TREE, type BronchusDef } from "./data/bronchialTree.ts";
export {
  publishBodyToEmrHandoff,
  readBodyToEmrHandoff,
  clearBodyToEmrHandoff,
  subscribeBodyToEmrHandoff,
  formatBodyHandoffForEmrDraft,
  extractEmrPatientToBodyTwin,
  type BodyTwinClinicalHandoff,
  type BodyTwinCadCaeSnapshot,
  type BodyTwinEnvironmentSnapshot,
  type ExtractedEmrPatientTwinContext,
} from "./engine/bodyDigitalTwinEmrBus.ts";
