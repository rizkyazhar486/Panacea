/**
 * @file BodyExposureAtlasHome.tsx
 * @description Canonical 3D Human Atlas Home — whole body first, then depth, then a structure.
 *
 * Three-stage progressive workflow: [1. ANATOMY] -> [2. LIVING PHYSIOLOGY] -> [3. CLINICAL RELEVANCE].
 *
 * This file owns no WebGL. It used to carry its own small Three.js viewer, which removed its own on-canvas
 * controls when it mounted, rebuilt the whole scene (and re-downloaded 33 MB) on every layer change, framed
 * only the legs, and had a zero-width canvas on phones. The stage now projects the shared viewer that the
 * rest of Body Exposure already uses; it is handed in by the composition root (engine/atlas-stage/
 * viewerContract) because a domain may not import from src/components.
 *
 * What is decided — which layers a depth mounts, what a region frames, which side a name may state — lives
 * in engine/atlas-stage as pure, tested functions. How it is arranged lives in ui/atlas-stage (two
 * projections of the same state: phone sheet, wide panel). This file holds the state and the three stages.
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAdaptive } from '../../../shared/adaptive/useAdaptive'
import { CardiopulmonaryCouplingDeck } from './CardiopulmonaryCouplingDeck'
import { SoftTissueBiomechanicsDeck } from './SoftTissueBiomechanicsDeck'
import { NeuroFascicularReflexDeck } from './NeuroFascicularReflexDeck'
import { CoronaryTerritoryPanel } from './CoronaryTerritoryPanel'
import { ReferredPainDermatomeStudio } from './ReferredPainDermatomeStudio'
import { KaloLumenVolumetricStudio } from './KaloLumenVolumetricStudio'
import { LayerList, StructureCard, StructureHeader } from './atlas-stage/AnatomyInspector'
import { DepthRail } from './atlas-stage/DepthRail'
import { OVERVIEW_MAP, PhoneStage, WIDE_CLEARANCE, WIDE_CLEARANCE_NO_CARD, WideStage, type StageSlots } from './atlas-stage/StageFrame'
import { CameraButton, CouplingBadge, DepthBadge, Note, ReferenceChip, RegionChips, ResetGlyph, Segmented, StageTabs, type SegmentOption } from './atlas-stage/StagePieces'
import { StageSearch, type StageSearchHit } from './atlas-stage/StageSearch'
import { SimulationDial, type SimulationDialProps } from './atlas-stage/SimulationDial'
import { NORMAL, SKENARIO, simulate as solveBodySim, type SimInput } from '../../../lib/bodySim'
import { planBodyMotion } from '../engine/body-motion/bodyMotion'
import { applyEnvironmentToPhysiology, DEFAULT_ENVIRONMENT, type EnvironmentExposomeInput } from '../engine/environmentPhysiologyCoupling'
import { ScaleChoices, ScalePicker, ScaleSource } from './atlas-stage/ScaleLadder'
import { TONE, TOUCH, eyebrow, paragraph, primaryButton, subtleButton } from './atlas-stage/stageTokens'
import { ATLAS_LAYERS, ANATOMICAL_REGIONS, type AtlasStage, type SelectedStructureInfo } from '../engine/atlasHomeConfig'
import { followedPlate, planStageLayers, plateShows, type AtlasLayerId, type AtlasLayerOverrides, type AtlasPlateMode } from '../engine/atlas-stage/stageLayers'
import { regionFrameById } from '../engine/atlas-stage/regionFraming'
import type { SheetSnap } from '../engine/atlas-stage/sheetSnap'
import { describeStructure } from '../engine/atlas-stage/structureInfo'
import { routePick } from '../engine/atlas-stage/pickRoute'
import { createPlaceMemory } from '../engine/atlas-stage/placeMemory'
import type { CameraView } from '../engine/cameraViews'
import type { AtlasCameraCommand, AtlasCameraReader, AtlasViewerComponent } from '../engine/atlas-stage/viewerContract'
import { moleculeChoices, provenanceLine, specimenFor, tissueChoices, type ScaleLevelId } from '../engine/scale/scaleLadder'
import { REGION_SPECIMENS } from '../engine/scale/regionSpecimens'
import { isRenalRegionStep, isRenalStructure, renalStepForLevel, RENAL_PATH, type RenalStep, type RenalStepId } from '../engine/scale/renalPath'
import { RenalEmptyStage, RenalPathPanel, RenalPathStart } from './atlas-stage/RenalPathPanel'
import { RenalNephronFtuStage } from './atlas-stage/RenalNephronFtuStage'
import { AtlasExploreMenu, AtlasKeyFacts, AtlasKeys, AtlasNodeBar, AtlasNodeList, AtlasSearchDialog } from './atlas-stage/AtlasNodeShell'
import { BODY_NODE_ID, atlasGraph, resolveNode, systemNodeId, type AtlasNode } from '../engine/atlas-graph/atlasGraph'
import { explanationFor } from '../data/anatomyExplanations'
import type { LatestLab, ScaleViewerComponent } from '../engine/scale/scaleViewerContract'
import {
  decksFor,
  type ClinicalTool,
  type PhysiologySystem,
  type StructureCouplingContext,
} from '../engine/atlasStageDecks'
import { BODY_SYSTEM_SOURCE_WAVE, type BodySystemId } from '../data/bodySystems'
import type { StageSimulation } from '../engine/system-physiology/systemSimulations'

// Every body system's physiology, with the text of its sources: loaded only when the Systems view opens.
const SystemPhysiologyExplorer = lazy(() => import('./system-physiology/SystemPhysiologyExplorer'))
const WholeBody11SystemLab = lazy(() => import('./WholeBody11SystemLab'))

interface BodyExposureAtlasHomeProps {
  /** The 3D viewer, supplied by the composition root. */
  Viewer: AtlasViewerComponent
  /** Sends a camera command to that viewer. */
  sendCamera: (command: AtlasCameraCommand) => void
  /** Viewer for the levels below the body (tissue … atom); absent = the stage shows the body only. */
  ScaleViewer?: ScaleViewerComponent
  /** The person's latest lab entries, so a specimen can show the tests that read it next to their own values. */
  latestLab?: LatestLab
  /** When it changes to a system, the stage opens that system's physiology card; null leaves the stage as it is. */
  focusSystem?: BodySystemId | null
  /** Searchable scenario picker from the composition root; the dial falls back to a plain select. */
  ScenarioPicker?: SimulationDialProps['ScenarioPicker']
  /** The place on show (?node=<id>), kept in the address by the composition root; absent = kept here. */
  node?: string | null
  /** Goes to a place (null = the whole body); the root pushes it to the address so Back works. */
  onNode?: (id: string | null) => void
  /** The address changed through the browser's Back or Forward, so the place opens the way it was left. */
  walkedBack?: boolean
}

