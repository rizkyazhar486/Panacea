import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { SpatialCommand } from './SpatialHandControls'
import { applyAtlasRepresentation, type AtlasRepresentation } from './atlasRepresentation'
import { makeAtlasParticles } from './atlasParticles'

const SpatialHandControls = lazy(() => import('./SpatialHandControls'))
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { tissueShading } from '../../domains/body-exposure/engine/tissueShading.ts'
import { applyBakedAoToLayer } from '../../domains/body-exposure/adapters/bakedAoLayer.ts'
import { stepTween, viewPose, type CameraPose, type CameraTween, type Vec3 } from '../../domains/body-exposure/engine/cameraViews.ts'
import { firstPickableIndex, type PickCandidate } from '../../domains/body-exposure/engine/atlas-stage/pickPolicy.ts'
import type { RegionFrame } from '../../domains/body-exposure/engine/atlas-stage/regionFraming.ts'
import type { AtlasLayerId } from '../../domains/body-exposure/engine/atlas-stage/stageLayers.ts'
import { bodyMotionFrame, type BodyMotionPlan } from '../../domains/body-exposure/engine/body-motion/bodyMotion.ts'
import { applyMotionLight, tagMotionMeshes } from '../../domains/body-exposure/adapters/motionLight.ts'
import { MOTION_PACE, nextMotionPace } from '../../domains/body-exposure/engine/body-motion/motionPacing.ts'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { keburaman, geserBuka, KEDALAMAN, type KunciLapisan } from '../../lib/dissection'
import {
  Body3dLayerLoadGeneration,
  body3dDissectionMaterialState,
  body3dPixelRatio,
  body3dSliceCoordinate,
} from '../../lib/body3dQuality'
import {
  clearAnatomySourceNodes,
  publishAnatomySourceNodes,
  publishAnatomySourceSelection,
} from '../../lib/anatomySourceNodeRegistry'
import { createBodyAtlasRuntimeRootLifecycle } from '../../lib/bodyAtlasRuntimeRootLifecycle'
import { createBodyRenderScheduler } from '../../lib/bodyRenderScheduler'
import { bodyStructureCameraFocus } from '../../lib/bodyStructureCameraFocus'
import { createBodyWebglContextLifecycle } from '../../lib/bodyWebglContextLifecycle'

// ─────────────────────────────────────────────────────────────────────────────
// Model 3D anatomi NYATA — bukan bentuk geometris buatan sendiri (bola/kapsul/
// Lathe), dan bukan siluet 2D. Berkas .glb di /public/anatomy/*.glb diturunkan
// dari Z-Anatomy (atlas anatomi 3D open-source, sendiri diturunkan dari
// BodyParts3D), lisensi CC BY-SA 4.0 — lihat /public/anatomy/CREDITS.txt.
//
// Tiap tulang/otot/pembuluh/saraf/organ adalah NODE TERPISAH dengan nama asli
// (mis. "Rectus femoris muscle.l", "Femur.r") -- tidak digabung saat ekspor --
// supaya raycast klik bisa mengidentifikasi satu struktur spesifik, bukan
// cuma satu lapisan sistem. Warna materialnya diganti dari shader Blender asli
// (yang bergantung efek viewport Blender) ke warna PBR datar memakai konvensi
// atlas anatomi baku (otot=merah, arteri=merah, vena=biru, saraf=kuning,
// tulang=krem, dst).
// ─────────────────────────────────────────────────────────────────────────────

export interface AnatomyLayer {
  key: 'surface' | 'skeletal' | 'muscular' | 'cardiovascular' | 'nervous' | 'visceral' | 'lymphoid'
  label: string
  file: string
  defaultOn: boolean
}

export const ANATOMY_LAYERS: AnatomyLayer[] = [
  { key: 'surface', label: 'Skin', file: 'surface.glb', defaultOn: false },
  { key: 'skeletal', label: 'Skeleton', file: 'skeletal.glb', defaultOn: true },
  { key: 'muscular', label: 'Muscles', file: 'muscular.glb', defaultOn: true },
  { key: 'cardiovascular', label: 'Vessels', file: 'cardiovascular.glb', defaultOn: false },
  { key: 'nervous', label: 'Nerves', file: 'nervous.glb', defaultOn: false },
  { key: 'visceral', label: 'Organs', file: 'visceral.glb', defaultOn: false },
  { key: 'lymphoid', label: 'Lymphatic', file: 'lymphoid.glb', defaultOn: false },
]

/**
 * The sense organs of the head (eye, ear, nose, throat), lifted out of the system files by
 * scripts/bangun/ekstrak-organ-indera.mjs. Each node names the system it came from (userData.source); the root
 * lists the system nodes it stands in for (userData.replaces), which are hidden while it is on the stage.
 */
const SENSE_ORGANS = { key: 'sensory', label: 'Sense organs', file: 'sensory.glb' } as const

const layerLabel = (key: string) => ANATOMY_LAYERS.find((l) => l.key === key)?.label ?? (key === SENSE_ORGANS.key ? SENSE_ORGANS.label : key)

/**
 * Takes a node out of drawing and picking without touching its children: object layers are not inherited, so a
 * shell over the eye can go while the aqueous chamber nested under it stays.
 */
function setDrawn(obj: THREE.Object3D, drawn: boolean) {
  if (drawn) obj.layers.set(0)
  else obj.layers.disableAll()
}

/** "Rectus femoris muscle.l" -> "Rectus femoris muscle (left)" */
export function humanizeStructureName(raw: string): string {
  let n = raw
  if (n.endsWith('.l')) n = n.slice(0, -2) + ' (left)'
  else if (n.endsWith('.r')) n = n.slice(0, -2) + ' (right)'
  return n.charAt(0).toUpperCase() + n.slice(1)
}

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

// GLTFLoader selalu men-sanitasi nama node lewat PropertyBinding.sanitizeNodeName
// (spasi -> "_", lalu buang karakter "[]. :/" termasuk titik pemisah ".l"/".r")
// supaya aman dipakai sebagai target animasi -- jadi object3D.name di scene
// yang sudah dimuat TIDAK LAGI sama dengan nama asli di file ("Femur.r" jadi
// "Femurr"). Nama asli (dengan spasi & titik utuh) diselamatkan ke
// userData.originalName lewat parser.associations sebelum informasi itu
// hilang, supaya identifikasi/pencarian tetap presisi ke nama anatomi nyata.
function restoreOriginalNames(gltf: import('three/examples/jsm/loaders/GLTFLoader.js').GLTF) {
  const nodes = gltf.parser.json.nodes as Array<{ name?: string }> | undefined
  if (!nodes) return
  gltf.scene.traverse((obj) => {
    const assoc = gltf.parser.associations.get(obj) as { nodes?: number } | undefined
    const nodeIndex = assoc?.nodes
    if (nodeIndex !== undefined && nodes[nodeIndex]?.name) {
      obj.userData.originalName = nodes[nodeIndex].name
    }
  })
}

const modelCache = new Map<string, Promise<THREE.Group>>()
function loadLayer(file: string, onProgress?: (pct: number) => void): Promise<THREE.Group> {
  let p = modelCache.get(file)
  if (!p) {
    p = new Promise((resolve, reject) => {
      loader.load(
        `${import.meta.env.BASE_URL}anatomy/${file}`,
        (gltf) => {
          restoreOriginalNames(gltf)
          resolve(gltf.scene)
        },
        // Berkasnya besar. Tanpa laporan kemajuan, unduhan lambat di jaringan
        // seluler tidak bisa dibedakan dari viewer yang rusak.
        (ev) => { if (ev.total > 0 && onProgress) onProgress(ev.loaded / ev.total) },
        (err) => reject(err instanceof Error ? err : new Error(String(err))),
      )
    })
    modelCache.set(file, p)
  }
  return p
}

const HIGHLIGHT = new THREE.Color(0x00bf63)

function isDescendantOf(obj: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let p: THREE.Object3D | null = obj
  while (p) {
    if (p === ancestor) return true
    p = p.parent
  }
  return false
}

/**
 * Apa yang dibaca kebijakan pilih dari satu objek yang ditembus sinar: apakah ia (dan semua induknya) tampil,
 * dan seberapa pudar materialnya dibanding opasitas dasarnya sendiri. Raycaster three tidak memeriksa
 * `visible` maupun opasitas; tanpa ini ketukan pada otot bisa memilih wilayah kulit yang sudah dipudarkan
 * diseksi, atau teks bantu sumber yang disembunyikan.
 */
