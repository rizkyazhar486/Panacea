import { cleanHrSeries, hrCoverage, meanHr, type CanonicalWorkout } from './canonicalWorkout'

// Local display only. These conservative matching tolerances are engineering
// heuristics. They cannot attest device identity or successful server sync.
function candidate(g: CanonicalWorkout, a: CanonicalWorkout): boolean {
  const d = g.metrics.distance
  const other = a.metrics.distance
  return g.source.kind === 'browser_gps' && g.route.length > 0 &&
    a.source.kind === 'apple_health_export' &&
    g.sport === 'run' && a.sport === 'run' &&
    g.environment === 'outdoor' && a.environment === 'outdoor' &&
    g.endMs > g.startMs && a.endMs > a.startMs &&
    Math.abs(g.startMs - a.startMs) <= 30000 && Math.abs(g.endMs - a.endMs) <= 30000 &&
    d?.unit === 'm' && other?.unit === 'm' && d.value > 0 &&
    Math.abs(other.value / d.value - 1) <= 0.05
}

export function pairRuns(gps: CanonicalWorkout[], imports: CanonicalWorkout[]): CanonicalWorkout[] {
  return gps.map((g): CanonicalWorkout => {
    if (g.hr.length || g.metrics.avgHr || g.splits.some(s => s.avgHrBpm != null)) return g
    const matches = imports.filter(a => candidate(g,a))
    if (matches.length !== 1) return g
    const a = matches[0]
    if (gps.filter(other => candidate(other,a)).length !== 1) return g
    const seconds = (g.endMs - g.startMs) / 1000
    const offset = (a.startMs - g.startMs) / 1000
    const { samples } = cleanHrSeries(a.hr.filter(s => s.tS >= 0 && s.tS < (a.endMs-a.startMs)/1000)
      .map(s => ({tS:s.tS + offset,bpm:s.bpm})).filter(s => s.tS >= 0 && s.tS < seconds))
    const coverage = hrCoverage(samples,seconds)
    const avg = meanHr(samples,0,seconds)
    if (samples.length < 20 || coverage < 0.8 || avg == null) return g
    return {
      ...g, hr:samples,
      source:{...g.source,label:g.source.label + ' + Apple Health HR (estimated match)'},
      metrics:{...g.metrics,
        ...(!g.metrics.hrr1 && a.metrics.hrr1?.unit === 'bpm' && Number.isFinite(a.metrics.hrr1.value)
          ? {hrr1:{...a.metrics.hrr1,method:'Apple Health export: '+a.metrics.hrr1.method}} : {}),
        avgHr:{value:avg,unit:'bpm',provenance:'derived',method:'Mean of time-aligned Apple Health samples'}},
      quality:{...g.quality,hr:'good',hrCoverage:coverage},
      limitations:[...g.limitations,'Matched by start, end and distance. HR includes any pauses.'],
    }
  })
}
