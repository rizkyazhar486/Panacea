import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { mulaiLoopTerjaga } from '../../lib/loopRenderTerjaga'
import { buatRendererAman } from '../../lib/rendererAman'

export type CellularSpecimenCategory = 'all' | 'blood-immune' | 'antibody-cytokine' | 'tissue-membrane'

export type CellularSpecimenId =
  | 'erythrocyte'
  | 'neutrophil'
  | 'lymphocyte'
  | 'macrophage'
  | 'platelet'
  | 'antibody_igg'
  | 'cytokine_cascade'
  | 'neuron'
  | 'myocyte'
  | 'lipid_bilayer'

export interface CellularSpecimenSpec {
  readonly id: CellularSpecimenId
  readonly category: Exclude<CellularSpecimenCategory, 'all'>
  readonly title: string
  readonly scaleLabel: string
  readonly summary: string
}

export const CELLULAR_IMMUNOLOGY_SPECIMENS: readonly CellularSpecimenSpec[] = [
  { id: 'erythrocyte', category: 'blood-immune', title: 'Red Blood Cell (Sel Darah Merah / Eritrosit)', scaleLabel: '~7.5 µm · Evans-Fung Biconcave + HbO₂', summary: 'Anucleate biconcave disc maximizing O₂/CO₂ diffusion across hemoglobin tetramers.' },
  { id: 'neutrophil', category: 'blood-immune', title: 'Neutrophil (Sel Darah Putih · Neutrofil)', scaleLabel: '~12–15 µm · Polymorphonuclear + Granules', summary: 'First-responder innate leukocyte with 4 connected nuclear lobes and bactericidal granules.' },
  { id: 'lymphocyte', category: 'blood-immune', title: 'Lymphocyte T/B (Sel Darah Putih · Limfosit)', scaleLabel: '~8–10 µm · Heterochromatin Nucleus + TCR/BCR', summary: 'Adaptive immunity orchestrator with dense central nucleus and clonal antigen receptors.' },
  { id: 'macrophage', category: 'blood-immune', title: 'Macrophage (Makrofag · Fagositosis)', scaleLabel: '~21 µm · Pseudopods + MHC-II + Phagolysosome', summary: 'Engulfs pathogens via pseudopodia and presents antigen fragments on MHC Class II.' },
  { id: 'platelet', category: 'blood-immune', title: 'Platelet (Trombosit · Koagulasi)', scaleLabel: '~2–4 µm · Filopodia + Fibrin Mesh', summary: 'Activated thrombocyte extending filopodia and anchoring polymerizing fibrin strands.' },
  { id: 'antibody_igg', category: 'antibody-cytokine', title: 'Antibody IgG (Antibodi Y-Shape · Fab/Fc)', scaleLabel: '~14 nm · 2 Heavy + 2 Light Chains + Antigens', summary: 'Immunoglobulin G neutralizing foreign epitopes across dual Fab antigen-binding pockets.' },
  { id: 'cytokine_cascade', category: 'antibody-cytokine', title: 'Cytokines & JAK-STAT (Sitokin IL-6, TNF-α, IFN-γ, IL-10)', scaleLabel: '~4–8 nm · Pro vs Anti-Inflammatory Signalling', summary: 'Paracrine cytokine ligands binding membrane JAK-STAT dimers to coordinate systemic inflammation.' },
  { id: 'neuron', category: 'tissue-membrane', title: 'Neuron (Sel Saraf · Mielin & Sinaps)', scaleLabel: '10–100 µm soma · Nodes of Ranvier', summary: 'Excitable neural cell propagating saltatory action potentials along myelinated axon.' },
  { id: 'myocyte', category: 'tissue-membrane', title: 'Muscle Cell (Sel Otot · Sarkomer Aktin-Miosin)', scaleLabel: '2.2 µm sarcomere · Actin + Myosin + Z-Disc', summary: 'Sliding-filament myocyte contracting thin actin toward thick myosin heads.' },
  { id: 'lipid_bilayer', category: 'tissue-membrane', title: 'Phospholipid Bilayer & Ion Channel', scaleLabel: '~5 nm · Hydrophilic Heads + Hydrophobic Tails', summary: 'Amphipathic membrane leaflet with cholesterol stabilizers and transmembrane ion pore.' },
]

