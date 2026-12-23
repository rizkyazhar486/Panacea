import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FloatingIconPopover } from '../ui/FloatingIconPopover'
import { getDemoTersimpan } from '../../lib/profile'
import { type Vitals } from '../../lib/healthVitals'
import { readUnifiedLocalVitals } from '../../domains/identity/bootVitals'
import { useOptionalStore } from '../../lib/store'
import { useOptionalLongitudinalState } from '../../lib/useLongitudinalState'

export interface PersonalBodyGlassTelemetryProps {
  readonly userName?: string
  readonly recoveryScore?: number
  readonly strainScore?: number
  readonly sleepScore?: number
  readonly restingHeartRate?: number
  readonly rmssdMs?: number
  readonly hrr60Bpm?: number
  readonly bodyWeightKg?: number
  readonly bodyFatPercent?: number
  readonly leanMassKg?: number
  readonly biologicalAgeDeltaYears?: number
  readonly longitudinalId?: string
  readonly compact?: boolean
  readonly onOpenFullBody?: () => void
}

function posNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null
}

function latestLongMetric(
  eventsById: Record<string, { value?: unknown }> | undefined,
  metricEventIds: Record<string, readonly string[]> | undefined,
  metric: string,
): number | null {
  if (!eventsById || !metricEventIds) return null
  const ids = metricEventIds[metric]
  if (!ids || ids.length === 0) return null
  return posNum(eventsById[ids[ids.length - 1]]?.value)
}

