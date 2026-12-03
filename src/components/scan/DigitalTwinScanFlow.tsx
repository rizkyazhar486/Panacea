import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useOptionalStore } from '../../lib/store'
import { readUnifiedLocalVitals } from '../../domains/identity/localRecovery'
import { evaluateGtaCharacterPersonification } from '../../domains/character/index.ts'
import {
  ATTRIBUTE_PROVENANCE_META,
  REAL_WORLD_CAE_SCENARIOS,
  TARGET_ARCHETYPES,
  buildParametricAnatomicalCad,
  evaluateArchetypeComparison,
  evaluateRealWorldPhysiologyCae,
  type RealWorldCaeCondition,
  type RealWorldCaeScenarioId,
  type TargetArchetypeId,
} from '../../domains/body-exposure/biomedicalCadCaeEngine'
import { evaluateOpticalSkinScan } from '../../domains/scan/index.ts'
import {
  evaluateOsaSleepMonitor,
  evaluateQeegBrainScan,
  type EegDeviceVendor,
} from '../../domains/neuro/index.ts'
import { computeOneWayAnova, computeRepeatedMeasuresAnova } from '../../domains/analytics/index.ts'
import { InfoDisclosure } from '../ui/InfoDisclosure'
import { triggerSafeBrowserDownload } from '../sync/autoExportBrowserAdapter'
import { sanitizeExportFilename, sha256Hex } from '../../lib/export/autoExportEngine'

const ComputationalSolversLabPanel = lazy(() => import('./ComputationalSolversLabPanel'))

type ScanTab = 'builder' | 'cad' | 'skin' | 'neuro' | 'anova'
type ScanStep = 0 | 1 | 2 | 3

const SCAN_STEPS: readonly { readonly id: ScanStep; readonly label: string }[] = [
  { id: 0, label: 'Center Face' },
  { id: 1, label: 'Turn Left' },
  { id: 2, label: 'Turn Right' },
  { id: 3, label: 'Full Body 360°' },
]

const EEG_DEVICES: readonly { readonly id: EegDeviceVendor; readonly label: string }[] = [
  { id: 'muse', label: 'Muse' },
  { id: 'emotiv', label: 'Emotiv' },
  { id: 'dreem', label: 'Dreem' },
  { id: 'neurosity', label: 'Neurosity' },
  { id: 'csv_edf_import', label: 'CSV / EDF' },
]

function radarPolygon(vals: readonly number[], cx: number, cy: number, maxR: number): string {
  return vals
    .map((v, idx) => {
      const angle = (idx / vals.length) * Math.PI * 2 - Math.PI / 2
      const r = (Math.max(0, Math.min(100, v)) / 100) * maxR
      return `${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`
    })
    .join(' ')
}

