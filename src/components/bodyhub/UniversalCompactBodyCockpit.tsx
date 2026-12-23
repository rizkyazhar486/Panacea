import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../lib/store'
import { readUnifiedLocalVitals } from '../../domains/identity/localRecovery'
import { getWorkouts } from '../../lib/workoutStore'
import { buildCockpitReadout, type CockpitInput, type Reading } from '../../domains/personal-health/engine/bodyCockpitReadout'
import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'

const BODY_KEY = 'pm_bodycomp_v1'
const PROFILE_KEY = 'pmd_health_profile'

/** Positive numbers only; anything else stays undefined so the readout reports it as missing. */
const pos = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined)

/** The numbers the person typed into the body and profile forms, with no defaults filled in. */
function readEntered(): CockpitInput {
  const out: CockpitInput = {}
  try {
    const b = JSON.parse(localStorage.getItem(BODY_KEY) || 'null')
    if (b && typeof b === 'object') {
      Object.assign(out, {
        weightKg: pos(b.w), heightCm: pos(b.h), age: pos(b.age),
        waistCm: pos(b.waist), hipCm: pos(b.hip), neckCm: pos(b.neck),
        muscleMassKg: pos(b.smm),
      })
      if (b.g === 'M' || b.g === 'F') out.sex = b.g
      const w = pos(b.w), fat = pos(b.bfm)
      if (w && fat) out.bodyFatPct = (fat / w) * 100
    }
  } catch { /* unreadable storage is the same as nothing entered */ }
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null')
    if (p && typeof p === 'object') {
      for (const [k, v] of Object.entries({
        weightKg: pos(p.weightKg), heightCm: pos(p.heightCm), age: pos(p.age),
        bodyFatPct: pos(p.bodyFatPct), muscleMassKg: pos(p.muscleMassKg),
      })) if (v !== undefined) (out as Record<string, number>)[k] = v
      if (p.sex === 'M' || p.sex === 'F') out.sex = p.sex
    }
  } catch { /* same */ }
  return out
}

function readWeeklyWorkoutMinutes(nowMs: number): number | undefined {
  try {
    const cutoff = nowMs - 7 * 86_400_000
    const mins = getWorkouts()
      .filter((w) => Date.parse(w.mulai) >= cutoff && Number.isFinite(w.durasi) && w.durasi > 0)
      .reduce((acc, w) => acc + w.durasi / 60, 0)
    return mins > 0 ? Math.round(mins) : undefined
  } catch {
    return undefined
  }
}

function Tile({ label, reading, unit, digits = 0, hint }: { label: string; reading: Reading | null; unit?: string; digits?: number; hint: string }) {
  return (
    <div
      className="rounded-2xl border border-black/8 bg-slate-50/80 p-3.5 dark:border-white/[.08] dark:bg-white/[.03]"
      data-tile={label}
      data-state={reading ? reading.basis : 'missing'}
    >
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-white/45">{label}</span>
      {reading ? (
        <>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-slate-900 tabular-nums dark:text-white">{reading.value.toFixed(digits)}</span>
            {unit && <span className="text-xs font-bold text-slate-500 dark:text-white/50">{unit}</span>}
          </div>
          <span className="mt-1 block text-[11px] text-slate-500 dark:text-white/55">{reading.basis === 'derived' ? `Calculated: ${reading.source}` : 'Recorded'}</span>
        </>
      ) : (
        <>
          <div className="mt-1 text-2xl font-black text-slate-300 dark:text-white/30"><span aria-hidden="true">—</span><span className="sr-only">not recorded</span></div>
          <span className="mt-1 block text-[11px] text-slate-500 dark:text-white/55">{hint}</span>
        </>
      )}
    </div>
  )
}

