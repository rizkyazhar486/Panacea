import type { EMRRecord, Patient, VitalSign } from '../../../lib/types.ts'
import type { SimInput, SimOutput } from '../../../lib/bodySim.ts'

export interface BodyTwinCadCaeSnapshot {
  poiseuilleResistanceRatio: number
  cardiacStrokeWorkJ: number
  oxygenDeliveryMarginPct: number
  lumbarL4L5CompressionN: number
}

export interface BodyTwinEnvironmentSnapshot {
  altitudeM: number
  ambientTempC: number
  pm25UgM3: number
}

export interface BodyTwinClinicalHandoff {
  id: string
  createdAt: string
  origin: 'body-twin-sandbox'
  clinicallyReviewed: false
  requiresClinicianVerification: true
  selectedSystem: string
  selectedDiseaseName: string | null
  skdiCompetencyLevel: string | null
  severityPct: number
  multiscaleSummary: string
  simInput: SimInput
  simOutput: SimOutput
  cadCae: BodyTwinCadCaeSnapshot
  environment: BodyTwinEnvironmentSnapshot
}

export interface ExtractedEmrPatientTwinContext {
  patientId: string
  patientName: string
  sex: Patient['sex']
  weightKg: number
  heightCm: number
  primaryDiagnosis: string | null
  chronicConditions: readonly string[]
  latestVitalTakenAt: string | null
  suggestedSimPatch: Partial<SimInput>
}

type Listener = (handoff: BodyTwinClinicalHandoff | null) => void

let currentHandoff: BodyTwinClinicalHandoff | null = null
const listeners = new Set<Listener>()

export function publishBodyToEmrHandoff(handoff: BodyTwinClinicalHandoff): void {
  currentHandoff = handoff
  for (const listener of listeners) listener(currentHandoff)
}

export function readBodyToEmrHandoff(): BodyTwinClinicalHandoff | null {
  return currentHandoff
}

export function clearBodyToEmrHandoff(): void {
  currentHandoff = null
  for (const listener of listeners) listener(null)
}

