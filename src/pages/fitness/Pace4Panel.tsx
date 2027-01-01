import { useEffect, useMemo, useState } from 'react'
import { RunReview } from './RunReview'
import { RunDelta } from '../../components/fitness/RunDelta'
import { latestRunPair } from '../../domains/personal-health/engine/workout/runDelta'
import { Link } from 'react-router-dom'
import { Card, SectionTitle } from '../../components/ui'
import { IconRun } from '../../components/icons'
import { useStore } from '../../lib/store'
import { readPersonalHealthStorageScope } from '../../domains/personal-health/index'
import { matchesPersonalHealthAccount } from '../../shared/kernel/personalHealthStorageScope'
import { runHistories } from '../../domains/personal-health/engine/workout/runReview'
import { pairRuns } from '../../domains/personal-health/engine/workout/pairRun'
import { getWorkouts } from '../../lib/workoutStore'
import {
  fromImportedWorkout, fromLegacyGpsActivity, type CanonicalWorkout,
} from '../../domains/personal-health/engine/workout/canonicalWorkout'
import { parseStoredWorkouts, workoutsStorageKey } from '../../domains/personal-health/engine/workout/gpsRecording'
import {
  aerobicDecoupling, autoTargetKm, effortPoints, hrAtMatchedPace, isOutdoorRun, pace4Status, PACE4_DISTANCES_KM, PACE4_SEC_PER_KM,
} from '../../domains/personal-health/engine/workout/paceGoal'

// Pace 4: satu layar untuk tujuan 4:00/km (Invictus Athletica).
// Semua angka dihitung dari latihan yang benar-benar tercatat: rekaman GPS
// di perangkat ini, sesi Apple Health, dan ringkasan GPS lama. Tidak ada
// tanggal pencapaian bila datanya belum cukup.

const DISTANCES = PACE4_DISTANCES_KM

