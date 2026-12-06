import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { IKATAN_BRONKUS } from '../../lib/anatomy/bronkusSegmental'
import { RESPIRATORY_ATLAS_NODES } from '../../lib/anatomy/respiratoryAtlas'
import { body3dPixelRatio } from '../../lib/body3dQuality'
import { respiratoryFlowVisualState, type RespiratoryFlowPhase } from '../../lib/respiratoryFlowVisual'
import { BRONCHOSCOPY_TARGETS, evaluateBronchoscopyTelemetry } from '../../lib/pencitraan/bronkoskopi3d'

interface Props {
  phase: RespiratoryFlowPhase
  height?: number
}

const PARTICLES_PER_ROUTE = 2

function normalizeName(value: string): string {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function sourceHintsFor(nodeId: string): readonly string[] {
  const node = RESPIRATORY_ATLAS_NODES.find((candidate) => candidate.id === nodeId)
  if (!node?.source?.files?.includes('visceral.glb')) return []
  return node.source.nodeHints
}

function sourceObjectFor(nodeId: string, byName: Map<string, THREE.Object3D>): THREE.Object3D | null {
  for (const hint of sourceHintsFor(nodeId)) {
    const match = byName.get(normalizeName(hint))
    if (match) return match
  }
  return null
}

function centerOf(object: THREE.Object3D | null): THREE.Vector3 | null {
  if (!object) return null
  const box = new THREE.Box3().setFromObject(object)
  if (box.isEmpty()) return null
  return box.getCenter(new THREE.Vector3())
}

function segmentCenterFor(nodeId: string, byName: Map<string, THREE.Object3D>): THREE.Vector3 | null {
  const binding = IKATAN_BRONKUS.find((entry) => entry.segmen === nodeId)
  if (!binding) return null

  const centers = binding.mesh
    .map((name) => centerOf(byName.get(normalizeName(name)) ?? null))
    .filter((center): center is THREE.Vector3 => Boolean(center))
  if (!centers.length) return null

  const average = new THREE.Vector3()
  for (const center of centers) average.add(center)
  return average.multiplyScalar(1 / centers.length)
}

function routeCurve(
  trachea: THREE.Vector3 | null,
  main: THREE.Vector3 | null,
  segment: THREE.Vector3 | null,
): THREE.CatmullRomCurve3 | null {
  if (!trachea || !main || !segment) return null
  return new THREE.CatmullRomCurve3([trachea, main, segment], false, 'centripetal')
}

export function RespiratoryFlow3D({ phase, height = 380 }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const phaseRef = useRef(phase)
  phaseRef.current = phase

  const [cameraMode, setCameraMode] = useState<'orbit' | 'bronchoscopy'>('orbit')
  const [selectedSegmentId, setSelectedSegmentId] = useState<string>(BRONCHOSCOPY_TARGETS[0].segmentId)
  const [depth01, setDepth01] = useState(0.35)
  const [autoAdvance, setAutoAdvance] = useState(false)
  const [tipYawDeg, setTipYawDeg] = useState(0)
  const [stenosisPct, setStenosisPct] = useState(0)

  const cameraModeRef = useRef(cameraMode)
  cameraModeRef.current = cameraMode
  const segmentRef = useRef(selectedSegmentId)
  segmentRef.current = selectedSegmentId
  const depthRef = useRef(depth01)
  depthRef.current = depth01
  const autoAdvanceRef = useRef(autoAdvance)
  autoAdvanceRef.current = autoAdvance
  const tipYawRef = useRef(tipYawDeg)
  tipYawRef.current = tipYawDeg
  const stenosisRef = useRef(stenosisPct)
  stenosisRef.current = stenosisPct

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [routeCount, setRouteCount] = useState(0)

  const telemetry = useMemo(
    () =>
      evaluateBronchoscopyTelemetry({
        segmentId: selectedSegmentId,
        depth01,
        stenosisFraction01: stenosisPct / 100,
      }),
    [selectedSegmentId, depth01, stenosisPct],
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(38, 1, 0.001, 1000)
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      setError('This device could not start the respiratory 3D render.')
      setLoading(false)
      return
    }

    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.dataset.respiratoryFlow3d = 'true'
    container.appendChild(renderer.domElement)

    scene.add(new THREE.AmbientLight(0xffffff, 0.78))
    const key = new THREE.DirectionalLight(0xdffaff, 1.2)
    key.position.set(2, 3, 4)
    scene.add(key)
    const rim = new THREE.DirectionalLight(0x43d9ff, 0.5)
    rim.position.set(-3, 1, -2)
    scene.add(rim)

    // Fiberoptic bronchoscope headlamp attached to camera tip during endobronchial POV
    const scopeLight = new THREE.PointLight(0xfff1dc, 0, 1.6, 1.5)
    scene.add(scopeLight)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.enablePan = false
    controls.minDistance = 0.2
    controls.maxDistance = 20

    const orbitRestPos = new THREE.Vector3(0, 0, 2)
    const orbitRestTarget = new THREE.Vector3(0, 0, 0)
    let prevMode: 'orbit' | 'bronchoscopy' = 'orbit'

    const resize = () => {
      const width = container.clientWidth
      const currentHeight = container.clientHeight
      if (width < 2 || currentHeight < 2) return
      const mobile = window.matchMedia('(max-width: 640px)').matches
      renderer.setPixelRatio(body3dPixelRatio(width, currentHeight, window.devicePixelRatio || 1, mobile))
      renderer.setSize(width, currentHeight)
      camera.aspect = width / currentHeight
      camera.updateProjectionMatrix()
    }
    resize()
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(container)

    const respiratoryHints = new Set([
      ...RESPIRATORY_ATLAS_NODES
        .filter((node) => node.source?.files?.includes('visceral.glb'))
        .flatMap((node) => node.source?.nodeHints ?? [])
        .filter(Boolean)
        .map(normalizeName),
      ...IKATAN_BRONKUS.flatMap((binding) => binding.mesh).map(normalizeName),
    ])

    const visibleMeshes: THREE.Mesh[] = []
    const lungMaterials: THREE.MeshStandardMaterial[] = []
    const airwayMaterials = new Map<string, THREE.MeshStandardMaterial[]>()
    let particleMesh: THREE.InstancedMesh | null = null
    let particleGeometry: THREE.SphereGeometry | null = null
    let particleMaterial: THREE.MeshBasicMaterial | null = null
    let routes: THREE.CatmullRomCurve3[] = []
    const routeBySegment = new Map<string, THREE.CatmullRomCurve3>()
    let root: THREE.Group | null = null
    let disposed = false

    // Map mesh normalized name -> segmentId for live bronchoscopic target highlight
    const meshNameToSegment = new Map<string, string>()
    for (const binding of IKATAN_BRONKUS) {
      for (const m of binding.mesh) meshNameToSegment.set(normalizeName(m), binding.segmen)
    }

    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    loader.load(
      `${import.meta.env.BASE_URL}anatomy/visceral.glb`,
      (gltf) => {
        if (disposed) return
        root = gltf.scene
        const byName = new Map<string, THREE.Object3D>()
        root.traverse((object) => {
          if (object.name) byName.set(normalizeName(object.name), object)
        })

        root.traverse((object) => {
          if (!(object as THREE.Mesh).isMesh) return
          const mesh = object as THREE.Mesh
          const normalized = normalizeName(mesh.name)
          const keep = respiratoryHints.has(normalized)
          mesh.visible = keep
          if (!keep) return

          const sourceMaterial = mesh.material as THREE.Material | THREE.Material[]
          if (Array.isArray(sourceMaterial)) {
            mesh.visible = false
            return
          }
          const cloned = sourceMaterial.clone()
          mesh.material = cloned
          visibleMeshes.push(mesh)

          if ((cloned as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const material = cloned as THREE.MeshStandardMaterial
            material.transparent = true
            material.side = THREE.DoubleSide
            const lungLike = /lung|lobe/.test(normalized) && !/bronch/.test(normalized)
            if (lungLike) {
              material.opacity = 0.26
              material.depthWrite = false
              lungMaterials.push(material)
            } else {
              material.opacity = 0.9
              material.emissive.set(0x063f4d)
              material.emissiveIntensity = 0.22
              const segId = meshNameToSegment.get(normalized) ?? '__airway__'
              const bucket = airwayMaterials.get(segId) ?? []
              bucket.push(material)
              airwayMaterials.set(segId, bucket)
            }
          }
        })
        scene.add(root)

        const trachea = centerOf(sourceObjectFor('resp:trachea', byName))
        const rightMain = centerOf(sourceObjectFor('resp:right-main-bronchus', byName))
        const leftMain = centerOf(sourceObjectFor('resp:left-main-bronchus', byName))
        routes = []
        for (const node of RESPIRATORY_ATLAS_NODES) {
          if (!node.id.startsWith('resp:segment:')) continue
          const isLeft = node.id.includes(':l-')
          const segmentCenter = segmentCenterFor(node.id, byName) ?? centerOf(sourceObjectFor(node.id, byName))
          const curve = routeCurve(trachea, isLeft ? leftMain : rightMain, segmentCenter)
          if (curve) {
            routes.push(curve)
            routeBySegment.set(node.id, curve)
          }
        }
        setRouteCount(routes.length)

        const bounds = new THREE.Box3()
        for (const mesh of visibleMeshes) bounds.expandByObject(mesh)
        if (!bounds.isEmpty()) {
          const center = bounds.getCenter(new THREE.Vector3())
          const size = bounds.getSize(new THREE.Vector3())
          const radius = Math.max(size.x, size.y, size.z) * 0.62
          const dist = Math.max(0.35, radius / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)))
          orbitRestTarget.copy(center)
          orbitRestPos.set(center.x, center.y + radius * 0.08, center.z + dist * 1.15)
          camera.position.copy(orbitRestPos)
          controls.target.copy(orbitRestTarget)
          controls.minDistance = Math.max(0.08, radius * 0.35)
          controls.maxDistance = dist * 3
          controls.update()
        }

        if (routes.length) {
          const span = bounds.getSize(new THREE.Vector3()).length()
          particleGeometry = new THREE.SphereGeometry(Math.max(0.0025, span * 0.0085), 10, 10)
          particleMaterial = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.78 })
          particleMesh = new THREE.InstancedMesh(particleGeometry, particleMaterial, routes.length * PARTICLES_PER_ROUTE)
          scene.add(particleMesh)
        }

        setLoading(false)
      },
      undefined,
      () => {
        if (disposed) return
        setError('Could not load the respiratory 3D source geometry.')
        setLoading(false)
      },
    )

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const temp = new THREE.Object3D()
    const posVec = new THREE.Vector3()
    const lookVec = new THREE.Vector3()
    const tangentVec = new THREE.Vector3()
    const rightVec = new THREE.Vector3()
    const upVec = new THREE.Vector3(0, 1, 0)
    let raf = 0
    let inViewport = true
    let documentVisible = !document.hidden
    let lastTime = performance.now()
    const startTime = lastTime

    const render = (now: number) => {
      raf = 0
      const dtSec = Math.min(0.1, (now - lastTime) / 1000)
      lastTime = now
      const elapsed = (now - startTime) / 1000
      const visual = respiratoryFlowVisualState(elapsed, phaseRef.current)
      const isScope = cameraModeRef.current === 'bronchoscopy'
      const activeSeg = segmentRef.current
      const stenosis01 = stenosisRef.current / 100

      if (isScope && autoAdvanceRef.current && !reducedMotion) {
        const nextD = (depthRef.current + dtSec * 0.14) % 1
        depthRef.current = nextD
        setDepth01(Number(nextD.toFixed(3)))
      }

      for (const material of lungMaterials) {
        material.opacity = isScope ? 0.1 : 0.26
        material.emissive.setRGB(0.02, 0.22 * visual.lungEmphasis, 0.28 * visual.lungEmphasis)
        material.emissiveIntensity = 1
      }

      // Highlight targeted segmental bronchus & reflect stenosis Poiseuille resistance cue in colour
      for (const [segId, mats] of airwayMaterials.entries()) {
        const isTarget = segId === activeSeg
        for (const m of mats) {
          if (isTarget) {
            m.emissive.setRGB(0.15 + stenosis01 * 0.75, 0.55 * (1 - stenosis01 * 0.65), 0.72 * (1 - stenosis01 * 0.8))
            m.emissiveIntensity = 0.85
          } else {
            m.emissive.set(isScope ? 0x3b1d1d : 0x063f4d)
            m.emissiveIntensity = isScope ? 0.35 : 0.22
          }
        }
      }

      if (particleMesh && particleMaterial && routes.length) {
        particleMesh.visible = !isScope
        particleMaterial.opacity = reducedMotion ? 0.28 : visual.particleOpacity
        let instance = 0
        for (const route of routes) {
          for (let offset = 0; offset < PARTICLES_PER_ROUTE; offset++) {
            const base = phaseRef.current === 'exchange'
              ? (offset + 1) / (PARTICLES_PER_ROUTE + 1)
              : (visual.progress + offset / PARTICLES_PER_ROUTE) % 1
            temp.position.copy(route.getPointAt(base))
            temp.scale.setScalar(phaseRef.current === 'exchange' ? 0.72 : 1)
            temp.updateMatrix()
            particleMesh.setMatrixAt(instance++, temp.matrix)
          }
        }
        particleMesh.instanceMatrix.needsUpdate = true
      }

      const activeCurve = routeBySegment.get(activeSeg) ?? routes[0] ?? null
      if (isScope && activeCurve) {
        if (prevMode !== 'bronchoscopy') {
          controls.enabled = false
          camera.fov = 62
          camera.updateProjectionMatrix()
          prevMode = 'bronchoscopy'
        }
        const t = Math.max(0.02, Math.min(0.94, depthRef.current))
        activeCurve.getPointAt(t, posVec)
        activeCurve.getPointAt(Math.min(0.99, t + 0.05), lookVec)
        tangentVec.subVectors(lookVec, posVec).normalize()
        rightVec.crossVectors(tangentVec, upVec).normalize()
        if (tipYawRef.current !== 0) {
          lookVec.addScaledVector(rightVec, Math.sin(THREE.MathUtils.degToRad(tipYawRef.current)) * 0.02)
        }
        camera.position.copy(posVec)
        camera.lookAt(lookVec)
        scopeLight.position.copy(posVec)
        scopeLight.intensity = 2.4
      } else {
        if (prevMode === 'bronchoscopy') {
          controls.enabled = true
          camera.fov = 38
          camera.position.copy(orbitRestPos)
          controls.target.copy(orbitRestTarget)
          camera.updateProjectionMatrix()
          scopeLight.intensity = 0
          prevMode = 'orbit'
        }
        controls.update()
      }

      renderer.render(scene, camera)
      raf = requestAnimationFrame(render)
    }

    const start = () => {
      if (!raf && inViewport && documentVisible) raf = requestAnimationFrame(render)
    }
    const stop = () => {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
    }
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      inViewport = Boolean(entry?.isIntersecting)
      if (inViewport) start()
      else stop()
    }, { rootMargin: '128px' })
    intersectionObserver.observe(container)
    const onVisibility = () => {
      documentVisible = !document.hidden
      if (documentVisible) start()
      else stop()
    }
    document.addEventListener('visibilitychange', onVisibility)
    start()

    return () => {
      disposed = true
      stop()
      intersectionObserver.disconnect()
      resizeObserver.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      controls.dispose()
      particleGeometry?.dispose()
      particleMaterial?.dispose()
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.geometry.dispose()
        const material = mesh.material as THREE.Material | THREE.Material[]
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose())
        else material.dispose()
      })
      renderer.renderLists.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement)
    }
  }, [])

  return (
    <figure className="overflow-hidden rounded-2xl border border-cyan-300/20 bg-neutral-950" data-bronchoscopy-3d-studio>
      <div className="relative">
        <div ref={containerRef} style={{ height }} className="w-full" aria-hidden="true" />
        {cameraMode === 'bronchoscopy' && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: 'radial-gradient(circle at 50% 50%, transparent 44%, rgba(2,6,12,0.82) 76%, rgba(0,0,0,0.96) 100%)',
            }}
          />
        )}
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
          <span className="rounded-full border border-cyan-300/25 bg-black/70 px-3 py-1 text-[9px] font-black uppercase tracking-[0.14em] text-cyan-200 backdrop-blur">
            {cameraMode === 'bronchoscopy' ? `Bronchoscopy POV · ${telemetry.target.code} · ${telemetry.insertionCm} cm` : `${phase} · ${routeCount || '—'} source routes`}
          </span>
          {cameraMode === 'bronchoscopy' && (
            <span className="rounded-full border border-amber-300/30 bg-black/75 px-3 py-1 text-[9px] font-bold text-amber-200 backdrop-blur">
              {telemetry.landmarkLabel}
            </span>
          )}
        </div>
        {loading && !error && (
          <div className="absolute inset-0 flex items-center justify-center" role="status" aria-live="polite">
            <span className="text-xs font-semibold text-neutral-400">Loading respiratory source geometry…</span>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center p-4" role="alert">
            <span className="text-center text-xs font-semibold text-neutral-400">{error}</span>
          </div>
        )}
      </div>

      {/* Interactive Virtual Bronchoscopy & Poiseuille Resistance Dock */}
      <div className="space-y-2 border-t border-white/10 bg-black/50 p-3 text-xs text-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={cameraMode === 'orbit'}
            onClick={() => { setCameraMode('orbit'); setAutoAdvance(false) }}
            className={`min-h-[44px] rounded-xl border px-3 text-[11px] font-black ${cameraMode === 'orbit' ? 'border-cyan-400 bg-cyan-500/20 text-white' : 'border-white/15 bg-white/[.04] text-slate-300'}`}
          >
            External 3D Orbit
          </button>
          <button
            type="button"
            aria-pressed={cameraMode === 'bronchoscopy'}
            onClick={() => setCameraMode('bronchoscopy')}
            className={`min-h-[44px] rounded-xl border px-3 text-[11px] font-black ${cameraMode === 'bronchoscopy' ? 'border-amber-400 bg-amber-500/20 text-amber-100' : 'border-white/15 bg-white/[.04] text-slate-300'}`}
          >
            3D Bronchoscopy POV
          </button>
          <select
            aria-label="Target segmental bronchus"
            value={selectedSegmentId}
            onChange={(e) => setSelectedSegmentId(e.target.value)}
            className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 text-[11px] font-bold text-white"
          >
            {BRONCHOSCOPY_TARGETS.map((t) => (
              <option key={t.segmentId} value={t.segmentId}>
                {t.label} — {t.lobe}
              </option>
            ))}
          </select>
          {cameraMode === 'bronchoscopy' && (
            <button
              type="button"
              aria-pressed={autoAdvance}
              onClick={() => setAutoAdvance((v) => !v)}
              className="min-h-[44px] rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 text-[11px] font-black text-emerald-200"
            >
              {autoAdvance ? 'Pause Scope' : 'Auto-Advance'}
            </button>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          <label className="block rounded-xl border border-white/10 bg-white/[.03] px-2.5 py-2">
            <span className="flex justify-between text-[10px] font-bold text-slate-300">
              <span>Scope Depth</span>
              <span className="tabular-nums text-cyan-200">{Math.round(depth01 * 100)}% ({telemetry.insertionCm} cm)</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={depth01}
              onChange={(e) => setDepth01(Number(e.target.value))}
              aria-label="Bronchoscope insertion depth"
              className="mt-1 h-9 w-full accent-cyan-400"
            />
          </label>
          <label className="block rounded-xl border border-white/10 bg-white/[.03] px-2.5 py-2">
            <span className="flex justify-between text-[10px] font-bold text-slate-300">
              <span>Tip Deflection</span>
              <span className="tabular-nums text-cyan-200">{tipYawDeg > 0 ? `+${tipYawDeg}°` : `${tipYawDeg}°`}</span>
            </span>
            <input
              type="range"
              min={-30}
              max={30}
              step={1}
              value={tipYawDeg}
              onChange={(e) => setTipYawDeg(Number(e.target.value))}
              aria-label="Bronchoscope tip deflection"
              className="mt-1 h-9 w-full accent-amber-400"
            />
          </label>
          <label className="block rounded-xl border border-white/10 bg-white/[.03] px-2.5 py-2">
            <span className="flex justify-between text-[10px] font-bold text-slate-300">
              <span>Lumen Stenosis (Poiseuille 1/r⁴)</span>
              <span className="tabular-nums text-rose-300">{stenosisPct}% · {telemetry.poiseuilleResistanceRatio}× R</span>
            </span>
            <input
              type="range"
              min={0}
              max={65}
              step={1}
              value={stenosisPct}
              onChange={(e) => setStenosisPct(Number(e.target.value))}
              aria-label="Airway lumen stenosis percentage"
              className="mt-1 h-9 w-full accent-rose-400"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300">
          <span>Ref. lumen: <b>{telemetry.effectiveLumenMm} mm</b> · Relative laminar flow (ΔP fixed): <b>{telemetry.relativeFlowPct}%</b></span>
          <span className="font-mono text-slate-400">Mesh: {telemetry.boundSourceMeshes[0] ?? 'visceral.glb'}</span>
        </div>
      </div>

      <figcaption className="border-t border-white/10 px-3 py-2 text-[9px] leading-relaxed text-neutral-400">
        Source-geometry directional cue and endobronchial educational camera along trachea, carina, main and 18 segmental bronchi from visceral.glb. Particles and Poiseuille ratios illustrate airway physics only—not measured patient airflow or clinical bronchoscopy. Source meshes are not deformed to imitate breathing.
      </figcaption>
    </figure>
  )
}

export default RespiratoryFlow3D
