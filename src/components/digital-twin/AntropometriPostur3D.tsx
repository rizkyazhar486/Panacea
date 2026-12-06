// Interactive 3D Anthropometric Body Morphing & Static Spinal Posture Biomechanics Studio.
// Lazy-loaded inside BodyComposition so shared boot bundles stay at 0 B extra cost.
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import {
  evaluateAnthropometryAndPosture,
  type Anthropometry3DGeometry,
  type BiologicalSex,
  type PostureCameraPreset,
} from '../../lib/pencitraan/antropometriPostur3d'

interface Props {
  sex: BiologicalSex
  heightCm: number
  weightKg: number
  ageYears: number
  waistCm: number
  hipCm: number
  neckCm: number
  bodyFatPct?: number | null
  skeletalMuscleKg?: number | null
}

interface PostureState {
  forwardHeadDeg: number
  trunkFlexionDeg: number
  shoulderTiltDeg: number
  pelvicObliquityDeg: number
  kneeValgusDeg: number
}

const POSTURE_PRESETS: Record<'neutral' | 'desk_neck' | 'stooped_load', { label: string; state: PostureState }> = {
  neutral: {
    label: 'Neutral Plumb',
    state: { forwardHeadDeg: 4, trunkFlexionDeg: 2, shoulderTiltDeg: 0, pelvicObliquityDeg: 0, kneeValgusDeg: 0 },
  },
  desk_neck: {
    label: 'Forward Head (35°)',
    state: { forwardHeadDeg: 35, trunkFlexionDeg: 10, shoulderTiltDeg: 2.5, pelvicObliquityDeg: 1.5, kneeValgusDeg: 2 },
  },
  stooped_load: {
    label: 'Trunk Flexion (38°)',
    state: { forwardHeadDeg: 25, trunkFlexionDeg: 38, shoulderTiltDeg: -1.5, pelvicObliquityDeg: 2, kneeValgusDeg: 4 },
  },
}

