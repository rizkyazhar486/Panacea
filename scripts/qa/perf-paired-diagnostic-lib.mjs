// Pre-registered diagnostic, not a release acceptance gate. Six real failures
// from f0720e7/job 160098906224 are fixed before observing the next runner.
import { ANGGARAN, median } from './perf-stats.mjs'
import { perfSampleProblem } from './perf-sample-coverage.mjs'

// Isolate the spectrum product change against the preceding exact candidate.
export const BASE_SHA = '0a2d12aa5d67f76720d1bb082c161a95ca623af4'
export const PAIRS = 3
const mobile = { viewport: 'mobile-390x844', width: 390, height: 844, cpu: 4 }
const desktop = { viewport: 'desktop-1440x900', width: 1440, height: 900, cpu: 1 }
const original = [
  [mobile, 'landing-anonim', '#/', 216],
  [mobile, 'beranda-pasien', '#/', 300],
  [mobile, 'harian', '#/harian', 261],
  [mobile, 'clinical-hub', '#/clinical-hub', 213],
  [desktop, 'chatbot', '#/chatbot', 202],
  [desktop, 'clinical-hub', '#/clinical-hub', 318],
]
export const CONTEXTS = Object.freeze(original.map(([viewport, page, route, previousTbtMs]) =>
  Object.freeze({...viewport, page, route, previousTbtMs, key: viewport.viewport + '/' + page, signedIn: page !== 'landing-anonim'})
))

export function pairPlan() {
  return CONTEXTS.flatMap((context, index) => Array.from({length: PAIRS}, (_, i) =>
    (index + i) % 2 === 0 ? ['base', 'candidate'] : ['candidate', 'base']
  ).flatMap((order, i) => order.map(variant => ({context, pair: i + 1, variant}))))
}

export function summarizePairs(rows) {
  const plan = pairPlan()
  const key = r => JSON.stringify([r.context?.key ?? r.context, r.pair, r.variant])
  const expected = new Set(plan.map(key))
  const byKey = new Map()
  const invalid = []
  for (const raw of rows) {
    const k = key(raw)
    if (!expected.has(k) || byKey.has(k)) { invalid.push(k); continue }
    byKey.set(k, raw)
  }
  const summaries = CONTEXTS.map(context => {
    const pairs = Array.from({length: PAIRS}, (_, i) => {
      const base = byKey.get(key({context, pair: i + 1, variant: 'base'}))
      const candidate = byKey.get(key({context, pair: i + 1, variant: 'candidate'}))
      const valid = [base, candidate].every(r => r && r.status === 'MEASURED' && perfSampleProblem(r.metrics) === null)
      return valid ? {base:base.metrics, candidate:candidate.metrics} : null
    })
    const valid = pairs.filter(Boolean)
    const aggregate = valid.length === PAIRS && !invalid.length ? Object.fromEntries(['lcpMs', 'tbtMs', 'cls'].map(metric => {
      const b=median(valid.map(p=>p.base[metric])), c=median(valid.map(p=>p.candidate[metric]))
      return [metric, {base:b,candidate:c,medianPairedDelta:median(valid.map(p=>p.candidate[metric]-p.base[metric])),
        candidateBelowOrEqualBudget:c<=ANGGARAN[metric], candidateBetterPairs:valid.filter(p=>p.candidate[metric]<p.base[metric]).length}]
    })) : null
    return {context:context.key,previousTbtMs:context.previousTbtMs,validPairs:valid.length,expectedPairs:PAIRS,aggregate}
  })
  return {expectedSamples:plan.length, receivedSamples:rows.length, invalidKeys:invalid.length, complete:!invalid.length && summaries.every(s=>s.validPairs===PAIRS),summaries}
}