export function subscribeBodyToEmrHandoff(listener: Listener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/**
 * Formats a Body Digital Twin / CAD-CAE handoff into an explicit non-verified AI/sandbox draft
 * for EMR `aiExamDraft`. Never mutates `physicalExam.doctorVerified` or signed records.
 */
export function formatBodyHandoffForEmrDraft(handoff: BodyTwinClinicalHandoff): { vitalsNote: string; perSystem: string } {
  const { simInput, simOutput, cadCae, environment } = handoff
  const vitalsNote = [
    '[Body Digital Twin Draft — clinician verification required]',
    `Sim Vitals: HR ${Math.round(simInput.heartRate)} bpm, BP ${Math.round(simOutput.systolic)}/${Math.round(simOutput.diastolic)} mmHg (MAP ${Math.round(simOutput.map)}), RR ${Math.round(simInput.respRate)}/min, SaO2 ${simOutput.sao2.toFixed(1)}%, CO ${simOutput.cardiacOutput.toFixed(1)} L/min, GFR ${Math.round(simOutput.gfr)} mL/min, pH ${simOutput.ph.toFixed(2)}, Lactate ${simOutput.lactate.toFixed(1)} mmol/L.`,
    `Exposome: Altitude ${Math.round(environment.altitudeM)} m, Temp ${Math.round(environment.ambientTempC)} °C, PM2.5 ${Math.round(environment.pm25UgM3)} µg/m³.`,
  ].join(' ')

  const diseasePart = handoff.selectedDiseaseName
    ? `Simulated Condition: ${handoff.selectedDiseaseName} (SKDI ${handoff.skdiCompetencyLevel ?? '—'}, severity ${Math.round(handoff.severityPct)}%).`
    : 'Simulated Condition: Custom physiological exploration.'

  const perSystem = [
    `[Body Twin & CAD/CAE Context · System: ${handoff.selectedSystem}]`,
    diseasePart,
    `Multiscale Bridge: ${handoff.multiscaleSummary}.`,
    `CAD/CAE Telemetry: Poiseuille SVR index ${cadCae.poiseuilleResistanceRatio.toFixed(2)}×, Stroke Work ${cadCae.cardiacStrokeWorkJ.toFixed(2)} J/beat, DO2 margin ${Math.round(cadCae.oxygenDeliveryMarginPct)}%, Lumbar L4-L5 load ${Math.round(cadCae.lumbarL4L5CompressionN)} N.`,
  ].join(' ')

  return { vitalsNote, perSystem }
}

/**
 * Pulls real recorded patient anthropometry, latest vitals, and primary diagnosis from AI EMR
 * into Body's live editable Digital Twin inputs.
 */
export function extractEmrPatientToBodyTwin(
  patient: Patient,
  vitals: readonly VitalSign[],
  record: EMRRecord | undefined,
): ExtractedEmrPatientTwinContext {
  const sorted = vitals
    .filter((v) => Number.isFinite(Date.parse(v.takenAt)))
    .slice()
    .sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt))
  const latest = sorted[sorted.length - 1]

  const patch: Partial<SimInput> = {}
  if (latest) {
    if (Number.isFinite(latest.heartRate) && latest.heartRate >= 35 && latest.heartRate <= 200) {
      patch.heartRate = Math.round(latest.heartRate)
    }
    if (Number.isFinite(latest.respRate) && latest.respRate >= 6 && latest.respRate <= 45) {
      patch.respRate = Math.round(latest.respRate)
    }
    if (Number.isFinite(latest.systolic) && Number.isFinite(latest.diastolic) && latest.systolic > 50) {
      const mapMeasured = (latest.systolic + 2 * latest.diastolic) / 3
      const svrEst = Math.min(2.2, Math.max(0.45, mapMeasured / 84))
      patch.svr = Number(svrEst.toFixed(2))
    }
    if (Number.isFinite(latest.spo2) && latest.spo2 < 95 && latest.spo2 >= 60) {
      const shuntEst = Math.min(0.45, Math.max(0.03, ((97 - latest.spo2) / 100) * 1.45))
      patch.shuntFraction = Number(shuntEst.toFixed(2))
    }
  }

  return {
    patientId: patient.id,
    patientName: patient.name,
    sex: patient.sex,
    weightKg: Number.isFinite(patient.weightKg) && patient.weightKg > 0 ? patient.weightKg : 70,
    heightCm: Number.isFinite(patient.heightCm) && patient.heightCm > 0 ? patient.heightCm : 170,
    primaryDiagnosis: record?.primaryDiagnosis?.title ?? null,
    chronicConditions: patient.chronicConditions ?? [],
    latestVitalTakenAt: latest?.takenAt ?? null,
    suggestedSimPatch: patch,
  }
}
// ── Spatial Reality / Volumetric Imaging Finding Handoff (Body -> AI-EMR) ───

export interface SpatialImagingPoseSnapshot {
  readonly dasar: 'aksial' | 'koronal' | 'sagital'
  readonly sudut: readonly [number, number, number]
  readonly geserMm: readonly [number, number, number]
}

export interface SpatialImagingSlabSnapshot {
  readonly mode: 'tunggal' | 'mip' | 'minip' | 'rata'
  readonly tebalMm: number
}