function kandidatPilih(obj: THREE.Object3D): PickCandidate {
  let visible = obj.layers.isEnabled(0)
  for (let p: THREE.Object3D | null = obj; p; p = p.parent) {
    if (!p.visible) { visible = false; break }
  }
  const material = (obj as THREE.Mesh).material
  const daftar = Array.isArray(material) ? material : [material]
  let opacity = 0
  let baseOpacity = 0
  for (const m of daftar) {
    if (!m) continue
    const dasar = typeof m.userData.body3dBaseOpacity === 'number' ? m.userData.body3dBaseOpacity as number : m.opacity
    if (m.opacity >= opacity) { opacity = m.opacity; baseOpacity = dasar }
  }
  return { visible, opacity, baseOpacity }
}

/** Mode aksesibilitas aplikasi (lib/theme) atau preferensi sistem: perpindahan kamera langsung, tanpa animasi. */
function gerakDikurangi(): boolean {
  return document.documentElement.classList.contains('reduce-motion')
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const LAMA_TERBANG_S = 0.7
const tripel = (v: THREE.Vector3): Vec3 => [v.x, v.y, v.z]
const jarakTripel = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const tripelSah = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n))

/** Perintah 'frame' datang lewat event window, jadi bentuknya diperiksa dulu; yang tidak sah diabaikan. */
function bingkaiSah(frame: unknown): frame is RegionFrame {
  if (!frame || typeof frame !== 'object') return false
  const f = frame as Partial<RegionFrame>
  return typeof f.view === 'string' && tripelSah(f.center) && tripelSah(f.size)
}

// ─── Mode tampilan radiologi ────────────────────────────────────────────────
// CT/MRI di sini adalah render pendidikan dari mesh anatomi, bukan data pindai
// pasien. Windowing dan sifat jaringan dibuat fisik/relatif agar interaksi
// mengajarkan konsep radiologi tanpa menyamarkannya sebagai citra klinis asli.
export type RenderMode = 'anatomy' | 'xray' | 'ct' | 'mriT1' | 'mriT2'
export type SlicePlane = 'none' | 'axial' | 'coronal' | 'sagittal'
export interface CtWindow { key: string; label: string; width: number; level: number }

export const CT_WINDOWS: CtWindow[] = [
  { key: 'soft', label: 'Soft tissue', width: 400, level: 40 },
  { key: 'lung', label: 'Lung', width: 1500, level: -600 },
  { key: 'bone', label: 'Bone', width: 2000, level: 400 },
]

export const RENDER_MODES: Array<{ key: RenderMode; label: string; hint: string }> = [
  { key: 'anatomy', label: 'Anatomy', hint: 'True anatomical colours' },
  { key: 'xray', label: 'X-ray', hint: 'Beam attenuation accumulates through overlapping tissue — dense bone absorbs most' },
  { key: 'ct', label: 'CT', hint: 'Hounsfield units mapped through a real CT window — change the window to change what you can see' },
  { key: 'mriT1', label: 'MRI T1', hint: 'Fat bright, fluid dark, cortical bone signal-void — the anatomy sequence' },
  { key: 'mriT2', label: 'MRI T2', hint: 'Fluid bright — the sequence that shows oedema and most pathology' },
]

type LayerKey = AnatomyLayer['key']
interface SifatJaringan { hu: number; t1: number; t2: number; mu: number }

const JARINGAN: Record<LayerKey, SifatJaringan> = {
  skeletal: { hu: 800, t1: 0.12, t2: 0.08, mu: 1.0 },
  muscular: { hu: 45, t1: 0.42, t2: 0.35, mu: 0.28 },
  surface: { hu: -60, t1: 0.85, t2: 0.55, mu: 0.16 },
  cardiovascular: { hu: 50, t1: 0.38, t2: 0.30, mu: 0.30 },
  nervous: { hu: 35, t1: 0.55, t2: 0.62, mu: 0.24 },
  visceral: { hu: 55, t1: 0.48, t2: 0.58, mu: 0.32 },
  lymphoid: { hu: 40, t1: 0.40, t2: 0.68, mu: 0.26 },
}

/** Windowing CT dalam unit Hounsfield. */
function windowHu(hu: number, w: CtWindow): number {
  const bawah = w.level - w.width / 2
  const atas = w.level + w.width / 2
  if (hu <= bawah) return 0
  if (hu >= atas) return 1
  return (hu - bawah) / (atas - bawah)
}

const MODE_BACKGROUND: Record<RenderMode, number> = {
  anatomy: 0x0a0a0f,
  xray: 0x04060c,
  ct: 0x000000,
  mriT1: 0x000000,
  mriT2: 0x000000,
}

// Material radiologi dibagi per layer/mode untuk menahan draw-state/memory.
// Plane clipping-nya stabil dan diperbarui in-place, sehingga cache tidak
// menyimpan posisi slice lama.
const radiologyMaterialCache = new Map<string, THREE.MeshStandardMaterial>()
function radiologyMaterial(
  layer: LayerKey,
  mode: Exclude<RenderMode, 'anatomy'>,
  win: CtWindow,
  clip: THREE.Plane | null,
): THREE.MeshStandardMaterial {
  const cacheKey = `${mode}:${layer}:${mode === 'ct' ? win.key : '-'}:${clip ? 'clip' : 'full'}`
  let mat = radiologyMaterialCache.get(cacheKey)
  if (!mat) {
    const j = JARINGAN[layer]
    let abu: number
    let opacity = 1
    if (mode === 'ct') abu = windowHu(j.hu, win)
    else if (mode === 'mriT1') abu = j.t1
    else if (mode === 'mriT2') abu = j.t2
    else {
      abu = 1
      opacity = Math.min(j.mu * 0.9, 0.95)
    }
    const v = Math.max(0, Math.min(1, abu))
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(v, v, v),
      roughness: 1,
      metalness: 0,
      transparent: mode === 'xray',
      opacity,
      blending: mode === 'xray' ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: mode !== 'xray',
      side: mode === 'xray' || clip ? THREE.DoubleSide : THREE.FrontSide,
      clippingPlanes: clip ? [clip] : null,
    })
    mat.userData.body3dBaseOpacity = opacity
    radiologyMaterialCache.set(cacheKey, mat)
  }
  return mat
}

// MotionState tetap menjadi kontrak UI/physiology. Source anatomy is
// evidence-bearing geometry: mesh jantung, paru, pembuluh, usus, dan otot tidak
// di-scale untuk menyimulasikan faal. Animasi deformasi baru boleh kembali jika
// tersedia rig/morph target yang memang dibuat dan divalidasi untuk struktur itu.
export interface MotionState {
  heartRate: number
  respRate: number
  contractionRate: number
  peristalsisRate?: number
}

export const MOTION_OFF: MotionState = { heartRate: 0, respRate: 0, contractionRate: 0, peristalsisRate: 0 }
export const MOTION_REST: MotionState = { heartRate: 70, respRate: 14, contractionRate: 0, peristalsisRate: 8 }
export const MOTION_EXERCISE: MotionState = { heartRate: 160, respRate: 40, contractionRate: 30, peristalsisRate: 3 }

interface Props {
  layers: Set<AnatomyLayer['key']>
  highlighted: string[]
  focusKeywords: string[] | null
  renderMode: RenderMode
  ctWindow: CtWindow
  slicePlane: SlicePlane
  slicePos: number
  motion: MotionState
  unfold: number
  dissect: number
  /** Keep the head's sense organs on the stage whatever the layers (they belong to several systems). */
  senses?: boolean
  /** `layer` is the atlas file the tapped structure came from (absent when it cannot be resolved). */
  onPick: (rawName: string, label: string, layer?: AnatomyLayer['key']) => void
  /** Replaces the default tall stage so a caller can keep one fact in the same viewport. */
  stageClassName?: string
  /**
   * What "home" frames, in atlas coordinates. When given, the first fit and `reset` fit this box for the
   * actual screen shape (portrait or landscape) instead of the default three-quarter presentation pose.
   */
  homeFrame?: RegionFrame
  /**
   * Whole-body simulation shown as LIGHT on the curated heart, lung, kidney and great-vessel meshes (never as
   * deformation). Absent/null, or reduced motion, leaves the atlas still and unlit.
   */
  bodyMotion?: BodyMotionPlan | null
  /** The device could not keep up with the simulation light even at its slowest pace, so the light was stopped. */
  onBodyMotionStall?: () => void
  /** Opt-in visual camera interaction on reference anatomy only. */
  spatialInteraction?: boolean
  /** Dim non-selected structures to isolate the highlighted anatomical structure. */
  isolated?: boolean
  /** Emits quantized relative zoom (homeDistance / currentDistance) on camera orbit/zoom. */
  onRelativeZoomChange?: (relativeZoom: number) => void
}