/** What a place looked like when it was left. The camera is null when the body was not on show. */
interface PlaceView {
  camera: CameraView | null
  selectedStructure: SelectedStructureInfo | null
  couplingContext: StructureCouplingContext | null
  focusName: string | null
  depth: number
  depthMoved: boolean
  chosenMode: AtlasPlateMode | null
  overrides: AtlasLayerOverrides
  regionId: string
  physiologyView: PhysiologyView
  systemFocus: BodySystemId | null
  clinicalTool: ClinicalTool
  scale: ScaleLevelId
  moleculeChoice: string | null
  hiddenClasses: ReadonlySet<string>
  renalStep: RenalStepId | null
}

const STAGES: readonly { id: AtlasStage; label: string; short: string }[] = [
  { id: 'anatomy', label: '1. Anatomy', short: 'Anatomy' },
  { id: 'physiology', label: '2. Living Physiology', short: 'Physiology' },
  { id: 'clinical', label: '3. Clinical Relevance', short: 'Clinical' },
]
const STAGE_TITLE: Record<AtlasStage, string> = { anatomy: 'Anatomical Architecture', physiology: 'Living Human Physiology', clinical: 'Clinical & Diagnostic Suite' }
const STAGE_BLURB: Record<AtlasStage, string> = {
  anatomy: 'Seven source layers in dissection order. Tap a structure on the body, or search it by name.',
  physiology: 'Every body system’s physiology with its sources, plus simulations of haemodynamics, soft tissue and cranial reflexes.',
  clinical: 'Vascular territories (AHA 17), referred-pain dermatomes (C1–S5), syndromic deficit localizers, and multi-planar diagnostic imaging (CT/MRI MPR).',
}
/** The Systems view, or one of the simulation decks. */
type PhysiologyView = 'systems' | PhysiologySystem
// `short` fits a quarter of a phone panel; the full label stays the accessible name and contains it.
const PHYSIOLOGY: readonly SegmentOption<PhysiologyView>[] = [
  { id: 'systems', label: 'Body Systems', short: 'Systems' },
  { id: 'cardiopulmonary', label: 'Heart–Lung: Cardiopulmonary PV', short: 'Heart–Lung' },
  { id: 'soft_tissue', label: 'Soft Tissue Biomechanics', short: 'Soft Tissue' },
  { id: 'neuro', label: 'Neuro Reflexes', short: 'Neuro' },
  { id: 'whole_body', label: 'Whole-Body 11-System Lab', short: '11-System' },
]
const CLINICAL: readonly SegmentOption<ClinicalTool>[] = [
  { id: 'vascular', label: 'Vascular Perfusion', short: 'Vascular' },
  { id: 'referred_pain', label: 'Referred Pain', short: 'Referred' },
  { id: 'neuro_localizer', label: 'Syndromic Localizer', short: 'Localizer' },
  { id: 'diagnostic_imaging', label: 'Diagnostic Imaging', short: 'Imaging' },
]
const SYSTEM_LABEL = new Map<BodySystemId, string>(BODY_SYSTEM_SOURCE_WAVE.map((system) => [system.id, system.label]))

/** Mesh ginjal yang dipilih jalur ginjal saat langkah skala dibuka tanpa pilihan sebelumnya. */
const RENAL_KIDNEY_MESH = (() => { const g = RENAL_PATH.find((s) => s.id === 'ginjal'); return g?.action.kind === 'atlas' ? g.action.mesh : 'Kidney.l' })()
const layerSpec = (id: AtlasLayerId | null) => ATLAS_LAYERS.find((layer) => layer.id === id) ?? null

export { decksFor, type StructureCouplingContext }

