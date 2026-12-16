import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import {
  DEFAULT_LIFE_CONTROLS,
  LIFE_EDUCATION_QUIZZES,
  LIFE_EDUCATIONAL_SCENARIOS,
  LIFE_ORGANIZATION_LEVELS,
  solveLifeContinuum,
  type LifeContinuumControls,
  type LifeOrganizationLevelId,
} from '../../domains/body-exposure/engine/lifeOrganizationContinuum'
import { buatRendererAman, tandaiTanpaWebgl } from '../../lib/rendererAman'
import { mulaiLoopTerjaga, type LoopTerjaga } from '../../lib/loopRenderTerjaga'
import { buildLifeSpecimenScene, type BuiltLifeScene } from './lifeOrganization3DBuilder'

const STATUS_DOT: Record<'optimal' | 'stressed' | 'critical', string> = {
  optimal: 'bg-emerald-400',
  stressed: 'bg-amber-400',
  critical: 'bg-rose-400',
}

export function LifeOrganization3DStage() {
  const [levelId, setLevelId] = useState<LifeOrganizationLevelId>('cell')
  const [specimenByLevel, setSpecimenByLevel] = useState<Partial<Record<LifeOrganizationLevelId, string>>>({})
  const [controls, setControls] = useState<LifeContinuumControls>(() => ({ ...DEFAULT_LIFE_CONTROLS }))
  const [loadingAsset, setLoadingAsset] = useState(false)
  const [quizAnswers, setQuizAnswers] = useState<Partial<Record<LifeOrganizationLevelId, number>>>({})
  const [quizOpen, setQuizOpen] = useState(false)

  const activeLevel = useMemo(
    () => LIFE_ORGANIZATION_LEVELS.find((l) => l.id === levelId) ?? LIFE_ORGANIZATION_LEVELS[4]!,
    [levelId],
  )
  const activeSpecimenId = specimenByLevel[levelId] ?? activeLevel.specimens[0]!.id
  const activeSpecimen = useMemo(
    () => activeLevel.specimens.find((s) => s.id === activeSpecimenId) ?? activeLevel.specimens[0]!,
    [activeLevel, activeSpecimenId],
  )
  const activeQuiz = useMemo(
    () => LIFE_EDUCATION_QUIZZES.find((q) => q.levelId === levelId) ?? LIFE_EDUCATION_QUIZZES[0]!,
    [levelId],
  )
  const masteredCount = useMemo(
    () => LIFE_EDUCATION_QUIZZES.filter((q) => quizAnswers[q.levelId] === q.correctIndex).length,
    [quizAnswers],
  )

  const snapshot = useMemo(() => solveLifeContinuum(controls), [controls])
  const snapRef = useRef(snapshot)
  snapRef.current = snapshot

  const hostRef = useRef<HTMLDivElement | null>(null)
  const builtRef = useRef<BuiltLifeScene | null>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const renderer = buatRendererAman({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    if (!renderer) return tandaiTanpaWebgl(host)

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(host.clientWidth || 640, host.clientHeight || 440)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.18
    renderer.domElement.setAttribute('data-life-3d-canvas', 'v1')
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block'
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    sceneRef.current = scene

    const pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    const envTarget = pmrem.fromScene(room, 0.04)
    room.dispose()
    scene.environment = envTarget.texture
    scene.environmentIntensity = 0.88
    pmrem.dispose()

    const ambient = new THREE.AmbientLight(0xffffff, 0.36)
    const key = new THREE.DirectionalLight(0xfff6eb, 2.15)
    key.position.set(3.2, 4.2, 3.8)
    const fill = new THREE.DirectionalLight(0xdbeafe, 0.85)
    fill.position.set(-3.4, 1.5, -2.2)
    const rim = new THREE.DirectionalLight(0x67e8f9, 1.45)
    rim.position.set(-2.0, 2.8, -3.5)
    scene.add(ambient, key, fill, rim)

    const camera = new THREE.PerspectiveCamera(40, (host.clientWidth || 640) / (host.clientHeight || 440), 0.1, 60)
    camera.position.set(0, 0.75, 4.4)

    const orbit = new OrbitControls(camera, renderer.domElement)
    orbit.enableDamping = true
    orbit.dampingFactor = 0.06
    orbit.minDistance = 1.5
    orbit.maxDistance = 10

    const startTime = performance.now()
    let loop: LoopTerjaga | null = null
    const onLost = (ev: Event) => { ev.preventDefault(); loop?.kontekHilang() }
    renderer.domElement.addEventListener('webglcontextlost', onLost)

    loop = mulaiLoopTerjaga(host, () => {
      const t = (performance.now() - startTime) * 0.001
      builtRef.current?.update(t, snapRef.current)
      orbit.update()
      renderer.render(scene, camera)
    })

    const ro = new ResizeObserver(() => {
      const w = host.clientWidth || 640
      const h = host.clientHeight || 440
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    })
    ro.observe(host)

    return () => {
      ro.disconnect()
      renderer.domElement.removeEventListener('webglcontextlost', onLost)
      loop?.hentikan()
      if (builtRef.current) {
        scene.remove(builtRef.current.root)
        builtRef.current.dispose()
        builtRef.current = null
      }
      orbit.dispose()
      envTarget.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      sceneRef.current = null
    }
  }, [])

  const withheld = activeSpecimen.glbPath?.startsWith('bodyexposure/pediatric_')
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    if (builtRef.current) {
      scene.remove(builtRef.current.root)
      builtRef.current.dispose()
      builtRef.current = null
    }
    if (withheld) { setLoadingAsset(false); return }
    let alive = true
    const built = buildLifeSpecimenScene(
      levelId,
      activeSpecimen.id,
      activeSpecimen.glbPath,
      () => { if (alive) setLoadingAsset(false) },
      activeSpecimen.assetPath,
      activeSpecimen.tintHex,
    )
    setLoadingAsset(Boolean(built.isLoadingAsset))
    scene.add(built.root)
    builtRef.current = built
    return () => { alive = false }
  }, [levelId, activeSpecimen, withheld])

  const patchControls = (patch: Partial<LifeContinuumControls>) => {
    setControls((prev) => ({ ...prev, ...patch }))
  }

  const activeMetric = snapshot.levelMetrics[levelId]
  const chosenAnswer = quizAnswers[levelId]

  return (
    <section
      className="dark rounded-3xl border border-white/10 bg-slate-950 p-4 text-white sm:p-5"
      data-life-organization-3d="v1"
      data-active-life-level={levelId}
      aria-label="3D Biological Organization Continuum (12 Levels)"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-cyan-300">
            Tingkat Organisasi Kehidupan · 12-Level Real 3D Education Atlas
          </div>
          <h2 className="mt-1 text-lg font-extrabold tracking-tight text-white sm:text-xl">
            {activeLevel.rank}. {activeLevel.indonesianLabel} ({activeLevel.label}) · {activeLevel.scaleLabel}
          </h2>
          <p className="mt-1 text-xs text-slate-300">
            Dari kuantum, atom, molekul PDB/PubChem, organel, sel, 4 jaringan histologi, 10 organ, 10 sistem organ, demografi usia, populasi, ekosistem &amp; biosfer.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-expanded={quizOpen}
            onClick={() => setQuizOpen((v) => !v)}
            className="inline-flex min-h-11 items-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
          >
            Quiz Mastery ({masteredCount}/12)
          </button>
          <a
            href="#/fitness-hub?view=twin-studio"
            className="inline-flex min-h-11 items-center rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-bold text-slate-200 hover:bg-white/10"
          >
            CAD/CAE Twin
          </a>
          <a
            href="#/emr"
            className="inline-flex min-h-11 items-center rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
          >
            Open AI EMR ↗
          </a>
        </div>
      </div>

      {/* 12-Level Continuous Scale Rail */}
      <nav aria-label="12 Levels of Life Organization" className="mt-4 flex flex-wrap gap-1.5">
        {LIFE_ORGANIZATION_LEVELS.map((lvl) => {
          const active = lvl.id === levelId
          const st = snapshot.levelMetrics[lvl.id].status
          return (
            <button
              key={lvl.id}
              type="button"
              aria-pressed={active}
              data-life-level-btn={lvl.id}
              onClick={() => setLevelId(lvl.id)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                active
                  ? 'border-cyan-400 bg-cyan-500/20 text-white'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/25 hover:text-white'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${STATUS_DOT[st]}`} aria-hidden />
              <span>{lvl.rank}. {lvl.label}</span>
              <span className="text-slate-400">{lvl.scaleLabel}</span>
            </button>
          )
        })}
      </nav>

      {/* Unobstructed 3D Viewport + Docked Interactive Control & Educational Mastery Inspector */}
      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div
            className="relative overflow-hidden rounded-2xl border border-white/10"
            style={{ background: 'radial-gradient(circle at 50% 42%, #13233b 0%, #050914 78%)' }}
          >
            <div ref={hostRef} className="h-96 w-full sm:h-[460px]" />
            {withheld && (
              <p role="status" className="absolute inset-0 grid place-items-center bg-slate-950 p-4 text-sm text-white">
                Model ICRP 156 belum tersedia untuk distribusi publik.
              </p>
            )}
            {!withheld && loadingAsset && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center bg-slate-950/60 text-xs font-bold text-cyan-200">
                Loading source-backed 3D structure…
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {activeLevel.specimens.map((spec) => {
                const selected = spec.id === activeSpecimen.id
                return (
                  <button
                    key={spec.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSpecimenByLevel((prev) => ({ ...prev, [levelId]: spec.id }))}
                    className={`min-h-11 rounded-xl border px-3 text-xs font-bold transition ${
                      selected
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {spec.label}
                  </button>
                )
              })}
            </div>
            <span className="text-xs text-slate-400">Drag to orbit 360° · Scroll to zoom</span>
          </div>
        </div>

        <aside className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 lg:col-span-5">
          <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                Live State · {activeSpecimen.label}
              </span>
              <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-bold text-emerald-300">
                {activeMetric.headline}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-200">{activeSpecimen.subtitle}</p>
            <p className="mt-1 text-xs text-slate-400">{activeMetric.detail}</p>
          </div>

          {quizOpen && (
            <div className="rounded-xl border border-emerald-400/30 bg-slate-900/90 p-3 text-xs" data-life-quiz-panel="v1">
              <div className="font-bold text-emerald-300">Mechanism Self-Check · Level {activeLevel.rank}</div>
              <p className="mt-1 text-white">{activeQuiz.question}</p>
              <div className="mt-2 flex flex-col gap-1.5">
                {activeQuiz.choices.map((ch, idx) => {
                  const picked = chosenAnswer === idx
                  const correct = idx === activeQuiz.correctIndex
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setQuizAnswers((prev) => ({ ...prev, [levelId]: idx }))}
                      className={`min-h-10 rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                        picked && correct
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                          : picked
                            ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                            : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {ch}
                    </button>
                  )
                })}
              </div>
              {chosenAnswer !== undefined && (
                <p className="mt-2 text-slate-300">
                  <strong className={chosenAnswer === activeQuiz.correctIndex ? 'text-emerald-300' : 'text-amber-300'}>
                    {chosenAnswer === activeQuiz.correctIndex ? 'Correct: ' : 'Key Mechanism: '}
                  </strong>
                  {activeQuiz.explanation}
                </p>
              )}
            </div>
          )}

          <div className="grid gap-2 text-xs">
            <div className="rounded-xl border border-white/10 bg-slate-900/70 p-2.5">
              <div className="font-bold text-emerald-300">↑ Upward Integration</div>
              <div className="mt-0.5 text-slate-300">{activeLevel.upwardCoupling}</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900/70 p-2.5">
              <div className="font-bold text-amber-300">↓ Downward Mechanism</div>
              <div className="mt-0.5 text-slate-300">{activeLevel.downwardCoupling}</div>
            </div>
          </div>

          {/* 5 Guided Cross-Scale Learning Experiments + Live Editable Sliders */}
          <div className="rounded-xl border border-white/10 bg-slate-900/80 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-white">
                Guided Lab &amp; Live Simulation
              </span>
              <button
                type="button"
                onClick={() => setControls({ ...DEFAULT_LIFE_CONTROLS })}
                className="min-h-8 rounded-lg border border-white/15 px-2.5 text-xs font-bold text-cyan-300 hover:bg-white/10"
              >
                Reset
              </button>
            </div>
            <div className="mb-2.5 flex flex-wrap gap-1">
              {LIFE_EDUCATIONAL_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  title={sc.summary}
                  onClick={() => setControls({ ...DEFAULT_LIFE_CONTROLS, ...sc.controls })}
                  className="min-h-8 rounded-lg border border-white/15 bg-white/5 px-2 text-xs font-semibold text-slate-200 hover:border-cyan-400/50 hover:text-white"
                >
                  {sc.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {([
                { key: 'heartRate', label: 'Heart Rate', min: 40, max: 185, step: 1, val: controls.heartRate, set: (v: number) => patchControls({ heartRate: v }) },
                { key: 'respRate', label: 'Resp Rate', min: 8, max: 40, step: 1, val: controls.respRate, set: (v: number) => patchControls({ respRate: v }) },
                { key: 'fio2Pct', label: 'Inspired O₂', min: 15, max: 100, step: 1, val: controls.fio2Pct, set: (v: number) => patchControls({ fio2Pct: v }) },
                { key: 'pm25UgM3', label: 'PM2.5 Air', min: 0, max: 280, step: 10, val: controls.pm25UgM3, set: (v: number) => patchControls({ pm25UgM3: v }) },
                { key: 'altitudeM', label: 'Altitude', min: 0, max: 5000, step: 250, val: controls.altitudeM, set: (v: number) => patchControls({ altitudeM: v }) },
                { key: 'ambientTempC', label: 'Env Temp', min: 5, max: 44, step: 1, val: controls.ambientTempC, set: (v: number) => patchControls({ ambientTempC: v }) },
                { key: 'r0Transmission', label: 'Cohort R₀', min: 0.5, max: 5.5, step: 0.1, val: controls.r0Transmission, set: (v: number) => patchControls({ r0Transmission: v }) },
                { key: 'globalDeltaTempC', label: 'Global ΔT', min: 0.5, max: 4.0, step: 0.1, val: controls.globalDeltaTempC, set: (v: number) => patchControls({ globalDeltaTempC: v }) },
              ]).map((c) => (
                <label key={c.key} className="flex flex-col gap-1 text-xs text-slate-300">
                  <span className="flex items-center justify-between gap-1">
                    <span>{c.label}</span>
                    <input
                      type="number"
                      aria-label={`${c.label} value`}
                      min={c.min}
                      max={c.max}
                      step={c.step}
                      value={c.val}
                      onChange={(e) => {
                        const n = Number(e.target.value)
                        if (Number.isFinite(n)) c.set(Math.min(c.max, Math.max(c.min, n)))
                      }}
                      className="w-16 rounded border border-white/15 bg-slate-950 px-1.5 py-0.5 text-right font-bold text-white"
                    />
                  </span>
                  <input
                    type="range"
                    aria-label={c.label}
                    min={c.min}
                    max={c.max}
                    step={c.step}
                    value={c.val}
                    onChange={(e) => c.set(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </label>
              ))}
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Educational 3D biophysics, RCSB PDB, NIH PubChem &amp; Z-Anatomy reference continuum (`clinically_reviewed=false`). Not a patient-specific diagnostic scan.
          </p>
        </aside>
      </div>
    </section>
  )
}

export default LifeOrganization3DStage
