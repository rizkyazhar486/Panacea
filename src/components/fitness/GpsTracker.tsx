import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import RouteMap from '../RouteMap'
import { ActivityShareCard, type ActivityShareData } from '../ActivityShareCard'
import { GpsCompetition } from '../GpsCompetition'
import { Card } from '../ui'
import { useStore } from '../../lib/store'
import { downsampleRoute, recentPaceSecPerKm, type GpsTrackSport } from '../../lib/gpsTracking'
import {
  activeElapsedS, addFix, addLap, keepRecentWorkouts, newRecording, parseRecovery, parseStoredWorkouts,
  pauseRecording, recordingStorageKey, recordingToCanonical, resumeRecording, serializeRecording, workoutsStorageKey,
  type RecordingSession,
} from '../../domains/personal-health/engine/workout/gpsRecording'
import { toGpx, type CanonicalWorkout } from '../../domains/personal-health/engine/workout/canonicalWorkout'

const SPORTS: { type: GpsTrackSport; name: string; emoji: string }[] = [
  { type: 'run', name: 'Run', emoji: '🏃' },
  { type: 'walk', name: 'Walk', emoji: '🚶' },
  { type: 'cycle', name: 'Ride', emoji: '🚴' },
]

type Phase = 'idle' | 'recording' | 'paused' | 'stopped'
type Recovery = { kind: 'resumable' | 'save_only'; session: RecordingSession } | null
/** Simpan rekaman berjalan paling sering tiap 3 detik supaya penyimpanan tidak jadi beban. */
const PERSIST_EVERY_MS = 3000

function fmtDuration(sec: number) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

function fmtPace(secPerKm?: number) {
  if (!secPerKm || !Number.isFinite(secPerKm)) return '—'
  const m = Math.floor(secPerKm / 60)
  const s = Math.round(secPerKm % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function accuracyLabel(m?: number) {
  if (m == null) return 'Waiting for fix'
  if (m <= 10) return `Excellent · ±${Math.round(m)} m`
  if (m <= 20) return `Good · ±${Math.round(m)} m`
  return `Usable · ±${Math.round(m)} m`
}

function readLocal(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}
function writeLocal(key: string, value: string | null): boolean {
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return true
  } catch { return false }
}

function downloadText(filename: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

type WakeSentinel = { release: () => Promise<void> }
/** Layar tetap menyala selama merekam, bila browser mendukung Screen Wake Lock. */
function useWakeLock(active: boolean): 'on' | 'unsupported' | 'off' {
  const [state, setState] = useState<'on' | 'unsupported' | 'off'>('off')
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeSentinel> } }
    if (!active) { setState('off'); return }
    if (!nav.wakeLock) { setState('unsupported'); return }
    let lock: WakeSentinel | null = null
    let cancelled = false
    const request = () => {
      nav.wakeLock!.request('screen').then((l) => {
        if (cancelled) { l.release().catch(() => {}); return }
        lock = l
        setState('on')
      }).catch(() => setState('unsupported'))
    }
    request()
    // Browser melepas kunci saat tab disembunyikan; minta lagi saat kembali.
    const onVisible = () => { if (document.visibilityState === 'visible') request() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release().catch(() => {})
    }
  }, [active])
  return state
}