function addCapsule(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
  geos: THREE.BufferGeometry[],
) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = Math.max(0.05, dir.length())
  const geo = new THREE.CapsuleGeometry(radius, len, 6, 12)
  geos.push(geo)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.copy(a).addScaledVector(dir, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
  group.add(mesh)
  return mesh
}

function makeMaterial(color: number, opts: { opacity?: number; emissive?: number; roughness?: number; metalness?: number } = {}) {
  const transparent = opts.opacity !== undefined && opts.opacity < 1
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.35,
    metalness: opts.metalness ?? 0.08,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissive ? 0.5 : 0,
    transparent,
    opacity: opts.opacity ?? 1,
    side: transparent ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: !transparent,
  })
}

function buildSpecimenScene(
  specimenId: CellularSpecimenId,
  spo2Pct: number,
  inflammation01: number,
  contracted: boolean,
) {
  const root = new THREE.Group()
  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const animatedRefs: { pulse?: THREE.Mesh; ligands?: THREE.Mesh[]; myosin?: THREE.Group; hb?: THREE.Mesh[] } = {}

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g }
  const trackMat = <T extends THREE.Material>(m: T): T => { mats.push(m); return m }

  if (specimenId === 'erythrocyte') {
    const ox = Math.max(0, Math.min(1, (spo2Pct - 65) / 35))
    const col = new THREE.Color().setRGB(0.45 + 0.48 * ox, 0.04 + 0.06 * ox, 0.07 + 0.05 * (1 - ox))
    const pts: THREE.Vector2[] = []
    for (let i = 0; i <= 32; i += 1) {
      const r = (i / 32) * 1.45
      const rn = r / 1.45
      const y = 0.5 * Math.sqrt(Math.max(0, 1 - rn * rn)) * (0.22 + 2.0 * rn * rn - 1.12 * Math.pow(rn, 4))
      pts.push(new THREE.Vector2(r, Math.max(0.01, y)))
    }
    for (let i = 31; i >= 0; i -= 1) {
      const r = (i / 32) * 1.45
      const rn = r / 1.45
      const y = 0.5 * Math.sqrt(Math.max(0, 1 - rn * rn)) * (0.22 + 2.0 * rn * rn - 1.12 * Math.pow(rn, 4))
      pts.push(new THREE.Vector2(r, -Math.max(0.01, y)))
    }
    const rbcGeo = trackGeo(new THREE.LatheGeometry(pts, 48))
    const rbcMat = trackMat(makeMaterial(col.getHex(), { emissive: 0x3b0712, roughness: 0.25 }))
    root.add(new THREE.Mesh(rbcGeo, rbcMat))
    const hbGeo = trackGeo(new THREE.SphereGeometry(0.11, 14, 14))
    const hbMat = trackMat(makeMaterial(ox > 0.5 ? 0x38bdf8 : 0xa855f7, { emissive: ox > 0.5 ? 0x0284c7 : 0x581c87 }))
    const hbList: THREE.Mesh[] = []
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2
      const m = new THREE.Mesh(hbGeo, hbMat)
      m.position.set(Math.cos(a) * 1.65, Math.sin(a * 2) * 0.35, Math.sin(a) * 1.65)
      root.add(m)
      hbList.push(m)
    }
    animatedRefs.hb = hbList
  } else if (specimenId === 'neutrophil' || specimenId === 'lymphocyte') {
    const shellGeo = trackGeo(new THREE.SphereGeometry(1.45, 32, 24))
    const nucMat = trackMat(makeMaterial(0x7c3aed, { emissive: 0x3b0764, roughness: 0.35 }))
    const lobeGeo = trackGeo(new THREE.SphereGeometry(specimenId === 'lymphocyte' ? 0.96 : 0.42, 24, 24))
    if (specimenId === 'lymphocyte') {
      root.add(new THREE.Mesh(lobeGeo, nucMat))
      const recMat = trackMat(makeMaterial(0x34d399, { emissive: 0x065f46 }))
      for (let i = 0; i < 10; i += 1) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / 10)
        const theta = Math.PI * (1 + Math.sqrt(5)) * i
        const dir = new THREE.Vector3(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta))
        addCapsule(root, dir.clone().multiplyScalar(1.38), dir.clone().multiplyScalar(1.75), 0.06, recMat, geos)
      }
    } else {
      const offsets: [number, number, number][] = [[-0.55, 0.35, 0.1], [-0.1, -0.35, 0.4], [0.45, 0.25, 0.15], [0.2, -0.25, -0.45]]
      offsets.forEach((p, idx) => {
        const lobe = new THREE.Mesh(lobeGeo, nucMat)
        lobe.position.set(p[0], p[1], p[2])
        root.add(lobe)
        if (idx > 0) {
          addCapsule(root, new THREE.Vector3(...offsets[idx - 1]!), new THREE.Vector3(...p), 0.11, nucMat, geos)
        }
      })
      const granGeo = trackGeo(new THREE.SphereGeometry(0.08, 10, 10))
      const granMat = trackMat(makeMaterial(0xfbbf24, { emissive: 0x92400e }))
      for (let i = 0; i < 16; i += 1) {
        const a = i * 1.15
        const g = new THREE.Mesh(granGeo, granMat)
        g.position.set(Math.cos(a) * 0.95, Math.sin(a * 1.7) * 0.85, Math.sin(a) * 0.9)
        root.add(g)
      }
    }
    root.add(new THREE.Mesh(shellGeo, trackMat(makeMaterial(0xbae6fd, { opacity: 0.22, roughness: 0.15 }))))
  } else if (specimenId === 'macrophage') {
    const bodyGeo = trackGeo(new THREE.DodecahedronGeometry(1.15, 2))
    root.add(new THREE.Mesh(bodyGeo, trackMat(makeMaterial(0x38bdf8, { opacity: 0.35, roughness: 0.3 }))))
    const armMat = trackMat(makeMaterial(0x22d3ee, { opacity: 0.55 }))
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2
      addCapsule(root, new THREE.Vector3(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9), new THREE.Vector3(Math.cos(a) * 1.7, Math.sin(i) * 0.3, Math.sin(a) * 1.7), 0.22, armMat, geos)
    }
    const bacGeo = trackGeo(new THREE.CapsuleGeometry(0.18, 0.55, 8, 12))
    const bac = new THREE.Mesh(bacGeo, trackMat(makeMaterial(0xf43f5e, { emissive: 0x881337 })))
    bac.position.set(1.35, 0.25, 0.35)
    bac.rotation.z = 0.8
    root.add(bac)
    const nucGeo = trackGeo(new THREE.SphereGeometry(0.48, 20, 20))
    const nuc = new THREE.Mesh(nucGeo, trackMat(makeMaterial(0x7c3aed)))
    nuc.scale.set(1.25, 0.85, 0.9)
    root.add(nuc)
  } else if (specimenId === 'platelet') {
    const discGeo = trackGeo(new THREE.SphereGeometry(0.75, 20, 16))
    const disc = new THREE.Mesh(discGeo, trackMat(makeMaterial(0xf59e0b, { emissive: 0x78350f })))
    disc.scale.set(1.1, 0.38, 1.1)
    root.add(disc)
    const filMat = trackMat(makeMaterial(0xfbbf24, { emissive: 0x92400e }))
    const fibMat = trackMat(makeMaterial(0xffe4e6, { emissive: 0x4c0519 }))
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2
      addCapsule(root, new THREE.Vector3(Math.cos(a) * 0.65, 0, Math.sin(a) * 0.65), new THREE.Vector3(Math.cos(a) * 1.6, Math.sin(i * 2) * 0.4, Math.sin(a) * 1.6), 0.07, filMat, geos)
    }
    addCapsule(root, new THREE.Vector3(-1.8, -0.4, -0.7), new THREE.Vector3(1.8, 0.5, 0.7), 0.045, fibMat, geos)
    addCapsule(root, new THREE.Vector3(-1.6, 0.5, 0.8), new THREE.Vector3(1.6, -0.4, -0.8), 0.045, fibMat, geos)
  } else if (specimenId === 'antibody_igg') {
    const heavyMat = trackMat(makeMaterial(0x10b981, { emissive: 0x065f46, roughness: 0.28 }))
    const lightMat = trackMat(makeMaterial(0x38bdf8, { emissive: 0x0369a1, roughness: 0.28 }))
    const agMat = trackMat(makeMaterial(0xf59e0b, { emissive: 0xb45309 }))
    // Fc Stem (dual heavy chains)
    addCapsule(root, new THREE.Vector3(-0.18, -1.4, 0), new THREE.Vector3(-0.18, -0.1, 0), 0.16, heavyMat, geos)
    addCapsule(root, new THREE.Vector3(0.18, -1.4, 0), new THREE.Vector3(0.18, -0.1, 0), 0.16, heavyMat, geos)
    // Dual Fab heavy arms + light chains + docked antigens
    for (const sign of [-1, 1] as const) {
      addCapsule(root, new THREE.Vector3(sign * 0.18, -0.05, 0), new THREE.Vector3(sign * 1.25, 1.05, 0), 0.15, heavyMat, geos)
      addCapsule(root, new THREE.Vector3(sign * 0.46, 0.22, 0.26), new THREE.Vector3(sign * 1.42, 0.85, 0.26), 0.13, lightMat, geos)
      const agGeo = trackGeo(new THREE.OctahedronGeometry(0.28, 1))
      const ag = new THREE.Mesh(agGeo, agMat)
      ag.position.set(sign * 1.52, 1.18, 0.12)
      root.add(ag)
    }
  } else if (specimenId === 'cytokine_cascade') {
    const memGeo = trackGeo(new THREE.BoxGeometry(3.4, 0.18, 1.8))
    const mem = new THREE.Mesh(memGeo, trackMat(makeMaterial(0x334155, { opacity: 0.6 })))
    mem.position.y = -0.85
    root.add(mem)
    const recMat = trackMat(makeMaterial(0x22d3ee, { emissive: 0x0e7490 }))
    addCapsule(root, new THREE.Vector3(-0.28, -1.35, 0), new THREE.Vector3(-0.22, 0.1, 0), 0.11, recMat, geos)
    addCapsule(root, new THREE.Vector3(0.28, -1.35, 0), new THREE.Vector3(0.22, 0.1, 0), 0.11, recMat, geos)
    const ligCount = Math.round(4 + inflammation01 * 8)
    const ligGeo = trackGeo(new THREE.IcosahedronGeometry(0.16, 1))
    const proMat = trackMat(makeMaterial(0xf43f5e, { emissive: 0x9f1239 }))
    const il10Mat = trackMat(makeMaterial(0x34d399, { emissive: 0x065f46 }))
    const ligands: THREE.Mesh[] = []
    for (let i = 0; i < ligCount; i += 1) {
      const m = new THREE.Mesh(ligGeo, i % 4 === 0 ? il10Mat : proMat)
      const angle = (i / ligCount) * Math.PI * 2
      m.position.set(Math.cos(angle) * 0.9, 0.4 + (i % 3) * 0.45, Math.sin(angle) * 0.7)
      root.add(m)
      ligands.push(m)
    }
    animatedRefs.ligands = ligands
  } else if (specimenId === 'neuron') {
    const somaMat = trackMat(makeMaterial(0xa855f7, { emissive: 0x4c1d95, roughness: 0.3 }))
    const somaGeo = trackGeo(new THREE.SphereGeometry(0.65, 24, 24))
    const soma = new THREE.Mesh(somaGeo, somaMat)
    soma.position.set(-1.35, 0, 0)
    root.add(soma)
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2
      addCapsule(root, new THREE.Vector3(-1.4, 0, 0), new THREE.Vector3(-2.1, Math.cos(a) * 0.9, Math.sin(a) * 0.9), 0.06, somaMat, geos)
    }
    addCapsule(root, new THREE.Vector3(-0.7, 0, 0), new THREE.Vector3(1.8, 0, 0), 0.07, somaMat, geos)
    const myelinMat = trackMat(makeMaterial(0xfbbf24, { emissive: 0x78350f }))
    for (const x of [-0.2, 0.55, 1.3]) {
      const segGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.52, 16))
      const seg = new THREE.Mesh(segGeo, myelinMat)
      seg.rotation.z = Math.PI / 2
      seg.position.set(x, 0, 0)
      root.add(seg)
    }
    const pulse = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.22, 16, 16)), trackMat(makeMaterial(0x22d3ee, { emissive: 0x06b6d4 })))
    pulse.position.set(-0.5, 0, 0)
    root.add(pulse)
    animatedRefs.pulse = pulse
  } else if (specimenId === 'myocyte') {
    const zMat = trackMat(makeMaterial(0xfacc15, { emissive: 0x854d0e }))
    const span = contracted ? 1.05 : 1.55
    for (const zx of [-span, span]) {
      const zGeo = trackGeo(new THREE.BoxGeometry(0.1, 1.5, 1.5))
      const zMesh = new THREE.Mesh(zGeo, zMat)
      zMesh.position.set(zx, 0, 0)
      root.add(zMesh)
    }
    const actinMat = trackMat(makeMaterial(0x38bdf8, { emissive: 0x0284c7 }))
    const myosinMat = trackMat(makeMaterial(0xf43f5e, { emissive: 0x9f1239 }))
    for (let r = -1; r <= 1; r += 1) {
      for (let c = -1; c <= 1; c += 1) {
        const y = r * 0.45
        const z = c * 0.45
        addCapsule(root, new THREE.Vector3(-span, y, z), new THREE.Vector3(-0.2, y, z), 0.04, actinMat, geos)
        addCapsule(root, new THREE.Vector3(span, y, z), new THREE.Vector3(0.2, y, z), 0.04, actinMat, geos)
      }
    }
    for (const y of [-0.22, 0.22]) {
      for (const z of [-0.22, 0.22]) {
        addCapsule(root, new THREE.Vector3(-0.68, y, z), new THREE.Vector3(0.68, y, z), 0.075, myosinMat, geos)
      }
    }
  } else if (specimenId === 'lipid_bilayer') {
    const headGeo = trackGeo(new THREE.SphereGeometry(0.14, 12, 12))
    const headMat = trackMat(makeMaterial(0xf59e0b, { emissive: 0x78350f }))
    const tailGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.42, 8))
    const tailMat = trackMat(makeMaterial(0xfde047))
    for (let ix = -3; ix <= 3; ix += 1) {
      for (let iz = -2; iz <= 2; iz += 1) {
        if (Math.abs(ix) <= 0.5 && Math.abs(iz) <= 0.5) continue
        const x = ix * 0.42
        const z = iz * 0.42
        for (const sign of [-1, 1] as const) {
          const h = new THREE.Mesh(headGeo, headMat)
          h.position.set(x, sign * 0.55, z)
          root.add(h)
          const t1 = new THREE.Mesh(tailGeo, tailMat)
          t1.position.set(x - 0.05, sign * 0.25, z)
          root.add(t1)
          const t2 = new THREE.Mesh(tailGeo, tailMat)
          t2.position.set(x + 0.05, sign * 0.25, z)
          root.add(t2)
        }
      }
    }
    const chGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 1.45, 20, 1, true))
    root.add(new THREE.Mesh(chGeo, trackMat(makeMaterial(0xa855f7, { opacity: 0.72, emissive: 0x581c87 }))))
  }

  return { root, geos, mats, animatedRefs }
}