function fmtPace(sec?: number) {
  if (!sec || !Number.isFinite(sec)) return '—'
  return `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`
}
function fmtDate(ms: number) {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
function readLocal(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

export function Pace4Panel() {
  const { account, state } = useStore()
  const goalKey = account ? `panacea.athletica.pace4.v1:${encodeURIComponent(account.id || account.email)}` : null
  /** Pilihan pengguna; null = pakai jarak otomatis dari lari terpanjang. */
  const [chosenKm, setChosenKm] = useState<number | null>(null)
  const [pairedFor, setPairedFor] = useState<string | null>(null)
  const sessionKey = account?.id && account.patientId ? JSON.stringify([account.id,account.patientId,account.loggedAt]) : null
  const pairing = !!sessionKey && pairedFor === sessionKey
  const [rev, setRev] = useState(0)

  useEffect(() => {
    if (!goalKey) return
    const v = Number(readLocal(goalKey))
    setChosenKm(DISTANCES.includes(v as (typeof DISTANCES)[number]) ? v : null)
  }, [goalKey])

  useEffect(() => {
    const refresh = () => setRev((x) => x + 1)
    window.addEventListener('panacea:health-updated', refresh)
    window.addEventListener('focus', refresh)
    return () => { window.removeEventListener('panacea:health-updated', refresh); window.removeEventListener('focus', refresh) }
  }, [])

  const { workouts, reviewWorkouts } = useMemo(() => {
    void rev
    if (!account) return runHistories([], [], [])
    const local = parseStoredWorkouts(readLocal(workoutsStorageKey(account)))
    const owned = matchesPersonalHealthAccount(readPersonalHealthStorageScope(), account)
    const device = owned ? getWorkouts().map(fromImportedWorkout).filter((w): w is CanonicalWorkout => w != null) : []
    const legacy = (state.gpsActivities ?? []).filter((a) => a.email === account.email)
      .map(fromLegacyGpsActivity).filter((w): w is CanonicalWorkout => w != null)
    return runHistories(pairing && owned ? pairRuns(local,device) : local, device, legacy)
  }, [account, state.gpsActivities, rev, pairing])

  const nowMs = useMemo(() => Date.now(), [workouts])
  // Apple Health runs only: two latest with the same name, compared by RunDelta's rules.
  const runPair = useMemo(() => {
    void rev
    if (!account || !matchesPersonalHealthAccount(readPersonalHealthStorageScope(), account)) return null
    return latestRunPair(getWorkouts(), nowMs)
  }, [account, rev, nowMs])
  const autoKm = useMemo(() => autoTargetKm(workouts, nowMs), [workouts, nowMs])
  const targetKm = chosenKm ?? autoKm
  const status = useMemo(() => pace4Status(workouts, targetKm, nowMs), [workouts, targetKm, nowMs])
  const points = useMemo(() => effortPoints(workouts), [workouts])
  const referencePace = useMemo(() => {
    if (points.length < 2) return null
    const sorted = points.map((p) => p.paceSecPerKm).sort((a, b) => a - b)
    return Math.round(sorted[Math.floor(sorted.length / 2)] / 5) * 5
  }, [points])
  const matched = useMemo(() => (referencePace ? hrAtMatchedPace(points, referencePace).slice(-6) : []), [points, referencePace])
  const lastRun = workouts.find(isOutdoorRun)
  const decoupling = useMemo(() => (lastRun ? aerobicDecoupling(lastRun) : null), [lastRun])

  function chooseTarget(km: number) {
    setChosenKm(km)
    if (goalKey) { try { localStorage.setItem(goalKey, String(km)) } catch { /* penyimpanan penuh: tujuan tetap untuk sesi ini */ } }
  }

  if (!account) {
    return <Card><p className="text-sm text-neutral-600">Sign in to track your 4:00/km goal.</p></Card>
  }

  const trend = status?.efficiencyTrend
  return (
    <div className="space-y-4 pb-4">
      <SectionTitle icon={<IconRun />} title="Pace 4" subtitle="Toward 4:00/km at a distance you choose" />

      <Card className="!p-4">
        <div className="text-[10px] font-black uppercase tracking-[.16em] text-neutral-400">Goal</div>
        <p className="mt-1 text-sm text-neutral-600">Run {fmtPace(PACE4_SEC_PER_KM)}/km for {targetKm} km.{chosenKm == null ? ' Chosen from your longest recent run; tap another distance to change it.' : ''}</p>
        <div className="mt-2 flex gap-2">
          {DISTANCES.map((km) => (
            <button key={km} onClick={() => chooseTarget(km)}
              className={`flex-1 rounded-2xl py-2.5 text-sm font-black ${targetKm === km ? 'bg-ink text-white dark:bg-white dark:text-neutral-950' : 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300'}`}>
              {km} km
            </button>
          ))}
        </div>
      </Card>

      {sessionKey && matchesPersonalHealthAccount(readPersonalHealthStorageScope(),account) && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={pairing} onChange={e => setPairedFor(e.target.checked ? sessionKey : null)} />
          Match Apple Health heart rate to GPS runs locally. Estimated by time and distance. Includes pauses.
        </label>
      )}

      <RunReview key={JSON.stringify([sessionKey, lastRun?.id])} workouts={reviewWorkouts} last={lastRun} />

      {runPair && (
        <Card className="!p-4">
          <div className="text-[10px] font-black uppercase tracking-[.16em] text-neutral-400">Apple Health runs</div>
          <RunDelta key={JSON.stringify([sessionKey, runPair[0].id, runPair[1].id])} latest={runPair[0]} previous={runPair[1]} />
        </Card>
      )}

      {status && (
        <Card className="!p-4">
          <div className="text-[10px] font-black uppercase tracking-[.16em] text-neutral-400">Where you are now</div>
          {status.prediction ? (
            <>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-black tabular-nums text-ink dark:text-white">{fmtPace(status.prediction.paceSecPerKm.mid)}</span>
                <span className="text-xs text-neutral-500">/km predicted over {status.targetKm} km</span>
              </div>
              <p className="mt-1 text-[12px] text-neutral-500">
                Range {fmtPace(status.prediction.paceSecPerKm.best)}–{fmtPace(status.prediction.paceSecPerKm.worst)}/km, from your {status.prediction.basedOn.distanceKm} km run on {fmtDate(status.prediction.basedOn.atMs)}. Estimated, not measured.
              </p>
              <p className="mt-2 text-sm font-bold text-ink dark:text-white">
                {status.prediction.gapToTargetSecPerKm > 0 ? `${status.prediction.gapToTargetSecPerKm} s/km to go` : 'At or faster than 4:00/km on this estimate'}
              </p>
              <p className="mt-1 text-[12px] text-neutral-500">
                {status.weeksToTarget
                  ? status.weeksToTarget.high === 0 ? 'Confirm it with a real effort at the full distance.'
                    : `If the recent trend continues: roughly ${status.weeksToTarget.low}–${status.weeksToTarget.high} weeks. Not a promise.`
                  : status.reasonNoEstimate}
              </p>
            </>
          ) : <p className="mt-2 text-sm text-neutral-600">{status.reasonNoEstimate}</p>}
        </Card>
      )}

      <Card className="!p-4">
        <div className="text-[10px] font-black uppercase tracking-[.16em] text-neutral-400">Aerobic efficiency</div>
        <p className="mt-1 text-[12px] text-neutral-500">Speed per heartbeat on outdoor runs. Rising means the same pace costs fewer beats.</p>
        <p className="mt-2 text-sm font-bold text-ink dark:text-white">
          {!trend || trend.verdict === 'not_enough_data' ? `Not enough data yet (${trend?.n ?? 0} runs with heart rate over ${trend?.spanDays ?? 0} days; needs 4 over 14).`
            : trend.verdict === 'improving' ? 'Improving'
              : trend.verdict === 'worsening' ? 'Lower than before. Check sleep, heat and recent load first.'
                : 'No clear change yet'}
        </p>
        {matched.length > 0 && referencePace && (
          <div className="mt-3">
            <div className="text-xs font-black text-ink dark:text-white">Heart rate at about {fmtPace(referencePace)}/km</div>
            <div className="mt-1 divide-y divide-neutral-100 dark:divide-white/10">
              {matched.map((r) => (
                <div key={r.workoutId} className="flex justify-between py-1.5 text-xs">
                  <span className="text-neutral-500">{fmtDate(r.atMs)}</span>
                  <span className="font-black tabular-nums text-ink dark:text-white">{r.avgHrBpm} bpm</span>
                </div>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-neutral-400">Lower heart rate at the same pace over weeks is a sign of aerobic adaptation, when weather and sleep were similar.</p>
          </div>
        )}
      </Card>

      {lastRun && (
        <Card className="!p-4">
          <div className="text-[10px] font-black uppercase tracking-[.16em] text-neutral-400">Last outdoor run · {fmtDate(lastRun.startMs)}</div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <Stat label="Distance" value={lastRun.metrics.distance ? (lastRun.metrics.distance.value / 1000).toFixed(2) : '—'} unit="km" />
            <Stat label="Pace" value={fmtPace(lastRun.metrics.avgPace?.value)} unit="/km" />
            <Stat label="Avg HR" value={lastRun.metrics.avgHr ? String(lastRun.metrics.avgHr.value) : '—'} unit="bpm" />
          </div>
          <p className="mt-2 text-[12px] text-neutral-500">
            {decoupling
              ? `Heart rate drift second half vs first: ${decoupling.pct}% (${decoupling.interpretation === 'coupled' ? 'steady' : decoupling.interpretation === 'mild_drift' ? 'some drift' : 'large drift'}).`
              : 'Drift needs a steady run of at least 30 minutes recorded here with heart rate.'}
          </p>
          {lastRun.metrics.hrr1 && <p>One-minute heart rate recovery from source: {lastRun.metrics.hrr1.value} bpm</p>}
          <p className="mt-1 text-[11px] text-neutral-400">Source: {lastRun.source.label}</p>
        </Card>
      )}

      <div>
        <Link to="/latihan?t=fisiologi" className="rounded-2xl bg-neutral-100 py-3 text-center text-sm font-black text-ink dark:bg-white/10 dark:text-white">Today’s readiness</Link>

      </div>

      <Card className="!p-4">
        <div className="text-xs font-black text-rose-700 dark:text-rose-300">Stop running and get medical help</div>
        <p className="mt-1 text-[12px] leading-relaxed text-neutral-600 dark:text-neutral-300">Seek urgent care if you have chest pain or pressure, faint or nearly faint, feel unusually short of breath, or notice palpitations that feel abnormal. These are not training signals.</p>
      </Card>

      {status && (
        <ul className="list-disc space-y-1 pl-5 text-[11px] text-neutral-400">
          {status.limitations.map((l) => <li key={l}>{l}</li>)}
        </ul>
      )}
    </div>
  )
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="rounded-2xl bg-neutral-50 p-2 dark:bg-white/[.05]">
      <div className="text-[9px] font-black uppercase text-neutral-400">{label}</div>
      <div className="text-lg font-black tabular-nums text-ink dark:text-white">{value}</div>
      <div className="text-[9px] text-neutral-400">{unit}</div>
    </div>
  )
}

export default Pace4Panel