export function GpsTracker() {
  const { account, addGpsActivity } = useStore()
  const [sportType, setSportType] = useState<GpsTrackSport>('run')
  const [session, setSession] = useState<RecordingSession | null>(null)
  const sessionRef = useRef<RecordingSession | null>(null)
  const watchRef = useRef<number | null>(null)
  const lastPersistRef = useRef(0)
  const [phase, setPhase] = useState<Phase>('idle')
  const [message, setMessage] = useState('')
  const [tick, setTick] = useState(0)
  const [shareData, setShareData] = useState<ActivityShareData | null>(null)
  // The share card opens only when asked; the route stays private by default.
  const [shareOpen, setShareOpen] = useState(false)
  const [saved, setSaved] = useState(false)
  const [finished, setFinished] = useState<CanonicalWorkout | null>(null)
  const [recovery, setRecovery] = useState<Recovery>(null)
  const wake = useWakeLock(phase === 'recording')

  const recKey = account ? recordingStorageKey(account) : null
  const sport = SPORTS.find((x) => x.type === (session?.sport ?? sportType)) ?? SPORTS[0]

  const persist = useCallback((s: RecordingSession | null, force = false) => {
    if (!recKey) return
    const at = s?.updatedAtMs ?? 0
    if (!force && s && at - lastPersistRef.current < PERSIST_EVERY_MS) return
    lastPersistRef.current = at
    writeLocal(recKey, s ? serializeRecording(s) : null)
  }, [recKey])

  // Rekaman yang tertinggal karena halaman tertutup atau aplikasi di-reload.
  useEffect(() => {
    if (!recKey || sessionRef.current) return
    const r = parseRecovery(readLocal(recKey), Date.now())
    if (r.kind === 'resumable' || r.kind === 'save_only') setRecovery(r)
    else if (r.kind === 'discard') { writeLocal(recKey, null); setMessage(`An unfinished recording could not be restored: ${r.reason}.`) }
  }, [recKey])

  useEffect(() => {
    if (phase !== 'recording' && phase !== 'paused') return
    const timer = window.setInterval(() => setTick((x) => x + 1), 1000)
    return () => window.clearInterval(timer)
  }, [phase])

  useEffect(() => () => {
    if (watchRef.current != null && navigator.geolocation) navigator.geolocation.clearWatch(watchRef.current)
  }, [])

  void tick
  const track = session?.track
  const clockMs = phase === 'stopped' && finished ? finished.endMs : Date.now()
  const elapsedSec = session ? activeElapsedS(session, clockMs) : 0
  const movingSec = (track?.movingMs ?? 0) / 1000
  const distKm = (track?.totalM ?? 0) / 1000
  const livePace = track && phase === 'recording' ? recentPaceSecPerKm(track) : undefined
  const avgPace = distKm > 0.05 && movingSec > 0 ? movingSec / distKm : undefined
  const lastPoint = session?.route[session.route.length - 1]
  const rejected = (track?.rejectedAccuracy ?? 0) + (track?.rejectedJump ?? 0) + (track?.rejectedInvalid ?? 0)

  const mapPoints = useMemo(
    () => (session?.route ?? []).map((p) => ({ lat: p.lat, lng: p.lng, segment: p.segment })),
    [session?.route],
  )

  function update(next: RecordingSession, force = false) {
    sessionRef.current = next
    setSession(next)
    persist(next, force)
  }

  function stopWatch() {
    if (watchRef.current != null && navigator.geolocation) navigator.geolocation.clearWatch(watchRef.current)
    watchRef.current = null
  }

  function startWatch() {
    stopWatch()
    watchRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const current = sessionRef.current
        if (!current) return
        update(addFix(current, {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracyM: position.coords.accuracy,
          timestampMs: position.timestamp || Date.now(),
          speedMps: Number.isFinite(position.coords.speed) ? position.coords.speed : undefined,
          altitudeM: Number.isFinite(position.coords.altitude) ? position.coords.altitude : undefined,
        }))
      },
      (error) => {
        const text = error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied. Enable precise location for Panaceamed, then try again.'
          : error.code === error.TIMEOUT
            ? 'GPS fix timed out. Move outdoors or wait for a clearer satellite fix.'
            : 'GPS signal is unavailable right now.'
        setMessage(text)
        if (error.code === error.PERMISSION_DENIED) {
          stopWatch()
          const s = sessionRef.current
          if (s && s.route.length) { update(pauseRecording(s, Date.now()), true); setPhase('paused') } else setPhase('idle')
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    )
  }

  function start() {
    setMessage('')
    setSaved(false)
    setShareData(null)
    setShareOpen(false)
    setFinished(null)
    if (!account) { setMessage('Sign in before recording an activity.'); return }
    if (!navigator.geolocation) { setMessage('This browser does not expose device geolocation.'); return }
    update(newRecording(sportType, Date.now()), true)
    setPhase('recording')
    startWatch()
  }

  function pause() {
    const s = sessionRef.current
    if (!s || phase !== 'recording') return
    stopWatch()
    update(pauseRecording(s, Date.now()), true)
    setPhase('paused')
  }

  function resume() {
    const s = sessionRef.current
    if (!s || phase !== 'paused') return
    setMessage('')
    update(resumeRecording(s, Date.now()), true)
    setPhase('recording')
    startWatch()
  }

  function lap() {
    const s = sessionRef.current
    if (s && phase === 'recording') update(addLap(s, Date.now()), true)
  }

  /** `recovered`: rekaman lama yang disimpan apa adanya; waktu akhirnya = pembaruan terakhir. */
  function finish(recovered?: RecordingSession) {
    stopWatch()
    const current = recovered ?? sessionRef.current
    if (!current || !account) { setPhase('idle'); return }
    const endMs = current.paused && current.pausedAtMs != null
      ? current.pausedAtMs
      : recovered ? current.updatedAtMs : Math.max(current.updatedAtMs, Date.now())
    const workout = recordingToCanonical(current, endMs)
    sessionRef.current = current
    setSession(current)
    setFinished(workout)
    setPhase('stopped')
    if (recKey) writeLocal(recKey, null)

    const finalKm = current.track.totalM / 1000
    const finalMovingSec = current.track.movingMs / 1000
    if (current.track.totalM < 50 || finalMovingSec < 10) {
      setMessage('Not saved: fewer than 50 accepted metres or 10 seconds of moving time. This prevents accidental GPS sessions from becoming health data.')
      return
    }

    // Rute lengkap disimpan di perangkat ini saja; server menerima ringkasan seperti sebelumnya.
    const wKey = workoutsStorageKey(account)
    const localOk = writeLocal(wKey, JSON.stringify(keepRecentWorkouts(parseStoredWorkouts(readLocal(wKey)), workout)))
    if (!localOk) setMessage('The summary was saved, but this device has no room left to keep the full route.')

    addGpsActivity({
      email: account.email,
      name: account.name,
      sport: sport.name,
      sportType: current.sport,
      emoji: sport.emoji,
      distKm: Math.round(finalKm * 1000) / 1000,
      durSec: Math.round(finalMovingSec),
      avgSpeedKmh: Math.round((finalKm / (finalMovingSec / 3600)) * 10) / 10,
      // 0 is the legacy store's sentinel for "not available". The UI never
      // displays it as a measured calorie value; no energy expenditure is
      // fabricated from GPS distance alone.
      kcal: 0,
      at: new Date(current.track.startedAtMs).toISOString(),
    })
    setSaved(true)
    setShareData({
      points: downsampleRoute(current.route.map((p) => ({ lat: p.lat, lng: p.lng, segment: p.segment }))),
      distKm: finalKm,
      durSec: Math.round(finalMovingSec),
      sportEmoji: sport.emoji,
      sportName: sport.name,
      authorName: account.name,
      at: new Date(current.track.startedAtMs).toISOString(),
    })
  }

  function reset() {
    stopWatch()
    sessionRef.current = null
    setSession(null)
    setPhase('idle')
    setMessage('')
    setSaved(false)
    setShareData(null)
    setShareOpen(false)
    setFinished(null)
  }

  function continueRecovered() {
    if (!recovery || recovery.kind !== 'resumable') return
    const s = recovery.session
    setRecovery(null)
    sessionRef.current = s
    setSession(s)
    setSportType(s.sport)
    if (s.paused) { setPhase('paused'); return }
    setPhase('recording')
    startWatch()
  }

  function saveRecovered() {
    if (!recovery) return
    const s = recovery.session
    setRecovery(null)
    setSportType(s.sport)
    finish(s)
  }

  function discardRecovered() {
    setRecovery(null)
    if (recKey) writeLocal(recKey, null)
  }

  function downloadGpx() {
    if (!finished) return
    const day = new Date(finished.startMs).toISOString().slice(0, 10)
    const gpx = toGpx(finished, `${sport.name} ${day}`)
    if (!gpx) { setMessage('This recording has no route points to export.'); return }
    downloadText(`panaceamed-${finished.sport}-${day}.gpx`, gpx, 'application/gpx+xml')
  }

  const active = phase === 'recording' || phase === 'paused'

  return (
    <div className="space-y-4 pb-4">
      {recovery && (
        <Card className="!p-4">
          <div className="text-xs font-black text-ink dark:text-white">Unfinished {recovery.session.sport} recording found</div>
          <p className="mt-1 text-[12px] leading-relaxed text-neutral-500">
            {(recovery.session.track.totalM / 1000).toFixed(2)} km were recorded before the page closed.
            {recovery.kind === 'save_only' ? ' It stopped more than 30 minutes ago, so it can be saved as it is but not continued.' : ''}
          </p>
          <div className="mt-3 flex gap-2">
            {recovery.kind === 'resumable' && <button onClick={continueRecovered} className="flex-1 rounded-2xl bg-brand py-2.5 text-xs font-black text-white">Continue recording</button>}
            <button onClick={saveRecovered} className="flex-1 rounded-2xl bg-ink py-2.5 text-xs font-black text-white dark:bg-white dark:text-neutral-950">Finish and save</button>
            <button onClick={discardRecovered} className="rounded-2xl bg-neutral-100 px-3 py-2.5 text-xs font-black text-neutral-600 dark:bg-white/10 dark:text-neutral-300">Discard</button>
          </div>
        </Card>
      )}

      <Card className="!p-0 overflow-hidden">
        <div className="border-b border-neutral-100 p-4 dark:border-white/10">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-black uppercase tracking-[.16em] text-brand-dark">Device GPS recorder</div>
              <h2 className="mt-1 text-lg font-black text-ink dark:text-white">Track the route, not a guessed workout</h2>
              <p className="mt-1 text-[12px] leading-relaxed text-neutral-500">Coordinates and GPS accuracy come from the device. Distance, moving time, pace and splits are derived from accepted fixes. Poor fixes and impossible jumps are discarded.</p>
            </div>
            <span data-testid="gps-phase" data-phase={phase} className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black ${phase === 'recording' ? 'bg-rose-100 text-rose-700' : phase === 'paused' ? 'bg-amber-100 text-amber-800' : 'bg-neutral-100 text-neutral-500 dark:bg-white/10'}`}>
              {phase === 'recording' ? '● RECORDING' : phase === 'paused' ? 'PAUSED' : phase === 'stopped' ? 'FINISHED' : 'READY'}
            </span>
          </div>

          <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
            {SPORTS.map((x) => (
              <button key={x.type} disabled={active} onClick={() => setSportType(x.type)}
                className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${sportType === x.type ? 'bg-ink text-white dark:bg-white dark:text-neutral-950' : 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300'}`}>
                {x.emoji} {x.name}
              </button>
            ))}
          </div>
        </div>

        <RouteMap points={mapPoints} height={260} />

        <div className="p-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Metric testId="gps-distance-km" label="Distance" value={distKm ? distKm.toFixed(2) : '0.00'} unit="km" provenance="Derived" />
            <Metric label="Moving time" value={fmtDuration(movingSec)} provenance="Derived" />
            <Metric label={phase === 'recording' ? 'Live pace' : 'Avg pace'} value={fmtPace(phase === 'recording' ? livePace : avgPace)} unit="/km" provenance="Derived" />
            <Metric label="Time" value={fmtDuration(elapsedSec)} provenance="Clock, pauses excluded" />
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <Info label="GPS accuracy" value={accuracyLabel(lastPoint?.accuracyM)} provenance="Measured by device" />
            <Info label="Screen" value={wake === 'on' ? 'Kept awake while recording' : wake === 'unsupported' ? 'Keep this page open, screen on' : '—'} provenance="Browser GPS stops when the page is hidden" />
            <Info label="Rejected fixes" value={String(rejected)} provenance="QC: accuracy / impossible jump" />
          </div>

          <div className="mt-3 rounded-2xl border border-dashed border-neutral-200 p-3 text-[11px] leading-relaxed text-neutral-500 dark:border-white/10">
            <b className="text-ink dark:text-white">Not inferred:</b> heart rate, cadence and calories stay unavailable unless a compatible sensor supplies them; browser GPS alone cannot measure them. The full route stays on this device. Only the summary is synced.
          </div>

          {message && <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-xs font-semibold leading-relaxed text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">{message}</p>}
          {saved && <p className="mt-3 rounded-2xl bg-emerald-50 p-3 text-xs font-bold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">Saved from accepted device GPS fixes ✓</p>}

          <div className="mt-4 flex flex-wrap gap-2">
            {phase === 'idle' && <button onClick={start} disabled={!!recovery} className="flex-1 rounded-2xl bg-brand py-3 text-sm font-black text-white active:scale-[.99] disabled:opacity-50">Start {sport.emoji} {sport.name}</button>}
            {phase === 'recording' && <button onClick={pause} className="flex-1 rounded-2xl bg-amber-500 py-3 text-sm font-black text-white active:scale-[.99]">Pause</button>}
            {phase === 'recording' && <button onClick={lap} className="rounded-2xl bg-neutral-100 px-4 py-3 text-sm font-black text-neutral-700 dark:bg-white/10 dark:text-white">Lap</button>}
            {phase === 'paused' && <button onClick={resume} className="flex-1 rounded-2xl bg-brand py-3 text-sm font-black text-white active:scale-[.99]">Resume</button>}
            {active && <button onClick={() => finish()} className="flex-1 rounded-2xl bg-rose-600 py-3 text-sm font-black text-white active:scale-[.99]">Finish & save</button>}
            {phase === 'stopped' && <button onClick={reset} className="flex-1 rounded-2xl bg-neutral-100 py-3 text-sm font-black text-neutral-700 dark:bg-white/10 dark:text-white">New activity</button>}
            {phase === 'stopped' && finished && finished.route.length > 0 && <button onClick={downloadGpx} className="flex-1 rounded-2xl bg-neutral-100 py-3 text-sm font-black text-neutral-700 dark:bg-white/10 dark:text-white">Download GPX</button>}
            {phase === 'stopped' && shareData && <button onClick={() => setShareOpen(true)} className="flex-1 rounded-2xl bg-ink py-3 text-sm font-black text-white dark:bg-white dark:text-neutral-950">Share card</button>}
          </div>
        </div>
      </Card>

      {(session?.laps.length ?? 0) > 0 && (
        <Card className="!p-4">
          <div className="text-xs font-black text-ink dark:text-white">Laps · Manual</div>
          <div className="mt-2 divide-y divide-neutral-100 dark:divide-white/10">
            {session!.laps.map((l, i) => {
              const prev = session!.laps[i - 1]
              const dM = l.distanceM - (prev?.distanceM ?? 0)
              const dS = l.movingS - (prev?.movingS ?? 0)
              return (
                <div key={l.n} className="flex items-center justify-between py-2 text-xs">
                  <span className="font-bold text-neutral-600 dark:text-neutral-300">Lap {l.n}</span>
                  <span className="tabular-nums text-neutral-500">{(dM / 1000).toFixed(2)} km</span>
                  <span className="font-black tabular-nums text-ink dark:text-white">{fmtDuration(dS)} · {dM >= 50 ? fmtPace(dS / (dM / 1000)) : '—'} /km</span>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {(track?.splits.length ?? 0) > 0 && (
        <Card className="!p-4">
          <div className="text-xs font-black text-ink dark:text-white">Kilometre splits · Derived</div>
          <div className="mt-2 divide-y divide-neutral-100 dark:divide-white/10">
            {track!.splits.slice(-10).map((s) => (
              <div key={s.km} className="flex items-center justify-between py-2 text-xs">
                <span className="font-bold text-neutral-600 dark:text-neutral-300">KM {s.km}</span>
                <span className="font-black tabular-nums text-ink dark:text-white">{fmtDuration(s.splitSec)} /km</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <GpsCompetition />

      {shareData && shareOpen && phase === 'stopped' && (
        <ActivityShareCard data={shareData} onClose={() => setShareOpen(false)} />
      )}
    </div>
  )
}

function Metric({ label, value, unit, provenance, testId }: { label: string; value: string; unit?: string; provenance: string; testId?: string }) {
  return (
    <div data-testid={testId} data-value={value} className="rounded-2xl bg-neutral-50 p-3 dark:bg-white/[.05]">
      <div className="text-[9px] font-black uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="mt-2 flex items-baseline gap-1"><span className="text-2xl font-black tabular-nums text-ink dark:text-white">{value}</span>{unit && <span className="text-[10px] font-bold text-neutral-400">{unit}</span>}</div>
      <div className="mt-1 text-[9px] font-bold text-neutral-400">{provenance}</div>
    </div>
  )
}

function Info({ label, value, provenance }: { label: string; value: string; provenance: string }) {
  return (
    <div className="rounded-xl border border-neutral-100 p-3 dark:border-white/10">
      <div className="text-[9px] font-black uppercase tracking-wide text-neutral-400">{label}</div>
      <div className="mt-1 text-xs font-black text-ink dark:text-white">{value}</div>
      <div className="mt-1 text-[9px] leading-snug text-neutral-400">{provenance}</div>
    </div>
  )
}

export default GpsTracker