function latarGradasi(atas: number, bawah: number): THREE.Texture {
  const k = document.createElement('canvas')
  k.width = 2
  k.height = 256
  const ctx = k.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`
  g.addColorStop(0, hex(atas))
  g.addColorStop(1, hex(bawah))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 2, 256)
  const t = new THREE.CanvasTexture(k)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// Material sumber menyimpan warna saja; default glTF membuatnya logam penuh.
// Ganti dengan material fisik dielektrik per jenis jaringan (warna sumber tetap).
// Pencahayaan studio mode anatomi: ambient rendah + key/rim kuat memberi
// pemodelan bentuk (chiaroscuro) sehingga relief otot terbaca, bukan siluet datar.
const STUDIO = { ambient: 0.26, key: 2.25, fill: 0.72, rim: 1.65, env: 0.92 } as const

function shadeTissue(material: THREE.Material): THREE.Material {
  if (!(material instanceof THREE.MeshStandardMaterial)) return material.clone()
  const s = tissueShading(material.name)
  const fisik = new THREE.MeshPhysicalMaterial({
    name: material.name,
    color: material.color.clone(),
    map: material.map,
    vertexColors: material.vertexColors,
    normalMap: material.normalMap,
    normalMapType: material.normalMapType,
    normalScale: material.normalScale.clone(),
    alphaMap: material.alphaMap,
    transparent: material.transparent,
    opacity: material.opacity,
    alphaTest: material.alphaTest,
    side: material.side,
    depthWrite: material.depthWrite,
    metalness: s.metalness,
    roughness: s.roughness,
    clearcoat: s.clearcoat,
    clearcoatRoughness: s.clearcoatRoughness,
    sheen: s.sheen,
    sheenRoughness: s.sheenRoughness,
    sheenColor: material.color.clone().lerp(new THREE.Color(s.tissue === 'muscle' || s.tissue === 'viscera' || s.tissue === 'skin' ? 0xffd2be : 0xffffff), 0.42),
  })
  fisik.userData = { ...material.userData, body3dTissue: s.tissue }
  return fisik
}

/** Cosmetic nodes of the Z-Anatomy surface file; the regions of the skin are everything else. */
const SKIN_DRESSING = /^(Hairs of head|Pubic hairs|Eyelashes|Hairs of eyebrow|Take a picture)/
/** One matte, neutral skin tone for the whole surface, as on a plaster surface-anatomy model. */
const SKIN_PLATE = new THREE.Color(0xb3ada5)

function plateSkin(mesh: THREE.Mesh) {
  for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    if (!(material instanceof THREE.MeshStandardMaterial) || material.name === 'Flat_Nail') continue
    material.color.copy(SKIN_PLATE)
    material.vertexColors = false
    material.roughness = 0.9
    material.metalness = 0
    // The tissue sheen is a warm skin glow; on the plate it would tint the neutral tone back to peach.
    if (material instanceof THREE.MeshPhysicalMaterial) {
      material.sheen = 0
      material.clearcoat = 0
    }
    material.needsUpdate = true
  }
}

function cloneLayerMaterials(root: THREE.Group) {
  // Object3D.clone(true) tetap berbagi material dengan modelCache. Dissection
  // mengubah opacity/depthWrite, jadi setiap viewer perlu material lokal tanpa
  // menduplikasi material yang sama ratusan kali di satu layer.
  const lokal = new Map<THREE.Material, THREE.Material>()
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const sumber = Array.isArray(obj.material) ? obj.material : [obj.material]
    const salinan = sumber.map((material) => {
      const existing = lokal.get(material)
      if (existing) return existing
      const copy = shadeTissue(material)
      copy.userData.body3dBaseOpacity = material.opacity
      copy.userData.body3dBaseSide = material.side
      lokal.set(material, copy)
      return copy
    })
    obj.material = Array.isArray(obj.material) ? salinan : salinan[0]
    obj.userData.baseMaterial = obj.material
  })
  root.userData.body3dOwnedMaterials = [...lokal.values()]
}

function disposeLayerMaterials(root: THREE.Group) {
  const owned = root.userData.body3dOwnedMaterials as THREE.Material[] | undefined
  if (!owned) return
  for (const material of owned) material.dispose()
  root.userData.body3dOwnedMaterials = []
}

export function Body3D({
  layers,
  highlighted,
  focusKeywords,
  renderMode,
  ctWindow,
  slicePlane,
  slicePos,
  motion: _motion,
  unfold,
  dissect,
  senses = false,
  onPick,
  stageClassName,
  homeFrame,
  bodyMotion = null,
  onBodyMotionStall,
  spatialInteraction = false,
  isolated = false,
  onRelativeZoomChange,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const spatialCommandRef = useRef<(command: SpatialCommand) => void>(() => undefined)
  const [spatialUnfold, setSpatialUnfold] = useState<number | null>(null)
  const displayedUnfold = spatialInteraction && renderMode === 'anatomy' ? spatialUnfold ?? unfold : unfold
  const [representation, setRepresentation] = useState<AtlasRepresentation>('surface')
  const [particleSpread, setParticleSpread] = useState<number | null>(null)
  const particlesRef = useRef<ReturnType<typeof makeAtlasParticles>>(null)
  const particlesEnabled = spatialInteraction && renderMode === 'anatomy' && particleSpread !== null
  const homeFrameRef = useRef(homeFrame)
  homeFrameRef.current = homeFrame
  const flyToRef = useRef<(pose: CameraPose, limits: { minDistance: number; maxDistance: number }) => void>(() => undefined)
  const groupsRef = useRef<Partial<Record<AnatomyLayer['key'], THREE.Group>>>({})
  const senseRef = useRef<THREE.Group | null>(null)
  const [senseReady, setSenseReady] = useState(0)
  /** Every mounted anatomy root, the sense organs included: what a tap or a search can reach. */
  const mountedGroups = () => [...Object.values(groupsRef.current), senseRef.current].filter((g): g is THREE.Group => !!g)
  const layersRef = useRef(layers)
  layersRef.current = layers
  const loadGenerationRef = useRef(new Body3dLayerLoadGeneration())
  const [runtimeRootLifecycle] = useState(() => createBodyAtlasRuntimeRootLifecycle('Body3D'))
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const homeFramingRef = useRef<{ position: THREE.Vector3; target: THREE.Vector3; minDistance: number; maxDistance: number } | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const lightsRef = useRef<{ ambient: THREE.AmbientLight; key: THREE.DirectionalLight; fill: THREE.DirectionalLight; tepi: THREE.DirectionalLight } | null>(null)
  const clipRef = useRef<THREE.Plane>(new THREE.Plane())
  const latarRef = useRef<THREE.Texture | null>(null)
  const bodyBoxRef = useRef<THREE.Box3 | null>(null)
  const requestRenderRef = useRef<() => void>(() => undefined)
  const hasFitRef = useRef(false)
  const highlightedMeshesRef = useRef<Map<THREE.Mesh, { baseMaterial: THREE.Material; matchedName: string }>>(new Map())
  const onPickRef = useRef(onPick)
  onPickRef.current = onPick
  const slicePlaneRef = useRef(slicePlane)
  slicePlaneRef.current = slicePlane
  const onRelativeZoomChangeRef = useRef(onRelativeZoomChange)
  onRelativeZoomChangeRef.current = onRelativeZoomChange
  const lastZoomEmitRef = useRef(1)
  const bodyMotionRef = useRef<BodyMotionPlan | null>(bodyMotion)
  bodyMotionRef.current = bodyMotion
  const onBodyMotionStallRef = useRef(onBodyMotionStall)
  onBodyMotionStallRef.current = onBodyMotionStall
  const motionResetRef = useRef<() => void>(() => undefined)
  const [loadingLayers, setLoadingLayers] = useState<Set<string>>(new Set())
  const [failedLayers, setFailedLayers] = useState<Set<string>>(new Set())
  const [retryNonce, setRetryNonce] = useState(0)
  const [progress, setProgress] = useState<Record<string, number>>({})
  const [fatal, setFatal] = useState<string>('')

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const scene = new THREE.Scene()
    sceneRef.current = scene
    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100)
    camera.position.set(0, 1.3, 3.4)

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    } catch {
      setFatal('This device could not start 3D graphics (WebGL). Try closing other tabs and reloading, or open the page on another browser.')
      return
    }
    renderer.setClearColor(0x0a0a0f, 1)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.18
    renderer.localClippingEnabled = true
    container.appendChild(renderer.domElement)
    rendererRef.current = renderer

    // Procedural environment memberi bentuk PBR tanpa download HDR tambahan.
    // RoomEnvironment sendiri hanya dibutuhkan saat PMREM dibangun; geometri
    // sementaranya langsung dilepas setelah render target terbentuk.
    const pmrem = new THREE.PMREMGenerator(renderer)
    const ruang = new RoomEnvironment()
    // Three sculptural clinical-studio softbox panels baked into PMREM for wet-organ & muscle rim highlights
    const softboxGeo = new THREE.PlaneGeometry(5, 3)
    const keyBox = new THREE.Mesh(softboxGeo, new THREE.MeshBasicMaterial({ color: 0xfff3e2, side: THREE.DoubleSide }))
    keyBox.position.set(4, 5, 4); keyBox.lookAt(0, 1, 0)
    const rimBox = new THREE.Mesh(softboxGeo, new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide }))
    rimBox.position.set(-4.5, 3, -4.5); rimBox.lookAt(0, 1, 0)
    const topBox = new THREE.Mesh(softboxGeo, new THREE.MeshBasicMaterial({ color: 0xeef6ff, side: THREE.DoubleSide }))
    topBox.position.set(0, 7, 1); topBox.lookAt(0, 0, 0)
    ruang.add(keyBox, rimBox, topBox)
    const lingkungan = pmrem.fromScene(ruang, 0.035)
    softboxGeo.dispose()
    ;(keyBox.material as THREE.Material).dispose()
    ;(rimBox.material as THREE.Material).dispose()
    ;(topBox.material as THREE.Material).dispose()
    ruang.dispose()
    scene.environment = lingkungan.texture
    scene.environmentIntensity = STUDIO.env
    pmrem.dispose()

    // Neutral grey ground, as in an anatomy atlas plate: no tint competes with tissue colour.
    latarRef.current = latarGradasi(0x2b2d31, 0x131417)
    scene.background = latarRef.current

    const ambient = new THREE.AmbientLight(0xffffff, STUDIO.ambient)
    scene.add(ambient)
    const key = new THREE.DirectionalLight(0xfff4e8, STUDIO.key)
    key.position.set(2.5, 4, 2)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xe8f0ff, STUDIO.fill)
    fill.position.set(-3, 1, -2)
    scene.add(fill)
    const tepi = new THREE.DirectionalLight(0xbbeeff, STUDIO.rim)
    tepi.position.set(-2.5, 2.5, -3)
    scene.add(tepi)
    lightsRef.current = { ambient, key, fill, tepi }

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    controls.minDistance = 0.3
    controls.maxDistance = 12
    controls.target.set(0, 1.0, 0)
    controls.update()
    cameraRef.current = camera
    controlsRef.current = controls
    hasFitRef.current = false

    let inViewport = true
    let documentVisible = !document.hidden

    // Perpindahan kamera yang DIMINTA (bingkai wilayah, fokus struktur, kembali ke awal) ditempuh, bukan
    // dilompati: lompatan membuat pembelajar kehilangan orientasi. Posenya dihitung stepTween (murni, diuji
    // terpisah) dan setiap langkah digambar lewat penjadwal bersama di bawah — tidak ada loop RAF kedua.
    // Selama terbang, bingkai berikutnya diminta dari dalam renderFrame; begitu sampai, viewer kembali diam.
    let penerbangan: { tween: CameraTween; terakhir: number; minDistance: number; maxDistance: number } | null = null
    const terapkanPose = (pose: CameraPose) => {
      camera.position.set(pose.position[0], pose.position[1], pose.position[2])
      controls.target.set(pose.target[0], pose.target[1], pose.target[2])
    }
    const majukanPenerbangan = () => {
      if (!penerbangan) return
      const kini = performance.now()
      const langkah = stepTween(penerbangan.tween, (kini - penerbangan.terakhir) / 1000)
      penerbangan.terakhir = kini
      if (!langkah.ok) { penerbangan = null; return }
      terapkanPose(langkah.pose)
      if (langkah.done) {
        controls.minDistance = penerbangan.minDistance
        controls.maxDistance = penerbangan.maxDistance
        penerbangan = null
      } else {
        penerbangan.tween = langkah.tween
      }
    }

    // Body3D shares the same demand-render lifecycle as the rest of the Body
    // runtime. The scheduler coalesces bursty invalidations into one frame and
    // never owns a permanent RAF loop.
    let contextLifecycle!: ReturnType<typeof createBodyWebglContextLifecycle>
    // Simulated light keeps frames coming only while a plan is active, the stage is visible and motion is not
    // reduced; the scheduler's canRender gate still stops it off-screen or in a hidden tab.
    const motionEpoch = performance.now()
    let motionLit = false
    // Cahaya tidak butuh 60 fps, dan setiap bingkai gerak menggambar ulang seluruh tubuh. Lama renderer.render() di
    // CPU tidak menangkap biayanya (GPU/rasteriser perangkat lunak bekerja sesudahnya dan menahan bingkai berikut),
    // jadi lajunya diatur oleh KETERLAMBATAN nyata bingkai cahaya (motionPacing): tepat waktu → kembali ke 20 fps,
    // terlambat → melambat, tetap terlambat di laju paling lambat → cahaya berhenti dan simulasi dilaporkan dijeda.
    let motionTimer: ReturnType<typeof setTimeout> | null = null
    let motionInterval: number = MOTION_PACE.minMs
    let motionDue = 0
    let motionStalled = false
    motionResetRef.current = () => { motionStalled = false; motionInterval = MOTION_PACE.minMs; motionDue = 0 }
    const adaYangMenyala = () => Object.values(groupsRef.current).some((g) => ((g?.userData.body3dMotionMaterials as unknown[] | undefined)?.length ?? 0) > 0)
    const terapkanCahayaGerak = (): boolean => {
      const plan = bodyMotionRef.current
      const frame = plan && !motionStalled && !gerakDikurangi() && adaYangMenyala() ? bodyMotionFrame(plan, (performance.now() - motionEpoch) / 1000) : null
      if (!frame && !motionLit) return false
      for (const g of Object.values(groupsRef.current)) if (g) applyMotionLight(g, frame)
      motionLit = frame !== null
      return motionLit
    }
    const renderScheduler = createBodyRenderScheduler({
      canRender: () => inViewport && documentVisible && !contextLifecycle.isLost(),
      renderFrame: () => {
        // Keterlambatan hanya diukur pada bingkai yang diminta timer cahaya (timer sudah berbunyi, jatuh tempo tercatat).
        const terlambat = motionDue && !motionTimer ? performance.now() - motionDue : null
        if (terlambat !== null) motionDue = 0
        majukanPenerbangan()
        const bergerak = terapkanCahayaGerak()
        controls.update()
        const mulaiRender = performance.now()
        renderer.render(scene, camera)
        const lamaRender = performance.now() - mulaiRender
        if (penerbangan) renderScheduler.request()
        else if (bergerak && !motionTimer) {
          if (terlambat !== null) {
            const laju = nextMotionPace(motionInterval, terlambat, lamaRender)
            motionInterval = laju.intervalMs
            if (laju.stalled) {
              // Satu bingkai lagi memadamkan cahaya; induk diberi tahu agar kendali menampilkan simulasi dijeda.
              motionStalled = true
              renderScheduler.request()
              onBodyMotionStallRef.current?.()
              return
            }
          }
          motionDue = performance.now() + motionInterval
          motionTimer = setTimeout(() => { motionTimer = null; renderScheduler.request() }, motionInterval)
        }
      },
      requestFrame: (callback) => requestAnimationFrame(callback),
      cancelFrame: (frameId) => cancelAnimationFrame(frameId),
    })
    contextLifecycle = createBodyWebglContextLifecycle({
      onLost: () => {
        renderScheduler.stop()
        setFatal('The browser dropped the 3D context, usually because memory ran low. Turn off some layers and reload.')
      },
      onRestored: () => {
        setFatal('')
        renderScheduler.request()
      },
    })

    const requestRender = () => renderScheduler.request()
    const stopRendering = () => {
      if (motionTimer) { clearTimeout(motionTimer); motionTimer = null }
      motionDue = 0
      renderScheduler.stop()
    }

    const handleControlsChange = () => {
      requestRender()
      const home = homeFramingRef.current
      if (home && onRelativeZoomChangeRef.current) {
        const homeDist = Math.max(home.position.distanceTo(home.target), 0.05)
        const curDist = Math.max(camera.position.distanceTo(controls.target), 0.05)
        const quantized = Math.round((homeDist / curDist) * 10) / 10
        if (quantized !== lastZoomEmitRef.current) {
          lastZoomEmitRef.current = quantized
          onRelativeZoomChangeRef.current(quantized)
        }
      }
    }
    requestRenderRef.current = requestRender
    controls.addEventListener('change', handleControlsChange)

    const terbangKe = (to: CameraPose, batas: { minDistance: number; maxDistance: number }) => {
      const from: CameraPose = { position: tripel(camera.position), target: tripel(controls.target), up: [0, 1, 0] }
      const sudahDiSana = jarakTripel(from.position, to.position) < 1e-4 && jarakTripel(from.target, to.target) < 1e-4
      if (sudahDiSana || gerakDikurangi()) {
        penerbangan = null
        controls.minDistance = batas.minDistance
        controls.maxDistance = batas.maxDistance
        terapkanPose(to)
        controls.update()
        requestRender()
        return
      }
      // Selama terbang batas jarak dilonggarkan supaya OrbitControls tidak menjepit pose antara; batas tujuan
      // dipasang saat tiba.
      controls.minDistance = Math.min(controls.minDistance, batas.minDistance)
      controls.maxDistance = Math.max(controls.maxDistance, batas.maxDistance)
      penerbangan = { tween: { from, to, elapsedS: 0, durationS: LAMA_TERBANG_S }, terakhir: performance.now(), ...batas }
      requestRender()
    }
    flyToRef.current = terbangKe
    // Tangan pengguna selalu menang atas penerbangan yang sedang berjalan.
    const batalkanPenerbangan = () => { penerbangan = null }
    controls.addEventListener('start', batalkanPenerbangan)

    const resize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      if (w < 2 || h < 2) return
      const smallViewport = window.matchMedia('(max-width: 640px)').matches
      const pixelRatio = body3dPixelRatio(w, h, window.devicePixelRatio || 1, smallViewport)
      if (Math.abs(renderer.getPixelRatio() - pixelRatio) > 0.001) renderer.setPixelRatio(pixelRatio)
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      requestRender()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(container)

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let downPos: { x: number; y: number } | null = null

    const toPointer = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect()
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    }
    const onPointerDown = (e: PointerEvent) => { downPos = { x: e.clientX, y: e.clientY } }
    const onPointerUp = (e: PointerEvent) => {
      if (!downPos) return
      const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y)
      downPos = null
      if (moved > 6) return
      toPointer(e)
      pickAtPointer()
    }
    const pickAtPointer = () => {
      raycaster.setFromCamera(pointer, camera)
      const rawHits = raycaster.intersectObjects(mountedGroups(), true)
      const hits = slicePlaneRef.current === 'none'
        ? rawHits
        : rawHits.filter((h) => clipRef.current.distanceToPoint(h.point) >= 0)
      // Yang dipilih adalah benda terdekat yang BENAR-BENAR terlihat: lapisan yang dipudarkan diseksi dan
      // simpul yang disembunyikan dilewati, sehingga ketukan menembus ke struktur padat di baliknya.
      const pilih = firstPickableIndex(hits.map((hit) => kandidatPilih(hit.object)))
      if (pilih < 0) return
      const hitObject = hits[pilih].object
      let obj: THREE.Object3D | null = hitObject
      while (obj && !obj.userData.originalName) obj = obj.parent
      if (obj) {
        const rawName = obj.userData.originalName as string
        const sense = senseRef.current
        const sourceLayer = sense && isDescendantOf(hitObject, sense)
          ? ANATOMY_LAYERS.find((def) => def.key === obj?.userData.source)
          : ANATOMY_LAYERS.find((def) => {
            const group = groupsRef.current[def.key]
            return Boolean(group && isDescendantOf(hitObject, group))
          })
        publishAnatomySourceSelection(rawName, sourceLayer?.file)
        onPickRef.current(rawName, humanizeStructureName(rawName), sourceLayer?.key)
      }
    }
    spatialCommandRef.current = (command) => {
      if (document.hidden || !inViewport || contextLifecycle.isLost()) return
      if (command.kind === 'spread' || command.kind === 'unfold') {
        if (!Number.isFinite(command.amount)) return
        const amount = Math.max(0, Math.min(1, command.amount))
        if (command.kind === 'unfold') setSpatialUnfold(amount)
        else setParticleSpread(amount)
        return
      }
      if (command.kind === 'pick') {
        if (![command.x,command.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return
        pointer.set(command.x*2-1,1-command.y*2)
        pickAtPointer(); return
      }
      penerbangan = null
      const relative = camera.position.clone().sub(controls.target)
      const spherical = new THREE.Spherical().setFromVector3(relative)
      if (command.kind === 'orbit') {
        if (![command.x,command.y].every(n => Number.isFinite(n) && Math.abs(n) <= 0.06)) return
        spherical.theta -= command.x * 4
        spherical.phi = Math.max(0.08, Math.min(Math.PI-0.08,spherical.phi + command.y*4))
      } else if (command.kind === 'zoom') {
        if (!Number.isFinite(command.factor) || command.factor < 0.94 || command.factor > 1.06) return
        spherical.radius = Math.max(controls.minDistance,Math.min(controls.maxDistance,spherical.radius*command.factor))
      }
      camera.position.copy(new THREE.Vector3().setFromSpherical(spherical).add(controls.target))
      controls.update(); requestRender()
    }
    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointerup', onPointerUp)

    const onContextLost = (e: Event) => contextLifecycle.handleLost(e)
    const onContextRestored = () => contextLifecycle.handleRestored()
    renderer.domElement.addEventListener('webglcontextlost', onContextLost)
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored)

    // Heavy WebGL work juga tidak dijadwalkan ketika viewer keluar layar.
    const visibilityObserver = new IntersectionObserver(
      ([entry]) => {
        inViewport = entry?.isIntersecting ?? true
        if (inViewport && documentVisible) requestRender()
        else stopRendering()
      },
      { rootMargin: '128px 0px', threshold: 0.01 },
    )
    visibilityObserver.observe(container)

    const onVisibilityChange = () => {
      documentVisible = !document.hidden
      if (documentVisible && inViewport) requestRender()
      else stopRendering()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    const onCameraCommand = (e: Event) => {
      const custom = e as CustomEvent<{ action?: 'zoomIn' | 'zoomOut' | 'reset' | 'front' | 'back' | 'backdrop' | 'frame'; backdrop?: string; frame?: unknown }>
      const action = custom.detail?.action
      const ctrl = controlsRef.current
      const cam = cameraRef.current
      if (!ctrl || !cam) return

      if (action === 'zoomIn') {
        ctrl.dollyIn(1.2)
        ctrl.update()
        requestRender()
      } else if (action === 'zoomOut') {
        ctrl.dollyOut(1.2)
        ctrl.update()
        requestRender()
      } else if (action === 'reset' && homeFramingRef.current) {
        const home = homeFramingRef.current
        terbangKe(
          { position: tripel(home.position), target: tripel(home.target), up: [0, 1, 0] },
          { minDistance: home.minDistance, maxDistance: home.maxDistance },
        )
      } else if (action === 'frame') {
        // Bingkai satu kotak (koordinat atlas) dari arah anatomis bernama, untuk bentuk layar yang sekarang.
        // Kotak atau arah yang tidak sah membuat viewPose mengembalikan null: kamera dibiarkan di tempatnya.
        const bingkai = custom.detail?.frame
        const pose = bingkaiSah(bingkai) ? viewPose(bingkai.view, bingkai.center, bingkai.size, cam.fov, cam.aspect) : null
        if (pose) {
          const jarak = jarakTripel(pose.position, pose.target)
          const home = homeFramingRef.current
          terbangKe(pose, {
            minDistance: Math.min(home?.minDistance ?? jarak * 0.15, jarak * 0.15),
            maxDistance: Math.max(home?.maxDistance ?? jarak * 4, jarak * 4),
          })
        }
      } else if (action === 'front' && homeFramingRef.current) {
        const target = ctrl.target
        const dist = cam.position.distanceTo(target)
        terbangKe(
          { position: [target.x, target.y + 0.05, target.z + dist], target: tripel(target), up: [0, 1, 0] },
          { minDistance: ctrl.minDistance, maxDistance: ctrl.maxDistance },
        )
      } else if (action === 'back' && homeFramingRef.current) {
        const target = ctrl.target
        const dist = cam.position.distanceTo(target)
        terbangKe(
          { position: [target.x, target.y + 0.05, target.z - dist], target: tripel(target), up: [0, 1, 0] },
          { minDistance: ctrl.minDistance, maxDistance: ctrl.maxDistance },
        )
      } else if (action === 'backdrop') {
        const scene = sceneRef.current
        const backdropMode = (custom.detail as { backdrop?: string } | undefined)?.backdrop
        if (scene) {
          latarRef.current?.dispose()
          latarRef.current = backdropMode === 'clinical-slate'
            ? latarGradasi(0x242d38, 0x12171e)
            : latarGradasi(0x141922, 0x05070b)
          scene.background = latarRef.current
          requestRender()
        }
      }
    }
    window.addEventListener('panacea:body3d-camera', onCameraCommand)
    requestRender()

    return () => {
      spatialCommandRef.current = () => undefined
      requestRenderRef.current = () => undefined
      flyToRef.current = () => undefined
      penerbangan = null
      if (motionTimer) { clearTimeout(motionTimer); motionTimer = null }
      motionResetRef.current = () => undefined
      renderScheduler.dispose()
      contextLifecycle.dispose()
      controls.removeEventListener('change', handleControlsChange)
      controls.removeEventListener('start', batalkanPenerbangan)
      visibilityObserver.disconnect()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('panacea:body3d-camera', onCameraCommand)
      ro.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost)
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored)
      controls.dispose()

      for (const [mesh, entry] of highlightedMeshesRef.current) {
        const active = mesh.material as THREE.Material
        if (active !== entry.baseMaterial) active.dispose()
      }
      highlightedMeshesRef.current.clear()
      runtimeRootLifecycle.dispose()
      for (const group of mountedGroups()) disposeLayerMaterials(group)
      for (const def of ANATOMY_LAYERS) clearAnatomySourceNodes(def.file)
      groupsRef.current = {}
      senseRef.current = null

      lingkungan.dispose()
      latarRef.current?.dispose()
      latarRef.current = null
      scene.environment = null
      scene.background = null
      renderer.renderLists.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      if (renderer.domElement.parentElement === container) container.removeChild(renderer.domElement)
      rendererRef.current = null
      controlsRef.current = null
      cameraRef.current = null
      sceneRef.current = null
      bodyBoxRef.current = null
      homeFramingRef.current = null
      lightsRef.current = null
      hasFitRef.current = false
    }
  }, [])

  // Muat/lepas layer dengan generation token. Promise lama tidak boleh memasang
  // mesh jika pengguna sudah mematikan layer atau request baru sudah dimulai.
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return

    for (const def of ANATOMY_LAYERS) {
      const want = layers.has(def.key)
      const have = groupsRef.current[def.key]
      if (want && !have) {
        const generation = loadGenerationRef.current.begin(def.key)
        setFailedLayers((s) => { const n = new Set(s); n.delete(def.key); return n })
        setProgress((p) => ({ ...p, [def.key]: 0 }))
        setLoadingLayers((s) => new Set(s).add(def.key))
        loadLayer(def.file, (pct) => {
          if (!loadGenerationRef.current.isCurrent(def.key, generation)) return
          setProgress((p) => ({ ...p, [def.key]: pct }))
        })
          .then((group) => {
            if (
              sceneRef.current !== scene
              || !layersRef.current.has(def.key)
              || !loadGenerationRef.current.isCurrent(def.key, generation)
            ) return

            const clone = group.clone(true)
            cloneLayerMaterials(clone)
            tagMotionMeshes(def.key as AtlasLayerId, clone)
            const sourceNodeNames: string[] = []
            clone.traverse((obj) => {
              const name = obj.userData.originalName as string | undefined
              if (!name) return
              if (name.startsWith('HOW TO')) {
                obj.visible = false
                return
              }
              // Skin is shown as a surface-anatomy plate: the regions only. Hair, lashes and brows are cosmetic
              // dressing that made the reference body read as a game avatar, so they stay out of the scene.
              if (def.key === 'surface' && SKIN_DRESSING.test(name)) {
                obj.visible = false
                return
              }
              sourceNodeNames.push(name)
            })
            // The skin meshes sit under the named region nodes without names of their own, so the plate is a pass of its own.
            if (def.key === 'surface') clone.traverse((obj) => { if (obj instanceof THREE.Mesh) plateSkin(obj) })
            publishAnatomySourceNodes(def.file, sourceNodeNames)
            groupsRef.current[def.key] = clone
            runtimeRootLifecycle.publish(def.file, clone)
            scene.add(clone)
            // AO dihitung dari geometri sumber (sidecar); gagal/tak cocok = tampil tanpa AO.
            void applyBakedAoToLayer(def.key, clone).then((dipasang: boolean) => {
              if (dipasang && groupsRef.current[def.key] === clone) requestRenderRef.current()
            })
            setFailedLayers((s) => { const n = new Set(s); n.delete(def.key); return n })
            setProgress((p) => ({ ...p, [def.key]: 1 }))

            // Bingkai kamera sekali saja berdasarkan layer pertama. Semua
            // layer Z-Anatomy berbagi koordinat tubuh yang sama.
            const camera = cameraRef.current
            const controls = controlsRef.current
            if (!hasFitRef.current && camera && controls) {
              const box = new THREE.Box3().setFromObject(clone)
              if (!box.isEmpty()) {
                const center = box.getCenter(new THREE.Vector3())
                const size = box.getSize(new THREE.Vector3())
                const height = Math.max(size.y, 0.1)
                let dist = height * 1.38
                // Pemanggil yang menyatakan bingkai awalnya sendiri (koordinat atlas) mendapat seluruh kotak itu
                // muat di layar apa pun; tanpa itu, pose presentasi tiga-perempat yang lama tetap dipakai.
                const rumah = homeFrameRef.current
                const poseRumah = bingkaiSah(rumah) ? viewPose(rumah.view, rumah.center, rumah.size, camera.fov, camera.aspect) : null
                if (poseRumah) {
                  camera.position.set(poseRumah.position[0], poseRumah.position[1], poseRumah.position[2])
                  center.set(poseRumah.target[0], poseRumah.target[1], poseRumah.target[2])
                  dist = jarakTripel(poseRumah.position, poseRumah.target)
                } else {
                  camera.position.set(
                    center.x + dist * 0.22,
                    center.y + height * 0.04,
                    center.z + dist * 0.94,
                  )
                }
                camera.near = Math.max(dist / 100, 0.01)
                camera.far = dist * 20
                camera.updateProjectionMatrix()
                controls.target.copy(center)
                controls.minDistance = dist * 0.15
                controls.maxDistance = dist * 4
                controls.update()
                hasFitRef.current = true
                bodyBoxRef.current = box.clone()
                homeFramingRef.current = {
                  position: camera.position.clone(),
                  target: center.clone(),
                  minDistance: controls.minDistance,
                  maxDistance: controls.maxDistance,
                }
              }
            }
            requestRenderRef.current()
          })
          .catch(() => {
            if (
              loadGenerationRef.current.isCurrent(def.key, generation)
              && layersRef.current.has(def.key)
            ) {
              setFailedLayers((s) => new Set(s).add(def.key))
            }
            modelCache.delete(def.file)
          })
          .finally(() => {
            if (!loadGenerationRef.current.isCurrent(def.key, generation)) return
            setLoadingLayers((s) => { const n = new Set(s); n.delete(def.key); return n })
          })
      } else if (!want) {
        loadGenerationRef.current.invalidate(def.key)
        setLoadingLayers((s) => { const n = new Set(s); n.delete(def.key); return n })
        setFailedLayers((s) => { const n = new Set(s); n.delete(def.key); return n })
        clearAnatomySourceNodes(def.file)
        runtimeRootLifecycle.clear(def.file)
        if (!have) continue

        for (const [mesh, entry] of highlightedMeshesRef.current) {
          if (!isDescendantOf(mesh, have)) continue
          const active = mesh.material as THREE.Material
          if (active !== entry.baseMaterial) active.dispose()
          highlightedMeshesRef.current.delete(mesh)
        }

        scene.remove(have)
        delete groupsRef.current[def.key]
        disposeLayerMaterials(have)
        requestRenderRef.current()
      }
    }
  }, [layers, retryNonce])

  // Organ indera kepala: satu berkas kecil, dipasang di atas lapisan apa pun selama `senses`.
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    const have = senseRef.current
    if (!senses) {
      if (have) {
        scene.remove(have)
        disposeLayerMaterials(have)
        senseRef.current = null
        setSenseReady((n) => n + 1)
        requestRenderRef.current()
      }
      return
    }
    if (have) return
    let live = true
    const { key, file } = SENSE_ORGANS
    setFailedLayers((s) => { const n = new Set(s); n.delete(key); return n })
    setLoadingLayers((s) => new Set(s).add(key))
    loadLayer(file, (pct) => { if (live) setProgress((p) => ({ ...p, [key]: pct })) })
      .then((group) => {
        if (!live || sceneRef.current !== scene) return
        const clone = group.clone(true)
        cloneLayerMaterials(clone)
        senseRef.current = clone
        scene.add(clone)
        setSenseReady((n) => n + 1)
        requestRenderRef.current()
      })
      .catch(() => {
        modelCache.delete(file)
        if (live) setFailedLayers((s) => new Set(s).add(key))
      })
      .finally(() => {
        if (live) setLoadingLayers((s) => { const n = new Set(s); n.delete(key); return n })
      })
    return () => { live = false }
  }, [senses, retryNonce])

  // Selama organ indera terpasang, salinannya di berkas sistem (dan cangkang wilayah yang menutupi bola mata)
  // tidak digambar: satu struktur, satu permukaan.
  useEffect(() => {
    let replaced = new Set<string>()
    senseRef.current?.traverse((obj) => {
      if (Array.isArray(obj.userData.replaces)) replaced = new Set(obj.userData.replaces as string[])
    })
    for (const def of ANATOMY_LAYERS) {
      groupsRef.current[def.key]?.traverse((obj) => {
        const name = obj.userData.originalName as string | undefined
        if (!name) return
        const drawn = !replaced.has(name)
        if (obj instanceof THREE.Mesh) setDrawn(obj, drawn)
        // A node with several primitives keeps its meshes as unnamed children.
        for (const child of obj.children) if (child instanceof THREE.Mesh && !child.userData.originalName) setDrawn(child, drawn)
      })
    }
    requestRenderRef.current()
  }, [senseReady, layers, loadingLayers])

  // Terapkan modalitas radiologi. Plane yang sama diperbarui in-place supaya
  // cache material selalu membaca posisi slice slider terbaru.
  useEffect(() => {
    const box = bodyBoxRef.current
    let clip: THREE.Plane | null = null
    if (slicePlane !== 'none' && renderMode !== 'xray' && box) {
      const normal =
        slicePlane === 'axial' ? new THREE.Vector3(0, -1, 0)
        : slicePlane === 'coronal' ? new THREE.Vector3(0, 0, -1)
        : new THREE.Vector3(-1, 0, 0)
      clip = clipRef.current
      clip.set(normal, body3dSliceCoordinate(box, slicePlane, slicePos))
    }

    const applySlice = (mat: THREE.Material, preserveSide = false) => {
      mat.clippingPlanes = clip ? [clip] : []
      mat.clipShadows = Boolean(clip)
      if (!preserveSide && 'side' in mat) {
        const baseSide = typeof mat.userData.body3dBaseSide === 'number' ? (mat.userData.body3dBaseSide as THREE.Side) : THREE.FrontSide
        mat.side = clip ? THREE.DoubleSide : baseSide
      }
      mat.needsUpdate = true
    }

    if (renderMode !== 'anatomy') {
      // Mode radiologi mengganti material seluruh mesh; clone highlight dilepas dulu.
      for (const [mesh, entry] of highlightedMeshesRef.current) {
        const active = mesh.material as THREE.Material
        if (active !== entry.baseMaterial) active.dispose()
      }
      highlightedMeshesRef.current.clear()
    }

    for (const def of ANATOMY_LAYERS) {
      const group = groupsRef.current[def.key]
      if (!group) continue
      group.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return
        if (renderMode === 'anatomy') {
          const base = child.userData.baseMaterial as THREE.Material | THREE.Material[]
          const baseList = Array.isArray(base) ? base : [base]
          baseList.forEach((m) => applySlice(m))
          if (!highlightedMeshesRef.current.has(child)) {
            child.material = base
          } else {
            const active = Array.isArray(child.material) ? child.material : [child.material]
            active.forEach((m) => applySlice(m))
          }
        } else {
          const rMat = radiologyMaterial(def.key, renderMode, ctWindow, clip)
          child.material = rMat
        }
      })
    }
    if (senseRef.current) {
      senseRef.current.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return
        const mats = Array.isArray(child.material) ? child.material : [child.material]
        mats.forEach((m) => applySlice(m, true))
      })
    }

    rendererRef.current?.setClearColor(MODE_BACKGROUND[renderMode], 1)
    const lights = lightsRef.current
    if (lights) {
      const flat = renderMode === 'xray'
      lights.ambient.intensity = flat ? 1.1 : STUDIO.ambient
      lights.key.intensity = flat ? 0.15 : STUDIO.key
      lights.fill.intensity = flat ? 0.1 : STUDIO.fill
      lights.tepi.intensity = flat ? 0 : STUDIO.rim
    }
    const sc = sceneRef.current
    if (sc) {
      const anatomi = renderMode === 'anatomy'
      sc.environmentIntensity = anatomi ? STUDIO.env : 0
      sc.background = anatomi ? latarRef.current : null
    }
    requestRenderRef.current()
  }, [renderMode, ctWindow, slicePlane, slicePos, loadingLayers, senseReady])

  const activeRepresentation = spatialInteraction && renderMode === 'anatomy' ? representation : 'surface'
  useEffect(() => {
    if (!spatialInteraction) return
    const materials = new Set<THREE.Material>()
    for (const group of mountedGroups()) {
      for (const owned of group.userData.body3dOwnedMaterials ?? []) materials.add(owned)
    }
    // Selected mesh clones retain their selection highlight and camera pose.
    for (const [mesh, entry] of highlightedMeshesRef.current) {
      if (materials.has(entry.baseMaterial)) materials.add(mesh.material as THREE.Material)
    }
    for (const material of materials) applyAtlasRepresentation(material, activeRepresentation)
    requestRenderRef.current()
  }, [activeRepresentation, spatialInteraction, renderMode, loadingLayers, senseReady])

  // Membuka tubuh dan kedalaman diseksi. Opacity X-ray tidak boleh ditimpa:
  // dissection mengalikan opacity dasar modalitas dan menjaga depthWrite=false.
  useEffect(() => {
    const kotak = bodyBoxRef.current
    if (!kotak) return
    const pusat = kotak.getCenter(new THREE.Vector3())
    const sementara = new THREE.Vector3()

    const exact = new Set(highlighted)
    const isolating = isolated && (exact.size > 0 || (focusKeywords ?? []).length > 0)
    const isHighlightedName = (name?: string) => Boolean(name && (exact.has(name) || (focusKeywords ?? []).some((k) => name.toLowerCase().includes(k.toLowerCase()))))

    for (const def of ANATOMY_LAYERS) {
      const group = groupsRef.current[def.key]
      if (!group) continue
      const kunci = def.key as KunciLapisan
      const buram = keburaman(kunci, dissect)
      const dalam = KEDALAMAN[kunci]

      group.traverse((obj) => {
        const nama = obj.userData.originalName as string | undefined
        if (nama && !obj.userData.posisiAsli) {
          obj.userData.posisiAsli = obj.position.clone()
          obj.getWorldPosition(sementara)
          obj.userData.pusatDunia = sementara.clone()
        }
        if (nama && obj.userData.posisiAsli) {
          const asal = obj.userData.posisiAsli as THREE.Vector3
          const pd = obj.userData.pusatDunia as THREE.Vector3
          const g = geserBuka(
            { x: pd.x, y: pd.y, z: pd.z },
            { x: pusat.x, y: pusat.y, z: pusat.z },
            displayedUnfold,
            dalam,
          )
          obj.position.set(asal.x + g.x, asal.y + g.y, asal.z + g.z)
        }

        if (obj instanceof THREE.Mesh) {
          const entry = highlightedMeshesRef.current.get(obj)
          const active = Array.isArray(obj.material) ? obj.material : [obj.material]
          const daftar = entry && entry.baseMaterial !== obj.material
            ? [...active, entry.baseMaterial]
            : active
          let targetNama = nama
          for (let anc: THREE.Object3D | null = obj; anc && !targetNama; anc = anc.parent) {
            if (typeof anc.userData.originalName === 'string') targetNama = anc.userData.originalName
          }
          const selectedMesh = isolating && (highlightedMeshesRef.current.has(obj) || isHighlightedName(targetNama))
          for (const b of daftar) {
            if (!b) continue
            const baseOpacity =
              typeof b.userData.body3dBaseOpacity === 'number'
                ? b.userData.body3dBaseOpacity as number
                : b.opacity
            const state = isolating
              ? (selectedMesh
                  ? { opacity: 1, transparent: false, depthWrite: true }
                  : { opacity: 0.08, transparent: true, depthWrite: false })
              : body3dDissectionMaterialState(renderMode, baseOpacity, buram)
            b.transparent = state.transparent
            b.opacity = state.opacity
            b.depthWrite = state.depthWrite
            b.needsUpdate = true
          }
        }
      })
    }
    requestRenderRef.current()
  }, [displayedUnfold, dissect, layers, loadingLayers, renderMode, activeRepresentation, senseReady, isolated, highlighted, focusKeywords])

  // Rencana gerak berganti (skenario, jeda): satu bingkai cukup untuk memulai atau memadamkan cahaya; selama
  // rencana aktif, renderFrame meminta bingkai berikutnya sendiri.
  // Rencana baru (termasuk Play setelah jeda otomatis) mencoba lagi dari laju tercepat.
  useEffect(() => { motionResetRef.current(); requestRenderRef.current() }, [bodyMotion])

  // Sorot struktur pilihan dengan material clone lokal. Saat sorotan dilepas,
  // material dasar dipasang kembali dan clone langsung didispose.
  useEffect(() => {
    const exact = new Set(highlighted)
    const keywords = (focusKeywords ?? []).map((k) => k.toLowerCase())
    const matches = (name: string) => exact.has(name) || keywords.some((k) => name.toLowerCase().includes(k))
    const current = highlightedMeshesRef.current

    for (const [mesh, entry] of current) {
      if (!matches(entry.matchedName)) {
        const active = mesh.material as THREE.Material
        mesh.material = entry.baseMaterial
        if (active !== entry.baseMaterial) active.dispose()
        current.delete(mesh)
      }
    }

    const groups = mountedGroups()
    const focusBox = focusKeywords && focusKeywords.length > 0 ? new THREE.Box3() : null
    for (const group of groups) {
      group.traverse((obj) => {
        const originalName = obj.userData.originalName as string | undefined
        if (!originalName || !matches(originalName)) return
        if (focusBox) focusBox.expandByObject(obj)
        obj.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return
          if (current.has(child)) return
          const shared = child.material as THREE.MeshStandardMaterial
          if (!shared || !('emissive' in shared)) return
          const mat = shared.clone()
          child.material = mat
          current.set(child, { baseMaterial: shared, matchedName: originalName })
          mat.emissive = HIGHLIGHT.clone()
          mat.emissiveIntensity = 0.55
        })
      })
    }

    const camera = cameraRef.current
    const controls = controlsRef.current
    if (camera && controls) {
      if (focusBox && !focusBox.isEmpty()) {
        const pose = bodyStructureCameraFocus(
          {
            min: { x: focusBox.min.x, y: focusBox.min.y, z: focusBox.min.z },
            max: { x: focusBox.max.x, y: focusBox.max.y, z: focusBox.max.z },
          },
          { x: camera.position.x, y: camera.position.y, z: camera.position.z },
          4.5,
        )
        if (pose) {
          const position: Vec3 = [pose.position.x, pose.position.y, pose.position.z]
          const target: Vec3 = [pose.target.x, pose.target.y, pose.target.z]
          const distance = jarakTripel(position, target)
          flyToRef.current(
            { position, target, up: [0, 1, 0] },
            { minDistance: Math.max(pose.span * 0.08, 0.005), maxDistance: Math.max(pose.span * 12, distance * 8) },
          )
        }
      } else if (!focusKeywords && homeFramingRef.current) {
        const home = homeFramingRef.current
        flyToRef.current(
          { position: tripel(home.position), target: tripel(home.target), up: [0, 1, 0] },
          { minDistance: home.minDistance, maxDistance: home.maxDistance },
        )
      }
    }
    requestRenderRef.current()
  }, [highlighted, focusKeywords, loadingLayers, renderMode, senseReady])

  // Derived particles share the scene, camera, source geometry, and render scheduler.
  useEffect(() => {
    const scene = sceneRef.current
    if (!particlesEnabled || !scene) return
    const points = makeAtlasParticles(mountedGroups(), obj => firstPickableIndex([kandidatPilih(obj)]) === 0)
    if (!points) return
    particlesRef.current = points
    scene.add(points)
    requestRenderRef.current()
    return () => {
      scene.remove(points); points.geometry.dispose(); points.material.dispose()
      if (particlesRef.current === points) particlesRef.current = null
      requestRenderRef.current()
    }
  }, [particlesEnabled, layers, loadingLayers, senseReady, displayedUnfold, dissect, highlighted, focusKeywords])
  useEffect(() => {
    if (!particlesRef.current || particleSpread === null) return
    particlesRef.current.scale.setScalar(1 + particleSpread * 0.7)
    requestRenderRef.current()
  }, [particleSpread, particlesEnabled, layers, loadingLayers, senseReady, displayedUnfold, dissect, highlighted, focusKeywords])

  const isLoading = loadingLayers.size > 0
  // Initial anatomy load may cover the empty viewer, but once at least one
  // real layer is already rendered, later layer downloads stay compact so the
  // existing anatomy remains visible and usable on slow/mobile connections.
  const hasLoadedLayer = ANATOMY_LAYERS.some((def) => Boolean(groupsRef.current[def.key]))

  return (
    <div className={stageClassName ?? 'relative -mx-5 -mt-5 mb-3 h-[68vh] max-h-[820px] min-h-[480px] overflow-hidden rounded-t-2xl bg-gradient-to-b from-neutral-900 to-neutral-950'}>
      <div ref={containerRef} className="h-full w-full touch-none" />
      {spatialInteraction && !fatal && renderMode === 'anatomy' && <Suspense fallback={null}><SpatialHandControls onCommand={command => spatialCommandRef.current(command)} particles={particleSpread} onParticles={setParticleSpread} representation={representation} onRepresentation={setRepresentation} unfold={displayedUnfold} onUnfold={setSpatialUnfold} /></Suspense>}
      {fatal && (
        <div className="absolute inset-0 flex items-center justify-center p-5">
          <p className="text-center text-xs leading-relaxed text-neutral-300">{fatal}</p>
        </div>
      )}
      {!fatal && isLoading && (
        <div
          role="status"
          aria-live="polite"
          className={
            hasLoadedLayer
              ? 'pointer-events-none absolute left-2 right-2 top-2 z-10 flex justify-center'
              : 'pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40'
          }
        >
          <div
            className={
              hasLoadedLayer
                ? 'w-56 rounded-xl border border-white/10 bg-black/80 px-3 py-2.5 text-center shadow-lg backdrop-blur-sm'
                : 'w-56 rounded-xl bg-black/70 px-3 py-2.5 text-center'
            }
          >
            <span className="text-xs font-semibold text-white">
              {hasLoadedLayer ? 'Adding anatomy layer…' : 'Loading anatomy…'}
            </span>
            {[...loadingLayers].map((k) => {
              const pct = Math.round((progress[k] ?? 0) * 100)
              return (
                <div key={k} className="mt-1.5">
                  <div className="flex justify-between text-[10px] text-neutral-300">
                    <span>{layerLabel(k)}</span><span>{pct}%</span>
                  </div>
                  <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
      {failedLayers.size > 0 && (
        <div
          className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 rounded-lg bg-red-950/90 px-2.5 py-2 text-[11px] text-red-200"
          role="status"
          aria-live="polite"
        >
          <span className="min-w-0 leading-relaxed">
            Couldn’t load: {[...failedLayers].map(layerLabel).join(', ')}.
          </span>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            disabled={isLoading}
            className="min-h-[34px] shrink-0 rounded-full border border-red-300/40 bg-red-100/10 px-3 font-bold text-red-100 transition hover:bg-red-100/20 disabled:cursor-wait disabled:opacity-50"
          >
            {isLoading ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      )}
      {!fatal && !isLoading && failedLayers.size === 0 && layers.size === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-5">
          <p className="text-center text-xs text-neutral-400">
            Every layer is switched off. Turn on Skeleton or Muscles below to see the body.
          </p>
        </div>
      )}
    </div>
  )
}

export default Body3D