export function BodyExposureAtlasHome({ Viewer, sendCamera, ScaleViewer, latestLab, focusSystem = null, ScenarioPicker, node: nodeProp, onNode, walkedBack = false }: BodyExposureAtlasHomeProps) {
  const { isDesktop } = useAdaptive()
  const [stage, setStage] = useState<AtlasStage>(focusSystem ? 'physiology' : 'anatomy')
  // Opens on the muscle layer: the atlas render reads as anatomy, where the bare skin shell read as an avatar.
  // Skin stays one step out on the depth rail.
  const [depth, setDepth] = useState(() => layerSpec('muscular')?.peelRank ?? 0)
  // Unset = follow the screen: every screen opens on the lighter 'focus' plate, a wide stage peels once the depth moves.
  const [chosenMode, setChosenMode] = useState<AtlasPlateMode | null>(null)
  const [depthMoved, setDepthMoved] = useState(false)
  const mode: AtlasPlateMode = chosenMode ?? followedPlate(isDesktop, depthMoved)
  const [overrides, setOverrides] = useState<AtlasLayerOverrides>({})
  const [selectedStructure, setSelectedStructure] = useState<SelectedStructureInfo | null>(null)
  const [couplingContext, setCouplingContext] = useState<StructureCouplingContext | null>(null)
  const [focusName, setFocusName] = useState<string | null>(null)
  const [regionId, setRegionId] = useState<string>('all')
  const [isSidePanelOpen, setIsSidePanelOpen] = useState(true)
  const [sheet, setSheet] = useState<SheetSnap>('peek')
  // The Physiology stage opens on the body systems; picking a structure routes to its simulation deck instead.
  const [physiologyView, setPhysiologyView] = useState<PhysiologyView>('systems')
  const [systemFocus, setSystemFocus] = useState<BodySystemId | null>(focusSystem)
  /** A self-check is a focus mode: while one runs, the stage's own next-step button steps aside. */
  const [selfCheckOpen, setSelfCheckOpen] = useState(false)
  const [clinicalTool, setClinicalTool] = useState<ClinicalTool>('vascular')
  // Whole-body simulation lit on the anatomy. Starts at rest and running; the viewer keeps it still under reduced motion.
  const [simScenario, setSimScenario] = useState('normal')
  const [customInput, setCustomInput] = useState<SimInput>(() => ({ ...NORMAL }))
  const [customModified, setCustomModified] = useState(false)
  const [envInput, setEnvInput] = useState<EnvironmentExposomeInput>(() => ({ ...DEFAULT_ENVIRONMENT }))
  const [simRunning, setSimRunning] = useState(true)
  /** The viewer stopped the light because this device could not keep up; Play tries again. */
  const [simStalled, setSimStalled] = useState(false)
  // Below the body: one level at a time, each a real specimen. 'body' is the atlas above.
  const [scale, setScale] = useState<ScaleLevelId>('body')
  const [moleculeChoice, setMoleculeChoice] = useState<string | null>(null)
  const [tissueChoice, setTissueChoice] = useState<string | null>(null)
  const [hiddenClasses, setHiddenClasses] = useState<ReadonlySet<string>>(() => new Set())
  // Jalur ginjal: langkah yang terakhir dibuka, atau null bila jalur belum/tidak dibuka.
  const [renalStep, setRenalStep] = useState<RenalStepId | null>(null)
  // A region of the kidney (or its stated gap) stands where the body stands; anything that shows the body leaves it.
  const leaveRenalRegion = useCallback(() => setRenalStep((step) => (isRenalRegionStep(step) ? null : step)), [])
  const handleMotionStall = useCallback(() => { setSimRunning(false); setSimStalled(true) }, [])
  // The place on show, like the reference's #kidney: from the address when the root keeps it, else kept here.
  const [ownNode, setOwnNode] = useState<string | null>(null)
  const node: AtlasNode = resolveNode(onNode ? nodeProp : ownNode)
  const [searchOpen, setSearchOpen] = useState(false)
  /** A place reached by tapping its mesh is already selected; its camera move would undo where the person looked. */
  const reachedByPick = useRef<string | null>(null)
  // Each place keeps the way it was left; Back (the button, Backspace, the browser) returns to exactly that.
  const cameraReader = useRef<AtlasCameraReader['current']>(null)
  const [resumeCamera, setResumeCamera] = useState<CameraView | null>(null)
  const [places] = useState(() => createPlaceMemory<PlaceView>())
  const readView = useRef<() => PlaceView>(null!)
  readView.current = () => ({
    camera: cameraReader.current?.() ?? null,
    selectedStructure, couplingContext, focusName, depth, depthMoved, chosenMode, overrides, regionId, physiologyView, systemFocus, clinicalTool, scale, moleculeChoice, hiddenClasses, renalStep,
  })
  const goingBack = useRef(false)
  const goTo = useCallback((id: string) => {
    places.leaving(node.id, id, readView.current)
    const next = id === BODY_NODE_ID ? null : id
    if (onNode) onNode(next)
    else setOwnNode(next)
  }, [onNode, node.id, places])

  const handleSelectScenario = useCallback((nextKey: string) => {
    setSimScenario(nextKey)
    const found = SKENARIO.find((item) => item.key === nextKey)
    if (found) { setCustomInput({ ...found.input }); setCustomModified(false) }
    setSimStalled(false)
  }, [])
  const handleChangeInput = useCallback((patch: Partial<SimInput>) => {
    setCustomInput((prev) => ({ ...prev, ...patch })); setCustomModified(true); setSimStalled(false)
  }, [])
  const handleChangeEnvironment = useCallback((patch: Partial<EnvironmentExposomeInput>) => {
    setEnvInput((prev) => ({ ...prev, ...patch })); setCustomModified(true); setSimStalled(false)
  }, [])
  const handleResetInput = useCallback(() => {
    const found = SKENARIO.find((item) => item.key === simScenario)
    setCustomInput({ ...(found ? found.input : NORMAL) }); setEnvInput({ ...DEFAULT_ENVIRONMENT }); setCustomModified(false); setSimStalled(false)
  }, [simScenario])

  const coupledEnv = useMemo(() => applyEnvironmentToPhysiology(customInput, envInput), [customInput, envInput])
  const liveSimOutput = useMemo(() => solveBodySim(coupledEnv.effectiveInput), [coupledEnv])
  const simResult = useMemo(() => planBodyMotion(coupledEnv.effectiveInput, simScenario), [coupledEnv, simScenario])
  const motion = simRunning && simResult.ok ? simResult : null

  const plan = useMemo(() => planStageLayers({ depth, mode, overrides }), [depth, mode, overrides])
  const mountKey = plan.ok ? plan.mount.join('|') : ''
  // A new Set only when the mounted layers really change, so the viewer does not re-evaluate its layers per render.
  const layers = useMemo(() => new Set<AtlasLayerId>(mountKey ? (mountKey.split('|') as AtlasLayerId[]) : []), [mountKey])
  const highlighted = useMemo(() => (selectedStructure ? [selectedStructure.meshName] : []), [selectedStructure])
  const focusKeywords = useMemo(() => (focusName ? [focusName.toLowerCase()] : []), [focusName])
  const homeFrame = useMemo(() => { const frame = regionFrameById('all'); return frame.ok ? frame.frame : null }, [])

  // A pick opens the deck that models the structure; without one, its body-system card, and no clinical target.
  const selectStructure = useCallback((rawName: string, layer: AtlasLayerId | null) => {
    const info = describeStructure(rawName, layer)
    const route = routePick(info)
    setSelectedStructure(info)
    setCouplingContext(route.couplingContext)
    setPhysiologyView(route.physiologyView)
    setSystemFocus(route.systemFocus)
    if (route.clinicalTool) setClinicalTool(route.clinicalTool)
    setIsSidePanelOpen(true)
  }, [])

  // A tap names the structure and highlights it; the camera stays where the person put it.
  // It also moves the address to the structure's place (or its system's, when it has no cited page), as a click
  // on a part does in the reference; the place's own camera move is skipped.
  const handlePick = useCallback((rawName: string, layer: AtlasLayerId | null) => {
    setFocusName(null)
    selectStructure(rawName, layer)
    const explained = explanationFor(rawName)?.id
    const system = routePick(describeStructure(rawName, layer)).systems[0]
    const target = explained && atlasGraph().nodes.has(explained) ? explained : system ? systemNodeId(system) : null
    if (target && target !== node.id) { reachedByPick.current = target; goTo(target) }
  }, [selectStructure, goTo, node.id])

  // A search result may be deep inside the body: go to its depth, stop hiding its layer, then fly to it.
  const handleSearch = useCallback((hit: StageSearchHit) => {
    const spec = layerSpec(hit.layer)
    if (!spec) return
    leaveRenalRegion()
    setDepth(spec.peelRank)
    setDepthMoved(true)
    setOverrides((current) => {
      const next: Partial<Record<AtlasLayerId, boolean>> = { ...current }
      if (next[hit.layer] === false) delete next[hit.layer]
      if (hit.layer !== 'surface' && next.surface === true) delete next.surface
      return next
    })
    selectStructure(hit.name, hit.layer)
    setFocusName(hit.name)
    setRegionId('')
  }, [leaveRenalRegion, selectStructure])

  const changeDepth = useCallback((next: number) => {
    setDepth(next)
    setDepthMoved(true)
    // A highlighted structure whose layer leaves the stage would be a name pointing at nothing.
    setSelectedStructure((current) => {
      if (!current?.layerId) return current
      const after = planStageLayers({ depth: next, mode: chosenMode ?? followedPlate(isDesktop, true), overrides })
      const keeps = after.ok && after.solid.includes(current.layerId)
      if (!keeps) setCouplingContext(null)
      return keeps ? current : null
    })
    setFocusName(null)
  }, [chosenMode, isDesktop, overrides])

  const frameRegion = useCallback((id: string) => {
    setFocusName(null)
    if (id === 'all') { sendCamera({ action: 'reset' }); setRegionId('all'); return }
    const frame = regionFrameById(id)
    if (!frame.ok) return
    sendCamera({ action: 'frame', frame: frame.frame })
    setRegionId(id)
  }, [sendCamera])

  const resetView = useCallback(() => { setResumeCamera(null); leaveRenalRegion(); setScale('body'); setFocusName(null); setRegionId('all'); sendCamera({ action: 'reset' }) }, [leaveRenalRegion, sendCamera])
  const changeScale = useCallback((next: ScaleLevelId) => {
    setResumeCamera(null)
    leaveRenalRegion()
    setScale(next)
    setHiddenClasses(new Set(specimenFor(next, null)?.startHidden ?? []))
  }, [leaveRenalRegion])
  const toggleClass = useCallback((cls: string) => {
    setHiddenClasses((current) => { const next = new Set(current); if (!next.delete(cls)) next.add(cls); return next })
  }, [])
  const focusSelected = useCallback(() => {
    if (!selectedStructure) return
    setFocusName(selectedStructure.meshName)
    setRegionId('')
  }, [selectedStructure])
  const clearSelection = useCallback(() => { setSelectedStructure(null); setCouplingContext(null); setSystemFocus(null); setRenalStep(null); resetView() }, [resetView])

  // Satu langkah jalur ginjal, di viewer yang sama: atlas untuk tubuh sampai ginjal, tangga skala di bawahnya.
  const runRenalStep = useCallback((step: RenalStep) => {
    setResumeCamera(null)
    setRenalStep(step.id)
    const action = step.action
    if (action.kind === 'tubuh') {
      setSelectedStructure(null); setCouplingContext(null); setScale('body'); setFocusName(null); setRegionId('all')
      sendCamera({ action: 'reset' })
      return
    }
    if (action.kind === 'wilayah') {
      setScale('body')
      setSelectedStructure(null); setCouplingContext(null)
      const spec = layerSpec(action.layer)
      if (spec) { setDepth(spec.peelRank); setDepthMoved(true) }
      setOverrides((current) => { const next = { ...current }; if (next[action.layer] === false) delete next[action.layer]; return next })
      frameRegion(action.region)
      return
    }
    if (action.kind === 'atlas') {
      setScale('body')
      handleSearch({ name: action.mesh, layer: action.layer })
      return
    }
    // Di bawah organ, spesimen dan panel dipilih dari struktur terpilih, jadi ginjal harus terpilih lebih dulu.
    if (!isRenalStructure(selectedStructure?.cleanName)) selectStructure(RENAL_KIDNEY_MESH, 'visceral')
    if (action.kind !== 'skala') {
      setScale('body')
      setHiddenClasses(new Set(action.kind === 'spesimen' ? REGION_SPECIMENS[action.specimen]?.startHidden : []))
      return
    }
    changeScale(action.level)
  }, [changeScale, frameRegion, handleSearch, selectStructure, selectedStructure, sendCamera])
  const startRenalPath = useCallback(() => runRenalStep(RENAL_PATH[0]), [runRenalStep])
  const endRenalPath = useCallback(() => { runRenalStep(RENAL_PATH[0]); setRenalStep(null) }, [runRenalStep])

  // How the picked structure is coupled, for the badges: the same pure route the pick applied.
  const pickRoute = useMemo(() => (selectedStructure ? routePick(selectedStructure) : null), [selectedStructure])
  const pickedSystems = pickRoute?.systems ?? []
  const openSystem = useCallback((id: BodySystemId | null) => { setSystemFocus(id); setPhysiologyView('systems') }, [])
  useEffect(() => {
    if (!focusSystem) return
    setStage('physiology')
    openSystem(focusSystem)
    // Eye, ear, nose and throat sit in the head: land the camera there instead of on the whole body.
    // Peel the skin so the eye, ear and pharynx models (mounted only below the shell) are visible.
    if (focusSystem === 'sensory-ent') { changeDepth(1); frameRegion('head-neck') }
  }, [focusSystem, openSystem, frameRegion, changeDepth])
  // Opening a place does what its address says on the one stage: the whole body, a system's depth, a structure,
  // or a kidney-path step. Read through a ref so only a change of place runs it, not every render.
  const nodeAction = useRef<(place: AtlasNode) => void>(() => {})
  nodeAction.current = (place) => {
    const action = place.action
    if (action.kind === 'body') { setSelectedStructure(null); setCouplingContext(null); setRenalStep(null); setSystemFocus(null); resetView(); return }
    if (action.kind === 'system' || action.kind === 'absent') {
      setScale('body'); setSelectedStructure(null); setCouplingContext(null); setRenalStep(null)
      const file = BODY_SYSTEM_SOURCE_WAVE.find((s) => s.id === action.system)?.targets[0]?.file
      const spec = layerSpec(action.kind === 'absent' ? action.layer : (file?.replace(/\.glb$/, '') ?? null) as AtlasLayerId | null)
      if (spec) changeDepth(spec.peelRank)
      setFocusName(null); setRegionId('all'); sendCamera({ action: 'reset' })
      openSystem(action.system)
      return
    }
    if (action.kind === 'structure') { setScale('body'); handleSearch({ name: action.mesh, layer: action.layer }); return }
    const step = RENAL_PATH.find((s) => s.id === action.step)
    if (step) runRenalStep(step)
  }
  const restoreView = useCallback((view: PlaceView) => {
    setSelectedStructure(view.selectedStructure); setCouplingContext(view.couplingContext)
    // With a remembered camera nothing may fly; without one the place flies to its structure as it did the first time.
    setResumeCamera(view.camera); setFocusName(view.camera ? null : view.focusName)
    setDepth(view.depth); setDepthMoved(view.depthMoved); setChosenMode(view.chosenMode); setOverrides(view.overrides)
    setRegionId(view.regionId); setPhysiologyView(view.physiologyView); setSystemFocus(view.systemFocus); setClinicalTool(view.clinicalTool)
    setScale(view.scale); setMoleculeChoice(view.moleculeChoice); setHiddenClasses(view.hiddenClasses); setRenalStep(view.renalStep)
  }, [])
  const nodeId = node.id
  const firstPlace = useRef(true)
  const shownPlace = useRef(nodeId)
  const walkedBackRef = useRef(walkedBack)
  walkedBackRef.current = walkedBack
  useEffect(() => {
    const first = firstPlace.current
    firstPlace.current = false
    const left = places.arrived(shownPlace.current, nodeId, readView.current, goingBack.current || walkedBackRef.current)
    shownPlace.current = nodeId
    goingBack.current = false
    if (reachedByPick.current === nodeId) { reachedByPick.current = null; return }
    // Opening on the whole body leaves the stage as it starts (a ?system= focus included).
    if (first && nodeId === BODY_NODE_ID) return
    if (left) { restoreView(left); return }
    setResumeCamera(null)
    const place = atlasGraph().nodes.get(nodeId)
    if (place) nodeAction.current(place)
  }, [nodeId, places, restoreView])
  const goParent = useCallback(() => {
    if (!node.parent) return
    goingBack.current = true
    goTo(node.parent)
  }, [goTo, node.parent])
  const openSearch = useCallback(() => setSearchOpen(true), [])
  const openPlacePhysiology = useCallback((place: AtlasNode) => {
    if (place.systems[0]) openSystem(place.systems[0])
    setStage('physiology')
    if (!isDesktop && sheet === 'peek') setSheet('half')
  }, [openSystem, isDesktop, sheet])

  // A system card's "Simulate" hands its tab to the deck through the same context a structure pick uses.
  const simulate = useCallback((simulation: StageSimulation) => {
    setCouplingContext((current) => ({ ...(current ?? { physiology: simulation.deck, clinical: clinicalTool }), physiology: simulation.deck, softTissueTab: simulation.softTissueTab, wholeBodySystem: simulation.wholeBodySystem }))
    setPhysiologyView(simulation.deck)
  }, [clinicalTool])

  const toggleLayer = useCallback((id: AtlasLayerId) => {
    setOverrides((current) => {
      const plate = plateShows(id, depth, mode)
      const wanted = !(current[id] ?? plate)
      const next: Partial<Record<AtlasLayerId, boolean>> = { ...current }
      if (wanted === plate) delete next[id]
      else next[id] = wanted
      return next
    })
  }, [depth, mode])

  const openStage = (next: AtlasStage) => {
    setStage(next)
    if (!isDesktop && sheet === 'peek') setSheet('half')
  }

  const selectedLayer = layerSpec(selectedStructure?.layerId ?? null)
  const depthLayer = plan.ok ? layerSpec(plan.focus) : null

  const inspectorHeader = selectedStructure ? (
    <StructureHeader structure={selectedStructure} layer={selectedLayer} showName={isDesktop} onClear={clearSelection} />
  ) : (
    <div>
      <div style={{ ...eyebrow, color: TONE.ref }}>
        Whole-Body Exploration <span style={{ color: TONE.faint }}>· Stage {STAGES.findIndex((item) => item.id === stage) + 1}</span>
      </div>
      <h3 style={{ margin: '4px 0 0', fontSize: 20, lineHeight: 1.2, fontWeight: 800, color: TONE.text }}>{STAGE_TITLE[stage]}</h3>
      <p style={paragraph}>{STAGE_BLURB[stage]}</p>
    </div>
  )

  const renalSelected = isRenalStructure(selectedStructure?.cleanName)
  // Langkah aktif: dari tingkat skala bila di bawah tubuh, selain itu langkah terakhir yang dibuka (atau ginjal bila dipilih manual).
  const renalActive: RenalStepId | null = renalSelected && scale !== 'body'
    ? renalStepForLevel(scale)?.id ?? null
    : renalStep ?? (renalSelected ? 'ginjal' : null)
  // The path's molecule step is about ATP; at that level the stage may hold another molecule, and the panel says so.
  const stageMolecule = renalActive === 'molekul' ? specimenFor(scale, selectedStructure?.cleanName ?? null, moleculeChoice) : null
  const renalPanel = renalActive ? <RenalPathPanel active={renalActive} otherMolecule={stageMolecule && stageMolecule.id !== 'atp' ? stageMolecule.name : null} onStep={runRenalStep} onBack={endRenalPath} /> : null

  const anatomyBody = renalPanel && !selectedStructure ? renalPanel : selectedStructure ? (
    <>
    {renalPanel}
    <StructureCard
      structure={selectedStructure}
      layer={selectedLayer}
      truthClass={<><b>Truth Class:</b> ATLAS_REFERENCE_LABEL — normative reference geometry (Z-Anatomy, CC BY-SA 4.0). It is not a scan or a measurement of your body.</>}
      onFocus={focusSelected}
      onPhysiology={() => openStage('physiology')}
      onClinical={() => openStage('clinical')}
    />
    </>
  ) : (
    <>
      <LayerList layers={ATLAS_LAYERS} depth={depth} mode={mode} plan={plan} overrides={overrides} onMode={setChosenMode} onToggle={toggleLayer} />
      <RenalPathStart onStart={startRenalPath} />
    </>
  )

  const physiologyBody = (
    <>
      {selectedStructure && (
        <CouplingBadge prefix={pickRoute?.basis === 'unmapped' ? 'Not yet mapped:' : 'Coupled to:'} coupled={pickRoute?.basis !== 'unmapped'} name={selectedStructure.cleanName} layer={selectedLayer?.short ?? 'Atlas'} onClear={clearSelection}>
          {pickedSystems.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => openSystem(id)}
              className="as-focus as-hover as-fade"
              style={{ flex: 'none', minHeight: 36, padding: '0 10px', border: `1px solid ${TONE.line}`, borderRadius: 10, background: TONE.raised, color: TONE.text, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
            >
              {SYSTEM_LABEL.get(id)} system ›
            </button>
          ))}
        </CouplingBadge>
      )}
      <Segmented label="Physiology view" value={physiologyView} options={PHYSIOLOGY} onChange={setPhysiologyView} />
      {physiologyView === 'systems' && (
        <Suspense fallback={<Note color={TONE.ref}>Loading body systems…</Note>}>
          <SystemPhysiologyExplorer systemId={systemFocus} onSystem={openSystem} onSimulate={simulate} onSessionChange={setSelfCheckOpen} />
        </Suspense>
      )}
      {physiologyView === 'cardiopulmonary' && <CardiopulmonaryCouplingDeck />}
      {physiologyView === 'soft_tissue' && (
        <SoftTissueBiomechanicsDeck
          initialOrganId={couplingContext?.softTissueOrganId}
          initialTab={couplingContext?.softTissueTab}
        />
      )}
      {physiologyView === 'neuro' && (
        <NeuroFascicularReflexDeck initialTab="reflexes" initialNerveId={couplingContext?.neuroNerveId} />
      )}
      {physiologyView === 'whole_body' && (
        <Suspense fallback={<Note color={TONE.sim}>Loading 11-system simulator…</Note>}>
          <WholeBody11SystemLab initialSystem={couplingContext?.wholeBodySystem ?? systemFocus} onSelectSystem={setSystemFocus} />
        </Suspense>
      )}
      {physiologyView !== 'systems' && (
        <Note color={TONE.sim}>
          <b>Simulation Truth Class:</b> mechanistic_simulation_proxy · Deterministic ordinary differential equations with zero synthetic biomarkers. A simulation, not a reading from a body.
        </Note>
      )}
      {!(physiologyView === 'systems' && selfCheckOpen) && (
        <button type="button" onClick={() => openStage('clinical')} className="as-focus as-fade" style={primaryButton}>Advance to Stage 3: Clinical Relevance →</button>
      )}
    </>
  )

  const clinicalBody = (
    <>
      {selectedStructure && (
        <CouplingBadge prefix={pickRoute?.basis === 'deck' ? 'Clinical target:' : 'No clinical tool for:'} coupled={pickRoute?.basis === 'deck'} name={selectedStructure.cleanName} layer={selectedLayer?.short ?? 'Atlas'} onClear={clearSelection} />
      )}
      <Segmented label="Clinical tool" value={clinicalTool} options={CLINICAL} onChange={setClinicalTool} />
      {clinicalTool === 'vascular' && (
        <CoronaryTerritoryPanel
          defaultOpen={true}
          initialSegment={couplingContext?.coronarySegment}
        />
      )}
      {clinicalTool === 'referred_pain' && (
        <ReferredPainDermatomeStudio
          initialOrgan={couplingContext?.referredPainOrgan}
        />
      )}
      {clinicalTool === 'neuro_localizer' && (
        <NeuroFascicularReflexDeck initialTab="syndromes" initialNerveId={couplingContext?.neuroNerveId} />
      )}
      {clinicalTool === 'diagnostic_imaging' && (
        <KaloLumenVolumetricStudio
          initialPresetId={couplingContext?.imagingPresetId}
        />
      )}
      <Note color={TONE.gate}>
        <b>Clinical Gate:</b> Reference correlation for educational and mechanistic study. Does not constitute autonomous patient diagnosis or signed radiological report.
      </Note>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button type="button" onClick={() => openStage('anatomy')} className="as-focus as-hover as-fade" style={subtleButton}>← Anatomy View</button>
        <button type="button" onClick={() => openStage('physiology')} className="as-focus as-hover as-fade" style={subtleButton}>← Living Physiology</button>
      </div>
    </>
  )

  const slots = {
    plate: mode,
    depth,
    viewer: !homeFrame || !plan.ok ? (
      <div role="alert" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 24, color: TONE.gate, fontSize: 13, textAlign: 'center' }}>
        The atlas stage could not be prepared, so nothing is shown rather than a wrong body.
      </div>
    ) : (
      <Viewer layers={layers} dissect={plan.dissect} senses={plan.senses} highlighted={highlighted} focusKeywords={focusKeywords} homeFrame={homeFrame} onPick={handlePick} motion={motion} onMotionStall={handleMotionStall} cameraReader={cameraReader} resumeCamera={resumeCamera} />
    ),
    search: <StageSearch compact={!isDesktop} layers={ATLAS_LAYERS} onSelect={handleSearch} />,
    rail: <DepthRail layers={ATLAS_LAYERS} depth={depth} labelled={isDesktop} onDepth={changeDepth} />,
    regionChips: <RegionChips regions={ANATOMICAL_REGIONS} active={regionId} onRegion={frameRegion} />,
    referenceChip: <ReferenceChip tight={!isDesktop} />,
    simulation: (
      <SimulationDial
        ScenarioPicker={ScenarioPicker}
        scenario={simScenario} onScenario={handleSelectScenario} running={simRunning} stalled={simStalled} onToggle={() => { setSimStalled(false); setSimRunning((r) => !r) }}
        result={simResult} compact={!isDesktop}
        insideHidden={!layers.has('cardiovascular') && !layers.has('visceral')}
        onSeeInside={() => changeDepth(ATLAS_LAYERS.findIndex((l) => l.id === 'cardiovascular'))}
        liveInput={customInput}
        liveOutput={liveSimOutput}
        isCustomModified={customModified}
        onChangeInput={handleChangeInput}
        onResetInput={handleResetInput}
        environment={envInput}
        onChangeEnvironment={handleChangeEnvironment}
      />
    ),
    tabs: <StageTabs tabs={STAGES} value={stage} compact={!isDesktop} onChange={openStage} />,
    nodeBar: <AtlasNodeBar node={node} onGo={goTo} onBack={goParent} />,
    nodeNav: isDesktop ? <AtlasNodeList node={node} onGo={goTo} /> : <AtlasExploreMenu node={node} onGo={goTo} />,
    nodeFacts: <AtlasKeyFacts node={node} onGo={goTo} onPhysiology={openPlacePhysiology} inline={!isDesktop} />,
    overlay: <><AtlasKeys onSearch={openSearch} onBack={goParent} /><AtlasSearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} onGo={goTo} /></>,
    inspectorHeader,
    inspectorBody: (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {stage === 'anatomy' ? anatomyBody : stage === 'physiology' ? physiologyBody : clinicalBody}
      </div>
    ),
  }
  const resetButton = <CameraButton label="Reset to whole body" onPress={resetView}><ResetGlyph /></CameraButton>
  // Wilayah di dalam ginjal (korteks) atau celahnya (nefron): bukan tingkat skala, jadi dibaca dari langkah jalur.
  const regionStep = ScaleViewer && scale === 'body' && isRenalRegionStep(renalStep) ? RENAL_PATH.find((s) => s.id === renalStep) ?? null : null
  const regionFtu = regionStep?.action.kind === 'ftu' ? regionStep : null
  const specimen = !ScaleViewer ? null
    : regionStep ? (regionStep.action.kind === 'spesimen' ? REGION_SPECIMENS[regionStep.action.specimen] ?? null : null)
    : specimenFor(scale, selectedStructure?.cleanName ?? null, moleculeChoice, tissueChoice)
  const atomStyle = scale === 'atom' ? 'element' : 'chain'
  // Di jalur ginjal, tingkat tanpa spesimen ginjal tampil kosong dengan alasannya, bukan tubuh atau organ lain.
  const renalGap = !ScaleViewer || specimen || regionFtu ? null : regionStep ?? (scale !== 'body' && renalSelected ? renalStepForLevel(scale) : null)
  const genericScaleGap = !ScaleViewer || specimen || regionFtu || renalGap || scale === 'body' ? null : (selectedStructure?.cleanName ?? 'This structure')
  const availableTissues = scale === 'tissue' ? tissueChoices(selectedStructure?.cleanName ?? null) : []
  const choices = specimen && <ScaleChoices specimen={specimen} molecules={moleculeChoices(selectedStructure?.cleanName ?? null)} tissues={availableTissues} hiddenClasses={hiddenClasses} onToggleClass={toggleClass} onMolecule={setMoleculeChoice} onTissue={setTissueChoice} />
  // The whole-body card says nothing about a specimen, and beside one it reads as its caption. An organ's own card stays.
  const hideBodyCard = Boolean(specimen || regionFtu || renalGap || genericScaleGap) && node.id === BODY_NODE_ID
  const wideClearance = hideBodyCard ? WIDE_CLEARANCE_NO_CARD : WIDE_CLEARANCE
  const clearance = isDesktop ? wideClearance : undefined
  // Below the body the stage shows the specimen: its legend where the region chips were, its source in the inspector.
  const stageSlots: StageSlots = !ScaleViewer ? slots : {
    ...slots,
    scaleControl: <ScalePicker level={scale} onLevel={changeScale} region={regionStep?.label} />,
    nodeFacts: hideBodyCard ? undefined : slots.nodeFacts,
    ...(specimen && {
      viewer: <ScaleViewer specimen={specimen} atomStyle={atomStyle} hiddenClasses={hiddenClasses} clearance={clearance} />,
      rail: null,
      overviewMap: OVERVIEW_MAP,
      regionChips: choices,
      referenceChip: <span data-scale-provenance style={{ display: 'block', fontSize: 11, color: TONE.dim, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{provenanceLine(specimen)}</span>,
      simulation: undefined,
      inspectorHeader: <ScaleSource specimen={specimen} atomStyle={atomStyle} latestLab={latestLab} />,
      inspectorBody: renalPanel,
    }),
    ...(regionFtu && {
      nodeNav: null,
      nodeFacts: null,
      viewer: <RenalNephronFtuStage clearance={clearance} />,
      rail: null,
      regionChips: null,
      referenceChip: <span data-scale-provenance style={{ display: 'block', fontSize: 11, color: TONE.dim, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Reference 2D FTU, not this body · Human (HuBMAP HRA v1.3) · CC BY 4.0</span>,
      simulation: undefined,
      inspectorHeader: null,
      inspectorBody: renalPanel,
    }),
    ...(renalGap && {
      viewer: <RenalEmptyStage step={renalGap} clearance={clearance} reason={isDesktop && !isSidePanelOpen} />,
      rail: null,
      regionChips: null,
      referenceChip: <span data-scale-provenance style={{ display: 'block', fontSize: 11, color: TONE.dim }}>Jalur ginjal · tingkat ini kosong</span>,
      simulation: undefined,
      inspectorHeader: null,
      inspectorBody: renalPanel,
    }),
    ...(genericScaleGap && {
      viewer: (
        <div data-scale-empty={scale} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', padding: 24, textAlign: 'center', color: TONE.dim, gap: 8 }}>
          <strong style={{ color: TONE.text, fontSize: 15 }}>No matched {scale} specimen for {genericScaleGap}</strong>
          <span style={{ maxWidth: 420, fontSize: 12 }}>Panacea does not substitute unrelated organs, fetal placenta, or cancer cell lines for missing {scale}-level data. Choose another scale or clear the selection to inspect the general reference specimen.</span>
        </div>
      ),
      rail: null,
      regionChips: null,
      referenceChip: <span data-scale-provenance style={{ display: 'block', fontSize: 11, color: TONE.dim }}>No matched {scale} specimen (fail-closed)</span>,
      simulation: undefined,
      inspectorHeader: null,
    }),
  }

  if (isDesktop) {
    return (
      <WideStage
        {...stageSlots}
        title="Panacea Atlas Home"
        caption={`${ATLAS_LAYERS.length} source layers · Z-Anatomy`}
        panelOpen={isSidePanelOpen}
        onTogglePanel={() => setIsSidePanelOpen((open) => !open)}
        cameraButtons={specimen || regionFtu || renalGap || genericScaleGap ? resetButton : <>
          <CameraButton label="Zoom in" onPress={() => sendCamera({ action: 'zoomIn' })}><span aria-hidden style={{ fontSize: 20, lineHeight: 1 }}>+</span></CameraButton>
          <CameraButton label="Zoom out" onPress={() => sendCamera({ action: 'zoomOut' })}><span aria-hidden style={{ fontSize: 20, lineHeight: 1 }}>−</span></CameraButton>
          <CameraButton label="Front view" onPress={() => sendCamera({ action: 'front' })}><span aria-hidden style={{ fontSize: 11, fontWeight: 800 }}>FRONT</span></CameraButton>
          <CameraButton label="Back view" onPress={() => sendCamera({ action: 'back' })}><span aria-hidden style={{ fontSize: 11, fontWeight: 800 }}>BACK</span></CameraButton>
          {resetButton}
        </>}
      />
    )
  }

  return (
    <PhoneStage
      {...stageSlots}
      sheetTopic={`${node.id}:${scale}`}
      sheet={sheet}
      onSheet={setSheet}
      resetButton={resetButton}
      depthWords={specimen ? choices : renalGap || genericScaleGap ? null : <DepthRail layers={ATLAS_LAYERS} depth={depth} labelled row onDepth={changeDepth} />}
      depthBadge={!specimen && !renalGap && !genericScaleGap && depthLayer && <DepthBadge layer={depthLayer} count={ATLAS_LAYERS.length} />}
      peekTitle={specimen ? specimen.name : renalGap ? renalGap.label : genericScaleGap ? `No ${scale} match` : selectedStructure ? <>{selectedStructure.cleanName}{selectedStructure.side && <span style={{ color: TONE.dim, fontWeight: 600 }}> · {selectedStructure.side}</span>}</> : node.id !== BODY_NODE_ID ? node.title : 'Tap any structure'}
      peekAction={!specimen && selectedStructure && (
        <button type="button" onClick={focusSelected} aria-label="Focus on this structure" className="as-focus as-fade" style={{ ...primaryButton, width: 'auto', minHeight: TOUCH, padding: '0 14px', flex: 'none' }}>Focus</button>
      )}
    />
  )
}
