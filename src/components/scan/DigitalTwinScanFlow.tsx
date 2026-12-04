import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useOptionalStore } from '../../lib/store'
import { readUnifiedLocalVitals } from '../../domains/identity/localRecovery'
import {
  REAL_WORLD_CAE_SCENARIOS,
  buildParametricAnatomicalCad,
  evaluateRealWorldPhysiologyCae,
  type RealWorldCaeCondition,
  type RealWorldCaeScenarioId,
} from '../../domains/body-exposure/biomedicalCadCaeEngine'
import { EEG_BANDS, EEG_BAND_HZ, evaluateOsaSleepMonitor, summarizeEegBandCsv, type EegCsvSummary } from '../../domains/neuro/index.ts'
import { computeOneWayAnova, parseAnovaGroupsText } from '../../domains/analytics/index.ts'
import { InfoDisclosure } from '../ui/InfoDisclosure'
import { Prosa } from '../Prosa'
import { triggerSafeBrowserDownload } from '../sync/autoExportBrowserAdapter'
import { sanitizeExportFilename, sha256Hex } from '../../lib/export/autoExportEngine'

const ComputationalSolversLabPanel = lazy(() => import('./ComputationalSolversLabPanel'))

type ScanTab = 'builder' | 'cad' | 'skin' | 'neuro' | 'anova'

/** What the app holds for one measurement, and the published reference it is read against (if one exists). */
interface MetricRow {
  readonly label: string
  readonly value: number | undefined
  readonly unit: string
  readonly digits: number
  readonly reference: string
  readonly flag?: (v: number) => string | null
}

// References are the commonly cited adult bands; where no single reference exists the row says so.
const METRIC_ROWS = (v: ReturnType<typeof readUnifiedLocalVitals>): readonly MetricRow[] => [
  { label: 'Height', value: v.heightCm, unit: 'cm', digits: 0, reference: '—' },
  { label: 'Weight', value: v.weightKg, unit: 'kg', digits: 1, reference: '—' },
  {
    label: 'BMI (from height & weight)',
    value: v.heightCm && v.weightKg ? v.weightKg / (v.heightCm / 100) ** 2 : undefined,
    unit: 'kg/m²', digits: 1,
    reference: 'WHO 18.5–24.9 (Asia-Pacific 18.5–22.9)',
    flag: (x) => (x < 18.5 ? 'Underweight (WHO)' : x >= 30 ? 'Obese (WHO)' : x >= 25 ? 'Overweight (WHO)' : x >= 23 ? 'Overweight by Asia-Pacific cut-off' : null),
  },
  { label: 'Body fat', value: v.bodyFatPct, unit: '%', digits: 1, reference: 'No single reference — compare with your own trend' },
  { label: 'Resting heart rate', value: v.restingHr ?? v.heartRate, unit: 'bpm', digits: 0, reference: 'Adults 60–100 (AHA)', flag: (x) => (x < 60 ? 'Below 60' : x > 100 ? 'Above 100' : null) },
  { label: 'Blood pressure (systolic)', value: v.systolic, unit: 'mmHg', digits: 0, reference: 'Normal < 120 (ACC/AHA 2017)', flag: (x) => (x >= 130 ? 'Stage 1+ range' : x >= 120 ? 'Elevated range' : null) },
  { label: 'Blood pressure (diastolic)', value: v.diastolic, unit: 'mmHg', digits: 0, reference: 'Normal < 80 (ACC/AHA 2017)', flag: (x) => (x >= 80 ? 'Stage 1+ range' : null) },
  { label: 'SpO₂', value: v.spo2Pct, unit: '%', digits: 0, reference: 'Usually 95–100 at sea level', flag: (x) => (x < 95 ? 'Below 95' : null) },
  { label: 'Respiratory rate', value: v.respRate, unit: '/min', digits: 0, reference: 'Adults at rest 12–20', flag: (x) => (x < 12 || x > 20 ? 'Outside 12–20' : null) },
  { label: 'HRV', value: v.hrvMs, unit: 'ms', digits: 0, reference: 'Highly individual — compare with your own trend' },
  { label: 'VO₂max', value: v.vo2max, unit: 'mL/kg/min', digits: 1, reference: 'Depends on age & sex — compare with your own trend' },
  { label: 'Sleep (last night)', value: v.sleepH, unit: 'h', digits: 1, reference: 'Adults ≥ 7 h (AASM/SRS)', flag: (x) => (x < 7 ? 'Below 7 h' : null) },
  { label: 'Steps (today)', value: v.steps, unit: 'steps', digits: 0, reference: '—' },
]