export const PersonalBodyGlassTelemetry: React.FC<PersonalBodyGlassTelemetryProps> = ({
  userName,
  recoveryScore,
  strainScore,
  sleepScore,
  restingHeartRate,
  rmssdMs,
  hrr60Bpm,
  bodyWeightKg,
  bodyFatPercent,
  leanMassKg,
  biologicalAgeDeltaYears,
  longitudinalId,
  compact = false,
  onOpenFullBody,
}) => {
  const store = useOptionalStore()
  const longitudinal = useOptionalLongitudinalState()
  const [activePillar, setActivePillar] = useState<'CARDIO' | 'METABOLIC' | 'NEURO' | 'ORTHO' | 'ENDOCRINE'>('CARDIO')
  const [showDoctrine, setShowDoctrine] = useState(false)
  const truthBtnRef = useRef<HTMLButtonElement>(null)
  const [rev, setRev] = useState(0)

  useEffect(() => {
    const bump = () => setRev((x) => x + 1)
    window.addEventListener('panacea:health-updated', bump)
    window.addEventListener('panacea:body-character-updated', bump)
    window.addEventListener('storage', bump)
    return () => {
      window.removeEventListener('panacea:health-updated', bump)
      window.removeEventListener('panacea:body-character-updated', bump)
      window.removeEventListener('storage', bump)
    }
  }, [])

  const account = store?.account ?? null
  const activePatient = useMemo(
    () => store?.state.patients.find((p) => p.id === store.state.activePatientId) ?? null,
    [store],
  )

  const vitals = useMemo<Partial<Vitals>>(() => {
    void rev
    try {
      return readUnifiedLocalVitals(account, {
        patient: activePatient,
        patientVitals: activePatient ? store?.state.vitals[activePatient.id] : undefined,
        sleepLogs: store?.state.sleepLogs,
      })
    } catch {
      return {}
    }
  }, [account, activePatient, store?.state.vitals, store?.state.sleepLogs, rev])

  const demo = useMemo(() => {
    void rev
    try {
      return getDemoTersimpan()
    } catch {
      return {}
    }
  }, [rev])

  const eventsById = longitudinal?.state?.eventsById
  const metricIds = longitudinal?.state?.metricEventIds
  const totalEvents = eventsById ? Object.keys(eventsById).length : 0

  const rhr = restingHeartRate ?? posNum(vitals.restingHr) ?? posNum(vitals.heartRate) ?? latestLongMetric(eventsById, metricIds, 'restingHr')
  const rmssd = rmssdMs ?? posNum(vitals.hrvMs) ?? latestLongMetric(eventsById, metricIds, 'hrvMs')
  const spo2 = posNum(vitals.spo2Pct) ?? latestLongMetric(eventsById, metricIds, 'spo2Pct')
  const respRate = posNum(vitals.respRate) ?? latestLongMetric(eventsById, metricIds, 'respRate')
  const tempC = posNum(vitals.bodyTempC) ?? latestLongMetric(eventsById, metricIds, 'bodyTempC')
  const sleepH = posNum(vitals.sleepH) ?? latestLongMetric(eventsById, metricIds, 'sleepH')
  const steps = posNum(vitals.steps) ?? latestLongMetric(eventsById, metricIds, 'steps')
  const systolic = posNum(vitals.systolic)
  const diastolic = posNum(vitals.diastolic)
  const weightKg = bodyWeightKg ?? posNum(vitals.weightKg) ?? posNum(demo.weightKg)
  const fatPct = bodyFatPercent ?? posNum(vitals.bodyFatPct)
  const muscleKg =
    leanMassKg ??
    posNum(vitals.skeletalMuscleKg) ??
    (weightKg != null && fatPct != null ? Number((weightKg * (1 - fatPct / 100)).toFixed(1)) : null)

  const derivedRecovery =
    recoveryScore ??
    posNum(vitals.recoveryPct) ??
    (rmssd != null ? Math.min(100, Math.max(15, Math.round((rmssd / 80) * 100))) : null)

  const derivedStrain =
    strainScore ??
    posNum(vitals.strain) ??
    (steps != null ? Number(Math.min(21, (steps / 12000) * 15).toFixed(1)) : null)

  const derivedSleepScore =
    sleepScore ??
    (sleepH != null ? Math.min(100, Math.round((sleepH / 8) * 100)) : null)

  const C = 226.2
  const recoveryOffset = derivedRecovery != null ? C - (derivedRecovery / 100) * C : C
  const strainOffset = derivedStrain != null ? C - (Math.min(21, derivedStrain) / 21) * C : C
  const sleepOffset = derivedSleepScore != null ? C - (derivedSleepScore / 100) * C : C

  const bpText = systolic != null && diastolic != null ? `${Math.round(systolic)}/${Math.round(diastolic)} mmHg` : null

  const healthspanPillars = [
    {
      id: 'CARDIO' as const,
      label: 'Cardiovascular',
      jewel: '#0A84FF',
      score: derivedRecovery != null ? `${derivedRecovery}%` : '—',
      metric: `RHR ${rhr != null ? `${Math.round(rhr)} bpm` : '—'} · BP ${bpText ?? '—'} · SpO2 ${spo2 != null ? `${spo2.toFixed(1)}%` : '—'}`,
      desc:
        rhr != null || bpText != null || spo2 != null
          ? 'Reflects recorded resting pulse, brachial pressure, and peripheral oxygenation from your profile or connected Bluetooth wearable.'
          : 'No resting HR, BP, or SpO2 recorded yet. Pair a monitor in 25 Wearable Hub or enter measurements in Health Data.',
    },
    {
      id: 'METABOLIC' as const,
      label: 'Metabolism',
      jewel: '#00BF63',
      score: fatPct != null ? `${(100 - fatPct).toFixed(0)}%` : '—',
      metric: `Weight ${weightKg != null ? `${weightKg.toFixed(1)} kg` : '—'} · Steps ${steps != null ? Math.round(steps).toLocaleString('en-US') : '—'}`,
      desc:
        weightKg != null || steps != null
          ? 'Derived strictly from recorded body weight, body-fat percentage, and measured daily ambulation.'
          : 'No weight or step exposure recorded yet. Enter quick baseline values in Your Body -> Body.',
    },
    {
      id: 'NEURO' as const,
      label: 'Autonomic',
      jewel: '#C084FC',
      score: derivedSleepScore != null ? `${derivedSleepScore}%` : '—',
      metric: `HRV ${rmssd != null ? `${Math.round(rmssd)} ms` : '—'} · Sleep ${sleepH != null ? `${sleepH.toFixed(1)} h` : '—'}`,
      desc:
        rmssd != null || sleepH != null
          ? 'Reflects recorded RMSSD heart-rate variability and overnight sleep duration without synthetic interpolation.'
          : 'No overnight HRV or sleep duration recorded yet. Capture a 5-min Bluetooth R-R interval session or import wearable sleep.',
    },
    {
      id: 'ORTHO' as const,
      label: 'Musculoskeletal',
      jewel: '#FF9F0A',
      score: muscleKg != null ? `${muscleKg.toFixed(1)} kg` : '—',
      metric: `Lean ${muscleKg != null ? `${muscleKg.toFixed(1)} kg` : '—'} · Body fat ${fatPct != null ? `${fatPct.toFixed(1)}%` : '—'}`,
      desc:
        muscleKg != null
          ? 'Estimated lean mass from recorded skeletal muscle reading or body weight and body fat %.'
          : 'Enter body fat % or BIA scale sync in Your Body -> Body to populate lean mass.',
    },
    {
      id: 'ENDOCRINE' as const,
      label: 'Thermoregulation',
      jewel: '#FF453A',
      score: tempC != null ? `${tempC.toFixed(1)}°C` : '—',
      metric: `Temp ${tempC != null ? `${tempC.toFixed(1)}°C` : '—'} · Resp ${respRate != null ? `${Math.round(respRate)}/min` : '—'}`,
      desc:
        tempC != null || respRate != null
          ? 'Tracks recorded skin/core thermometer and respiratory cadence events in canonical longitudinal storage.'
          : 'No thermometer or respiratory rate reading logged yet.',
    },
  ]

  const currentPillar = healthspanPillars.find((p) => p.id === activePillar) ?? healthspanPillars[0]
  const displayName = userName ?? activePatient?.name ?? account?.name ?? 'Personal Record'
  const effectiveLid =
    longitudinalId ??
    (account ? `LID-${(account.id ?? account.email).slice(-8).toUpperCase()}` : 'UNAUTHENTICATED-DRAFT')

  return (
    <section
      aria-label="Cathedral Healthspan & Longitudinal Identity Matrix"
      className="pmd-surface-grouped rounded-3xl border border-black/10 p-4 text-slate-900 dark:border-emerald-500/25 dark:bg-white/[.03] dark:text-white sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-3.5 dark:border-white/10">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#047857]" />
            <span className="font-astro-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Longitudinal Telemetry · Recorded Signals Only
            </span>
            <span className="font-astro-mono rounded-full border border-black/10 bg-white/80 px-2 py-0.5 text-[10px] text-slate-700 dark:border-white/10 dark:bg-white/[.06] dark:text-slate-200">
              {effectiveLid}
            </span>
          </div>
          <h3 className="mt-2 flex flex-wrap items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
            <span>{displayName}</span>
            <span className="rounded-full border border-emerald-600/25 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
              {biologicalAgeDeltaYears != null
                ? `${biologicalAgeDeltaYears > 0 ? '+' : ''}${biologicalAgeDeltaYears} yrs`
                : `${totalEvents} canonical events · Draft (clinically_reviewed=false)`}
            </span>
          </h3>
        </div>

        <button
          ref={truthBtnRef}
          type="button"
          data-pmd-native="true"
          aria-expanded={showDoctrine}
          onClick={() => setShowDoctrine((v) => !v)}
          className="font-astro-mono min-h-[34px] cursor-pointer rounded-full border border-black/10 bg-white px-3.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/15 dark:bg-white/[.06] dark:text-slate-200 dark:hover:bg-white/10"
        >
          Truth &amp; Safety Charter
        </button>
      </div>

      <FloatingIconPopover
        open={showDoctrine}
        onClose={() => setShowDoctrine(false)}
        anchorRef={truthBtnRef}
        title="Truth & Safety Charter"
        badge="Recorded only"
        align="right"
        desktopWidth={360}
        role="note"
      >
        <p className="m-0 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          Canonical patient truth fails closed: unrecorded measurements render as &ldquo;—&rdquo; and never fabricate surrogate biometrics or diagnosis. Computed indices remain unverified drafts (clinically_reviewed=false) until signed by an authorized STR clinician.
        </p>
      </FloatingIconPopover>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3.5 rounded-2xl border border-emerald-600/20 bg-white/90 p-3.5 dark:border-emerald-500/25 dark:bg-white/[.03]">
          <div className="relative flex h-[64px] w-[64px] shrink-0 items-center justify-center">
            <svg className="h-[64px] w-[64px] -rotate-90" viewBox="0 0 88 88">
              <circle cx="44" cy="44" r="36" stroke="currentColor" className="text-slate-200 dark:text-white/10" strokeWidth="7" fill="none" />
              <circle cx="44" cy="44" r="36" stroke="#047857" strokeWidth="7" strokeDasharray={C} strokeDashoffset={recoveryOffset} strokeLinecap="round" fill="none" />
            </svg>
            <span className="absolute text-[13px] font-bold text-emerald-700 dark:text-emerald-400">
              {derivedRecovery != null ? `${derivedRecovery}%` : '—'}
            </span>
          </div>
          <div className="min-w-0">
            <div className="font-astro-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">Autonomic Readiness</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Vagal Recovery</div>
            <div className="font-astro-mono text-[11px] text-slate-500 dark:text-slate-400">
              HRV {rmssd != null ? `${Math.round(rmssd)} ms` : '—'} · HRR60 {hrr60Bpm != null ? `${hrr60Bpm} bpm` : '—'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-amber-500/25 bg-white/90 p-3.5 dark:border-amber-400/25 dark:bg-white/[.03]">
          <div className="relative flex h-[64px] w-[64px] shrink-0 items-center justify-center">
            <svg className="h-[64px] w-[64px] -rotate-90" viewBox="0 0 88 88">
              <circle cx="44" cy="44" r="36" stroke="currentColor" className="text-slate-200 dark:text-white/10" strokeWidth="7" fill="none" />
              <circle cx="44" cy="44" r="36" stroke="#FF9F0A" strokeWidth="7" strokeDasharray={C} strokeDashoffset={strainOffset} strokeLinecap="round" fill="none" />
            </svg>
            <span className="absolute text-[13px] font-bold text-amber-600 dark:text-amber-400">
              {derivedStrain != null ? derivedStrain : '—'}
            </span>
          </div>
          <div className="min-w-0">
            <div className="font-astro-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">Daily Exposure</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Physical Load</div>
            <div className="font-astro-mono text-[11px] text-slate-500 dark:text-slate-400">
              Steps {steps != null ? Math.round(steps).toLocaleString('en-US') : '—'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-purple-500/25 bg-white/90 p-3.5 dark:border-purple-400/25 dark:bg-white/[.03]">
          <div className="relative flex h-[64px] w-[64px] shrink-0 items-center justify-center">
            <svg className="h-[64px] w-[64px] -rotate-90" viewBox="0 0 88 88">
              <circle cx="44" cy="44" r="36" stroke="currentColor" className="text-slate-200 dark:text-white/10" strokeWidth="7" fill="none" />
              <circle cx="44" cy="44" r="36" stroke="#AF52DE" strokeWidth="7" strokeDasharray={C} strokeDashoffset={sleepOffset} strokeLinecap="round" fill="none" />
            </svg>
            <span className="absolute text-[13px] font-bold text-purple-700 dark:text-purple-400">
              {derivedSleepScore != null ? `${derivedSleepScore}%` : '—'}
            </span>
          </div>
          <div className="min-w-0">
            <div className="font-astro-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">Restorative Sleep</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Sleep &amp; RHR</div>
            <div className="font-astro-mono text-[11px] text-slate-500 dark:text-slate-400">
              RHR {rhr != null ? `${Math.round(rhr)} bpm` : '—'} · Sleep {sleepH != null ? `${sleepH.toFixed(1)}h` : '—'}
            </div>
          </div>
        </div>
      </div>

      {compact ? (
        onOpenFullBody ? (
          <div className="mt-3 flex justify-end border-t border-black/10 pt-3 dark:border-white/10">
            <button
              type="button"
              data-pmd-native="true"
              onClick={onOpenFullBody}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Explore Anatomy &amp; Full Telemetry →
            </button>
          </div>
        ) : null
      ) : (
        <>
          <div className="mt-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-astro-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">
                5 Recorded System Pillars
              </span>
              <Link to="/sync" className="font-astro-mono text-[10px] font-bold text-emerald-700 hover:underline dark:text-emerald-300">
                Sync wearables or enter Health Data →
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {healthspanPillars.map((p) => {
                const active = activePillar === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-pmd-native="true"
                    onClick={() => setActivePillar(p.id)}
                    style={active ? { borderColor: p.jewel } : undefined}
                    className={`cursor-pointer rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'bg-white shadow-xs dark:bg-white/[.08]'
                        : 'border-black/10 bg-white/70 hover:bg-white dark:border-white/10 dark:bg-white/[.02] dark:hover:bg-white/[.05]'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.jewel }} />
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{p.score}</span>
                    </div>
                    <div className="truncate text-[11px] font-semibold text-slate-800 dark:text-slate-100">{p.label}</div>
                  </button>
                )
              })}
            </div>

            <div
              className="mt-2.5 rounded-2xl border border-black/10 bg-white/90 p-3.5 dark:border-white/10 dark:bg-white/[.025]"
              style={{ borderLeft: `4px solid ${currentPillar.jewel}` }}
            >
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="m-0 text-xs font-bold text-slate-900 dark:text-white">{currentPillar.label} Summary</h4>
                <span className="font-astro-mono text-[11px] text-slate-600 dark:text-slate-300">{currentPillar.metric}</span>
              </div>
              <p className="m-0 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{currentPillar.desc}</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-black/10 pt-3.5 dark:border-white/10 sm:grid-cols-4">
            <div className="rounded-2xl border border-black/10 bg-white/90 p-3 dark:border-white/10 dark:bg-white/[.025]">
              <div className="font-astro-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">Weight</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                {weightKg != null ? weightKg.toFixed(1) : '—'} <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">kg</span>
              </div>
              <div className="font-astro-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">{weightKg != null ? 'Recorded' : 'Not recorded'}</div>
            </div>

            <div className="rounded-2xl border border-black/10 bg-white/90 p-3 dark:border-white/10 dark:bg-white/[.025]">
              <div className="font-astro-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">Lean Mass</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                {muscleKg != null ? muscleKg.toFixed(1) : '—'} <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">kg</span>
              </div>
              <div className="font-astro-mono text-[10px] text-sky-700 dark:text-sky-300">
                Body fat: {fatPct != null ? `${fatPct.toFixed(1)}%` : '—'}
              </div>
            </div>

            <div className="rounded-2xl border border-black/10 bg-white/90 p-3 dark:border-white/10 dark:bg-white/[.025]">
              <div className="font-astro-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">Blood Pressure</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">{bpText ?? '—'}</div>
              <div className="font-astro-mono text-[10px] text-slate-500 dark:text-slate-400">{bpText ? 'Oscillometric / log' : 'Not recorded'}</div>
            </div>

            <div className="rounded-2xl border border-black/10 bg-white/90 p-3 dark:border-white/10 dark:bg-white/[.025]">
              <div className="font-astro-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">SpO2 &amp; Temp</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                {spo2 != null ? `${spo2.toFixed(1)}%` : '—'}
              </div>
              <div className="font-astro-mono text-[10px] text-slate-500 dark:text-slate-400">
                Temp: {tempC != null ? `${tempC.toFixed(1)}°C` : '—'}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
