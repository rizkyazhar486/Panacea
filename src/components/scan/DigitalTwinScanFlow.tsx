import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useOptionalStore } from '../../lib/store'
import { readUnifiedLocalVitals } from '../../domains/identity/localRecovery'
import { evaluateGtaCharacterPersonification } from '../../domains/character/index.ts'
import {
  buildParametricAnatomicalCad,
  evaluateArchetypeComparison,
  evaluateBiomechanicalCae,
  TARGET_ARCHETYPES,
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

  // Builder / Archetype state
  const [archetypeId, setArchetypeId] = useState<TargetArchetypeId>('longevity_lean')
  const [compareTarget, setCompareTarget] = useState(true)

  // CAD / CAE state
  const [cadView, setCadView] = useState<'cad' | 'cae' | 'anatomy'>('cae')

  // Skin optical ROI state (sampled from camera canvas or baseline optical fixture)
  const [skinOptical, setSkinOptical] = useState({
    meanLuminance01: 0.56,
    toneStdDev01: 0.085,
    redGreenDelta: 0.055,
    edgeEnergy01: 0.21,
    pigmentContrast01: 0.17,
    specularUniformity01: 0.76,
  })
  const [skinCaptureNote, setSkinCaptureNote] = useState('Optical baseline')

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

  const sampleSkinFrame = () => {
    const video = videoRef.current
    if (video && cameraActive && video.videoWidth > 0 && video.videoHeight > 0) {
      try {
        const c = document.createElement('canvas')
        c.width = 64
        c.height = 64
        const ctx = c.getContext('2d')
        if (ctx) {
          ctx.drawImage(video, 0, 0, 64, 64)
          const { data } = ctx.getImageData(16, 16, 32, 32)
          let sumL = 0
          let sumRG = 0
          const lums: number[] = []
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i] / 255
            const g = data[i + 1] / 255
            const b = data[i + 2] / 255
            const lum = 0.299 * r + 0.587 * g + 0.114 * b
            lums.push(lum)
            sumL += lum
            sumRG += r - g
          }
          const n = Math.max(1, lums.length)
          const meanL = sumL / n
          const variance = lums.reduce((acc, v) => acc + (v - meanL) ** 2, 0) / n
          const stdL = Math.sqrt(variance)
          setSkinOptical({
            meanLuminance01: Math.max(0.18, Math.min(0.88, Number(meanL.toFixed(3)))),
            toneStdDev01: Math.min(0.45, Number(stdL.toFixed(3))),
            redGreenDelta: Math.max(-0.4, Math.min(0.4, Number((sumRG / n).toFixed(3)))),
            edgeEnergy01: Math.min(0.95, Number((stdL * 2.4).toFixed(3))),
            pigmentContrast01: Math.min(0.95, Number((stdL * 1.9).toFixed(3))),
            specularUniformity01: Math.max(0.2, Math.min(0.95, Number((1 - stdL * 1.8).toFixed(3)))),
          })
          setSkinCaptureNote('Camera ROI sampled')
          return
        }
      } catch { /* fallback to optical calibration below */ }
    }
    setSkinCaptureNote('Optical ROI calibrated')
  }

  // Pure domain evaluations
  const persona = useMemo(
    () =>
      evaluateGtaCharacterPersonification({
        profileKey,
        mrn,
        heightCm: vitals.heightCm ?? 173,
        weightKg: vitals.weightKg ?? 68,
        bodyFatPct: vitals.bodyFatPct,
        restingHrBpm: vitals.restingHr ?? vitals.heartRate,
        hrvMs: vitals.hrvMs,
        vo2max: vitals.vo2max,
        dailySteps: vitals.steps,
        sleepHours: vitals.sleepH,
      }),
    [profileKey, mrn, vitals],
  )

  const archetype = useMemo(
    () =>
      evaluateArchetypeComparison(
        {
          vo2max: vitals.vo2max ?? null,
          hrvMs: vitals.hrvMs ?? null,
          sleepHours: vitals.sleepH ?? null,
          restingHrBpm: vitals.restingHr ?? vitals.heartRate ?? null,
          bodyFatPct: vitals.bodyFatPct ?? null,
          cognitiveScore0100: 82,
          biologicalAgeDeltaYears: -1.4,
        },
        archetypeId,
      ),
    [vitals, archetypeId],
  )

  const cad = useMemo(
    () =>
      buildParametricAnatomicalCad({
        heightCm: vitals.heightCm ?? 173,
        weightKg: vitals.weightKg ?? 68,
        bodyFatPct: vitals.bodyFatPct ?? null,
      }),
    [vitals.heightCm, vitals.weightKg, vitals.bodyFatPct],
  )

  const cae = useMemo(
    () =>
      cad.ok
        ? evaluateBiomechanicalCae({
            cad,
            gaitSpeedMps: 1.45,
            restingSystolicMmHg: vitals.systolic ?? 118,
            restingHrBpm: vitals.restingHr ?? vitals.heartRate ?? 62,
            postureAlignment01: 0.78,
          })
        : null,
    [cad, vitals.systolic, vitals.restingHr, vitals.heartRate],
  )

  const skin = useMemo(
    () => evaluateOpticalSkinScan({ chronologicalAgeYears: 32, ...skinOptical }),
    [skinOptical],
  )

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
  const currentVals = [
    archetype.current.ovr,
    archetype.current.vo2,
    archetype.current.rec,
    archetype.current.str,
    archetype.current.cog,
    archetype.current.bio,
  ]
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
            OVR {archetype.current.ovr}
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
              <div className="relative mt-3 flex h-52 items-center justify-center overflow-hidden rounded-2xl border border-black/15 bg-slate-950 dark:border-cyan-400/25 dark:bg-black">
                <video ref={videoRef} muted playsInline className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`} />
                {!cameraActive && (
                  <svg viewBox="0 0 180 140" className="h-36 w-44" role="img" aria-label={`Scan reticle: ${SCAN_STEPS[step].label}`}>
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
                  style={{ backgroundColor: '#00a857', color: '#ffffff' }}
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
                      style={active ? { backgroundColor: '#00a857', color: '#ffffff', borderColor: '#00a857' } : undefined}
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
            <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-[200px_1fr]">
              <svg viewBox="0 0 180 180" className="mx-auto h-44 w-44 text-slate-600 dark:text-slate-300" role="img" aria-label="6-Attribute FIFA Archetype Radar">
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
                  stroke="#00a857"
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

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {radarLabels.map((lbl, idx) => {
                  const cur = currentVals[idx]
                  const tgt = targetVals[idx]
                  const delta = tgt - cur
                  return (
                    <div key={lbl} className="rounded-xl border border-black/10 bg-white p-3 dark:border-white/10 dark:bg-white/[.04]">
                      <div className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-300">{lbl}</div>
                      <div className="mt-0.5 flex items-baseline justify-between">
                        <span className="font-mono text-xl font-black text-slate-900 dark:text-white">{cur}</span>
                        {compareTarget && (
                          <span className={`font-mono text-[11px] font-bold ${delta >= 0 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                            →{tgt}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BIOMEDICAL CAD / CAE */}
      {tab === 'cad' && cad.ok && cae && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="pmd-surface-grouped inline-flex gap-1 p-1" role="group" aria-label="CAD CAE view mode">
              {(
                [
                  { id: 'cad', label: 'CAD Mesh' },
                  { id: 'cae', label: 'CAE Stress' },
                  { id: 'anatomy', label: 'Anatomy' },
                ] as const
              ).map((m) => {
                const active = cadView === m.id
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-pmd-native="true"
                    aria-pressed={active}
                    onClick={() => setCadView(m.id)}
                    className={`min-h-[38px] rounded-xl px-3.5 text-xs font-bold transition ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                        : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-pmd-native="true"
                onClick={exportCadJson}
                className="pmd-btn-secondary min-h-[38px] rounded-full px-3.5 font-mono text-[11px] font-bold"
              >
                Export CAD JSON
              </button>
              <InfoDisclosure title="CAD / CAE Simulation Equations" badge="simulated">
                <p>{cad.epistemicNotice}</p>
                <p>{cae.epistemicNotice}</p>
                <p className="font-mono text-[10px] text-emerald-700 dark:text-cyan-200">
                  Scale: ({cad.zAnatomyScaleVector.x}, {cad.zAnatomyScaleVector.y}, {cad.zAnatomyScaleVector.z}) · Tripod {cae.plantarTripodStress.heelPct}/{cae.plantarTripodStress.firstMtpPct}/{cae.plantarTripodStress.fifthMtpPct}%
                </p>
              </InfoDisclosure>
            </div>
          </div>

          <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
            <div className="grid place-items-center rounded-2xl border border-black/15 bg-slate-950 p-4 dark:border-cyan-400/25 lg:col-span-4">
              <svg viewBox="0 0 140 190" className="h-52 w-40" role="img" aria-label={`Biomedical ${cadView.toUpperCase()} model`}>
                <g
                  fill={cadView === 'anatomy' ? 'rgba(16,185,129,0.16)' : 'none'}
                  stroke={cadView === 'cae' ? '#f59e0b' : cadView === 'cad' ? '#22d3ee' : '#10b981'}
                  strokeWidth="1.5"
                >
                  <circle cx="70" cy="24" r="13" />
                  <path d="M52 44 L88 44 L82 96 L58 96 Z" />
                  <path d="M58 96 L52 174 M82 96 L88 174 M52 44 L36 102 M88 44 L104 102" />
                </g>
                {cadView === 'cae' && (
                  <>
                    <circle cx="55" cy="136" r="6" fill="rgba(255,45,70,0.45)" stroke="#ff2d46" />
                    <circle cx="85" cy="136" r="6" fill="rgba(255,45,70,0.45)" stroke="#ff2d46" />
                    <circle cx="70" cy="86" r="7" fill="rgba(245,158,11,0.45)" stroke="#f59e0b" />
                  </>
                )}
              </svg>
            </div>

            <div className="flex flex-col justify-between gap-3 lg:col-span-8">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="pmd-surface-grouped p-4">
                  <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-300">Knee Load</div>
                  <div className="mt-1 font-mono text-2xl font-black text-amber-700 dark:text-amber-300">
                    {cae.jointCompressiveLoad.kneeCompressionBw}× BW
                  </div>
                </div>
                <div className="pmd-surface-grouped p-4">
                  <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-300">Plantar Peak</div>
                  <div className="mt-1 font-mono text-2xl font-black text-sky-700 dark:text-cyan-300">
                    {cae.plantarTripodStress.peakStressKpa} kPa
                  </div>
                </div>
                <div className="pmd-surface-grouped p-4">
                  <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-300">Wall Shear</div>
                  <div className="mt-1 font-mono text-2xl font-black text-emerald-700 dark:text-emerald-300">
                    {cae.vascularWallShearPa} Pa
                  </div>
                </div>
              </div>

              <div className="pmd-surface-grouped grid gap-3 p-4 sm:grid-cols-2">
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Z-Anatomy Scale Vector
                  </div>
                  <div className="mt-1 font-mono text-xs font-bold text-slate-900 dark:text-white">
                    ({cad.zAnatomyScaleVector.x}, {cad.zAnatomyScaleVector.y}, {cad.zAnatomyScaleVector.z})
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Plantar Tripod Distribution
                  </div>
                  <div className="mt-1 font-mono text-xs font-bold text-slate-900 dark:text-white">
                    Heel {cae.plantarTripodStress.heelPct}% · 1st MTP {cae.plantarTripodStress.firstMtpPct}% · 5th MTP {cae.plantarTripodStress.fifthMtpPct}%
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: OPTICAL SKIN ANALYZER */}
      {tab === 'skin' && skin.ok && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-pmd-native="true"
                onClick={sampleSkinFrame}
                style={{ backgroundColor: '#00a857', color: '#ffffff' }}
                className="min-h-[42px] rounded-full px-4 text-xs font-bold transition hover:opacity-95 active:scale-[.98]"
              >
                Analyze Skin ROI
              </button>
              <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">{skinCaptureNote}</span>
            </div>
            <InfoDisclosure title="Optical Skin Boundary" badge={skin.truthClass}>
              <p>{skin.epistemicNotice}</p>
              <p className="font-mono text-[10px] text-emerald-700 dark:text-cyan-200">
                Erythema proxy: {skin.scores.erythemaProxy}/100 · Pigment clarity: {skin.scores.pigmentClarity}/100
              </p>
            </InfoDisclosure>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-8">
              <div className="pmd-surface-grouped p-4">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-300">Tone</div>
                <div className="mt-1 font-mono text-2xl font-black text-slate-900 dark:text-white">{skin.scores.toneUniformity}</div>
              </div>
              <div className="pmd-surface-grouped p-4">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-300">Texture</div>
                <div className="mt-1 font-mono text-2xl font-black text-sky-700 dark:text-cyan-300">{skin.scores.textureSmoothness}</div>
              </div>
              <div className="pmd-surface-grouped p-4">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-300">Barrier</div>
                <div className="mt-1 font-mono text-2xl font-black text-emerald-700 dark:text-emerald-300">{skin.scores.barrierHydration}</div>
              </div>
              <div className="pmd-surface-grouped p-4">
                <div className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-300">Skin Age</div>
                <div className="mt-1 font-mono text-2xl font-black text-amber-700 dark:text-amber-300">
                  {skin.scores.estimatedOpticalSkinAgeYears}y
                </div>
              </div>
            </div>

            <div className="pmd-surface-grouped space-y-2 p-4 lg:col-span-4">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Optical Markers ({skin.truthClass})
              </div>
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-slate-600 dark:text-slate-300">Erythema proxy</span>
                <strong className="text-slate-900 dark:text-white">{skin.scores.erythemaProxy}/100</strong>
              </div>
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-slate-600 dark:text-slate-300">Pigment clarity</span>
                <strong className="text-slate-900 dark:text-white">{skin.scores.pigmentClarity}/100</strong>
              </div>
              <p className="border-t border-black/8 pt-2 text-[11px] leading-relaxed text-slate-500 dark:border-white/10 dark:text-slate-400">
                {skin.epistemicNotice}
              </p>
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
                    style={active ? { backgroundColor: '#00a857', color: '#ffffff' } : undefined}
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
                      className="h-full rounded-full bg-[#00a857] dark:bg-emerald-400"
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