const fmt = (value: number, digits: number) => value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 })

function formatP(p: number): string {
  return p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(3)}`
}

/** Plain image statistics of the centre crop. These describe the photo (and its lighting), not the skin's health. */
interface SkinImageStats {
  readonly brightness0100: number
  readonly toneVariation0100: number
  readonly redness: number
  readonly pixels: number
}

function measureCentreCrop(source: CanvasImageSource, w: number, h: number): { stats: SkinImageStats; preview: string } | null {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128
  const ctx = c.getContext('2d'); if (!ctx || w <= 0 || h <= 0) return null
  const side = Math.min(w, h)
  ctx.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, 128, 128)
  const { data } = ctx.getImageData(32, 32, 64, 64)
  const lums: number[] = []
  let sumRedness = 0
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255
    lums.push(0.299 * r + 0.587 * g + 0.114 * b)
    sumRedness += r - g
  }
  const n = lums.length
  const mean = lums.reduce((a, v) => a + v, 0) / n
  const sd = Math.sqrt(lums.reduce((a, v) => a + (v - mean) ** 2, 0) / n)
  return {
    stats: {
      brightness0100: Math.round(mean * 100),
      toneVariation0100: Math.round(sd * 1000) / 10,
      redness: Math.round((sumRedness / n) * 1000) / 1000,
      pixels: n,
    },
    preview: c.toDataURL('image/jpeg', 0.82),
  }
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
  const metricRows = useMemo(() => METRIC_ROWS(vitals), [vitals])
  const recordedCount = metricRows.filter((r) => r.value !== undefined).length

  const [tab, setTab] = useState<ScanTab>(initialTab)

  // CAD (parametric geometry) + CAE (physiological response) — sliders start from the user's own numbers when present.
  const [cadHeightCm, setCadHeightCm] = useState<number>(() => Math.round(vitals.heightCm ?? 170))
  const [cadWeightKg, setCadWeightKg] = useState<number>(() => Math.round(vitals.weightKg ?? 65))
  const [cadBodyFatPct, setCadBodyFatPct] = useState<number>(() => Math.round(vitals.bodyFatPct ?? 20))
  const [cadKyphosisDeg, setCadKyphosisDeg] = useState<number>(30)
  const [caeScenarioId, setCaeScenarioId] = useState<RealWorldCaeScenarioId>('baseline_rest')
  const [caeCondition, setCaeCondition] = useState<RealWorldCaeCondition>(() => REAL_WORLD_CAE_SCENARIOS[0].condition)

  // Skin: nothing is shown until the user captures or picks a photo.
  const [skinCameraActive, setSkinCameraActive] = useState(false)
  const [skinCameraStatus, setSkinCameraStatus] = useState('No photo yet')
  const [skinStats, setSkinStats] = useState<SkinImageStats | null>(null)
  const [skinSource, setSkinSource] = useState<string | null>(null)
  const [skinPreviewUrl, setSkinPreviewUrl] = useState<string | null>(null)
  const skinVideoRef = useRef<HTMLVideoElement | null>(null)
  const skinStreamRef = useRef<MediaStream | null>(null)
  const skinFileRef = useRef<HTMLInputElement | null>(null)
  const cameraSupported = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)

  // Brain: a band-power CSV the user exported. Sleep apnea: numbers copied from the user's own sleep-study report.
  const [eegSummary, setEegSummary] = useState<EegCsvSummary | null>(null)
  const [eegFileName, setEegFileName] = useState<string | null>(null)
  const eegFileRef = useRef<HTMLInputElement | null>(null)
  const [ahiInput, setAhiInput] = useState('')
  const [odiInput, setOdiInput] = useState('')
  const [spo2NadirInput, setSpo2NadirInput] = useState('')

  // ANOVA on values the user typed.
  const [anovaText, setAnovaText] = useState('')

  useEffect(() => () => {
    skinStreamRef.current?.getTracks().forEach((t) => t.stop())
    skinStreamRef.current = null
  }, [])

  const stopSkinCamera = () => {
    skinStreamRef.current?.getTracks().forEach((t) => t.stop()); skinStreamRef.current = null
    if (skinVideoRef.current) skinVideoRef.current.srcObject = null
    setSkinCameraActive(false)
  }

  const toggleSkinCamera = async () => {
    if (skinCameraActive) { stopSkinCamera(); setSkinCameraStatus('Camera stopped'); return }
    if (!cameraSupported) { setSkinCameraStatus('This browser has no camera access — choose a photo instead'); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      skinStreamRef.current = stream; setSkinCameraActive(true)
      setSkinCameraStatus('Camera on — hold the skin area inside the circle, in even daylight')
      requestAnimationFrame(() => { if (skinVideoRef.current) { skinVideoRef.current.srcObject = stream; void skinVideoRef.current.play().catch(() => {}) } })
    } catch { setSkinCameraActive(false); setSkinCameraStatus('Camera permission was refused — choose a photo instead') }
  }

  const captureSkinFrame = () => {
    const v = skinVideoRef.current
    if (!v || !skinCameraActive || v.videoWidth <= 0) { setSkinCameraStatus('Turn the camera on first'); return }
    const res = measureCentreCrop(v, v.videoWidth, v.videoHeight)
    if (!res) { setSkinCameraStatus('Could not read the camera frame'); return }
    setSkinStats(res.stats); setSkinPreviewUrl(res.preview); setSkinSource('Camera frame')
    stopSkinCamera(); setSkinCameraStatus('Frame measured on this device; nothing was uploaded')
  }

  const onSkinPhotoSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return
    const url = URL.createObjectURL(file); const img = new Image()
    img.onload = () => {
      try {
        const res = measureCentreCrop(img, img.naturalWidth, img.naturalHeight)
        if (res) { setSkinStats(res.stats); setSkinPreviewUrl(res.preview); setSkinSource(`Photo: ${file.name}`); setSkinCameraStatus('Photo measured on this device; nothing was uploaded') }
      } finally { URL.revokeObjectURL(url) }
    }
    img.onerror = () => { URL.revokeObjectURL(url); setSkinCameraStatus('That file is not an image this browser can open') }
    img.src = url
  }

  const onEegFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return
    void file.text().then((text) => { setEegFileName(file.name); setEegSummary(summarizeEegBandCsv(text)) })
  }

  const applyCaeScenario = (id: RealWorldCaeScenarioId) => {
    const p = REAL_WORLD_CAE_SCENARIOS.find((s) => s.id === id)
    if (p) { setCaeScenarioId(id); setCaeCondition({ ...p.condition }) }
  }

  const cad = useMemo(() => buildParametricAnatomicalCad({
    heightCm: cadHeightCm, weightKg: cadWeightKg, bodyFatPct: cadBodyFatPct, thoracicKyphosisDeg: cadKyphosisDeg,
  }), [cadHeightCm, cadWeightKg, cadBodyFatPct, cadKyphosisDeg])

  const restingSbp = vitals.systolic
  const restingHr = vitals.restingHr ?? vitals.heartRate
  const realCae = useMemo(() => cad.ok ? evaluateRealWorldPhysiologyCae({
    cad, restingSystolicMmHg: restingSbp ?? 120, restingHrBpm: restingHr ?? 70, condition: caeCondition,
  }) : null, [cad, restingSbp, restingHr, caeCondition])
  const cae = realCae?.biomechanics ?? null

  const osa = useMemo(() => {
    const ahi = Number(ahiInput.trim())
    const spo2 = Number(spo2NadirInput.trim())
    if (!ahiInput.trim() || !spo2NadirInput.trim() || !Number.isFinite(ahi) || !Number.isFinite(spo2)) return null
    const odi = odiInput.trim() ? Number(odiInput.trim()) : null
    return evaluateOsaSleepMonitor({
      ahiEventsPerHour: ahi,
      odiEventsPerHour: odi !== null && Number.isFinite(odi) ? odi : null,
      spo2NadirPct: spo2,
      studySource: 'hsat',
    })
  }, [ahiInput, odiInput, spo2NadirInput])

  const anovaInput = useMemo(() => parseAnovaGroupsText(anovaText), [anovaText])
  const anova = useMemo(() => (anovaInput.groups.length > 0 ? computeOneWayAnova(anovaInput.groups) : null), [anovaInput])

  const exportCadJson = () => {
    if (!cad.ok) return
    const content = JSON.stringify({
      inputs: { heightCm: cadHeightCm, weightKg: cadWeightKg, bodyFatPct: cadBodyFatPct, kyphosisDeg: cadKyphosisDeg, condition: caeCondition },
      restingInputs: { systolicMmHg: restingSbp ?? null, heartRateBpm: restingHr ?? null },
      cad, cae: realCae,
    }, null, 2)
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

  const fromProfile = (has: boolean) => (has ? 'from your data' : 'not recorded — set by slider')
  const sliderRow = (label: string, value: number, unit: string, min: number, max: number, step: number, set: (n: number) => void, note?: string) => (
    <label className="block">
      <span className="flex justify-between gap-2"><span>{label}{note && <span className="ml-1 font-normal text-slate-500 dark:text-slate-400">· {note}</span>}</span><span className="font-mono">{value} {unit}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} className="w-full accent-emerald-700" />
    </label>
  )

  return (
    <section aria-label="Digital Twin Studio" className="pmd-surface-card p-5 text-slate-900 dark:text-white sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-3.5 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">Digital Twin Studio</h2>
          <span className="rounded-full border border-black/10 bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-700 dark:border-white/15 dark:bg-white/[.05] dark:text-slate-200">
            {recordedCount}/{metricRows.length} measurements recorded
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/body-exposure" className="pmd-btn-secondary inline-flex min-h-[38px] items-center rounded-full px-3.5 text-xs font-bold no-underline">Open 3D →</Link>
          {headerBadge}
        </div>
      </header>

      <div role="tablist" aria-label="Twin studio modules" className="pmd-surface-grouped no-scrollbar mt-4 flex gap-1 overflow-x-auto p-1">
        {([
          { id: 'builder', label: 'My data' },
          { id: 'cad', label: 'CAD / CAE' },
          { id: 'skin', label: 'Skin photo' },
          { id: 'neuro', label: 'EEG & apnea' },
          { id: 'anova', label: 'Compare periods' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            data-pmd-native="true"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition sm:flex-1 ${tab === t.id ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white' : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: WHAT THE TWIN ACTUALLY KNOWS */}
      {tab === 'builder' && (
        <div className="mt-4 space-y-3">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Built only from your saved profile, vitals, body-composition entries and imported health files; a dash means nothing is recorded.
          </p>
          <ul className="divide-y divide-black/5 rounded-2xl border border-black/10 dark:divide-white/10 dark:border-white/10">
            {metricRows.map((row) => {
              const note = row.value !== undefined && row.flag ? row.flag(row.value) : null
              return (
                <li key={row.label} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-3 py-2.5 text-xs sm:grid-cols-[minmax(0,1.2fr)_8rem_minmax(0,1.6fr)_9rem]">
                  <span className="font-semibold">{row.label}</span>
                  <span className="text-right font-mono font-bold sm:text-left">{row.value !== undefined ? `${fmt(row.value, row.digits)} ${row.unit}` : <span className="text-slate-400">—</span>}</span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-300">{row.reference}</span>
                  <span className={`text-right text-[11px] font-semibold sm:text-left ${note ? 'text-amber-800 dark:text-amber-300' : 'text-slate-400'}`}>{row.value === undefined ? 'Not recorded' : note ?? 'Within reference'}</span>
                </li>
              )
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Link to="/sync" className="pmd-btn-secondary inline-flex min-h-[44px] items-center rounded-xl px-3.5 text-xs font-bold no-underline">Import health data →</Link>
            <Link to="/health-data" className="pmd-btn-secondary inline-flex min-h-[44px] items-center rounded-xl px-3.5 text-xs font-bold no-underline">Enter measurements →</Link>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">A reference band is a population guide, not a diagnosis. Discuss any flagged value with a clinician.</p>
        </div>
      )}

      {/* TAB 2: PARAMETRIC CAD + PHYSIOLOGICAL CAE */}
      {tab === 'cad' && cad.ok && cae && realCae && (
        <div className="mt-4 space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <strong>CAD</strong> sizes a body model from height, weight, body fat and spine curve. <strong>CAE</strong> runs that body through a condition
            (exercise, fever, heat, dehydration, stress) using standard physiology equations and shows the expected response. Results are model estimates, not measurements.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Conditions">
              {REAL_WORLD_CAE_SCENARIOS.map((preset) => (
                <button key={preset.id} type="button" data-pmd-native="true" aria-pressed={caeScenarioId === preset.id} onClick={() => applyCaeScenario(preset.id)} className={`min-h-[44px] rounded-full border px-3 text-xs font-bold transition ${caeScenarioId === preset.id ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-black/10 bg-white text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200'}`}>{preset.shortLabel}</button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" data-pmd-native="true" onClick={exportCadJson} className="pmd-btn-secondary min-h-[44px] rounded-full px-3.5 font-mono text-[11px] font-bold">Export JSON</button>
              <InfoDisclosure title="Equations used" badge="model estimate">
                <p className="font-mono text-[10px] text-emerald-800 dark:text-cyan-200">{realCae.equationsUsed.join(' · ')}</p>
              </InfoDisclosure>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="pmd-surface-grouped p-3.5"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Heart rate · cardiac output</div><div className="mt-1 font-mono text-xl font-black text-rose-700 dark:text-rose-300">{realCae.predictedHrBpm} bpm</div><div className="font-mono text-[10px] text-slate-600 dark:text-slate-300">CO {realCae.cardiacOutputLMin} L/min · SBP {realCae.predictedSbpMmHg} mmHg</div></div>
            <div className="pmd-surface-grouped p-3.5"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Knee load · foot pressure</div><div className="mt-1 font-mono text-xl font-black text-amber-800 dark:text-amber-300">{cae.jointCompressiveLoad.kneeCompressionBw}× body weight</div><div className="font-mono text-[10px] text-slate-600 dark:text-slate-300">Peak plantar {cae.plantarTripodStress.peakStressKpa} kPa</div></div>
            <div className="pmd-surface-grouped p-3.5"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Fluid balance</div><div className="mt-1 font-mono text-xl font-black text-sky-800 dark:text-cyan-300">{realCae.sweatLossLPerHr} L/h sweat</div><div className="font-mono text-[10px] text-slate-600 dark:text-slate-300">Plasma volume {realCae.plasmaVolumeChangePct}% · wall shear {cae.vascularWallShearPa} Pa</div></div>
          </div>
          <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">First system to reach its limit in this model: {realCae.limitingSystem.replaceAll('_', ' ')}</p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="pmd-surface-grouped space-y-2 p-3.5 text-[11px] font-semibold">
              <div className="font-mono text-[10px] font-extrabold uppercase text-emerald-800 dark:text-cyan-300">CAD · body geometry</div>
              {sliderRow('Height', cadHeightCm, 'cm', 140, 210, 1, setCadHeightCm, fromProfile(vitals.heightCm !== undefined))}
              {sliderRow('Weight', cadWeightKg, 'kg', 40, 140, 1, setCadWeightKg, fromProfile(vitals.weightKg !== undefined))}
              {sliderRow('Body fat', cadBodyFatPct, '%', 6, 45, 1, setCadBodyFatPct, fromProfile(vitals.bodyFatPct !== undefined))}
              {sliderRow('Thoracic kyphosis', cadKyphosisDeg, '°', 18, 55, 1, setCadKyphosisDeg, 'not measured by the app')}
              <p className="font-normal text-slate-500 dark:text-slate-400">
                Resting inputs: SBP {restingSbp !== undefined ? `${restingSbp} mmHg (your data)` : '120 mmHg (assumed — not recorded)'} · HR {restingHr !== undefined ? `${restingHr} bpm (your data)` : '70 bpm (assumed — not recorded)'}
              </p>
            </div>
            <div className="pmd-surface-grouped space-y-2 p-3.5 text-[11px] font-semibold">
              <div className="font-mono text-[10px] font-extrabold uppercase text-amber-800 dark:text-amber-300">CAE · condition</div>
              <label className="block"><span className="flex justify-between"><span>Activity</span><span className="font-mono">{caeCondition.activityMet.toFixed(1)} MET</span></span><input type="range" min={1} max={12} step={0.2} value={caeCondition.activityMet} onChange={(e) => { const met = Number(e.target.value); setCaeCondition((c) => ({ ...c, activityMet: met, gaitSpeedMps: Number((0.8 + (met - 1) * 0.34).toFixed(1)) })) }} className="w-full accent-amber-700" /></label>
              <label className="block"><span className="flex justify-between"><span>Core temperature (fever)</span><span className="font-mono">{caeCondition.coreTempC.toFixed(1)} °C</span></span><input type="range" min={36.2} max={40.4} step={0.1} value={caeCondition.coreTempC} onChange={(e) => setCaeCondition((c) => ({ ...c, coreTempC: Number(e.target.value) }))} className="w-full accent-rose-700" /></label>
              <label className="block"><span className="flex justify-between"><span>Air temperature</span><span className="font-mono">{caeCondition.ambientTempC} °C</span></span><input type="range" min={15} max={45} value={caeCondition.ambientTempC} onChange={(e) => setCaeCondition((c) => ({ ...c, ambientTempC: Number(e.target.value) }))} className="w-full accent-orange-700" /></label>
              <label className="block"><span className="flex justify-between"><span>Fluid deficit</span><span className="font-mono">{caeCondition.fluidDeficitPct.toFixed(1)}% body weight</span></span><input type="range" min={0} max={5.5} step={0.1} value={caeCondition.fluidDeficitPct} onChange={(e) => setCaeCondition((c) => ({ ...c, fluidDeficitPct: Number(e.target.value) }))} className="w-full accent-sky-700" /></label>
              <label className="block"><span className="flex justify-between"><span>Psychological stress</span><span className="font-mono">{caeCondition.stressIndex0100}/100</span></span><input type="range" min={0} max={100} step={2} value={caeCondition.stressIndex0100} onChange={(e) => setCaeCondition((c) => ({ ...c, stressIndex0100: Number(e.target.value) }))} className="w-full accent-purple-700" /></label>
            </div>
          </div>
          <Link to="/body-exposure" className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white no-underline">See the anatomy in 3D →</Link>
          <details className="pmd-surface-grouped p-3">
            <summary className="min-h-[44px] cursor-pointer text-xs font-extrabold text-emerald-800 dark:text-emerald-300">Numerical solvers (FEA, 1D vessel flow, Hodgkin–Huxley neuron)</summary>
            <div className="mt-3">
              <Suspense fallback={<p className="text-xs text-slate-500">Loading solvers…</p>}>
                <ComputationalSolversLabPanel />
              </Suspense>
            </div>
          </details>
        </div>
      )}

      {/* TAB 3: SKIN PHOTO — measured only from a photo the user provides */}
      {tab === 'skin' && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="pmd-surface-grouped space-y-3 p-4 lg:col-span-5">
            <div className="relative flex h-52 items-center justify-center overflow-hidden rounded-2xl border border-black/15 bg-slate-950">
              <video ref={skinVideoRef} muted playsInline className={`h-full w-full object-cover ${skinCameraActive ? 'block' : 'hidden'}`} />
              {!skinCameraActive && skinPreviewUrl && <img src={skinPreviewUrl} alt="Measured area of your photo" className="h-full w-full object-cover" />}
              {!skinCameraActive && !skinPreviewUrl && <p className="px-4 text-center text-xs text-slate-300">No photo yet. Nothing is measured until you take or choose one.</p>}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center"><div className="h-24 w-24 rounded-full border-2 border-dashed border-emerald-400/85" /></div>
            </div>
            <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300" role="status">{skinCameraStatus}</p>
            <div className="grid grid-cols-2 gap-2">
              <input ref={skinFileRef} type="file" accept="image/*" capture="environment" onChange={onSkinPhotoSelected} className="sr-only" aria-label="Take or choose a skin photo" />
              <button type="button" data-pmd-native="true" onClick={() => skinFileRef.current?.click()} className="min-h-[44px] rounded-xl bg-emerald-700 text-xs font-bold text-white">Take / choose photo</button>
              {cameraSupported && (
                skinCameraActive
                  ? <button type="button" data-pmd-native="true" onClick={captureSkinFrame} className="pmd-btn-secondary min-h-[44px] rounded-xl text-xs font-bold">Measure this frame</button>
                  : <button type="button" data-pmd-native="true" onClick={() => void toggleSkinCamera()} className="pmd-btn-secondary min-h-[44px] rounded-xl text-xs font-bold">Use live camera</button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">The photo stays on this device and is not saved after you leave the page.</p>
          </div>

          <div className="flex flex-col gap-3 lg:col-span-7">
            <div className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">{skinSource ? `Source: ${skinSource}` : 'Source: none'}</div>
            <div className="grid grid-cols-3 gap-3">
              <div className="pmd-surface-grouped p-4"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Brightness</div><div className="mt-1 font-mono text-2xl font-black">{skinStats ? skinStats.brightness0100 : '—'}</div><div className="text-[10px] text-slate-500">0 black – 100 white</div></div>
              <div className="pmd-surface-grouped p-4"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Tone variation</div><div className="mt-1 font-mono text-2xl font-black text-sky-800 dark:text-cyan-300">{skinStats ? skinStats.toneVariation0100 : '—'}</div><div className="text-[10px] text-slate-500">SD of brightness, ×100</div></div>
              <div className="pmd-surface-grouped p-4"><div className="font-mono text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">Red – green</div><div className="mt-1 font-mono text-2xl font-black text-rose-700 dark:text-rose-300">{skinStats ? skinStats.redness : '—'}</div><div className="text-[10px] text-slate-500">mean R − G, −1 to 1</div></div>
            </div>
            <div className="pmd-surface-grouped space-y-1.5 p-4 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
              <p><strong>What this is:</strong> plain colour statistics of the {skinStats ? `${skinStats.pixels.toLocaleString('en-US')}-pixel` : ''} area inside the circle. They change with lighting, camera and distance, so compare photos only when taken the same way.</p>
              <p><strong>What this is not:</strong> it does not estimate skin age, hydration or barrier function, and it cannot judge moles or lesions. A changing mole needs a doctor.</p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: EEG FILE + SLEEP-APNEA REPORT */}
      {tab === 'neuro' && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="pmd-surface-grouped space-y-3 p-4">
            <div className="font-mono text-[11px] font-extrabold uppercase text-emerald-800 dark:text-cyan-300">EEG band power</div>
            <Prosa kelas="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">The app does not connect to a headset. Export a CSV from your headset app (for Muse: Mind Monitor; Emotiv, Neurosity and OpenBCI can also export band power) and open it here. Columns named Delta, Theta, Alpha, Beta and Gamma are read.</Prosa>
            <input ref={eegFileRef} type="file" accept=".csv,text/csv,text/plain" onChange={onEegFileSelected} className="sr-only" aria-label="Open EEG CSV file" />
            <button type="button" data-pmd-native="true" onClick={() => eegFileRef.current?.click()} className="min-h-[44px] w-full rounded-xl bg-emerald-700 text-xs font-bold text-white">Open EEG CSV</button>
            {!eegSummary && <p className="text-xs text-slate-500 dark:text-slate-400">No EEG file opened — nothing to show.</p>}
            {eegSummary && !eegSummary.ok && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{eegFileName}: {eegSummary.error}</p>}
            {eegSummary?.ok && (
              <div className="space-y-2">
                <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">{eegFileName} · {eegSummary.rows.toLocaleString('en-US')} rows · {eegSummary.scale === 'log10_mind_monitor' ? 'Mind Monitor log10 power, converted to linear' : 'read as linear power'}</div>
                {EEG_BANDS.map((b) => (
                  <div key={b} className="text-xs">
                    <div className="flex justify-between font-mono"><span className="font-bold capitalize">{b} <span className="font-normal text-slate-500">{EEG_BAND_HZ[b]}</span></span><span className="font-bold">{eegSummary.relativePct[b]}%</span></div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"><div className="h-full rounded-full bg-emerald-700 dark:bg-emerald-400" style={{ width: `${eegSummary.relativePct[b]}%` }} /></div>
                  </div>
                ))}
                <div className="font-mono text-xs">θ/β {eegSummary.thetaBetaRatio} · α/θ {eegSummary.alphaThetaRatio}</div>
                <Prosa kelas="text-[11px] text-slate-500 dark:text-slate-400">Share of total power across the recording. Consumer headsets are noisy and these ratios are not diagnostic; they are useful for comparing your own sessions recorded the same way.</Prosa>
              </div>
            )}
          </div>

          <div className="pmd-surface-grouped space-y-3 p-4">
            <div className="font-mono text-[11px] font-extrabold uppercase text-emerald-800 dark:text-cyan-300">Sleep apnea (from your sleep-study report)</div>
            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">Copy the numbers from a polysomnography (PSG) or home sleep test report. Watches and rings do not measure AHI.</p>
            <div className="grid grid-cols-3 gap-2">
              {([
                { label: 'AHI (events/h)', value: ahiInput, set: setAhiInput },
                { label: 'ODI (events/h, optional)', value: odiInput, set: setOdiInput },
                { label: 'Lowest SpO₂ (%)', value: spo2NadirInput, set: setSpo2NadirInput },
              ]).map((f) => (
                <label key={f.label} className="font-mono text-[10px] font-bold text-slate-600 dark:text-slate-200">
                  {f.label}
                  <input type="text" inputMode="decimal" value={f.value} onChange={(e) => f.set(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-lg border border-black/15 bg-white px-2 text-sm font-bold text-slate-900 dark:border-white/15 dark:bg-black dark:text-white" />
                </label>
              ))}
            </div>
            {!osa && <p className="text-xs text-slate-500 dark:text-slate-400">Enter AHI and lowest SpO₂ to see the severity band.</p>}
            {osa && !osa.ok && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{osa.error}</p>}
            {osa?.ok && (
              <div className="space-y-1.5">
                <div className={`font-mono text-2xl font-black ${osa.clinicianReferralRequired ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>AHI {osa.ahiEventsPerHour} · {osa.severity}</div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">AASM bands: normal &lt; 5, mild 5–14, moderate 15–29, severe ≥ 30 events per hour.</p>
                <p className={`text-[11px] leading-relaxed ${osa.clinicianReferralRequired ? 'font-semibold text-rose-700 dark:text-rose-300' : 'text-slate-600 dark:text-slate-300'}`}>{osa.referralGuidance}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: COMPARE PERIODS — one-way ANOVA on values the user enters */}
      {tab === 'anova' && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="pmd-surface-grouped space-y-2 p-4">
            <label htmlFor="anova-input" className="font-mono text-[11px] font-extrabold uppercase text-emerald-800 dark:text-cyan-300">Your readings, one period per line</label>
            <Prosa kelas="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">Use the same measurement in every line, e.g. morning resting heart rate per month. At least two periods and three readings in total.</Prosa>
            <textarea id="anova-input" value={anovaText} onChange={(e) => setAnovaText(e.target.value)} rows={6} placeholder={'January: 66, 64, 65, 67\nFebruary: 63, 62, 64\nMarch: 60, 61, 59, 62'} className="w-full rounded-xl border border-black/15 bg-white p-3 font-mono text-xs text-slate-900 dark:border-white/15 dark:bg-black dark:text-white" />
            {anovaInput.rejectedLines.length > 0 && <p role="alert" className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">Not read (use “Label: 1, 2, 3”): {anovaInput.rejectedLines.join(' · ')}</p>}
          </div>
          <div className="pmd-surface-grouped space-y-3 p-4">
            {!anova && <p className="text-xs text-slate-500 dark:text-slate-400">Nothing entered yet — no statistics are shown.</p>}
            {anova && !anova.table && <p className="text-xs text-slate-600 dark:text-slate-300">Need at least two periods and three readings in total.</p>}
            {anova?.table && (
              <>
                <div className="font-mono text-sm font-black">{anova.table.pValue < 0.05 ? 'The period means differ' : 'No clear difference between periods'} · {formatP(anova.table.pValue)}</div>
                <div className="space-y-2">
                  {anova.groups.map((g) => (
                    <div key={g.label} className="flex justify-between font-mono text-xs"><span className="font-bold">{g.label}</span><span>{g.mean} ± {g.sd} (n = {g.n})</span></div>
                  ))}
                </div>
                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">F({anova.table.df1}, {anova.table.df2}) = {anova.table.fStatistic} · η² = {anova.table.etaSquared}</div>
                <Prosa kelas="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">One-way ANOVA treats every reading as independent. Daily readings from one person are not fully independent, so read this as a rough guide; whether higher or lower is better depends on the measurement.</Prosa>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

export default DigitalTwinScanFlow