export default function CellularImmunology3DViewport() {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const rootRef = useRef<THREE.Group | null>(null)
  const animatedRefsRef = useRef<ReturnType<typeof buildSpecimenScene>['animatedRefs']>({})
  const disposeSpecimenRef = useRef<(() => void) | null>(null)
  const [category, setCategory] = useState<CellularSpecimenCategory>('all')
  const [specimenId, setSpecimenId] = useState<CellularSpecimenId>('erythrocyte')
  const [spo2Pct, setSpo2Pct] = useState(97)
  const [inflammation01, setInflammation01] = useState(0.55)
  const [contracted, setContracted] = useState(false)
  const [webglOk, setWebglOk] = useState(true)

  const specimen = useMemo(
    () => CELLULAR_IMMUNOLOGY_SPECIMENS.find((s) => s.id === specimenId) ?? CELLULAR_IMMUNOLOGY_SPECIMENS[0]!,
    [specimenId],
  )
  const visibleSpecimens = useMemo(
    () => (category === 'all' ? CELLULAR_IMMUNOLOGY_SPECIMENS : CELLULAR_IMMUNOLOGY_SPECIMENS.filter((s) => s.category === category)),
    [category],
  )

  // Mount persistent WebGL context & render loop once (avoids context churn / black flash on specimen switch)
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const renderer = buatRendererAman({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    })
    if (!renderer) { setWebglOk(false); return }
    setWebglOk(true)

    const w0 = Math.max(280, host.clientWidth || 560)
    const h0 = 300
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w0, h0)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    renderer.setClearColor(0x040911, 1)
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(40, w0 / h0, 0.1, 40)
    camera.position.set(2.9, 1.9, 3.6)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 1.8
    controls.maxDistance = 9

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.9))
    const key = new THREE.DirectionalLight(0xffffff, 1.35)
    key.position.set(4, 5, 4)
    scene.add(key)
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.65)
    rim.position.set(-4, -2, -3)
    scene.add(rim)

    sceneRef.current = scene
    cameraRef.current = camera
    rendererRef.current = renderer
    controlsRef.current = controls

    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      if (!host) return
      const w = Math.max(280, host.clientWidth)
      renderer.setSize(w, h0)
      camera.aspect = w / h0
      camera.updateProjectionMatrix()
      controls.update()
      renderer.render(scene, camera)
    }) : null
    resizeObs?.observe(host)

    const startMs = performance.now()
    const loop = mulaiLoopTerjaga(host, () => {
      const t = (performance.now() - startMs) / 1000
      const root = rootRef.current
      const animatedRefs = animatedRefsRef.current
      if (root) root.rotation.y = t * 0.28
      if (animatedRefs.pulse) {
        animatedRefs.pulse.position.x = -0.6 + ((t * 1.4) % 2.4)
      }
      if (animatedRefs.hb) {
        animatedRefs.hb.forEach((m, idx) => { m.position.y = Math.sin(t * 2 + idx) * 0.32 })
      }
      if (animatedRefs.ligands) {
        animatedRefs.ligands.forEach((m, idx) => {
          const r = 0.72 + Math.sin(t * 1.5 + idx) * 0.18
          const a = idx * 0.9 + t * 0.35
          m.position.x = Math.cos(a) * r
          m.position.z = Math.sin(a) * r
        })
      }
      controls.update()
      renderer.render(scene, camera)
    })

    const onLost = (e: Event) => { e.preventDefault(); loop.kontekHilang(); setWebglOk(false) }
    renderer.domElement.addEventListener('webglcontextlost', onLost)

    return () => {
      renderer.domElement.removeEventListener('webglcontextlost', onLost)
      disposeSpecimenRef.current?.()
      disposeSpecimenRef.current = null
      loop.hentikan()
      resizeObs?.disconnect()
      controls.dispose()
      renderer.renderLists?.dispose?.()
      renderer.dispose()
      renderer.domElement.remove()
      sceneRef.current = null
      cameraRef.current = null
      rendererRef.current = null
      controlsRef.current = null
      rootRef.current = null
      animatedRefsRef.current = {}
    }
  }, [])

  // Swap only the active specimen mesh group & render synchronously right away
  useEffect(() => {
    const scene = sceneRef.current
    const camera = cameraRef.current
    const renderer = rendererRef.current
    const controls = controlsRef.current
    if (!scene || !camera || !renderer || !controls) return

    disposeSpecimenRef.current?.()
    const { root, geos, mats, animatedRefs } = buildSpecimenScene(specimenId, spo2Pct, inflammation01, contracted)
    scene.add(root)
    rootRef.current = root
    animatedRefsRef.current = animatedRefs
    disposeSpecimenRef.current = () => {
      scene.remove(root)
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
    }
    controls.update()
    renderer.render(scene, camera)
  }, [specimenId, spo2Pct, inflammation01, contracted])

  return (
    <div
      data-cellular-immunology-3d="v1"
      data-specimen-id={specimen.id}
      className="space-y-3 rounded-2xl border border-cyan-400/25 p-3 text-white"
      style={{ backgroundColor: '#040911' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-xs font-black uppercase tracking-wider text-cyan-200">
            {specimen.title}
          </div>
          <div className="font-mono text-xs text-slate-400">{specimen.scaleLabel}</div>
        </div>
        <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 font-mono text-xs text-amber-200">
          clinically_reviewed=false · 3D educational model
        </span>
      </div>

      {/* Category filters */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap">
        {([
          ['all', 'All Cells & Immune (10 3D)'],
          ['blood-immune', 'Red/White Blood Cells'],
          ['antibody-cytokine', 'Antibodies & Cytokines'],
          ['tissue-membrane', 'Neuron · Muscle · Lipid'],
        ] as const).map(([cat, label]) => (
          <button
            key={cat}
            type="button"
            aria-pressed={category === cat}
            onClick={() => {
              setCategory(cat)
              if (cat !== 'all') {
                const first = CELLULAR_IMMUNOLOGY_SPECIMENS.find((s) => s.category === cat)
                if (first) setSpecimenId(first.id)
              }
            }}
            className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-3 font-mono text-xs font-bold ${
              category === cat ? 'border-emerald-300 bg-emerald-500/20 text-white' : 'border-white/15 bg-white/5 text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Specimen selectors */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap">
        {visibleSpecimens.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={s.id === specimen.id}
            onClick={() => setSpecimenId(s.id)}
            className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-3 font-mono text-xs font-bold ${
              s.id === specimen.id ? 'border-cyan-300 bg-cyan-500/20 text-white' : 'border-white/15 bg-slate-900/80 text-slate-300 hover:text-white'
            }`}
          >
            {s.title.split(' (')[0]}
          </button>
        ))}
      </div>

      {/* Interactive physiological controls */}
      {specimenId === 'erythrocyte' && (
        <label className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 font-mono text-xs text-cyan-200">
          <span>HbO₂ Oxygenation: {spo2Pct}%</span>
          <input type="range" min={65} max={100} value={spo2Pct} onChange={(e) => setSpo2Pct(Number(e.target.value))} className="flex-1" />
        </label>
      )}
      {specimenId === 'cytokine_cascade' && (
        <label className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 font-mono text-xs text-rose-200">
          <span>Inflammatory Cytokine Load: {Math.round(inflammation01 * 100)}%</span>
          <input type="range" min={0.1} max={1} step={0.05} value={inflammation01} onChange={(e) => setInflammation01(Number(e.target.value))} className="flex-1" />
        </label>
      )}
      {specimenId === 'myocyte' && (
        <button type="button" onClick={() => setContracted((v) => !v)} className="min-h-[44px] rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 font-mono text-xs font-bold text-emerald-100">
          {contracted ? 'Sarcomere State: CONTRACTED (Shortened Z-Discs)' : 'Sarcomere State: RELAXED (Click to Contract)'}
        </button>
      )}

      {webglOk ? (
        <div
          ref={hostRef}
          className="relative w-full overflow-hidden rounded-xl border border-white/10"
          style={{ height: 300, backgroundColor: '#040911' }}
          role="img"
          aria-label={`Interactive 3D view of ${specimen.title}`}
        />
      ) : (
        <div className="grid place-items-center rounded-xl border border-white/10 bg-slate-950 p-4 font-mono text-xs text-slate-300" style={{ height: 220 }} role="status">
          2D Cellular Reference Fallback · {specimen.title} ({specimen.scaleLabel})
        </div>
      )}

      <p className="text-xs text-slate-300">{specimen.summary}</p>
      <p className="font-mono text-xs text-slate-400">
        Reference-scale 3D educational model; not patient microscopy or clinical cytometry.
      </p>
    </div>
  )
}