export interface SpatialImagingMeasurementItem {
  readonly id: string
  readonly kind: 'linear' | 'orthogonal_diameter' | 'angle' | 'polyline' | 'polygon_area' | 'segmented_volume' | 'structure_distance'
  readonly label: string
  readonly controlPointsMm: readonly (readonly [number, number, number])[]
  readonly value: number
  readonly unit: 'mm' | 'deg' | 'mm2' | 'cm3'
  readonly secondaryValues?: {
    readonly minorDiameterMm?: number
    readonly orthogonalityDeg?: number
    readonly ellipticalAreaMm2?: number
    readonly perimeterMm?: number
    readonly surfaceAreaMm2?: number
    readonly sliceAreaMm2?: number
    readonly deltaLpsMm?: readonly [number, number, number]
  }
  readonly precisionDigits: number
  readonly calibrationStatus: 'calibrated_mm' | 'uncalibrated'
  readonly coordinateFrame: 'dicom_lps' | 'voxel_local'
  readonly processingMethod: string
  readonly sourceVolumeKey: string | null
  readonly pose: SpatialImagingPoseSnapshot | null
  readonly slab: SpatialImagingSlabSnapshot | null
  readonly authorId?: string | null
  readonly authorName?: string | null
  readonly createdAt: string
  readonly revision: number
  readonly clinicallyReviewed: false
}

export interface SpatialImagingAnnotationItem {
  readonly id: string
  readonly label: string
  readonly note: string
  readonly patientCoordMm: readonly [number, number, number]
  readonly voxelCoord: readonly [number, number, number]
  readonly coordinateFrame: 'dicom_lps' | 'voxel_local'
  readonly authorId?: string | null
  readonly authorName?: string | null
  readonly createdAt: string
  readonly clinicallyReviewed: false
}

export interface SpatialImagingClinicalReview {
  readonly reviewedAt: string
  readonly reviewerUserId?: string
  readonly reviewerName: string
  readonly verdict: 'verified' | 'amended' | 'rejected'
  readonly clinicianNote: string
  readonly clinicalValidationPhase?: 'C6_DEFERRED'
}

export interface SpatialImagingClinicalFinding {
  readonly id: string
  readonly patientId?: string
  readonly persistedOnServer?: boolean
  readonly version?: number
  readonly encounterId?: string | null
  readonly studyUid?: string | null
  readonly frameOfReferenceUid?: string | null
  readonly volumeKey?: string | null
  readonly anatomicalEntity?: string | null
  readonly poseIris?: SpatialImagingPoseSnapshot | null
  readonly slab?: SpatialImagingSlabSnapshot | null
  readonly waktuIdx?: number
  readonly createdAt: string
  readonly updatedAt?: string
  readonly origin: 'body-spatial-volume-engine'
  readonly clinicallyReviewed: boolean
  readonly requiresClinicianVerification: true
  readonly modality: string
  readonly seriesUid: string | null
  readonly volumeSha256Prefix: string | null
  readonly coordinateFrame: 'dicom_lps' | 'voxel_local'
  readonly voxelCoord: readonly [number, number, number]
  readonly patientCoordMm: readonly [number, number, number]
  readonly slicePlaneSummary: string
  readonly labelNama: string
  readonly voxelCount: number
  readonly volumeCm3: number | null
  readonly crossSectionalAreaMm2: number | null
  readonly surfaceAreaMm2: number | null
  readonly meanIntensity: number
  readonly measurements?: readonly SpatialImagingMeasurementItem[]
  readonly annotations?: readonly SpatialImagingAnnotationItem[]
  readonly review?: SpatialImagingClinicalReview
}

type SpatialFindingListener = (findings: readonly SpatialImagingClinicalFinding[]) => void
let spatialFindings: SpatialImagingClinicalFinding[] = []
const spatialFindingListeners = new Set<SpatialFindingListener>()

export function publishSpatialImagingFinding(finding: SpatialImagingClinicalFinding): void {
  spatialFindings = [finding, ...spatialFindings].slice(0, 20)
  for (const listener of spatialFindingListeners) listener(spatialFindings)
}

export function readSpatialImagingFindings(): readonly SpatialImagingClinicalFinding[] {
  return spatialFindings
}

export function clearSpatialImagingFindings(): void {
  spatialFindings = []
  for (const listener of spatialFindingListeners) listener(spatialFindings)
}

export function subscribeSpatialImagingFindings(listener: SpatialFindingListener): () => void {
  spatialFindingListeners.add(listener)
  return () => { spatialFindingListeners.delete(listener) }
}