function buildLoftedTorsoGeometry(geom: Anthropometry3DGeometry): THREE.BufferGeometry {
  const radialSegs = 40
  const levels = geom.torsoLevels
  const positions: number[] = []
  const indices: number[] = []

  for (const lv of levels) {
    for (let i = 0; i <= radialSegs; i++) {
      const a = (i / radialSegs) * Math.PI * 2
      const x = lv.xOffsetMeters + Math.cos(a) * lv.rxMeters
      const z = lv.zOffsetMeters + Math.sin(a) * lv.rzMeters
      positions.push(x, lv.yMeters, z)
    }
  }

  const stride = radialSegs + 1
  for (let row = 0; row < levels.length - 1; row++) {
    for (let col = 0; col < radialSegs; col++) {
      const a = row * stride + col
      const b = a + 1
      const c = (row + 1) * stride + col
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  out.setIndex(indices)
  out.computeVertexNormals()
  return out
}

function makeLimbSegment(
  start: THREE.Vector3,
  end: THREE.Vector3,
  rTop: number,
  rBot: number,
  mat: THREE.Material,
  geometries: THREE.BufferGeometry[],
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(end, start)
  const len = Math.max(0.02, dir.length())
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, 20)
  geometries.push(geo)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.copy(start).add(end).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
  return mesh
}

function positionCamera(camera: THREE.PerspectiveCamera, controls: OrbitControls, preset: PostureCameraPreset, hM: number) {
  const midY = hM * 0.52
  const dist = hM * 1.48
  controls.target.set(0, midY, 0)
  if (preset === 'anterior') camera.position.set(0, midY + 0.06, dist)
  else if (preset === 'posterior') camera.position.set(0, midY + 0.06, -dist)
  else if (preset === 'left_lateral') camera.position.set(-dist, midY + 0.06, 0)
  else camera.position.set(dist, midY + 0.06, 0)
  camera.lookAt(0, midY, 0)
  controls.update()
}

export default function AntropometriPostur3D(props: Props) {
  const [posture, setPosture] = useState<PostureState>(POSTURE_PRESETS.neutral.state)
  const [cameraPreset, setCameraPreset] = useState<PostureCameraPreset>('anterior')
  const [showRings, setShowRings] = useState(true)
  const [showPlumb, setShowPlumb] = useState(true)
  const [webglError, setWebglError] = useState<string | null>(null)

  const hostRef = useRef<HTMLDivElement | null>(null)
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer
    scene: THREE.Scene
    camera: THREE.PerspectiveCamera
    controls: OrbitControls
    bodyGroup: THREE.Group
    ownedGeos: THREE.BufferGeometry[]
    ownedMats: THREE.Material[]
  } | null>(null)

  const evalResult = useMemo(
    () =>
      evaluateAnthropometryAndPosture({
        sex: props.sex,
        heightCm: props.heightCm,
        weightKg: props.weightKg,
        ageYears: props.ageYears,
        waistCm: props.waistCm,
        hipCm: props.hipCm,
        neckCm: props.neckCm,
        bodyFatPct: props.bodyFatPct,
        skeletalMuscleKg: props.skeletalMuscleKg,
        ...posture,
      }),
    [
      props.sex,
      props.heightCm,
      props.weightKg,
      props.ageYears,
      props.waistCm,
      props.hipCm,
      props.neckCm,
      props.bodyFatPct,
      props.skeletalMuscleKg,
      posture,
    ],
  )

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
    } catch {
      setWebglError('WebGL context unavailable on this device; biometric and spinal load calculations remain active below.')
      return
    }
    setWebglError(null)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(el.clientWidth || 420, 360)
    renderer.setClearColor(0x060b12, 1)
    el.innerHTML = ''
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(38, (el.clientWidth || 420) / 360, 0.05, 25)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 0.9
    controls.maxDistance = 4.5

    scene.add(new THREE.AmbientLight(0xdbeafe, 0.72))
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15)
    keyLight.position.set(1.8, 2.8, 2.4)
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0x22d3ee, 0.65)
    rimLight.position.set(-2.2, 1.8, -1.8)
    scene.add(rimLight)

    // Calibrated floor grid (10 cm minor grid cells)
    const grid = new THREE.GridHelper(2.0, 20, 0x0ea5e9, 0x1e293b)
    scene.add(grid)

    const bodyGroup = new THREE.Group()
    scene.add(bodyGroup)

    sceneRef.current = { renderer, scene, camera, controls, bodyGroup, ownedGeos: [], ownedMats: [] }
    positionCamera(camera, controls, 'anterior', props.heightCm / 100)

    const ro = new ResizeObserver(() => {
      const w = el.clientWidth || 420
      camera.aspect = w / 360
      camera.updateProjectionMatrix()
      renderer.setSize(w, 360)
    })
    ro.observe(el)

    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      controls.update()
      renderer.render(scene, camera)
    }
    tick()

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      if (sceneRef.current) {
        for (const g of sceneRef.current.ownedGeos) g.dispose()
        for (const m of sceneRef.current.ownedMats) m.dispose()
      }
      grid.geometry.dispose()
      if (Array.isArray(grid.material)) grid.material.forEach((m) => m.dispose())
      else grid.material.dispose()
      renderer.dispose()
      sceneRef.current = null
    }
  }, [])

  // Rebuild parametric anatomical body mesh + measurement rings + plumb line on any anthropometric or posture change
  useEffect(() => {
    const ctx = sceneRef.current
    if (!ctx || !evalResult.ok) return
    const { bodyGroup } = ctx
    bodyGroup.clear()
    for (const g of ctx.ownedGeos) g.dispose()
    for (const m of ctx.ownedMats) m.dispose()
    ctx.ownedGeos = []
    ctx.ownedMats = []

    const geom = evalResult.geometry
    const hM = geom.heightMeters

    const skinMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x082f49,
      emissiveIntensity: 0.35,
      roughness: 0.42,
      metalness: 0.18,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    })
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      wireframe: true,
      transparent: true,
      opacity: 0.14,
    })
    const ringMat = new THREE.LineBasicMaterial({ color: 0x34d399 })
    const plumbIdealMat = new THREE.LineBasicMaterial({ color: 0x10b981 })
    const plumbActualMat = new THREE.LineBasicMaterial({
      color: evalResult.lumbar.riskBand === 'exceeds_niosh_3400N' ? 0xf43f5e : 0xf59e0b,
    })
    ctx.ownedMats.push(skinMat, wireMat, ringMat, plumbIdealMat, plumbActualMat)

    // Lofted torso matching measured Waist / Hip / Neck circumferences
    const torsoGeo = buildLoftedTorsoGeometry(geom)
    ctx.ownedGeos.push(torsoGeo)
    bodyGroup.add(new THREE.Mesh(torsoGeo, skinMat))
    bodyGroup.add(new THREE.Mesh(torsoGeo, wireMat))

    // Cranium ellipsoid shifted by C7 flexion angle
    const headGeo = new THREE.SphereGeometry(1, 24, 18)
    headGeo.scale(geom.headRadii[0], geom.headRadii[1], geom.headRadii[2])
    ctx.ownedGeos.push(headGeo)
    const headMesh = new THREE.Mesh(headGeo, skinMat)
    headMesh.position.set(geom.headCenter[0], geom.headCenter[1], geom.headCenter[2])
    bodyGroup.add(headMesh)

    // Shoulder & hip joint anchors incorporating frontal tilts
    const shoulderLevel = geom.torsoLevels.find((l) => l.id === 'shoulder_base')!
    const hipLevel = geom.torsoLevels.find((l) => l.id === 'hip')!
    const shDy = Math.sin(geom.shoulderTiltRad) * geom.shoulderHalfSpanM
    const hipHalfX = hipLevel.rxMeters * 0.52
    const hipDy = Math.sin(geom.pelvicObliquityRad) * hipHalfX

    for (const side of [-1, 1] as const) {
      const shoulder = new THREE.Vector3(
        shoulderLevel.xOffsetMeters + side * geom.shoulderHalfSpanM,
        shoulderLevel.yMeters + side * shDy,
        shoulderLevel.zOffsetMeters,
      )
      const elbow = new THREE.Vector3(
        shoulder.x + side * 0.035 * hM,
        0.63 * hM + side * shDy,
        shoulder.z + 0.015,
      )
      const wrist = new THREE.Vector3(
        elbow.x + side * 0.015 * hM,
        0.48 * hM + side * shDy,
        elbow.z + 0.025,
      )
      bodyGroup.add(makeLimbSegment(shoulder, elbow, geom.upperArmRadiusM, geom.upperArmRadiusM * 0.84, skinMat, ctx.ownedGeos))
      bodyGroup.add(makeLimbSegment(elbow, wrist, geom.upperArmRadiusM * 0.80, geom.upperArmRadiusM * 0.62, skinMat, ctx.ownedGeos))

      // Lower limbs with bilateral valgus/varus Q-angle offset at knee
      const hip = new THREE.Vector3(side * hipHalfX, 0.51 * hM + side * hipDy, 0)
      const kneeInward = Math.sin(geom.kneeValgusRad) * (0.23 * hM)
      const knee = new THREE.Vector3(side * Math.max(0.035, hipHalfX * 0.88 - kneeInward), 0.275 * hM, 0.008)
      const ankle = new THREE.Vector3(side * hipHalfX * 0.82, 0.042 * hM, 0)
      bodyGroup.add(makeLimbSegment(hip, knee, geom.thighRadiusM, geom.thighRadiusM * 0.72, skinMat, ctx.ownedGeos))
      bodyGroup.add(makeLimbSegment(knee, ankle, geom.calfRadiusM, geom.calfRadiusM * 0.58, skinMat, ctx.ownedGeos))
    }

    // Visbody-style glowing circumferential laser caliper rings
    if (showRings) {
      for (const ring of geom.ringLevels) {
        const pts: THREE.Vector3[] = []
        const pad = 1.045
        for (let i = 0; i <= 48; i++) {
          const a = (i / 48) * Math.PI * 2
          pts.push(new THREE.Vector3(
            Math.cos(a) * ring.rxMeters * pad,
            ring.yMeters,
            ring.zOffsetMeters + Math.sin(a) * ring.rzMeters * pad,
          ))
        }
        const rGeo = new THREE.BufferGeometry().setFromPoints(pts)
        ctx.ownedGeos.push(rGeo)
        bodyGroup.add(new THREE.Line(rGeo, ringMat))
      }
    }

    // Ideal vertical plumb line vs actual spinal/cranial center-of-mass trajectory
    if (showPlumb) {
      const idealGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, hM * 1.03, 0),
      ])
      ctx.ownedGeos.push(idealGeo)
      bodyGroup.add(new THREE.Line(idealGeo, plumbIdealMat))

      const waistLv = geom.torsoLevels.find((l) => l.id === 'waist')!
      const c7Lv = geom.torsoLevels.find((l) => l.id === 'neck_base')!
      const actualGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.04 * hM, 0),
        new THREE.Vector3(0, hipLevel.yMeters, hipLevel.zOffsetMeters),
        new THREE.Vector3(waistLv.xOffsetMeters, waistLv.yMeters, waistLv.zOffsetMeters),
        new THREE.Vector3(c7Lv.xOffsetMeters, c7Lv.yMeters, c7Lv.zOffsetMeters),
        new THREE.Vector3(geom.headCenter[0], geom.headCenter[1], geom.headCenter[2]),
      ])
      ctx.ownedGeos.push(actualGeo)
      bodyGroup.add(new THREE.Line(actualGeo, plumbActualMat))
    }
  }, [evalResult, showRings, showPlumb])

  useEffect(() => {
    const ctx = sceneRef.current
    if (!ctx) return
    positionCamera(ctx.camera, ctx.controls, cameraPreset, props.heightCm / 100)
  }, [cameraPreset, props.heightCm])

  if (!evalResult.ok) {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 text-xs text-amber-200">
        3D anthropometric morphing requires valid human height, weight, age, waist, hip, and neck measurements ({evalResult.error}).
      </div>
    )
  }

  const { metrics, cervical, lumbar, geometry } = evalResult

  return (
    <section
      data-body-3d-anthropometry-studio="v1"
      className="space-y-3 rounded-2xl border border-cyan-500/30 bg-neutral-950 p-4 text-slate-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-cyan-300">
            3D Anthropometric Morph · Static Spinal Biomechanics · Estimated (Non-Optical)
          </div>
          <h3 className="text-base font-extrabold text-white">
            Parametric 3D Body Scanner &amp; Plumb-Line Posture Lab
          </h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            ['anterior', 'Anterior'],
            ['posterior', 'Posterior'],
            ['left_lateral', 'Left Side'],
            ['right_lateral', 'Right Side'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCameraPreset(id)}
              className={`min-h-11 rounded-lg border px-2.5 text-xs font-bold ${
                cameraPreset === id
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                  : 'border-white/15 bg-white/5 text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-300">
        {evalResult.epistemicNotice}
      </p>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-6">
          <div className="relative overflow-hidden rounded-xl border border-cyan-500/25 bg-[#060b12]">
            {webglError ? (
              <div className="flex h-[360px] items-center justify-center p-4 text-center text-xs text-amber-300">
                {webglError}
              </div>
            ) : (
              <div ref={hostRef} className="h-[360px] w-full" aria-label="Interactive 3D anthropometric body morph viewport" />
            )}
            <div className="pointer-events-none absolute left-2.5 top-2.5 rounded-lg bg-black/70 px-2.5 py-1 font-mono text-[10px] text-cyan-200">
              {props.heightCm} cm · {props.weightKg} kg · Waist {props.waistCm} cm · Hip {props.hipCm} cm
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(POSTURE_PRESETS) as Array<keyof typeof POSTURE_PRESETS>).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setPosture(POSTURE_PRESETS[k].state)}
                className="min-h-11 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-slate-200 hover:border-cyan-400/50"
              >
                {POSTURE_PRESETS[k].label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowRings((v) => !v)}
              className="min-h-11 rounded-lg border border-emerald-500/35 bg-emerald-950/50 px-2.5 text-xs font-semibold text-emerald-200"
            >
              {showRings ? 'Hide Caliper Rings' : 'Show Caliper Rings'}
            </button>
            <button
              type="button"
              onClick={() => setShowPlumb((v) => !v)}
              className="min-h-11 rounded-lg border border-amber-500/35 bg-amber-950/50 px-2.5 text-xs font-semibold text-amber-200"
            >
              {showPlumb ? 'Hide Plumb Line' : 'Show Plumb Line'}
            </button>
          </div>
        </div>

        <div className="space-y-3 lg:col-span-6">
          {/* Calibrated anthropometric metrics */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-white/[.04] p-2.5">
              <span className="block text-[10px] uppercase text-slate-400">BSA (Du Bois / Mosteller)</span>
              <b className="font-mono text-sm text-white">{metrics.bsaDuBoisM2.toFixed(2)} / {metrics.bsaMostellerM2.toFixed(2)} m²</b>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[.04] p-2.5">
              <span className="block text-[10px] uppercase text-slate-400">FFMI (Normalized)</span>
              <b className="font-mono text-sm text-cyan-200">{metrics.ffmi.toFixed(1)} ({metrics.ffmiNormalized.toFixed(1)})</b>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[.04] p-2.5">
              <span className="block text-[10px] uppercase text-slate-400">WHtR (NICE NG246)</span>
              <b className={`font-mono text-sm ${metrics.whtrBand === 'healthy' ? 'text-emerald-300' : metrics.whtrBand === 'increased' ? 'text-amber-300' : 'text-rose-300'}`}>
                {metrics.whtr.toFixed(3)} ({metrics.whtrBand})
              </b>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[.04] p-2.5">
              <span className="block text-[10px] uppercase text-slate-400">ABSI (Krakauer 2012)</span>
              <b className="font-mono text-sm text-white">{metrics.absi.toFixed(4)}</b>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[.04] p-2.5">
              <span className="block text-[10px] uppercase text-slate-400">C7 Cervical Load</span>
              <b className="font-mono text-sm text-amber-200">{cervical.c7CompressiveLoadN.toFixed(0)} N ({cervical.effectiveHeadMassKgEq.toFixed(1)} kg-eq)</b>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[.04] p-2.5">
              <span className="block text-[10px] uppercase text-slate-400">L4-L5 Compression</span>
              <b className={`font-mono text-sm ${lumbar.riskBand === 'exceeds_niosh_3400N' ? 'text-rose-300' : lumbar.riskBand === 'elevated' ? 'text-amber-300' : 'text-emerald-300'}`}>
                {lumbar.l4l5CompressiveForceN.toFixed(0)} N ({lumbar.nioshActionLimitPct.toFixed(0)}% NIOSH)
              </b>
            </div>
          </div>

          {/* Interactive Posture & Alignment Sliders */}
          <div className="space-y-2 rounded-xl border border-white/10 bg-white/[.03] p-3">
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Interactive Posture Biomechanics Controls
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="flex justify-between"><span>Forward Head (C7)</span><b className="font-mono text-cyan-200">{posture.forwardHeadDeg}° · {cervical.tragusPlumbOffsetMm.toFixed(0)} mm</b></span>
                <input type="range" min={0} max={60} step={1} value={posture.forwardHeadDeg} onChange={(e) => setPosture((p) => ({ ...p, forwardHeadDeg: Number(e.target.value) }))} className="mt-1 w-full accent-cyan-400" />
              </label>
              <label className="block text-xs">
                <span className="flex justify-between"><span>Trunk Flexion (L4-L5)</span><b className="font-mono text-amber-200">{posture.trunkFlexionDeg}° · {lumbar.c7S1PlumbOffsetMm.toFixed(0)} mm</b></span>
                <input type="range" min={0} max={60} step={1} value={posture.trunkFlexionDeg} onChange={(e) => setPosture((p) => ({ ...p, trunkFlexionDeg: Number(e.target.value) }))} className="mt-1 w-full accent-amber-400" />
              </label>
              <label className="block text-xs">
                <span className="flex justify-between"><span>Shoulder Tilt</span><b className="font-mono text-slate-200">{posture.shoulderTiltDeg}° · Δ{geometry.shoulderHeightDiffMm.toFixed(0)} mm</b></span>
                <input type="range" min={-12} max={12} step={0.5} value={posture.shoulderTiltDeg} onChange={(e) => setPosture((p) => ({ ...p, shoulderTiltDeg: Number(e.target.value) }))} className="mt-1 w-full accent-emerald-400" />
              </label>
              <label className="block text-xs">
                <span className="flex justify-between"><span>Pelvic Obliquity</span><b className="font-mono text-slate-200">{posture.pelvicObliquityDeg}° · Δ{geometry.asisHeightDiffMm.toFixed(0)} mm</b></span>
                <input type="range" min={-12} max={12} step={0.5} value={posture.pelvicObliquityDeg} onChange={(e) => setPosture((p) => ({ ...p, pelvicObliquityDeg: Number(e.target.value) }))} className="mt-1 w-full accent-emerald-400" />
              </label>
              <label className="block text-xs sm:col-span-2">
                <span className="flex justify-between"><span>Knee Valgus (+) / Varus (−)</span><b className="font-mono text-slate-200">{posture.kneeValgusDeg}°</b></span>
                <input type="range" min={-12} max={12} step={0.5} value={posture.kneeValgusDeg} onChange={(e) => setPosture((p) => ({ ...p, kneeValgusDeg: Number(e.target.value) }))} className="mt-1 w-full accent-cyan-400" />
              </label>
            </div>
          </div>

          {/* 3D Ring Caliper Telemetry */}
          <div className="grid grid-cols-4 gap-1.5 font-mono text-[11px]">
            {geometry.ringLevels.map((r) => (
              <div key={r.id} className="rounded-lg border border-emerald-500/25 bg-emerald-950/30 px-2 py-1.5 text-center">
                <span className="block text-[9.5px] uppercase text-emerald-300">{r.label}</span>
                <b className="text-white">{r.circumferenceCm.toFixed(1)} cm</b>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
