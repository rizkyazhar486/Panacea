import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { penjagaMuatan } from '../../lib/gltfSesudahLepas'
import { sampleOrbitalProbabilityCloud, type HydrogenicOrbitalId } from '../../lib/kimia/orbitalKuantum'
import { parseSdfV2000 } from '../../lib/kimia/sdfV2000'
import { parsePdb } from '../../lib/molekul/struktur'
import { buildCartoon } from './structure/cartoon'
import type { LifeContinuumSnapshot, LifeOrganizationLevelId } from '../../domains/body-exposure/engine/lifeOrganizationContinuum'

const gltfLoader = new GLTFLoader()
gltfLoader.setMeshoptDecoder(MeshoptDecoder)
const glbCache = new Map<string, Promise<THREE.Group>>()
const textCache = new Map<string, Promise<string>>()

function loadGlb(relPath: string): Promise<THREE.Group> {
  let p = glbCache.get(relPath)
  if (!p) {
    p = new Promise((resolve, reject) => {
      gltfLoader.load(`${import.meta.env.BASE_URL}${relPath}`, (g) => resolve(g.scene), undefined, (e) => reject(e instanceof Error ? e : new Error(String(e))))
    })
    glbCache.set(relPath, p)
  }
  return p
}

function loadText(relPath: string): Promise<string> {
  let p = textCache.get(relPath)
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}${relPath}`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return r.text()
    })
    textCache.set(relPath, p)
  }
  return p
}

function makeGlowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64; c.height = 64
  const ctx = c.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.35, 'rgba(255,255,255,0.65)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function makeStriatedBumpTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 64
  const ctx = c.getContext('2d')
  if (ctx) {
    for (let x = 0; x < 256; x++) {
      const band = Math.sin((x / 256) * Math.PI * 24) * 0.5 + 0.5
      const v = Math.round(90 + band * 145)
      ctx.fillStyle = `rgb(${v},${v},${v})`
      ctx.fillRect(x, 0, 1, 64)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping
  return t
}

function makeOrganicBumpTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128; c.height = 128
  const ctx = c.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 160; i++) {
      const x = (i * 53) % 128
      const y = (i * 97) % 128
      const r = 4 + (i % 9)
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, i % 2 === 0 ? 'rgba(220,220,220,0.45)' : 'rgba(50,50,50,0.4)')
      g.addColorStop(1, 'rgba(128,128,128,0)')
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping
  return t
}

function hash2d(ix: number, iy: number): number {
  const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function valueNoise2d(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
  const a = hash2d(ix, iy), b = hash2d(ix + 1, iy), c = hash2d(ix, iy + 1), d = hash2d(ix + 1, iy + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function fbm3d(nx: number, ny: number, nz: number): number {
  let sum = 0, amp = 0.5, freq = 2.1
  for (let o = 0; o < 5; o++) {
    sum += amp * (valueNoise2d(nx * freq + nz * freq * 0.7, ny * freq - nz * freq * 0.5) * 2 - 1)
    freq *= 2.05; amp *= 0.5
  }
  return sum
}

/** Procedural spherical fBm Earth map with ragged coastlines, bathymetric shelves, polar caps & swirling clouds. */
function makeEarthTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture; clouds: THREE.CanvasTexture } {
  const W = 512, H = 256
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const b = document.createElement('canvas'); b.width = W; b.height = H
  const cl = document.createElement('canvas'); cl.width = W; cl.height = H
  const ctx = c.getContext('2d', { willReadFrequently: true })
  const bctx = b.getContext('2d', { willReadFrequently: true })
  const cctx = cl.getContext('2d', { willReadFrequently: true })
  if (ctx && bctx && cctx) {
    const img = ctx.createImageData(W, H)
    const bImg = bctx.createImageData(W, H)
    const clImg = cctx.createImageData(W, H)
    for (let y = 0; y < H; y++) {
      const lat = (y / H - 0.5) * Math.PI
      const absLat = Math.abs(lat) / (Math.PI * 0.5)
      const cosLat = Math.cos(lat), sinLat = Math.sin(lat)
      for (let x = 0; x < W; x++) {
        const lon = (x / W) * Math.PI * 2
        const nx = cosLat * Math.cos(lon), ny = sinLat, nz = cosLat * Math.sin(lon)
        const elev = fbm3d(nx + 1.4, ny + 0.3, nz - 0.8) + 0.08 * Math.cos(lon * 2 - 0.5) - absLat * 0.06
        const idx = (y * W + x) * 4
        let r = 8, g = 52, bl = 112, bump = 28
        if (absLat > 0.83 + elev * 0.09) {
          r = 228; g = 240; bl = 250; bump = 160
        } else if (elev > 0.04) {
          const h = Math.min(1, (elev - 0.04) * 2.2)
          const arid = Math.max(0, 1 - Math.abs(absLat - 0.31) * 5.2) * (0.5 + 0.5 * fbm3d(nx * 2, ny * 2, nz * 2))
          r = Math.round(34 + arid * 126 + h * 72)
          g = Math.round(118 + arid * 38 + h * 44)
          bl = Math.round(58 + arid * 22 + h * 36)
          bump = Math.round(125 + h * 125)
        } else if (elev > -0.04) {
          r = 16; g = 108; bl = 148; bump = 52
        } else {
          const depth = Math.min(1, (-elev - 0.04) * 2.4)
          r = Math.round(10 - depth * 6); g = Math.round(74 - depth * 36); bl = Math.round(134 - depth * 40)
        }
        img.data[idx] = r; img.data[idx + 1] = g; img.data[idx + 2] = bl; img.data[idx + 3] = 255
        bImg.data[idx] = bump; bImg.data[idx + 1] = bump; bImg.data[idx + 2] = bump; bImg.data[idx + 3] = 255
        const swirl = fbm3d(nx * 1.9 + sinLat * 0.7, ny * 2.6, nz * 1.9 - sinLat * 0.7)
        const alpha = swirl > 0.14 ? Math.min(220, Math.round((swirl - 0.14) * 520)) : 0
        clImg.data[idx] = 246; clImg.data[idx + 1] = 250; clImg.data[idx + 2] = 255; clImg.data[idx + 3] = alpha
      }
    }
    ctx.putImageData(img, 0, 0)
    bctx.putImageData(bImg, 0, 0)
    cctx.putImageData(clImg, 0, 0)
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace
  const bump = new THREE.CanvasTexture(b)
  const clouds = new THREE.CanvasTexture(cl); clouds.colorSpace = THREE.SRGBColorSpace
  return { map, bump, clouds }
}

const ELEMENT_HEX: Record<string, number> = {
  H: 0xf1f5f9, C: 0x64748b, N: 0x3b82f6, O: 0xef4444, P: 0xf97316, S: 0xeab308, Fe: 0xe06633, Ca: 0x22c55e, K: 0xa855f7,
}

const ATOM_SHELLS: Record<string, readonly number[]> = {
  H: [1], C: [2, 4], N: [2, 5], O: [2, 6], P: [2, 8, 5], K: [2, 8, 8, 1], Ca: [2, 8, 8, 2], Fe: [2, 8, 14, 2],
}

const ORBITAL_IDS = new Set<HydrogenicOrbitalId>(['1s', '2s', '2pz', '2px', '3s', '3pz', '3dz2', '3dxz', '3dx2y2'])

export interface BuiltLifeScene {
  root: THREE.Group
  update: (t: number, snap: LifeContinuumSnapshot) => void
  dispose: () => void
  isLoadingAsset?: boolean
}

function disposeGroup(group: THREE.Object3D) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
      obj.geometry?.dispose()
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) {
        if (!m) continue
        if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose()
        if ('bumpMap' in m && m.bumpMap instanceof THREE.Texture) m.bumpMap.dispose()
        m.dispose()
      }
    }
  })
}

function normalizeAndMount(src: THREE.Object3D, root: THREE.Group, targetSpan = 2.5) {
  const box = new THREE.Box3().setFromObject(src)
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())
  const scale = targetSpan / Math.max(size.x, size.y, size.z, 0.001)
  src.position.sub(center).multiplyScalar(scale)
  src.scale.setScalar(scale)
  root.add(src)
}

function makeRbcProfile(): THREE.Vector2[] {
  return Array.from({ length: 56 }, (_, i) => {
    const theta = (i / 55) * Math.PI, rNorm = Math.sin(theta), sign = Math.cos(theta) >= 0 ? 1 : -1, r2 = rNorm * rNorm
    return new THREE.Vector2(Math.max(0.004, rNorm * 1.18), sign * 0.42 * Math.sqrt(Math.max(0, 1 - r2)) * (0.207 + 2.003 * r2 - 1.123 * r2 * r2))
  })
}

export function buildLifeSpecimenScene(
  level: LifeOrganizationLevelId,
  specimenId: string,
  glbPath: string | undefined,
  onReady?: () => void,
  assetPath?: string,
  tintHex?: number,
): BuiltLifeScene {
  const root = new THREE.Group()
  const penjaga = penjagaMuatan()
  const cleanup = () => { penjaga.lepas(); disposeGroup(root) }
  let updater: (t: number, snap: LifeContinuumSnapshot) => void = (t) => { root.rotation.y = t * 0.24 }

  // 1. QUANTUM: Exact 3,800-sample |psi_{n,l,m}|^2 volumetric probability cloud
  if (level === 'quantum') {
    const key: HydrogenicOrbitalId = ORBITAL_IDS.has(specimenId as HydrogenicOrbitalId) ? (specimenId as HydrogenicOrbitalId) : '3dz2'
    const cloud = sampleOrbitalProbabilityCloud(key, 3800)
    const geo = new THREE.BufferGeometry()
    const pos = new Float32Array(cloud.length * 3)
    const col = new Float32Array(cloud.length * 3)
    const normScale = key === '1s' ? 0.34 : key.startsWith('2') ? 0.22 : 0.17
    for (let i = 0; i < cloud.length; i++) {
      const p = cloud[i]!
      pos[i * 3] = p.x * normScale; pos[i * 3 + 1] = p.y * normScale; pos[i * 3 + 2] = p.z * normScale
      const c = p.sign >= 0 ? new THREE.Color(0x22d3ee) : new THREE.Color(0xf59e0b)
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.13, map: makeGlowTex(), vertexColors: true, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    const nuc = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 24, 24),
      new THREE.MeshPhysicalMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.75, roughness: 0.18, clearcoat: 0.95 }),
    )
    root.add(pts, nuc)
    updater = (t, snap) => {
      root.rotation.y = t * 0.34
      root.rotation.x = Math.sin(t * 0.25) * 0.16
      nuc.scale.setScalar(0.92 + snap.rbcOxygenation01 * 0.16 + Math.sin(t * 3) * 0.03)
    }
  }

  // 2. ATOM: 3D PBR Proton/Neutron Nucleus + Authentic Tilted Valence Electron Shells
  else if (level === 'atom') {
    const shells = ATOM_SHELLS[specimenId] ?? [2, 6]
    const nucCount = specimenId === 'H' ? 1 : Math.min(18, shells.reduce((a, b) => a + b, 0))
    const nucGroup = new THREE.Group()
    const pMat = new THREE.MeshPhysicalMaterial({ color: 0xef4444, roughness: 0.22, clearcoat: 0.9 })
    const nMat = new THREE.MeshPhysicalMaterial({ color: 0x64748b, roughness: 0.28, clearcoat: 0.65 })
    const nGeo = new THREE.SphereGeometry(nucCount === 1 ? 0.22 : 0.105, 16, 16)
    for (let i = 0; i < nucCount; i++) {
      const m = new THREE.Mesh(nGeo, i % 2 === 0 ? pMat : nMat)
      if (nucCount > 1) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / nucCount)
        const theta = Math.PI * (1 + Math.sqrt(5)) * i
        m.position.setFromSphericalCoords(0.19, phi, theta)
      }
      nucGroup.add(m)
    }
    root.add(nucGroup)
    const electrons: { mesh: THREE.Mesh; radius: number; speed: number; phase: number }[] = []
    const eGeo = new THREE.SphereGeometry(0.06, 16, 16)
    const eMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.95, roughness: 0.15 })
    shells.forEach((count, sIdx) => {
      const radius = 0.62 + sIdx * 0.36
      const rg = new THREE.Group()
      rg.rotation.set(0.42 * (sIdx + 1), 0.36 * sIdx, 0.24 * sIdx)
      rg.add(new THREE.Mesh(new THREE.TorusGeometry(radius, 0.011, 12, 72), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 })))
      root.add(rg)
      for (let j = 0; j < count; j++) {
        const em = new THREE.Mesh(eGeo, eMat); rg.add(em)
        electrons.push({ mesh: em, radius, speed: 1.85 - sIdx * 0.28, phase: (j / count) * Math.PI * 2 })
      }
    })
    updater = (t) => {
      nucGroup.rotation.y = t * 0.6; nucGroup.rotation.x = t * 0.35
      for (const e of electrons) { const a = t * e.speed + e.phase; e.mesh.position.set(Math.cos(a) * e.radius, Math.sin(a) * e.radius, 0) }
    }
  }

  // 3. MOLECULE: REAL RCSB PDB (.pdb), REAL NIH PubChem (.sdf), + 3D Fluid-Mosaic Phospholipid Bilayer
  else if (level === 'molecule') {
    if (assetPath?.endsWith('.pdb')) {
      const scheme = specimenId === 'dna' || specimenId === 'trna' || specimenId === 'nucleosome' ? 'chain' : 'hydrophobicity'
      loadText(assetPath)
        .then((txt) => {
          if (!penjaga.hidup) return
          const parsed = parsePdb(txt)
          const cartoon = buildCartoon(parsed, scheme)
          if (!penjaga.terima(cartoon.group)) return
          normalizeAndMount(cartoon.group, root, 2.65)
          onReady?.()
        })
        .catch(() => onReady?.())
      updater = (t) => { root.rotation.y = t * 0.34 }
      return { root, update: updater, dispose: cleanup, isLoadingAsset: true }
    }
    if (assetPath?.endsWith('.sdf')) {
      loadText(assetPath)
        .then((txt) => {
          if (!penjaga.hidup) return
          const mol = parseSdfV2000(txt)
          const g = new THREE.Group()
          const sGeo = new THREE.SphereGeometry(0.32, 22, 22)
          const bMat = new THREE.MeshPhysicalMaterial({ color: 0xcbd5e1, roughness: 0.3, clearcoat: 0.6 })
          mol.atoms.forEach((a) => {
            const hex = ELEMENT_HEX[a.element] ?? 0x94a3b8
            const isHi = a.element === 'P' || a.element === 'N'
            const m = new THREE.Mesh(sGeo, new THREE.MeshPhysicalMaterial({
              color: hex, emissive: isHi ? hex : 0x000000, emissiveIntensity: isHi ? 0.35 : 0, roughness: 0.22, clearcoat: 0.9,
            }))
            m.position.set(a.x, a.y, a.z)
            if (a.element === 'H') m.scale.setScalar(0.62)
            g.add(m)
          })
          mol.bonds.forEach((b) => {
            const a1 = mol.atoms[b.a]; const a2 = mol.atoms[b.b]
            if (!a1 || !a2) return
            const p1 = new THREE.Vector3(a1.x, a1.y, a1.z), p2 = new THREE.Vector3(a2.x, a2.y, a2.z)
            const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, p1.distanceTo(p2), 10), bMat)
            cyl.position.copy(p1.clone().add(p2).multiplyScalar(0.5))
            cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p2.clone().sub(p1).normalize())
            g.add(cyl)
          })
          if (!penjaga.terima(g)) return
          normalizeAndMount(g, root, 2.5)
          onReady?.()
        })
        .catch(() => onReady?.())
      updater = (t, snap) => { root.rotation.y = t * (0.32 + snap.atpProductionIndex * 0.22) }
      return { root, update: updater, dispose: cleanup, isLoadingAsset: true }
    }
    const headGeo = new THREE.SphereGeometry(0.11, 20, 20)
    const headMat = new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, roughness: 0.22, clearcoat: 0.92, bumpMap: makeOrganicBumpTex(), bumpScale: 0.015 })
    const tailGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.52, 8)
    const tailMat = new THREE.MeshPhysicalMaterial({ color: 0xfde68a, roughness: 0.42 })
    const heads: THREE.Mesh[] = []
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 10; c++) {
        const x = (c - 4.5) * 0.28, z = (r - 3.5) * 0.28
        if (Math.hypot(x, z) < 0.42) continue
        for (const sign of [1, -1]) {
          const h = new THREE.Mesh(headGeo, headMat)
          h.position.set(x, sign * 0.64, z); h.userData.baseY = sign * 0.64; h.userData.phase = x * 1.4 + z * 1.1
          root.add(h); heads.push(h)
          for (const dx of [-0.04, 0.04]) {
            const tail = new THREE.Mesh(tailGeo, tailMat); tail.position.set(x + dx, sign * 0.31, z); root.add(tail)
          }
        }
      }
    }
    const chMat = new THREE.MeshPhysicalMaterial({ color: 0x06b6d4, roughness: 0.2, clearcoat: 0.95, transparent: true, opacity: 0.9 })
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2
      const helix = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 1.15, 8, 16), chMat)
      helix.position.set(Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24); root.add(helix)
    }
    const ions = Array.from({ length: 6 }, () => {
      const ion = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 14), new THREE.MeshPhysicalMaterial({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 1.0 }))
      root.add(ion); return ion
    })
    updater = (t, snap) => {
      root.rotation.y = t * 0.22
      for (const h of heads) h.position.y = (h.userData.baseY as number) + Math.sin(t * 2.2 + (h.userData.phase as number)) * 0.025
      const rate = 0.6 + snap.atpProductionIndex * 0.7
      ions.forEach((ion, idx) => { ion.position.set(Math.sin(t * 4 + idx) * 0.04, ((t * rate + idx / 6) % 1) * 2.4 - 1.2, Math.cos(t * 4 + idx) * 0.04) })
    }
  }

  // 4. ORGANELLE: Mitochondrion / Nucleus / Rough ER + Ribosomes / Golgi Apparatus / Lysosome
  else if (level === 'organelle') {
    const bump = makeOrganicBumpTex()
    if (specimenId === 'nucleus') {
      root.add(
        new THREE.Mesh(new THREE.SphereGeometry(1.15, 44, 34, 0, Math.PI * 1.55), new THREE.MeshPhysicalMaterial({ color: 0x6366f1, roughness: 0.26, clearcoat: 0.88, bumpMap: bump, bumpScale: 0.03, transparent: true, opacity: 0.78, side: THREE.DoubleSide })),
        new THREE.Mesh(new THREE.SphereGeometry(0.36, 28, 28), new THREE.MeshPhysicalMaterial({ color: 0xe879f9, emissive: 0xa21caf, emissiveIntensity: 0.4, roughness: 0.22, clearcoat: 0.9 })),
      )
      for (let s = 0; s < 5; s++) {
        const pts = Array.from({ length: 24 }, (_, k) => new THREE.Vector3(Math.cos(k * 0.55 + s * 1.2) * (0.48 + (k % 3) * 0.14), Math.sin(k * 0.4 + s) * 0.6, Math.sin(k * 0.55 + s * 1.2) * (0.48 + (k % 3) * 0.14)))
        root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.026, 8, false), new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.28, clearcoat: 0.7 })))
      }
    } else if (specimenId === 'rough-er') {
      const sheetMat = new THREE.MeshPhysicalMaterial({ color: 0x0284c7, roughness: 0.28, clearcoat: 0.85, bumpMap: bump, bumpScale: 0.02, side: THREE.DoubleSide })
      const riboMat = new THREE.MeshPhysicalMaterial({ color: 0xfde047, emissive: 0xca8a04, emissiveIntensity: 0.35, roughness: 0.25 })
      const rGeo = new THREE.SphereGeometry(0.052, 12, 12)
      for (let l = 0; l < 5; l++) {
        const rad = 0.52 + l * 0.22
        const arc = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 1.15 - l * 0.08, 32, 1, true, -Math.PI * 0.58, Math.PI * 1.16), sheetMat)
        root.add(arc)
        for (let k = 0; k < 14; k++) {
          const ang = -Math.PI * 0.52 + (k / 13) * Math.PI * 1.04
          const rb = new THREE.Mesh(rGeo, riboMat)
          rb.position.set(Math.sin(ang) * (rad + 0.04), ((k * 37 + l * 19) % 100 / 100 - 0.5) * 0.9, Math.cos(ang) * (rad + 0.04))
          root.add(rb)
        }
      }
    } else if (specimenId === 'golgi') {
      const sacMat = new THREE.MeshPhysicalMaterial({ color: 0x10b981, roughness: 0.25, clearcoat: 0.88, bumpMap: bump, bumpScale: 0.02 })
      for (let s = 0; s < 6; s++) {
        const y = (s - 2.5) * 0.24, w = 1.15 - Math.abs(s - 2.5) * 0.14
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-w, y - 0.12, 0), new THREE.Vector3(0, y + 0.14, 0.18), new THREE.Vector3(w, y - 0.12, 0)])
        root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.075, 14, false), sacMat))
      }
      const vesicles = Array.from({ length: 8 }, (_, i) => {
        const v = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 18), new THREE.MeshPhysicalMaterial({ color: 0x34d399, emissive: 0x059669, emissiveIntensity: 0.35, clearcoat: 0.9 }))
        v.userData.phase = i * 0.85; root.add(v); return v
      })
      updater = (t) => {
        root.rotation.y = t * 0.28
        vesicles.forEach((v, i) => {
          const p = ((t * 0.35 + (v.userData.phase as number)) % 1)
          const side = i % 2 === 0 ? 1 : -1
          v.position.set(side * (1.05 + p * 0.65), -0.4 + p * 0.9 + (i % 3 - 1) * 0.18, Math.sin(t + i) * 0.22)
        })
      }
    } else if (specimenId === 'lysosome') {
      root.add(
        new THREE.Mesh(new THREE.SphereGeometry(1.05, 42, 32, 0, Math.PI * 1.48), new THREE.MeshPhysicalMaterial({ color: 0xa855f7, roughness: 0.22, clearcoat: 0.92, bumpMap: bump, bumpScale: 0.025, side: THREE.DoubleSide })),
        new THREE.Mesh(new THREE.SphereGeometry(0.95, 36, 28, 0, Math.PI * 1.48), new THREE.MeshPhysicalMaterial({ color: 0xf472b6, roughness: 0.38, transparent: true, opacity: 0.45, side: THREE.DoubleSide })),
      )
      const enzymes = Array.from({ length: 18 }, (_, i) => {
        const e = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshPhysicalMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.55, roughness: 0.2 }))
        e.position.set(Math.sin(i * 2.1) * 0.55, Math.cos(i * 1.7) * 0.55, Math.sin(i * 1.3 + 1) * 0.55)
        root.add(e); return e
      })
      updater = (t) => { root.rotation.y = t * 0.3; enzymes.forEach((e, i) => { e.rotation.x = t * 1.8 + i; e.rotation.y = t * 1.4 }) }
    } else {
      const shell = new THREE.Mesh(new THREE.CapsuleGeometry(0.75, 1.5, 20, 40), new THREE.MeshPhysicalMaterial({ color: 0xea580c, roughness: 0.22, clearcoat: 0.95, bumpMap: bump, bumpScale: 0.025, transparent: true, opacity: 0.45, side: THREE.DoubleSide }))
      shell.rotation.z = Math.PI / 2; root.add(shell)
      const cPts = Array.from({ length: 81 }, (_, i) => { const u = i / 80; return new THREE.Vector3((u - 0.5) * 2.15, Math.sin(u * Math.PI * 10) * 0.46, Math.cos(u * Math.PI * 5) * 0.18) })
      root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cPts), 140, 0.088, 14, false), new THREE.MeshPhysicalMaterial({ color: 0xfb923c, emissive: 0x9a3412, emissiveIntensity: 0.28, roughness: 0.28, clearcoat: 0.8 })))
      const rotors = Array.from({ length: 8 }, (_, i) => {
        const r = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 1), new THREE.MeshPhysicalMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.9, roughness: 0.15 }))
        r.position.set(-0.9 + i * 0.26, (i % 2 === 0 ? 1 : -1) * 0.28, 0.22); root.add(r); return r
      })
      updater = (t, snap) => {
        root.rotation.y = t * 0.28
        for (const r of rotors) { r.rotation.y = t * 4.2 * snap.atpProductionIndex; r.rotation.x = t * 2.1 * snap.atpProductionIndex }
      }
    }
  }

  // 5. CELL: Evans-Fung RBC / Multipolar Neuron / Striated Myocyte / Immune Macrophage / Hepatocyte
  else if (level === 'cell') {
    if (specimenId === 'neuron') {
      const somaMat = new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, roughness: 0.26, clearcoat: 0.82, sheen: 0.55, bumpMap: makeOrganicBumpTex(), bumpScale: 0.02 })
      const soma = new THREE.Mesh(new THREE.SphereGeometry(0.46, 36, 36), somaMat); soma.position.set(-1.15, 0, 0)
      const nuc = new THREE.Mesh(new THREE.SphereGeometry(0.18, 22, 22), new THREE.MeshPhysicalMaterial({ color: 0x8b5cf6, emissive: 0x6d28d9, emissiveIntensity: 0.5 }))
      nuc.position.copy(soma.position); root.add(soma, nuc)
      for (let d = 0; d < 7; d++) {
        const angle = (d / 7) * Math.PI * 1.45 + Math.PI * 0.28, zTilt = ((d % 3) - 1) * 0.38
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-1.15, 0, 0), new THREE.Vector3(-1.15 + Math.cos(angle) * 0.55, Math.sin(angle) * 0.55, zTilt * 0.5), new THREE.Vector3(-1.15 + Math.cos(angle + 0.18) * 1.05, Math.sin(angle + 0.18) * 1.05, zTilt)])
        root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 26, 0.042, 10, false), somaMat))
      }
      const axonCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.75, 0, 0), new THREE.Vector3(0, 0.12, 0.06), new THREE.Vector3(0.85, -0.08, -0.04), new THREE.Vector3(1.65, 0.05, 0)])
      root.add(new THREE.Mesh(new THREE.TubeGeometry(axonCurve, 48, 0.042, 12, false), somaMat))
      const myelinMat = new THREE.MeshPhysicalMaterial({ color: 0xfef08a, roughness: 0.2, clearcoat: 0.92 })
      for (let s = 0; s < 5; s++) {
        const u = 0.14 + s * 0.175
        const sh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.22, 8, 18), myelinMat)
        sh.position.copy(axonCurve.getPoint(u)); sh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axonCurve.getTangent(u))
        root.add(sh)
      }
      const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 18), new THREE.MeshPhysicalMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.8 }))
      root.add(pulse)
      updater = (t, snap) => { root.rotation.y = Math.sin(t * 0.35) * 0.45; pulse.position.copy(axonCurve.getPoint((t * (0.45 + snap.neuralFiringHz * 0.025)) % 1)) }
    } else if (specimenId === 'myocyte') {
      const pts = Array.from({ length: 33 }, (_, i) => { const u = i / 32; return new THREE.Vector2(Math.max(0.015, Math.sin(u * Math.PI) * 0.44), (u - 0.5) * 3.0) })
      const fiber = new THREE.Mesh(new THREE.LatheGeometry(pts, 44), new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.34, clearcoat: 0.65, sheen: 0.7, bumpMap: makeStriatedBumpTex(), bumpScale: 0.045 }))
      fiber.rotation.z = Math.PI / 2; root.add(fiber)
      updater = (t, snap) => {
        const beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * snap.sarcomereContractionHz)), 4)
        root.scale.set(1 - beat * 0.14, 1 + beat * 0.1, 1 + beat * 0.1); root.rotation.y = Math.sin(t * 0.3) * 0.4
      }
    } else if (specimenId === 'macrophage') {
      const bodyMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.22, clearcoat: 0.9, bumpMap: makeOrganicBumpTex(), bumpScale: 0.03, transparent: true, opacity: 0.76 })
      root.add(
        new THREE.Mesh(new THREE.SphereGeometry(0.88, 36, 32), bodyMat),
        new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.16, 16, 28, Math.PI * 1.25), new THREE.MeshPhysicalMaterial({ color: 0x6366f1, roughness: 0.25, clearcoat: 0.85 })),
      )
      const arms: THREE.Mesh[] = []
      for (let i = 0; i < 8; i++) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / 8), th = i * 2.4
        const dir = new THREE.Vector3().setFromSphericalCoords(1, phi, th)
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.55, 8, 16), bodyMat)
        arm.position.copy(dir.clone().multiplyScalar(0.88))
        arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
        arm.userData.dir = dir; root.add(arm); arms.push(arm)
      }
      const bacteria = Array.from({ length: 4 }, (_, i) => {
        const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.22, 8, 12), new THREE.MeshPhysicalMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.65 }))
        b.position.set(1.45, (i - 1.5) * 0.38, (i % 2 === 0 ? 1 : -1) * 0.35); root.add(b); return b
      })
      updater = (t) => {
        root.rotation.y = t * 0.28
        arms.forEach((a, i) => { const d = a.userData.dir as THREE.Vector3; a.position.copy(d.clone().multiplyScalar(0.85 + Math.sin(t * 2.4 + i) * 0.14)) })
        bacteria.forEach((b, i) => { b.position.x = 1.25 + Math.sin(t * 1.6 + i) * 0.22; b.rotation.z = t * 1.2 + i })
      }
    } else if (specimenId === 'hepatocyte') {
      const cellMat = new THREE.MeshPhysicalMaterial({ color: 0xb45309, roughness: 0.28, clearcoat: 0.84, bumpMap: makeOrganicBumpTex(), bumpScale: 0.025, transparent: true, opacity: 0.78 })
      root.add(
        new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1.15, 6), cellMat),
        new THREE.Mesh(new THREE.SphereGeometry(0.26, 22, 22), new THREE.MeshPhysicalMaterial({ color: 0x7c3aed, roughness: 0.25, clearcoat: 0.85 })).translateX(-0.28),
        new THREE.Mesh(new THREE.SphereGeometry(0.24, 22, 22), new THREE.MeshPhysicalMaterial({ color: 0x7c3aed, roughness: 0.25, clearcoat: 0.85 })).translateX(0.28),
      )
      const bileMat = new THREE.MeshPhysicalMaterial({ color: 0x84cc16, emissive: 0x4d7c0f, emissiveIntensity: 0.55 })
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.32, 12), bileMat)
        duct.position.set(Math.cos(a) * 1.04, 0, Math.sin(a) * 1.04); root.add(duct)
      }
    } else {
      const rbcMat = new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.2, clearcoat: 0.94, clearcoatRoughness: 0.12, sheen: 0.65, sheenColor: new THREE.Color(0xffaaaa), bumpMap: makeOrganicBumpTex(), bumpScale: 0.014 })
      const rbc = new THREE.Mesh(new THREE.LatheGeometry(makeRbcProfile(), 72), rbcMat); rbc.rotation.x = 0.55; root.add(rbc)
      const oxCol = new THREE.Color(0xe11d48), hypoxCol = new THREE.Color(0x581c4a)
      updater = (t, snap) => { rbc.rotation.y = t * 0.48; rbc.rotation.z = Math.sin(t * 0.9) * 0.18; rbcMat.color.copy(hypoxCol).lerp(oxCol, snap.rbcOxygenation01) }
    }
  }

  // 6. TISSUE: All 4 Primary Histology Types (Muscular, Epithelial, Nervous, Bone Osteon Connective) + Capillary Bed
  else if (level === 'tissue') {
    if (specimenId === 'epithelium') {
      const bump = makeOrganicBumpTex()
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.24, 1.65), new THREE.MeshPhysicalMaterial({ color: 0xb45309, roughness: 0.5, bumpMap: bump, bumpScale: 0.03 }))
      base.position.y = -0.58; root.add(base)
      const cellMat = new THREE.MeshPhysicalMaterial({ color: 0xf472b6, roughness: 0.24, clearcoat: 0.82, bumpMap: bump, bumpScale: 0.015, transparent: true, opacity: 0.78 })
      const nucMat = new THREE.MeshPhysicalMaterial({ color: 0x6d28d9, roughness: 0.22, clearcoat: 0.85 })
      const ciliaMat = new THREE.MeshPhysicalMaterial({ color: 0xfde68a, roughness: 0.32 })
      const cilia: THREE.Mesh[] = []
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 5; c++) {
          const x = (c - 2) * 0.48, z = (r - 1) * 0.48
          const cell = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.92, 0.44), cellMat); cell.position.set(x, 0, z)
          const nuc = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 16), nucMat); nuc.scale.set(0.9, 1.45, 0.9); nuc.position.set(x, -0.14, z)
          root.add(cell, nuc)
          for (let k = -1; k <= 1; k++) {
            const cil = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.26, 6), ciliaMat)
            cil.position.set(x + k * 0.1, 0.58, z); cil.userData.phase = c * 0.7 + r * 0.4; root.add(cil); cilia.push(cil)
          }
        }
      }
      updater = (t, snap) => { root.rotation.y = Math.sin(t * 0.25) * 0.55; for (const cl of cilia) cl.rotation.z = Math.sin(t * snap.epithelialCiliaHz * 0.45 + (cl.userData.phase as number)) * 0.32 }
    } else if (specimenId === 'neural-tissue') {
      const coords = [new THREE.Vector3(-1.05, 0.35, 0.2), new THREE.Vector3(0, -0.25, -0.3), new THREE.Vector3(1.05, 0.4, 0.15), new THREE.Vector3(-0.35, 0.75, -0.35), new THREE.Vector3(0.55, -0.75, 0.4)]
      const somaMat = new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, roughness: 0.25, clearcoat: 0.85 })
      const tractMat = new THREE.MeshPhysicalMaterial({ color: 0xfcd34d, roughness: 0.32 })
      const curves: THREE.CatmullRomCurve3[] = []
      coords.forEach((p) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 24), somaMat); s.position.copy(p); root.add(s) })
      for (let i = 0; i < coords.length; i++) {
        for (let j = i + 1; j < coords.length; j++) {
          const curve = new THREE.CatmullRomCurve3([coords[i]!, coords[i]!.clone().add(coords[j]!).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.18, 0.12)), coords[j]!])
          curves.push(curve); root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.025, 8, false), tractMat))
        }
      }
      const sparks = curves.slice(0, 6).map(() => {
        const sp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.6 }))
        root.add(sp); return sp
      })
      updater = (t, snap) => { root.rotation.y = t * 0.22; sparks.forEach((sp, i) => sp.position.copy(curves[i]!.getPoint((t * (0.35 + snap.neuralFiringHz * 0.022) + i * 0.19) % 1))) }
    } else if (specimenId === 'bone-osteon') {
      const bump = makeOrganicBumpTex()
      const rings = [0.34, 0.56, 0.78, 1.02]
      rings.forEach((rad, i) => {
        const mat = new THREE.MeshPhysicalMaterial({ color: i % 2 === 0 ? 0xf5f0dc : 0xe7dec2, roughness: 0.44, clearcoat: 0.32, bumpMap: bump, bumpScale: 0.03, transparent: true, opacity: 0.92 - i * 0.08 })
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 1.75 - i * 0.26, 36, 1, true), mat)
        root.add(cyl)
      })
      root.add(
        new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.05, 16), new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.22, clearcoat: 0.9 })).translateX(-0.06),
        new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 2.05, 16), new THREE.MeshPhysicalMaterial({ color: 0x2563eb, roughness: 0.22, clearcoat: 0.9 })).translateX(0.07),
      )
      const osteoMat = new THREE.MeshPhysicalMaterial({ color: 0xd97706, roughness: 0.32 })
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, r = k % 2 === 0 ? 0.45 : 0.67
        const o = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 12), osteoMat)
        o.position.set(Math.cos(a) * r, ((k % 4) - 1.5) * 0.3, Math.sin(a) * r); root.add(o)
      }
      root.rotation.x = 0.42
    } else if (specimenId === 'capillary-bed') {
      const wall = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.56, 2.9, 32, 1, true),
        new THREE.MeshPhysicalMaterial({ color: 0xf43f5e, roughness: 0.2, clearcoat: 0.9, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
      )
      wall.rotation.z = Math.PI / 2; root.add(wall)
      const rbcGeo = new THREE.LatheGeometry(makeRbcProfile(), 32)
      const rbcMat = new THREE.MeshPhysicalMaterial({ color: 0xe11d48, roughness: 0.2, clearcoat: 0.95 })
      const rbcs = Array.from({ length: 10 }, (_, i) => {
        const m = new THREE.Mesh(rbcGeo, rbcMat)
        m.scale.setScalar(0.24)
        m.userData.phase = i / 10; m.userData.y = ((i % 3) - 1) * 0.18; m.userData.z = (((i + 1) % 3) - 1) * 0.16
        root.add(m); return m
      })
      const oxCol = new THREE.Color(0xe11d48), hypoxCol = new THREE.Color(0x581c4a)
      updater = (t, snap) => {
        root.rotation.y = Math.sin(t * 0.24) * 0.4
        rbcMat.color.copy(hypoxCol).lerp(oxCol, snap.rbcOxygenation01)
        const speed = 0.22 + snap.sarcomereContractionHz * 0.2
        rbcs.forEach((m, i) => {
          const u = (t * speed + (m.userData.phase as number)) % 1
          m.position.set((u - 0.5) * 2.65, m.userData.y as number, m.userData.z as number)
          m.rotation.set(t * 1.4 + i, t * 1.1, i)
        })
      }
    } else {
      const fMat = new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.32, clearcoat: 0.65, sheen: 0.7, bumpMap: makeStriatedBumpTex(), bumpScale: 0.045 })
      for (const [oy, oz] of [[-0.45, -0.35], [0, -0.35], [0.45, -0.35], [-0.65, 0.05], [-0.22, 0.05], [0.22, 0.05], [0.65, 0.05], [-0.45, 0.45], [0, 0.45], [0.45, 0.45]] as const) {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 2.4, 24), fMat)
        cyl.rotation.z = Math.PI / 2; cyl.position.set(0, oy, oz); root.add(cyl)
      }
      updater = (t, snap) => {
        const beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * snap.sarcomereContractionHz)), 4)
        root.scale.set(1 - beat * 0.09, 1 + beat * 0.06, 1 + beat * 0.06); root.rotation.y = Math.sin(t * 0.28) * 0.48
      }
    }
  }

  // 7, 8, 9. ORGAN / ORGAN SYSTEM / ORGANISM DEMOGRAPHICS: Real Z-Anatomy & Lifespan Cohort 3D GLBs!
  else if ((level === 'organ' || level === 'organ-system' || level === 'organism') && glbPath) {
    let loaded = false
    const hsl = { h: 0, s: 0, l: 0 }
    loadGlb(glbPath)
      .then((src) => {
        const clone = src.clone(true)
        if (!penjaga.terima(clone)) return
        clone.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
            const col = obj.material.color.clone()
            col.getHSL(hsl)
            if (tintHex && hsl.s < 0.26) col.lerp(new THREE.Color(tintHex), 0.72)
            const m = new THREE.MeshPhysicalMaterial({
              color: col,
              roughness: Math.min(obj.material.roughness, 0.36),
              metalness: 0,
              clearcoat: 0.68,
              clearcoatRoughness: 0.2,
              sheen: 0.42,
              sheenColor: new THREE.Color(0xffd6d6),
            })
            obj.material = m
          }
        })
        normalizeAndMount(clone, root, 2.55)
        loaded = true; onReady?.()
      })
      .catch(() => onReady?.())
    if (level === 'organism') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.02, 12, 72), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.45 }))
      ring.rotation.x = Math.PI / 2; ring.position.y = -1.25; root.add(ring)
    }
    updater = (t, snap) => {
      if (!loaded) return
      root.rotation.y = t * 0.24
      if (specimenId === 'heart') root.scale.setScalar(1 + Math.pow(Math.max(0, Math.sin(t * Math.PI * snap.sarcomereContractionHz)), 6) * 0.075)
      else if (specimenId === 'lungs' || specimenId === 'respiratory') {
        const b = 0.5 - 0.5 * Math.cos((t * snap.simInput.respRate * Math.PI * 2) / 60)
        root.scale.set(1 + b * 0.055, 1 + b * 0.035, 1 + b * 0.055)
      }
    }
    return { root, update: updater, dispose: cleanup, isLoadingAsset: true }
  }

  // 10. POPULATION: 100-Person 3D Spatial SEIR Epidemiological Cohort
  else if (level === 'population') {
    const grid = new THREE.GridHelper(3.4, 12, 0x1e293b, 0x0f172a); grid.position.y = -0.35; root.add(grid)
    const agents: { body: THREE.Mesh; idx: number }[] = []
    const bodyGeo = new THREE.CapsuleGeometry(0.06, 0.18, 6, 10), headGeo = new THREE.SphereGeometry(0.055, 12, 12)
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        const idx = r * 10 + c
        const mat = new THREE.MeshPhysicalMaterial({ color: 0x10b981, roughness: 0.3, clearcoat: 0.6 })
        const body = new THREE.Mesh(bodyGeo, mat), head = new THREE.Mesh(headGeo, mat)
        const x = (c - 4.5) * 0.32, z = (r - 4.5) * 0.32
        body.position.set(x, -0.15, z); head.position.set(x, 0.05, z); root.add(body, head)
        agents.push({ body, idx })
      }
    }
    const cS = new THREE.Color(0x10b981), cE = new THREE.Color(0xf59e0b), cI = new THREE.Color(0xf43f5e), cR = new THREE.Color(0x38bdf8)
    updater = (t, snap) => {
      root.rotation.y = t * 0.16
      const nI = Math.round(snap.populationFractions.infectious * 100), nE = Math.round(snap.populationFractions.exposed * 100), nR = Math.round(snap.populationFractions.recovered * 100)
      for (const a of agents) {
        const m = a.body.material as THREE.MeshPhysicalMaterial, ord = (a.idx * 37) % 100
        if (ord < nI) { m.color.copy(cI); m.emissive.setHex(0x9f1239); m.emissiveIntensity = 0.45 }
        else if (ord < nI + nE) { m.color.copy(cE); m.emissive.setHex(0x92400e); m.emissiveIntensity = 0.25 }
        else if (ord < nI + nE + nR) { m.color.copy(cR); m.emissive.setHex(0x000000); m.emissiveIntensity = 0 }
        else { m.color.copy(cS); m.emissive.setHex(0x000000); m.emissiveIntensity = 0 }
      }
    }
  }

  // 11. ECOSYSTEM: 3D Human–Forest–Water–Urban–PM2.5 Exposome Diorama
  else if (level === 'ecosystem') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.28, 48), new THREE.MeshPhysicalMaterial({ color: 0x1e3a2f, roughness: 0.68, bumpMap: makeOrganicBumpTex(), bumpScale: 0.04 }))
    base.position.y = -0.65
    const water = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.04, 32), new THREE.MeshPhysicalMaterial({ color: 0x0284c7, roughness: 0.08, clearcoat: 1.0 }))
    water.position.set(-0.55, -0.5, 0.45); root.add(base, water)
    const trunkMat = new THREE.MeshPhysicalMaterial({ color: 0x78350f, roughness: 0.85 })
    const leafMat = new THREE.MeshPhysicalMaterial({ color: 0x16a34a, roughness: 0.5 })
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 1.2 + 0.4, r = 0.75 + (i % 3) * 0.34, tx = Math.cos(a) * r, tz = Math.sin(a) * r
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.28, 8), trunkMat); trunk.position.set(tx, -0.38, tz)
      const crown = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 10), leafMat); crown.position.set(tx, -0.1, tz)
      root.add(trunk, crown)
    }
    const bldgMat = new THREE.MeshPhysicalMaterial({ color: 0x475569, roughness: 0.28, metalness: 0.4, clearcoat: 0.6 })
    for (let b = 0; b < 7; b++) {
      const h = 0.35 + (b % 4) * 0.22
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, 0.2), bldgMat)
      box.position.set(0.75 + (b % 3) * 0.26, -0.51 + h / 2, -0.55 + Math.floor(b / 3) * 0.28); root.add(box)
    }
    const host = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.32, 8, 14), new THREE.MeshPhysicalMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.85 }))
    host.position.set(0, -0.25, 0); root.add(host)
    const hazePos = new Float32Array(420 * 3)
    for (let i = 0; i < 420; i++) {
      const a = (i * 2.39996) % (Math.PI * 2), r = ((i * 19) % 100) / 100 * 1.65
      hazePos[i * 3] = Math.cos(a) * r; hazePos[i * 3 + 1] = -0.2 + ((i * 31) % 100) / 100 * 1.15; hazePos[i * 3 + 2] = Math.sin(a) * r
    }
    const hGeo = new THREE.BufferGeometry(); hGeo.setAttribute('position', new THREE.BufferAttribute(hazePos, 3))
    const hMat = new THREE.PointsMaterial({ size: 0.095, map: makeGlowTex(), color: 0xfbbf24, transparent: true, opacity: 0.2, depthWrite: false })
    const haze = new THREE.Points(hGeo, hMat); root.add(haze)
    updater = (t, snap) => { root.rotation.y = t * 0.18; haze.rotation.y = -t * 0.25; hMat.opacity = 0.06 + snap.ecosystemStress01 * 0.85; hMat.color.setHex(snap.ecosystemStress01 > 0.55 ? 0xf97316 : 0x94a3b8) }
  }

  // 12. BIOSPHERE: Real 3D Earth Globe with Fractal Coastlines + Relief Bump + Swirling Cloud Deck + Rayleigh Atmosphere
  else {
    const tex = makeEarthTextures()
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1.18, 60, 44), new THREE.MeshPhysicalMaterial({ map: tex.map, bumpMap: tex.bump, bumpScale: 0.06, roughness: 0.42, clearcoat: 0.45 }))
    const cloudSphere = new THREE.Mesh(new THREE.SphereGeometry(1.208, 48, 36), new THREE.MeshPhysicalMaterial({ map: tex.clouds, transparent: true, opacity: 0.82, depthWrite: false, roughness: 0.92 }))
    const atmoMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.42, transparent: true, opacity: 0.24, side: THREE.BackSide })
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.48 })
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.015, 10, 80), ringMat); ring.rotation.x = Math.PI * 0.42
    root.add(earth, cloudSphere, new THREE.Mesh(new THREE.SphereGeometry(1.3, 36, 32), atmoMat), ring)
    const cool = new THREE.Color(0x38bdf8), warm = new THREE.Color(0xf97316)
    updater = (t, snap) => {
      earth.rotation.y = t * 0.2; cloudSphere.rotation.y = t * 0.27; ring.rotation.z = t * 0.18
      atmoMat.color.copy(cool).lerp(warm, snap.biosphereHeatStress01)
      atmoMat.emissive.copy(cool).lerp(warm, snap.biosphereHeatStress01)
      ringMat.color.copy(cool).lerp(warm, snap.biosphereHeatStress01)
    }
  }
  return { root, update: updater, dispose: cleanup }
}
