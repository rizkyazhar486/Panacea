import { chk } from './check.mjs'
// Personal Run Review: two runs are compared only when both have pace, HR and
// distance, the environment matches and distances differ by at most 10%.
// Known inputs, known outputs; no causal wording in the text.
const { compareRunPair, runDeltaText, isRunLabel, RUN_DELTA_MAX_DISTANCE_GAP } = await import('../../src/domains/personal-health/engine/workout/runDelta.ts')

const lari = (id: string, paceSec: number | null, avgHr: number | null, jarakKm: number | null, indoor: boolean | null = false) =>
  ({ id, paceSec, avgHr, jarakKm, indoor })

// Comparable: 5.00 km vs 5.20 km (gap 3.8%), outdoor both. 5:30 → 5:18 /km, 152 → 149 bpm.
const sebanding = compareRunPair(lari('b', 318, 149, 5.2), lari('a', 330, 152, 5.0))
chk('comparable runs give a delta', sebanding.kind === 'delta')
chk('pace delta is latest minus previous in s/km', sebanding.kind === 'delta' && sebanding.paceDeltaSec === -12)
chk('HR delta is latest minus previous in bpm', sebanding.kind === 'delta' && sebanding.hrDeltaBpm === -3)
const teks = runDeltaText(-12, -3)
chk('faster pace text', teks.pace === 'pace 12 dtk/km lebih cepat')
chk('lower HR text', teks.hr === 'HR rata-rata 3 bpm lebih rendah')
chk('slower and higher text', runDeltaText(7, 4).pace === 'pace 7 dtk/km lebih lambat' && runDeltaText(7, 4).hr === 'HR rata-rata 4 bpm lebih tinggi')
chk('zero deltas say "sama"', runDeltaText(0, 0).pace === 'pace sama' && runDeltaText(0, 0).hr === 'HR rata-rata sama')

// Exactly 10% gap is still comparable; just over is not.
chk('limit is 10%', RUN_DELTA_MAX_DISTANCE_GAP === 0.1)
chk('10.0 vs 9.0 km (gap exactly 10%) is compared', compareRunPair(lari('b', 300, 150, 10), lari('a', 300, 150, 9)).kind === 'delta')
chk('5.0 vs 5.6 km (gap 10.7%) is not compared', compareRunPair(lari('b', 300, 150, 5.6), lari('a', 300, 150, 5.0)).kind === 'not_comparable')
chk('order does not matter for the gap', compareRunPair(lari('b', 300, 150, 5.0), lari('a', 300, 150, 5.6)).kind === 'not_comparable')

// Indoor vs outdoor is not compared; unknown environment on one side is allowed.
chk('indoor vs outdoor is not compared', compareRunPair(lari('b', 300, 150, 5, true), lari('a', 300, 150, 5, false)).kind === 'not_comparable')
chk('both indoor is compared', compareRunPair(lari('b', 300, 150, 5, true), lari('a', 300, 150, 5, true)).kind === 'delta')
chk('unknown environment on one side is compared', compareRunPair(lari('b', 300, 150, 5, null), lari('a', 300, 150, 5, false)).kind === 'delta')

// Missing data never yields a delta.
chk('missing pace → insufficient', compareRunPair(lari('b', null, 150, 5), lari('a', 300, 150, 5)).kind === 'insufficient')
chk('missing HR on previous → insufficient', compareRunPair(lari('b', 300, 150, 5), lari('a', 300, null, 5)).kind === 'insufficient')
chk('missing distance → insufficient', compareRunPair(lari('b', 300, 150, null), lari('a', 300, 150, 5)).kind === 'insufficient')
chk('same session twice → insufficient', compareRunPair(lari('a', 300, 150, 5), lari('a', 300, 150, 5)).kind === 'insufficient')
chk('missing data wins over environment mismatch', compareRunPair(lari('b', null, 150, 5, true), lari('a', 300, 150, 5, false)).kind === 'insufficient')

// Run labels.
for (const ok of ['Outdoor Run', 'Indoor Run', 'Running', 'lari', 'Run Treadmill', 'Easy Run', 'lari santai']) chk(`run label: ${ok}`, isRunLabel(ok))
for (const no of ['Outdoor Walk', 'Cycling', 'Trail Run Race', 'run club social', '']) chk(`not a run label: ${JSON.stringify(no)}`, !isRunLabel(no))

// Pair selection from imported Apple Health workouts.
const { latestRunPair, toRunDeltaSession } = await import('../../src/domains/personal-health/engine/workout/runDelta.ts')
const NOW = Date.parse('2026-12-22T00:00:00Z')
const imp = (id: string, mulai: string, nama = 'Outdoor Run', extra: Record<string, unknown> = {}) =>
  ({ id, nama, mulai, jarakKm: 5, paceSec: 330.4, avgHr: 151.6, diDalamRuangan: false, ...extra })
const pasangan = latestRunPair([
  imp('lama', '2026-12-15T23:00:00Z'),
  imp('jalan', '2026-12-20T23:00:00Z', 'Outdoor Walk'),
  imp('baru', '2026-12-19T23:00:00Z', 'Outdoor Run', { jarakKm: 5.2, paceSec: 318 }),
  imp('nanti', '2026-12-23T00:00:00Z'),
], NOW)
chk('pair is newest run first, walk and future sessions ignored', pasangan?.[0].id === 'baru' && pasangan?.[1].id === 'lama')
chk('pace and HR are rounded to whole numbers', pasangan?.[1].paceSec === 330 && pasangan?.[1].avgHr === 152)
chk('one run only → no pair', latestRunPair([imp('a', '2026-12-19T23:00:00Z')], NOW) === null)
chk('runs with different names are not paired', latestRunPair([imp('a', '2026-12-19T23:00:00Z'), imp('b', '2026-12-18T23:00:00Z', 'Indoor Run')], NOW) === null)
chk('missing fields map to null, not 0', JSON.stringify(toRunDeltaSession({ id: 'x', nama: 'Run', mulai: '2026-12-19T23:00:00Z' })) === JSON.stringify({ id: 'x', paceSec: null, avgHr: null, jarakKm: null, indoor: null }))
chk('zero or negative values map to null', toRunDeltaSession({ id: 'x', nama: 'Run', mulai: '', jarakKm: 0, avgHr: -1 }).jarakKm === null && toRunDeltaSession({ id: 'x', nama: 'Run', mulai: '', avgHr: -1 }).avgHr === null)