// One compact summary of the person's own body numbers. It shows only what was recorded or can be calculated from
// recorded inputs; everything else is "—" with what would unlock it. No defaults, no scores without a validated source.
export function UniversalCompactBodyCockpit() {
  const { account, activePatient } = useStore()
  const [rev, setRev] = useState(0)

  useEffect(() => {
    const bump = () => setRev((c) => c + 1)
    window.addEventListener('panacea:health-updated', bump)
    window.addEventListener('storage', bump)
    return () => { window.removeEventListener('panacea:health-updated', bump); window.removeEventListener('storage', bump) }
  }, [])

  const readout = useMemo(() => {
    void rev
    const now = new Date()
    const vitals = readUnifiedLocalVitals(account, { patient: activePatient })
    const entered = readEntered()
    return buildCockpitReadout({
      ...entered,
      weightKg: vitals.weightKg ?? entered.weightKg, heightCm: vitals.heightCm ?? entered.heightCm,
      bodyFatPct: vitals.bodyFatPct ?? entered.bodyFatPct,
      systolic: vitals.systolic, diastolic: vitals.diastolic, restingHr: vitals.restingHr ?? vitals.heartRate,
      hrvMs: vitals.hrvMs, spo2Pct: vitals.spo2Pct, vo2max: vitals.vo2max, sleepH: vitals.sleepH,
      weeklyWorkoutMinutes: readWeeklyWorkoutMinutes(now.getTime()),
      localHour0to23: now.getHours() + now.getMinutes() / 60,
    })
  }, [account, activePatient, rev])

  const r = readout
  return (
    <details
      aria-label="Body numbers summary"
      data-body-cockpit
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="pmd-surface-card relative z-[2] mt-3 overflow-hidden rounded-[20px] p-4 sm:p-5"
    >
      {/* Closed by default: twelve tiles with hints are too much text for the first screen (UI legibility ratchet);
          the summary line still shows the headline numbers the person recorded. */}
      <summary className="flex min-h-[44px] cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>Your body numbers</span>
        <span className="text-xs font-semibold tabular-nums text-[#047857] dark:text-emerald-400" data-cockpit-headline>
          {[r.weight && `${r.weight.value.toFixed(1)} kg`, r.bmi && `BMI ${r.bmi.value.toFixed(1)}`].filter(Boolean).join(' · ') || 'Tap to view 12 body signals'}
        </span>
      </summary>
      <p className="mt-2 text-xs text-slate-500 dark:text-white/60">Only what you recorded, or calculated from it</p>

      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Tile label="Weight" reading={r.weight} unit="kg" digits={1} hint="Add weight" />
        <Tile label="BMI" reading={r.bmi} digits={1} hint="Needs weight and height" />
        <Tile label="Body fat" reading={r.bodyFatPct} unit="%" digits={1} hint="Enter it, or add waist and neck" />
        <Tile label="Resting energy" reading={r.bmr} unit="kcal" hint="Needs age and sex" />
        <Tile label="Resting heart rate" reading={r.restingHr} unit="bpm" hint="Record a pulse" />
        <Tile label="HRV" reading={r.hrvMs} unit="ms" hint="From a wearable" />
        <Tile label="Blood oxygen" reading={r.spo2Pct} unit="%" hint="Record SpO₂" />
        <Tile label="Sleep" reading={r.sleepH} unit="h" digits={1} hint="Log a night" />
        <Tile label="Waist ÷ height" reading={r.waistToHeight} digits={2} hint="Needs waist and height" />
        <Tile label="Waist ÷ hip" reading={r.waistToHip} digits={2} hint="Needs waist and hip" />
        <Tile label="Mean arterial pressure" reading={r.meanArterialPressure} unit="mmHg" hint="Needs both pressures" />
        <Tile label="VO₂max" reading={r.vo2max} digits={1} hint="From a wearable or test" />
      </div>

      {r.bloodPressure && (
        <p className="mt-2 text-[12px] text-white/75">Blood pressure recorded: <b className="font-astro-mono tabular-nums">{r.bloodPressure.systolic}/{r.bloodPressure.diastolic}</b> mmHg</p>
      )}
      {r.missing.length > 0 && (
        <p className="mt-3 text-[12px] leading-snug text-white/65">
          To fill the gaps: {r.missing.join('; ')}.{' '}
          <Link to="/fitness-hub?view=body" className="font-bold text-emerald-300 hover:text-white">Enter measurements →</Link>
        </p>
      )}

      <details className="mt-3 rounded-xl border border-black/8 bg-slate-50/70 px-3 py-2 dark:border-cyan-400/20 dark:bg-white/[0.02]">
        <summary className="min-h-[44px] cursor-pointer text-xs font-bold text-[#047857] dark:text-cyan-200">
          Multi-compartment BIA · Network Physiology · 3D/4D &amp; Recovery
        </summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-black/8 bg-white p-3 text-[11px] dark:border-white/10 dark:bg-black/30">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#047857] dark:text-cyan-300">Compartments (BIA)</div>
            <div className="mt-1.5 space-y-1 text-slate-700 dark:text-white/80">
              <div>Lean / Fat: <b className="font-mono">{r.compartments.leanMassKg ? `${r.compartments.leanMassKg.value} kg` : '—'} / {r.compartments.fatMassKg ? `${r.compartments.fatMassKg.value} kg` : '—'}</b></div>
              <div>Skeletal Muscle: <b className="font-mono">{r.compartments.skeletalMuscleMassKg ? `${r.compartments.skeletalMuscleMassKg.value} kg` : 'not recorded'}</b></div>
              <div>TBW (ICW/ECW): <b className="font-mono">{r.compartments.totalBodyWaterL ? `${r.compartments.totalBodyWaterL.value} L (${r.compartments.icwL?.value}/${r.compartments.ecwL?.value})` : 'not recorded'}</b></div>
            </div>
          </div>

          <div className="rounded-xl border border-black/8 bg-white p-3 text-[11px] dark:border-white/10 dark:bg-black/30">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#047857] dark:text-cyan-300">4-Bus &amp; Circadian SCN</div>
            <div className="mt-1.5 space-y-1 text-slate-700 dark:text-white/80">
              <div>Vagal / Hemo: <b className="font-mono">{r.networkBuses.autonomicVagal ? r.networkBuses.autonomicVagal.value : '—'} / {r.networkBuses.hemodynamicOxygen ? r.networkBuses.hemodynamicOxygen.value : '—'}</b></div>
              <div>Metab / Sleep: <b className="font-mono">{r.networkBuses.metabolicAtp ? r.networkBuses.metabolicAtp.value : '—'} / {r.networkBuses.circadianRepair ? r.networkBuses.circadianRepair.value : '—'}</b></div>
              <div>Clock: <span className="font-medium text-emerald-700 dark:text-emerald-300">{r.circadianBorbely ? `${r.circadianBorbely.phaseWindow} (~${r.circadianBorbely.estimatedCoreTempC}°C)` : 'needs sleep input'}</span></div>
            </div>
          </div>

          <div className="rounded-xl border border-black/8 bg-white p-3 text-[11px] dark:border-white/10 dark:bg-black/30">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#047857] dark:text-cyan-300">Allostatic PID (Draft)</div>
            {r.allostaticPid ? (
              <div className="mt-1.5 space-y-1 text-slate-700 dark:text-white/80">
                <div>Load Index: <b className="font-mono text-emerald-700 dark:text-emerald-300">{r.allostaticPid.loadIndex0to100}/100</b></div>
                <p className="leading-snug text-slate-600 dark:text-white/70">{r.allostaticPid.directive}</p>
              </div>
            ) : (
              <p className="mt-1.5 text-slate-500 dark:text-white/65">Needs at least two recorded telemetry channels.</p>
            )}
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
          <a href="/medscihub-4d-anatomy-emr.html" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#047857] hover:underline dark:text-cyan-300">4D Anatomy &amp; EMR ↗</a>
          <a href="/deep-human-lab/medscihub-3d-multiscale-simulation.html" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#047857] hover:underline dark:text-emerald-300">3D Multiscale Lab ↗</a>
          <a href="/cellular-spacetime-debugger-os.html" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#047857] hover:underline dark:text-cyan-200">Bio-GDB Cellular ↗</a>
          <Link to="/tubuh?tab=pulih" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-amber-700 hover:underline dark:text-amber-300">5-Modality Recovery →</Link>
        </div>
      </details>

      <details className="mt-3 rounded-xl border border-black/8 px-3 py-2 dark:border-white/10">
        <summary className="min-h-[44px] cursor-pointer text-xs font-semibold text-slate-700 dark:text-white/75">Hand off to care (draft, not reviewed by a clinician)</summary>
        <div className="mt-2 flex flex-wrap gap-x-5">
          <Link to="/clinical-hub" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#047857] hover:underline dark:text-emerald-300">Clinical Hub →</Link>
          <Link to="/visit-os" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#047857] hover:underline dark:text-cyan-300">Visit OS →</Link>
          <Link to="/health-data" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-amber-700 hover:underline dark:text-amber-300">Health data &amp; sync →</Link>
        </div>
      </details>

      <div className="mt-3 border-t border-black/8 pt-3 text-[11px] text-slate-500 dark:border-white/10 dark:text-white/45">
        <BatasKlaimKesehatan permukaan="longevity.body-composition" />
      </div>
    </details>
  )
}