export function DigitalTwinScanFlow({
  initialTab = 'builder',
  headerBadge,
}: {
  readonly initialTab?: ScanTab
  readonly headerBadge?: ReactNode
}) {
  const store = useOptionalStore()
  const account = store?.account ?? null
  const patient = store?.activePatient ?? null
  const vitals = useMemo(() => readUnifiedLocalVitals(account, { patient }), [account, patient])

  const [tab, setTab] = useState<ScanTab>(initialTab)
  const [step, setStep] = useState<ScanStep>(0)
  const [capturedSteps, setCapturedSteps] = useState<number[]>([])
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraStatus, setCameraStatus] = useState('Ready')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  // Builder / Archetype & honest data-provenance state
  const [archetypeId, setArchetypeId] = useState<TargetArchetypeId>('longevity_lean')
  const [compareTarget, setCompareTarget] = useState(true)
  const [previewSimulation, setPreviewSimulation] = useState(false)

  // CAD (3D parametric geometry) + CAE (real-world physiological validation) state
  const [cadView, setCadView] = useState<'cad' | 'cae' | 'anatomy'>('cae')
  const [cadHeightCm, setCadHeightCm] = useState<number>(() => vitals.heightCm ?? 173)
  const [cadWeightKg, setCadWeightKg] = useState<number>(() => vitals.weightKg ?? 68)
  const [cadBodyFatPct, setCadBodyFatPct] = useState<number>(() => vitals.bodyFatPct ?? 17)
  const [cadKyphosisDeg, setCadKyphosisDeg] = useState<number>(30)
  const [caeScenarioId, setCaeScenarioId] = useState<RealWorldCaeScenarioId>('baseline_rest')
  const [caeCondition, setCaeCondition] = useState<RealWorldCaeCondition>(() => REAL_WORLD_CAE_SCENARIOS[0].condition)

  // Skin Digital Twin Camera & Optical ROI state (fail-closed until user captures)
  const [skinFacing, setSkinFacing] = useState<'environment' | 'user'>('environment')
  const [skinCameraActive, setSkinCameraActive] = useState(false)
  const [skinCameraStatus, setSkinCameraStatus] = useState('Camera idle — start camera or capture photo')
  const [skinOptical, setSkinOptical] = useState<{
    meanLuminance01: number; toneStdDev01: number; redGreenDelta: number
    edgeEnergy01: number; pigmentContrast01: number; specularUniformity01: number
  } | null>(null)
  const [skinSourceKind, setSkinSourceKind] = useState<'none' | 'live_camera' | 'uploaded_photo' | 'calibration_fixture'>('none')
  const [skinPreviewUrl, setSkinPreviewUrl] = useState<string | null>(null)
  const skinVideoRef = useRef<HTMLVideoElement | null>(null)
  const skinStreamRef = useRef<MediaStream | null>(null)
  const skinFileRef = useRef<HTMLInputElement | null>(null)

  // Neuro qEEG + OSA state (raw strings: blank never coerced to 0)
  const [eegDevice, setEegDevice] = useState<EegDeviceVendor>('muse')
  const [ahiInput, setAhiInput] = useState<string>('3.8')
  const [spo2NadirInput, setSpo2NadirInput] = useState<string>('94')

  // ANOVA mode
  const [anovaMode, setAnovaMode] = useState<'longitudinal' | 'bilateral'>('longitudinal')

  const profileKey = account?.email ? account.email.split('@')[0] : 'guest'
  const mrn = patient?.mrn || 'LOCAL'

  // Stop camera stream on unmount
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      skinStreamRef.current?.getTracks().forEach((t) => t.stop())
      skinStreamRef.current = null
    }
  }, [])

  const toggleCamera = async () => {
    if (cameraActive) {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      setCameraActive(false)
      setCameraStatus('Stopped')
      return
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('No camera · Manual capture active')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => {})
      }
      setCameraActive(true)
      setCameraStatus('Live')
    } catch {
      setCameraStatus('Permission denied · Calibration mode')
    }
  }

  const captureStep = () => {
    setCapturedSteps((prev) => (prev.includes(step) ? prev : [...prev, step]))
    setStep((cur) => (cur < 3 ? ((cur + 1) as ScanStep) : 0))
  }

  const decodeOpticalRoi = (source: CanvasImageSource, w: number, h: number) => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128
    const ctx = c.getContext('2d'); if (!ctx || w <= 0 || h <= 0) return null
    const side = Math.min(w, h)
    ctx.drawImage(source, Math.max(0, (w - side) / 2), Math.max(0, (h - side) / 2), side, side, 0, 0, 128, 128)
    const { data } = ctx.getImageData(32, 32, 64, 64)
    let sumL = 0, sumRG = 0
    const lums: number[] = []
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      lums.push(lum); sumL += lum; sumRG += r - g
    }
    const n = Math.max(1, lums.length), meanL = sumL / n
    const stdL = Math.sqrt(lums.reduce((a, v) => a + (v - meanL) ** 2, 0) / n)
    return {
      sample: {
        meanLuminance01: Math.max(0.18, Math.min(0.88, Number(meanL.toFixed(3)))),
        toneStdDev01: Math.min(0.45, Number(stdL.toFixed(3))),
        redGreenDelta: Math.max(-0.4, Math.min(0.4, Number((sumRG / n).toFixed(3)))),
        edgeEnergy01: Math.min(0.95, Number((stdL * 2.4).toFixed(3))),
        pigmentContrast01: Math.min(0.95, Number((stdL * 1.9).toFixed(3))),
        specularUniformity01: Math.max(0.2, Math.min(0.95, Number((1 - stdL * 1.8).toFixed(3)))),
      },
      preview: c.toDataURL('image/jpeg', 0.82),
    }
  }

  const toggleSkinCamera = async (facing: 'environment' | 'user' = skinFacing) => {
    if (skinCameraActive && facing === skinFacing) {
      skinStreamRef.current?.getTracks().forEach((t) => t.stop()); skinStreamRef.current = null
      if (skinVideoRef.current) skinVideoRef.current.srcObject = null
      setSkinCameraActive(false); setSkinCameraStatus('Camera stopped'); return
    }
    skinStreamRef.current?.getTracks().forEach((t) => t.stop()); skinStreamRef.current = null
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setSkinCameraStatus('Live camera unavailable — use Take / Upload Skin Photo below'); return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false })
      skinStreamRef.current = stream; setSkinFacing(facing); setSkinCameraActive(true)
      setSkinCameraStatus(`Live (${facing === 'environment' ? 'Rear macro' : 'Front'}) — align skin & capture`)
      requestAnimationFrame(() => { if (skinVideoRef.current) { skinVideoRef.current.srcObject = stream; void skinVideoRef.current.play().catch(() => {}) } })
    } catch { setSkinCameraActive(false); setSkinCameraStatus('Permission denied — use Take / Upload Skin Photo') }
  }

  const sampleSkinFrame = () => {
    const v = skinVideoRef.current
    if (!v || !skinCameraActive || v.videoWidth <= 0 || v.videoHeight <= 0) {
      setSkinCameraStatus('Start skin camera first or upload a skin photo'); return
    }
    const res = decodeOpticalRoi(v, v.videoWidth, v.videoHeight)
    if (!res) { setSkinCameraStatus('Unable to sample video frame'); return }
    setSkinOptical(res.sample); setSkinPreviewUrl(res.preview); setSkinSourceKind('live_camera')
    setSkinCameraStatus('Captured from live camera ROI (on-device only)')
  }

  const onSkinPhotoSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return
    const url = URL.createObjectURL(file); const img = new Image()
    img.onload = () => {
      try {
        const res = decodeOpticalRoi(img, img.naturalWidth, img.naturalHeight)
        if (res) { setSkinOptical(res.sample); setSkinPreviewUrl(res.preview); setSkinSourceKind('uploaded_photo'); setSkinCameraStatus(`Analyzed on-device photo: ${file.name}`) }
      } finally { URL.revokeObjectURL(url) }
    }
    img.onerror = () => { URL.revokeObjectURL(url); setSkinCameraStatus('Unsupported image format') }
    img.src = url
  }

  const applyCaeScenario = (id: RealWorldCaeScenarioId) => {
    const p = REAL_WORLD_CAE_SCENARIOS.find((s) => s.id === id)
    if (p) { setCaeScenarioId(id); setCaeCondition({ ...p.condition }) }
  }

  const signalConnectivity = useMemo(() => {
    const hasVo2 = typeof vitals.vo2max === 'number' && Number.isFinite(vitals.vo2max)
    const hasRec = (typeof vitals.hrvMs === 'number' && Number.isFinite(vitals.hrvMs)) || (typeof vitals.sleepH === 'number' && Number.isFinite(vitals.sleepH)) || (typeof (vitals.restingHr ?? vitals.heartRate) === 'number' && Number.isFinite(vitals.restingHr ?? vitals.heartRate))
    const hasStr = (typeof vitals.bodyFatPct === 'number' && Number.isFinite(vitals.bodyFatPct)) || (typeof vitals.weightKg === 'number' && Number.isFinite(vitals.weightKg) && typeof vitals.heightCm === 'number' && Number.isFinite(vitals.heightCm))
    const count = [hasVo2, hasRec, hasStr].filter(Boolean).length
    return { ovr: count >= 2, vo2: hasVo2, rec: hasRec, str: hasStr, cog: false, bio: false, connectedCount: count, totalSignals: 5 }
  }, [vitals])

  const persona = useMemo(() => evaluateGtaCharacterPersonification({
    profileKey, mrn, heightCm: vitals.heightCm ?? cadHeightCm, weightKg: vitals.weightKg ?? cadWeightKg,
    bodyFatPct: vitals.bodyFatPct, restingHrBpm: vitals.restingHr ?? vitals.heartRate, hrvMs: vitals.hrvMs,
    vo2max: vitals.vo2max, dailySteps: vitals.steps, sleepHours: vitals.sleepH,
  }), [profileKey, mrn, vitals, cadHeightCm, cadWeightKg])

  const archetype = useMemo(() => evaluateArchetypeComparison({
    vo2max: vitals.vo2max ?? null, hrvMs: vitals.hrvMs ?? null, sleepHours: vitals.sleepH ?? null,
    restingHrBpm: vitals.restingHr ?? vitals.heartRate ?? null, bodyFatPct: vitals.bodyFatPct ?? null,
    cognitiveScore0100: null, biologicalAgeDeltaYears: null,
  }, archetypeId), [vitals, archetypeId])

  const cad = useMemo(() => buildParametricAnatomicalCad({
    heightCm: cadHeightCm, weightKg: cadWeightKg, bodyFatPct: cadBodyFatPct, thoracicKyphosisDeg: cadKyphosisDeg,
  }), [cadHeightCm, cadWeightKg, cadBodyFatPct, cadKyphosisDeg])

  const realCae = useMemo(() => cad.ok ? evaluateRealWorldPhysiologyCae({
    cad, restingSystolicMmHg: vitals.systolic ?? 118, restingHrBpm: vitals.restingHr ?? vitals.heartRate ?? 62, condition: caeCondition,
  }) : null, [cad, vitals.systolic, vitals.restingHr, vitals.heartRate, caeCondition])
  const cae = realCae?.biomechanics ?? null

  const skin = useMemo(() => (skinOptical ? evaluateOpticalSkinScan({ chronologicalAgeYears: 32, ...skinOptical }) : null), [skinOptical])

  const qEeg = useMemo(
    () =>
      evaluateQeegBrainScan({
        chronologicalAgeYears: 32,
        device: eegDevice,
        bands:
          eegDevice === 'dreem'
            ? { delta: 24, theta: 22, alpha: 30, beta: 18, gamma: 6 }
            : { delta: 10, theta: 14, alpha: 34, beta: 32, gamma: 10 },
        reactionTimeMs: 226,
        signalQuality01: 0.92,
      }),
    [eegDevice],
  )

  const osa = useMemo(() => {
    const ahiTrim = ahiInput.trim()
    const spo2Trim = spo2NadirInput.trim()
    if (!ahiTrim || !spo2Trim) return null
    const parsedAhi = Number(ahiTrim)
    const parsedSpo2 = Number(spo2Trim)
    if (!Number.isFinite(parsedAhi) || !Number.isFinite(parsedSpo2)) return null
    return evaluateOsaSleepMonitor({
      ahiEventsPerHour: parsedAhi,
      odiEventsPerHour: Number((parsedAhi * 0.85).toFixed(1)),
      spo2NadirPct: parsedSpo2,
      studySource: 'hsat',
    })
  }, [ahiInput, spo2NadirInput])

  const anova = useMemo(() => {
    if (anovaMode === 'bilateral') {
      return computeOneWayAnova(
        [
          { label: 'Left Side', values: [76, 78, 77, 79] },
          { label: 'Right Side', values: [77, 78, 76, 79] },
        ],
        { mode: 'bilateral' },
      )
    }
    return computeRepeatedMeasuresAnova(
      ['Baseline', 'Month 1', 'Month 3'],
      [
        [66, 72, 79],
        [64, 71, 78],
        [68, 74, 81],
        [65, 72, 80],
      ],
    )
  }, [anovaMode])

  const exportCadJson = () => {
    if (!cad.ok) return
    const content = JSON.stringify({ cad, cae }, null, 2)
    triggerSafeBrowserDownload({
      format: 'json',
      filename: sanitizeExportFilename('panaceamed-cad-cae', new Date().toISOString(), 'json'),
      mimeType: 'application/json;charset=utf-8',
      content,
      sha256: sha256Hex(content),
      byteLength: content.length,
      clinicallyReviewed: false,
    })
  }

  const radarLabels = ['OVR', 'VO2', 'REC', 'STR', 'COG', 'BIO'] as const
  const currentVals = ATTRIBUTE_PROVENANCE_META.map((m) => (signalConnectivity[m.code] || previewSimulation ? archetype.current[m.code] : 0))
  const targetVals = [
    archetype.target.ovr,
    archetype.target.vo2,
    archetype.target.rec,
    archetype.target.str,
    archetype.target.cog,
    archetype.target.bio,
  ]

  return (
    <section aria-label="Digital Twin Scan and Analysis Studio" className="pmd-surface-card p-5 text-slate-900 dark:text-white sm:p-6">
      {/* Adaptive Header + Tab Rail */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-3.5 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">Digital Twin Studio</h2>
          <span className="rounded-full border border-emerald-600/25 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-200">
            {signalConnectivity.ovr ? `OVR ${archetype.current.ovr}` : `${signalConnectivity.connectedCount}/${signalConnectivity.totalSignals} synced`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/body-exposure"
            className="pmd-btn-secondary inline-flex min-h-[38px] items-center rounded-full px-3.5 text-xs font-bold no-underline"
          >
            Open 3D →
          </Link>
          <InfoDisclosure title="Digital Twin Epistemic Notice" badge={archetype.truthClass}>
            <p>{archetype.epistemicNotice}</p>
            <p className="text-[11px] text-amber-700 dark:text-amber-300">Technical output. Not clinician-reviewed or clinically validated.</p>
          </InfoDisclosure>
          {headerBadge}
        </div>
      </header>

      {/* 5 Tabs as Apple Segmented Control */}
      <div
        role="tablist"
        aria-label="Scan modules"
        className="pmd-surface-grouped no-scrollbar mt-4 flex gap-1 overflow-x-auto p-1"
      >
        {(
          [
            { id: 'builder', label: 'Scan & Build' },
            { id: 'cad', label: 'CAD / CAE' },
            { id: 'skin', label: 'Skin' },
            { id: 'neuro', label: 'Brain & OSA' },
            { id: 'anova', label: 'ANOVA' },
          ] as const
        ).map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              data-pmd-native="true"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition sm:flex-1 ${
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                  : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* TAB 1: SCAN & ARCHETYPE BUILDER */}
      {tab === 'builder' && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Guided Camera Viewfinder */}
          <div className="pmd-surface-grouped flex flex-col justify-between p-4 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700 dark:text-cyan-300">
                  {SCAN_STEPS[step].label}
                </span>
                <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                  {capturedSteps.length}/4 · {cameraStatus}
                </span>
              </div>

              {/* Step Indicator */}
              <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                {SCAN_STEPS.map((s) => {
                  const selected = step === s.id
                  const done = capturedSteps.includes(s.id)
                  return (
                    <button
                      key={s.id}
                      type="button"
                      data-pmd-native="true"
                      onClick={() => setStep(s.id)}
                      className={`min-h-[38px] rounded-lg border px-1.5 font-mono text-[10px] font-bold transition ${
                        selected
                          ? 'border-emerald-600/50 bg-white text-slate-900 shadow-xs dark:border-cyan-400 dark:bg-cyan-500/20 dark:text-white'
                          : done
                            ? 'border-emerald-500/40 bg-emerald-50 text-emerald-800 dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-200'
                            : 'border-black/10 bg-white/60 text-slate-600 hover:bg-white dark:border-white/10 dark:bg-white/[.04] dark:text-slate-300'
                      }`}
                    >
                      {s.label}
                    </button>
                  )
                })}
              </div>

              {/* Camera Viewfinder Stage (intentionally dark for optical reticle legibility) */}
              <div className="relative mt-3 flex h-60 items-center justify-center overflow-hidden rounded-2xl border border-black/15 bg-slate-950 dark:border-cyan-400/25 dark:bg-black">
                <video ref={videoRef} muted playsInline className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`} />
                {!cameraActive && (
                  <svg viewBox="0 0 180 140" className="h-44 w-52" role="img" aria-label={`Scan reticle: ${SCAN_STEPS[step].label}`}>
                    <ellipse cx="90" cy="68" rx={step === 3 ? 28 : 34} ry={step === 3 ? 52 : 46} fill="none" stroke="#22d3ee" strokeWidth="1.5" strokeDasharray="5 5" />
                    <path d="M40 24 L26 24 L26 38 M140 24 L154 24 L154 38 M40 116 L26 116 L26 102 M140 116 L154 116 L154 102" fill="none" stroke="#10b981" strokeWidth="2" />
                    <text x="90" y="72" textAnchor="middle" fill="#cbd5e1" fontSize="10" fontFamily="monospace">
                      {SCAN_STEPS[step].label.toUpperCase()}
                    </text>
                  </svg>
                )}
              </div>
            </div>

            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => void toggleCamera()}
                  className="pmd-btn-secondary min-h-[44px] rounded-xl text-xs font-bold"
                >
                  {cameraActive ? 'Stop Camera' : 'Start Camera'}
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={captureStep}
                  style={{ backgroundColor: '#047857', color: '#ffffff' }}
                  className="min-h-[44px] rounded-xl text-xs font-bold transition hover:opacity-95 active:scale-[.98]"
                >
                  Capture {SCAN_STEPS[step].label}
                </button>
              </div>

              {/* 4-Core HUD */}
              {persona.ok && (
                <div className="grid grid-cols-4 gap-2 text-center">
                  {[
                    { label: 'Health', val: persona.cores.healthCore, color: 'text-emerald-700 dark:text-emerald-300' },
                    { label: 'Stamina', val: persona.cores.staminaCore, color: 'text-sky-700 dark:text-cyan-300' },
                    { label: 'Focus', val: persona.cores.focusCore, color: 'text-amber-700 dark:text-amber-300' },
                    { label: 'Recovery', val: persona.cores.recoveryReserve, color: 'text-slate-900 dark:text-white' },
                  ].map((c) => (
                    <div key={c.label} className="rounded-xl border border-black/10 bg-white py-2.5 dark:border-white/10 dark:bg-white/[.04]">
                      <div className={`font-mono text-base font-black ${c.color}`}>{c.val}</div>
                      <div className="font-mono text-[9px] font-bold uppercase text-slate-500 dark:text-slate-300">{c.label}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Target Archetype Card + 6-Attribute Radar */}
          <div className="pmd-surface-grouped flex flex-col justify-between p-4 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-amber-700 dark:text-amber-300">
                    Target Archetype
                  </div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-white">{archetype.archetype.label}</div>
                </div>
                <button
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={compareTarget}
                  onClick={() => setCompareTarget((v) => !v)}
                  className={`min-h-[38px] rounded-full border px-3.5 font-mono text-[10px] font-bold uppercase transition ${
                    compareTarget
                      ? 'border-emerald-600/40 bg-emerald-50 text-emerald-800 dark:border-amber-400/50 dark:bg-amber-500/20 dark:text-amber-200'
                      : 'border-black/10 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/[.05] dark:text-slate-300'
                  }`}
                >
                  {compareTarget ? 'Now vs. Target: ON' : 'Compare Now vs. Target'}
                </button>
              </div>

              {/* Single-row horizontal Archetype Selector Chips */}
              <div className="no-scrollbar mt-3 flex flex-nowrap gap-1.5 overflow-x-auto pb-1">
                {TARGET_ARCHETYPES.map((a) => {
                  const active = a.id === archetypeId
                  return (
                    <button
                      key={a.id}
                      type="button"
                      data-pmd-native="true"
                      aria-pressed={active}
                      onClick={() => setArchetypeId(a.id)}
                      style={active ? { backgroundColor: '#047857', color: '#ffffff', borderColor: '#047857' } : undefined}
                      className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-full border px-3 text-[11px] font-bold transition ${
                        active
                          ? 'shadow-xs'
                          : 'border-black/10 bg-white text-slate-700 hover:border-black/20 dark:border-white/10 dark:bg-white/[.04] dark:text-slate-300 dark:hover:border-white/25'
                      }`}
                    >
                      {a.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 6-Attribute Radar + Rating Grid */}
            <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-[220px_1fr]">
              <svg viewBox="0 0 180 180" className="mx-auto h-52 w-52 text-slate-600 dark:text-slate-300" role="img" aria-label="6-Attribute FIFA Archetype Radar">
                {[30, 52, 74].map((r) => (
                  <polygon key={r} points={radarPolygon([100, 100, 100, 100, 100, 100], 90, 90, r)} fill="none" stroke="rgba(100,116,139,0.28)" strokeWidth="1" />
                ))}
                {compareTarget && (
                  <polygon
                    points={radarPolygon(targetVals, 90, 90, 74)}
                    fill="rgba(245,158,11,0.16)"
                    stroke="#d97706"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                  />
                )}
                <polygon
                  points={radarPolygon(currentVals, 90, 90, 74)}
                  fill="rgba(0,168,87,0.20)"
                  stroke="#047857"
                  strokeWidth="2"
                />
                {radarLabels.map((lbl, idx) => {
                  const angle = (idx / radarLabels.length) * Math.PI * 2 - Math.PI / 2
                  const lx = 90 + Math.cos(angle) * 84
                  const ly = 90 + Math.sin(angle) * 84 + 3
                  return (
                    <text key={lbl} x={lx} y={ly} textAnchor="middle" fill="currentColor" fontSize="9" fontWeight="700" fontFamily="monospace">
                      {lbl}
                    </text>
                  )
                })}
              </svg>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-600 dark:text-slate-300">
                    {signalConnectivity.connectedCount === 0 ? 'Apple Health / wearable not synced yet — unlinked indicators stay "—".' : `${signalConnectivity.connectedCount}/${signalConnectivity.totalSignals} signal sources synced.`}
                  </span>
                  <div className="flex items-center gap-2">
                    <button type="button" data-pmd-native="true" aria-pressed={previewSimulation} onClick={() => setPreviewSimulation((v) => !v)} className="min-h-[36px] rounded-full border border-black/15 px-2.5 font-mono text-[10px] font-bold text-slate-700 dark:border-white/15 dark:text-slate-200">
                      {previewSimulation ? 'Demo: ON' : 'Preview Demo'}
                    </button>
                    <Link to="/sync" className="font-bold text-emerald-800 underline dark:text-emerald-300">Sync Apple Health →</Link>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {ATTRIBUTE_PROVENANCE_META.map((meta) => {
                    const ok = signalConnectivity[meta.code]
                    const show = ok || previewSimulation
                    return (
                      <div key={meta.code} className="rounded-xl border border-black/10 bg-white p-2.5 dark:border-white/10 dark:bg-white/[.04]">
                        <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200">
                          <span>{meta.code.toUpperCase()}</span>
                          <span className="text-[9px] text-slate-500 dark:text-slate-400">{ok ? 'Synced' : previewSimulation ? 'Demo' : 'Unlinked'}</span>
                        </div>
                        <div className="text-[10px] font-semibold text-slate-800 dark:text-slate-100">{meta.title}</div>
                        <div className="mt-0.5 flex items-baseline justify-between">
                          <span className="font-mono text-lg font-black text-slate-900 dark:text-white">{show ? archetype.current[meta.code] : '—'}</span>
                          {compareTarget && <span className="font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300">→{archetype.target[meta.code]}</span>}
                        </div>
                        <div className="mt-0.5 text-[9px] leading-tight text-slate-500 dark:text-slate-400">{meta.requiredSource}</div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PARAMETRIC 3D ANATOMY CAD + REAL-WORLD PHYSIOLOGICAL CAE */}
      {tab === 'cad' && cad.ok && cae && realCae && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="pmd-surface-grouped inline-flex gap-1 p-1" role="group" aria-label="CAD CAE view mode">
              {([{ id: 'cad', label: 'CAD Geometry' }, { id: 'cae', label: 'CAE Stress Lab' }, { id: 'anatomy', label: 'Coupled' }] as const).map((m) => (
                <button key={m.id} type="button" data-pmd-native="true" aria-pressed={cadView === m.id} onClick={() => setCadView(m.id)} className={`min-h-[44px] rounded-xl px-3.5 text-xs font-bold transition ${cadView === m.id ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white' : 'bg-transparent text-slate-700 dark:text-slate-300'}`}>{m.label}</button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" data-pmd-native="true" onClick={exportCadJson} className="pmd-btn-secondary min-h-[44px] rounded-full px-3.5 font-mono text-[11px] font-bold">Export CAD/CAE JSON</button>
              <InfoDisclosure title="CAD vs CAE Equations" badge={realCae.truthClass}>
                <p><strong>CAD:</strong> 3D parametric anatomy geometry. <strong>CAE:</strong> validates physiological response to activity, illness/fever, heat, fluid deficit, and stress.</p>
                <p className="font-mono text-[10px] text-emerald-800 dark:text-cyan-200">{realCae.equationsUsed.join(' · ')}</p>
              </InfoDisclosure>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Real-world CAE scenarios">
            {REAL_WORLD_CAE_SCENARIOS.map((preset) => (
              <button key={preset.id} type="button" data-pmd-native="true" aria-pressed={caeScenarioId === preset.id} onClick={() => applyCaeScenario(preset.id)} className={`min-h-[44px] rounded-full border px-3 text-xs font-bold transition ${caeScenarioId === preset.id ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-black/10 bg-white text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200'}`}>{preset.shortLabel}</button>
            ))}
          </div>

          <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
            <div className="dark flex flex-col items-center justify-between rounded-2xl border border-cyan-400/25 bg-[#070c14] p-4 text-white lg:col-span-4">
              <div className="flex w-full items-center justify-between font-mono text-[10px]">
                <span className="font-bold uppercase text-cyan-300">{cadView.toUpperCase()} TWIN</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 font-bold uppercase text-amber-200">{realCae.safetyStatus.replaceAll('_', ' ')}</span>
              </div>
              <svg viewBox="0 0 180 220" className="my-2 h-52 w-40" role="img" aria-label={`Interactive Biomedical ${cadView.toUpperCase()} model`}>
                <g fill={cadView === 'anatomy' ? 'rgba(16,185,129,0.16)' : 'rgba(34,211,238,0.06)'} stroke={cadView === 'cae' ? '#f59e0b' : cadView === 'cad' ? '#22d3ee' : '#34d399'} strokeWidth="1.8">
                  <circle cx={90 + Math.round((cadKyphosisDeg - 28) * 0.35)} cy="28" r="14" />
                  <path d={`M${90 - Math.round(16 + (cad.anthropometry.bmi - 18) * 0.6)} 50 L${90 + Math.round(16 + (cad.anthropometry.bmi - 18) * 0.6)} 50 L104 118 L76 118 Z`} />
                  <path d="M78 118 L70 206 M102 118 L110 206 M72 52 L44 118 M108 52 L136 118" />
                </g>
                {cadView !== 'cad' && (
                  <>
                    <circle cx="95" cy="74" r={Math.max(5, Math.min(13, 5 + realCae.cardiacStrainPct / 12))} fill="rgba(244,63,94,0.45)" stroke="#fb7185" />
                    <circle cx="76" cy="164" r={Math.max(4, Math.min(11, 3 + cae.jointCompressiveLoad.kneeCompressionBw))} fill="rgba(245,158,11,0.45)" stroke="#fbbf24" />
                    <circle cx="104" cy="164" r={Math.max(4, Math.min(11, 3 + cae.jointCompressiveLoad.kneeCompressionBw))} fill="rgba(245,158,11,0.45)" stroke="#fbbf24" />
                  </>
                )}
              </svg>
              <div className="w-full space-y-1.5 text-center font-mono text-[10px] text-slate-200">
                <div>Scale ({cad.zAnatomyScaleVector.x}, {cad.zAnatomyScaleVector.y}, {cad.zAnatomyScaleVector.z}) · BMI {cad.anthropometry.bmi}</div>
                <div className="text-amber-300">Limiting: {realCae.limitingSystem.replaceAll('_', ' ')} (simulated)</div>
                <Link to="/body-exposure" className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white no-underline">Open Full 3D Anatomy →</Link>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 lg:col-span-8">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="pmd-surface-grouped p-3.5"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">HR / Cardiac Output</div><div className="mt-1 font-mono text-xl font-black text-rose-700 dark:text-rose-300">{realCae.predictedHrBpm} bpm</div><div className="font-mono text-[10px] text-slate-600 dark:text-slate-300">CO {realCae.cardiacOutputLMin} L/m · SBP {realCae.predictedSbpMmHg}</div></div>
                <div className="pmd-surface-grouped p-3.5"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Knee / Lumbar</div><div className="mt-1 font-mono text-xl font-black text-amber-800 dark:text-amber-300">{cae.jointCompressiveLoad.kneeCompressionBw}× BW</div><div className="font-mono text-[10px] text-slate-600 dark:text-slate-300">Plantar {cae.plantarTripodStress.peakStressKpa} kPa</div></div>
                <div className="pmd-surface-grouped p-3.5"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Fluid / Wall Shear</div><div className="mt-1 font-mono text-xl font-black text-sky-800 dark:text-cyan-300">{cae.vascularWallShearPa} Pa</div><div className="font-mono text-[10px] text-slate-600 dark:text-slate-300">Sweat {realCae.sweatLossLPerHr} L/h · PV {realCae.plasmaVolumeChangePct}%</div></div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="pmd-surface-grouped space-y-2 p-3.5 text-[11px] font-semibold">
                  <div className="font-mono text-[10px] font-extrabold uppercase text-emerald-800 dark:text-cyan-300">CAD · 3D Geometry</div>
                  <label className="block"><span className="flex justify-between"><span>Height</span><span className="font-mono">{cadHeightCm} cm</span></span><input type="range" min={140} max={210} value={cadHeightCm} onChange={(e) => setCadHeightCm(Number(e.target.value))} className="w-full accent-emerald-700" /></label>
                  <label className="block"><span className="flex justify-between"><span>Weight</span><span className="font-mono">{cadWeightKg} kg</span></span><input type="range" min={40} max={140} value={cadWeightKg} onChange={(e) => setCadWeightKg(Number(e.target.value))} className="w-full accent-emerald-700" /></label>
                  <label className="block"><span className="flex justify-between"><span>Body Fat %</span><span className="font-mono">{cadBodyFatPct}%</span></span><input type="range" min={6} max={45} value={cadBodyFatPct} onChange={(e) => setCadBodyFatPct(Number(e.target.value))} className="w-full accent-emerald-700" /></label>
                  <label className="block"><span className="flex justify-between"><span>Kyphosis</span><span className="font-mono">{cadKyphosisDeg}°</span></span><input type="range" min={18} max={55} value={cadKyphosisDeg} onChange={(e) => setCadKyphosisDeg(Number(e.target.value))} className="w-full accent-emerald-700" /></label>
                </div>
                <div className="pmd-surface-grouped space-y-2 p-3.5 text-[11px] font-semibold">
                  <div className="font-mono text-[10px] font-extrabold uppercase text-amber-800 dark:text-amber-300">CAE · Activity, Illness, Heat, Fluid, Stress</div>
                  <label className="block"><span className="flex justify-between"><span>Activity</span><span className="font-mono">{caeCondition.activityMet.toFixed(1)} MET</span></span><input type="range" min={1} max={12} step={0.2} value={caeCondition.activityMet} onChange={(e) => { const met = Number(e.target.value); setCaeCondition((c) => ({ ...c, activityMet: met, gaitSpeedMps: Number((0.8 + (met - 1) * 0.34).toFixed(1)) })) }} className="w-full accent-amber-700" /></label>
                  <label className="block"><span className="flex justify-between"><span>Illness / Temp</span><span className="font-mono">{caeCondition.coreTempC.toFixed(1)} °C</span></span><input type="range" min={36.2} max={40.4} step={0.1} value={caeCondition.coreTempC} onChange={(e) => setCaeCondition((c) => ({ ...c, coreTempC: Number(e.target.value) }))} className="w-full accent-rose-700" /></label>
                  <label className="block"><span className="flex justify-between"><span>Ambient Heat</span><span className="font-mono">{caeCondition.ambientTempC} °C</span></span><input type="range" min={15} max={45} value={caeCondition.ambientTempC} onChange={(e) => setCaeCondition((c) => ({ ...c, ambientTempC: Number(e.target.value) }))} className="w-full accent-orange-700" /></label>
                  <label className="block"><span className="flex justify-between"><span>Fluid Deficit</span><span className="font-mono">{caeCondition.fluidDeficitPct.toFixed(1)}%</span></span><input type="range" min={0} max={5.5} step={0.1} value={caeCondition.fluidDeficitPct} onChange={(e) => setCaeCondition((c) => ({ ...c, fluidDeficitPct: Number(e.target.value) }))} className="w-full accent-sky-700" /></label>
                  <label className="block"><span className="flex justify-between"><span>Stress</span><span className="font-mono">{caeCondition.stressIndex0100}/100</span></span><input type="range" min={0} max={100} step={2} value={caeCondition.stressIndex0100} onChange={(e) => setCaeCondition((c) => ({ ...c, stressIndex0100: Number(e.target.value) }))} className="w-full accent-purple-700" /></label>
                </div>
              </div>
            </div>
          </div>
          <details className="pmd-surface-grouped p-3 lg:col-span-12">
            <summary className="min-h-[44px] cursor-pointer text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
              Open Verified Numerical Solvers Lab (FEA K u = f · 1D Vessel CFD · Neural HH RK4 · Robotics SIL)
            </summary>
            <div className="mt-3">
              <Suspense fallback={<p className="text-xs text-slate-500">Loading numerical solvers…</p>}>
                <ComputationalSolversLabPanel />
              </Suspense>
            </div>
          </details>
        </div>
      )}

      {/* TAB 3: SKIN DIGITAL TWIN — LIVE CAMERA & ON-DEVICE PHOTO ANALYZER */}
      {tab === 'skin' && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="pmd-surface-grouped space-y-3 p-4 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-extrabold uppercase text-emerald-800 dark:text-cyan-300">Live Skin Camera</span>
              <button type="button" data-pmd-native="true" onClick={() => void toggleSkinCamera(skinFacing === 'environment' ? 'user' : 'environment')} className="min-h-[44px] rounded-full border border-black/15 px-3 font-mono text-[10px] font-bold text-slate-800 dark:border-white/15 dark:text-slate-200">
                Lens: {skinFacing === 'environment' ? 'Rear' : 'Front'} ⇄
              </button>
            </div>
            <div className="relative flex h-52 items-center justify-center overflow-hidden rounded-2xl border border-black/15 bg-slate-950">
              <video ref={skinVideoRef} muted playsInline className={`h-full w-full object-cover ${skinCameraActive ? 'block' : 'hidden'}`} />
              {!skinCameraActive && skinPreviewUrl && <img src={skinPreviewUrl} alt="Captured skin ROI preview" className="h-full w-full object-cover" />}
              {!skinCameraActive && !skinPreviewUrl && <p className="px-4 text-center text-xs text-slate-300">Start camera or take a macro skin photo. Processed 100% on-device.</p>}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center"><div className="h-24 w-24 rounded-full border-2 border-dashed border-emerald-400/85" /></div>
            </div>
            <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300" role="status">{skinCameraStatus}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" data-pmd-native="true" onClick={() => void toggleSkinCamera(skinFacing)} className="pmd-btn-secondary min-h-[44px] rounded-xl text-xs font-bold">{skinCameraActive ? 'Stop Skin Camera' : 'Start Skin Camera'}</button>
              <button type="button" data-pmd-native="true" onClick={sampleSkinFrame} className="min-h-[44px] rounded-xl bg-emerald-700 text-xs font-bold text-white">Capture &amp; Analyze ROI</button>
            </div>
            <div className="flex flex-wrap gap-2">
              <input ref={skinFileRef} type="file" accept="image/*" capture="environment" onChange={onSkinPhotoSelected} className="sr-only" aria-label="Take or upload skin photo" />
              <button type="button" data-pmd-native="true" onClick={() => skinFileRef.current?.click()} className="pmd-btn-secondary min-h-[44px] flex-1 rounded-xl px-3 text-xs font-bold">Take / Upload Skin Photo</button>
              <button type="button" data-pmd-native="true" onClick={() => { setSkinOptical({ meanLuminance01: 0.56, toneStdDev01: 0.085, redGreenDelta: 0.055, edgeEnergy01: 0.21, pigmentContrast01: 0.17, specularUniformity01: 0.76 }); setSkinPreviewUrl(null); setSkinSourceKind('calibration_fixture'); setSkinCameraStatus('Calibration demo fixture loaded (NOT your skin)') }} className="min-h-[44px] rounded-xl border border-black/15 px-3 font-mono text-[10px] font-bold text-slate-700 dark:border-white/15 dark:text-slate-200">Demo Fixture</button>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                {skinSourceKind === 'live_camera' ? 'Source: Live Camera ROI (On-Device)' : skinSourceKind === 'uploaded_photo' ? 'Source: Uploaded Photo (On-Device)' : skinSourceKind === 'calibration_fixture' ? 'Source: Demo Fixture (Not Your Skin)' : 'No skin image captured yet — blank until capture'}
              </span>
              <InfoDisclosure title="Optical Skin Boundary" badge={skin?.ok ? skin.truthClass : 'awaiting_capture'}>
                <p>{skin?.ok ? skin.epistemicNotice : 'Optical ROI analysis requires a camera frame or photo. Cosmetic/educational only; never diagnoses skin cancer.'}</p>
              </InfoDisclosure>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="pmd-surface-grouped p-4"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Tone</div><div className="mt-1 font-mono text-2xl font-black">{skin?.ok ? skin.scores.toneUniformity : '—'}</div></div>
              <div className="pmd-surface-grouped p-4"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Texture</div><div className="mt-1 font-mono text-2xl font-black text-sky-800 dark:text-cyan-300">{skin?.ok ? skin.scores.textureSmoothness : '—'}</div></div>
              <div className="pmd-surface-grouped p-4"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Barrier</div><div className="mt-1 font-mono text-2xl font-black text-emerald-800 dark:text-emerald-300">{skin?.ok ? skin.scores.barrierHydration : '—'}</div></div>
              <div className="pmd-surface-grouped p-4"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Skin Age</div><div className="mt-1 font-mono text-2xl font-black text-amber-800 dark:text-amber-300">{skin?.ok ? `${skin.scores.estimatedOpticalSkinAgeYears}y` : '—'}</div></div>
            </div>
            <div className="pmd-surface-grouped p-4 font-mono text-xs text-slate-700 dark:text-slate-300">
              Erythema: <strong>{skin?.ok ? `${skin.scores.erythemaProxy}/100` : '—'}</strong> · Pigment clarity: <strong>{skin?.ok ? `${skin.scores.pigmentClarity}/100` : '—'}</strong> · RGB pixels stay 100% on-device.
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AI BRAIN (qEEG) & OSA SLEEP APNEA MONITOR */}
      {tab === 'neuro' && qEeg.ok && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="pmd-surface-grouped no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto p-1">
              {EEG_DEVICES.map((d) => {
                const active = eegDevice === d.id
                return (
                  <button
                    key={d.id}
                    type="button"
                    data-pmd-native="true"
                    aria-pressed={active}
                    onClick={() => setEegDevice(d.id)}
                    style={active ? { backgroundColor: '#047857', color: '#ffffff' } : undefined}
                    className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 font-mono text-[11px] font-bold transition ${
                      active
                        ? 'shadow-xs'
                        : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {d.label}
                  </button>
                )
              })}
            </div>

            <InfoDisclosure
              title="qEEG & OSA Clinical Details"
              badge={osa?.ok && osa.clinicianReferralRequired ? 'Referral' : qEeg.truthClass}
            >
              <p>
                Peer Percentile: <strong>{qEeg.peerPercentile}th</strong> · Cognitive Delta:{' '}
                <strong>{qEeg.cognitiveDeltaYears > 0 ? `+${qEeg.cognitiveDeltaYears}` : qEeg.cognitiveDeltaYears} yrs</strong>
              </p>
              <p className="font-mono text-[10px] text-emerald-700 dark:text-cyan-200">
                θ/β {qEeg.ratios.thetaToBeta} · α/θ {qEeg.ratios.alphaToTheta} · SpO2 Nadir {osa?.ok ? `${osa.spo2NadirPct}%` : '—'} · ODI {osa?.ok ? (osa.odiEventsPerHour ?? '—') : '—'}/hr
              </p>
              {osa?.ok && (
                <p className={osa.clinicianReferralRequired ? 'font-semibold text-rose-600 dark:text-rose-300' : 'text-slate-700 dark:text-slate-200'}>
                  {osa.referralGuidance}
                </p>
              )}
              <p className="text-[10px] text-slate-500 dark:text-slate-300">{qEeg.epistemicNotice}</p>
            </InfoDisclosure>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-8">
              <div className="pmd-surface-grouped p-4">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-300">Brain Age</div>
                <div className="mt-1 font-mono text-2xl font-black text-sky-700 dark:text-cyan-300">{qEeg.cognitiveAgeYears}y</div>
                <div className="mt-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  {qEeg.peerPercentile}th pct · {qEeg.cognitiveDeltaYears}y
                </div>
              </div>
              <div className="pmd-surface-grouped p-4">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-300">Focus Band</div>
                <div className="mt-1 font-mono text-2xl font-black uppercase text-slate-900 dark:text-white">{qEeg.dominantBand}</div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">Index {qEeg.focusIndex}/100</div>
              </div>
              <div className="pmd-surface-grouped p-4">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-300">OSA / AHI</div>
                <div className={`mt-1 font-mono text-2xl font-black ${osa?.ok && osa.clinicianReferralRequired ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-300'}`}>
                  {osa?.ok ? `${osa.ahiEventsPerHour} · ${osa.severity}` : '— · Unobserved'}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="font-mono text-[10px] font-bold text-slate-600 dark:text-slate-200">
                    AHI
                    <input
                      type="text"
                      inputMode="decimal"
                      value={ahiInput}
                      onChange={(e) => setAhiInput(e.target.value)}
                      placeholder="—"
                      className="ml-1 w-14 rounded-lg border border-black/15 bg-white px-1.5 py-1 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-black dark:text-white"
                    />
                  </label>
                  <label className="font-mono text-[10px] font-bold text-slate-600 dark:text-slate-200">
                    SpO2
                    <input
                      type="text"
                      inputMode="decimal"
                      value={spo2NadirInput}
                      onChange={(e) => setSpo2NadirInput(e.target.value)}
                      placeholder="—"
                      className="ml-1 w-14 rounded-lg border border-black/15 bg-white px-1.5 py-1 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-black dark:text-white"
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="pmd-surface-grouped space-y-2 p-4 lg:col-span-4">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Signal Ratios & Guidance
              </div>
              <div className="flex flex-wrap gap-3 font-mono text-xs text-slate-700 dark:text-slate-200">
                <span>θ/β <strong>{qEeg.ratios.thetaToBeta}</strong></span>
                <span>α/θ <strong>{qEeg.ratios.alphaToTheta}</strong></span>
                <span>ODI <strong>{osa?.ok ? (osa.odiEventsPerHour ?? '—') : '—'}/hr</strong></span>
              </div>
              {osa?.ok && (
                <p className={`text-[11px] leading-relaxed ${osa.clinicianReferralRequired ? 'font-semibold text-rose-700 dark:text-rose-300' : 'text-slate-600 dark:text-slate-300'}`}>
                  {osa.referralGuidance}
                </p>
              )}
              <p className="border-t border-black/8 pt-2 text-[11px] leading-relaxed text-slate-500 dark:border-white/10 dark:text-slate-400">
                {qEeg.epistemicNotice}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: FULL-BODY STATISTICAL ANOVA */}
      {tab === 'anova' && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-3 py-1 font-mono text-xs font-bold ${
                  anova.verdict === 'Significant Improvement'
                    ? 'border-emerald-600/35 bg-emerald-50 text-emerald-800 dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-200'
                    : anova.verdict === 'Asymmetry Alert'
                      ? 'border-rose-500/35 bg-rose-50 text-rose-800 dark:border-rose-400/50 dark:bg-rose-500/15 dark:text-rose-200'
                      : 'border-black/10 bg-slate-100 text-slate-700 dark:border-white/15 dark:bg-white/[.04] dark:text-slate-200'
                }`}
              >
                ANOVA {anova.table ? `p=${anova.table.pValue}` : 'n<3'} · {anova.verdict}
              </span>
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => setAnovaMode((m) => (m === 'longitudinal' ? 'bilateral' : 'longitudinal'))}
                className="pmd-btn-secondary min-h-[38px] rounded-full px-3.5 font-mono text-[11px] font-bold"
              >
                {anovaMode === 'longitudinal' ? 'Longitudinal' : 'Bilateral L/R'}
              </button>
            </div>

            <InfoDisclosure title="Full ANOVA Table" badge={anova.table ? `η²=${anova.table.etaSquared}` : 'fail-closed'}>
              {anova.table ? (
                <div className="space-y-1 font-mono text-[10px] text-slate-700 dark:text-slate-200">
                  <div>SSB: {anova.table.ssBetween} · SSW: {anova.table.ssWithin}</div>
                  <div>MSB: {anova.table.msBetween} · MSW: {anova.table.msWithin}</div>
                  <div>F({anova.table.df1}, {anova.table.df2}) = {anova.table.fStatistic} · p = {anova.table.pValue} · η² = {anova.table.etaSquared}</div>
                </div>
              ) : (
                <p>Insufficient samples (fail-closed).</p>
              )}
              <p className="text-[10px] text-slate-500 dark:text-slate-300">{anova.epistemicNotice}</p>
            </InfoDisclosure>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-8">
              {anova.groups.map((g) => (
                <div key={g.label} className="pmd-surface-grouped p-4">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">{g.label}</span>
                    <span className="font-bold text-emerald-700 dark:text-cyan-300">{g.mean} ± {g.sd}</span>
                  </div>
                  <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-emerald-700 dark:bg-emerald-400"
                      style={{ width: `${Math.min(100, Math.max(8, g.mean))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pmd-surface-grouped space-y-2 p-4 lg:col-span-4">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Variance Summary
              </div>
              {anova.table ? (
                <div className="space-y-1 font-mono text-xs text-slate-700 dark:text-slate-200">
                  <div>F({anova.table.df1}, {anova.table.df2}) = <strong>{anova.table.fStatistic}</strong> · η² = <strong>{anova.table.etaSquared}</strong></div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    SSB {anova.table.ssBetween} · SSW {anova.table.ssWithin} · MSB {anova.table.msBetween} · MSW {anova.table.msWithin}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-500 dark:text-slate-400">Insufficient samples (fail-closed).</div>
              )}
              <p className="border-t border-black/8 pt-2 text-[11px] leading-relaxed text-slate-500 dark:border-white/10 dark:text-slate-400">
                {anova.epistemicNotice}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

export default DigitalTwinScanFlow
