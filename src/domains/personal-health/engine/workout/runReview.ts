import { validateCanonicalWorkout, cleanHrSeries, type CanonicalWorkout } from './canonicalWorkout'
import { isOutdoorRun } from './paceGoal'

const day = 86400000
export type CheckIn = 'unknown' | 'symptoms' | 'tired' | 'rested'

// Minute coverage is availability, never sensor accuracy. No interpolation.
// Keep the final partial minute, excluding the endpoint of the recording.
export function trace(w: CanonicalWorkout) {
  const seconds = (w.endMs - w.startMs) / 1000
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 24*3600) return null
  const total = Math.ceil(seconds / 60)
  const { samples, rejected } = cleanHrSeries(w.hr)
  const valid = samples.filter(s => s.tS < seconds)
  const seen = new Set(valid.map(s => Math.floor(s.tS / 60)))
  const gaps: {first:number; last:number}[] = []
  for (let m=0;m<total;m++) {
    if (seen.has(m)) continue
    const prior = gaps[gaps.length-1]
    if (prior && prior.last === m) prior.last = m+1
    else gaps.push({first:m+1,last:m+1})
  }
  const stride = Math.ceil(total / 24)
  const bins = Array.from({length:Math.ceil(total/stride)},(_,i) => {
    const width = Math.min(stride,total-i*stride)
    let count = 0
    for (let j=0;j<width;j++) if (seen.has(i*stride+j)) count++
    return { count, width }
  })
  return { total, bins, gaps, covered:seen.size, samples:valid.length,
    excluded:rejected + samples.length-valid.length }
}

// Keep device duration distinct from wall-clock time or GPS moving time.
export function timing(w: CanonicalWorkout) {
  const moving = w.metrics.movingTime
  const reported = w.metrics.elapsedTime
  const span = (w.endMs-w.startMs)/1000
  const duration = (seconds:number|undefined) => {
    if (seconds == null || !Number.isFinite(seconds) || seconds <= 0 || seconds > 86400) return 'Unknown'
    const t = Math.round(seconds)
    return Math.floor(t/60)+' min '+String(t%60).padStart(2,'0')+' s'
  }
  return {
    basis: w.source.kind === 'apple_health_export' ? 'Apple Health duration' : 'GPS moving time',
    elapsed: w.source.kind === 'legacy_gps_summary' ? 'Unknown' : duration(span),
    moving: moving?.unit === 's' && moving.value <= Math.round(span) ? duration(moving.value) : 'Unknown',
    imported: w.source.kind === 'apple_health_export' && reported?.unit === 's' ? duration(reported.value) : undefined,
  }
}

// Conservative product heuristic for repeating a familiar easy session.
// No target HR, diagnosis, clearance, or automatic progression.
export function runReview(history: readonly CanonicalWorkout[], now: number, check: CheckIn) {
  const runs = history.filter(w => w.sport === 'run' && w.environment === 'outdoor').sort((a,b) => b.endMs-a.endMs)
  const rows = runs.filter(w => w.endMs <= now && w.startMs >= now-28*day && w.endMs>w.startMs)
  const eligible = rows.filter(w => {
    const duration = w.metrics.movingTime
    if (w.source.kind !== 'browser_gps' || w.quality.gps !== 'good' || w.route.length < 2) return false
    const signal = trace(w)
    return !validateCanonicalWorkout(w).length && w.metrics.distance?.unit === 'm' && w.metrics.distance.value > 0 &&
      duration?.unit === 's' && duration.value >= 600 && duration.value <= Math.round((w.endMs-w.startMs)/1000) &&
      signal && signal.samples >= 20 && signal.covered / signal.total >= 0.8 && !signal.excluded
  })
  const result = (reason:string, minutes?:number) => ({
    reason, minutes, count:eligible.length, recent:rows.length, latest:runs[0]?.id,
  })
  if (check === 'symptoms') return result('Stop exercise. Seek urgent medical help for chest pressure, fainting or unusual breathlessness.')
  if (!Number.isFinite(now) || runs.some(w => !isOutdoorRun(w) || !Number.isFinite(w.endMs) || w.endMs>now || w.endMs<=w.startMs))
    return result('Check recording times before planning.')
  if (check === 'tired') return result('Recovery day. Recheck after rest.')
  if (!rows.length || now-rows[0].endMs > 7*day) return result('No recent outdoor run within seven days.')
  if (now-rows[0].endMs < day) return result('A run ended less than 24 hours ago. Recheck tomorrow.')
  if (eligible.length < 3 || eligible[0] !== rows[0])
    return result('Need three qualifying GPS runs in 28 days, including the latest.')
  if (check !== 'rested') return result('Check in before choosing an easy session.')
  const times = eligible.slice(0,3).map(w => w.metrics.movingTime!.value).sort((a,b)=>a-b)
  return result('Keep conversation comfortable. Walk or stop if needed.',Math.floor(Math.min(1800,times[0],times[1]*0.8)/60))
}
