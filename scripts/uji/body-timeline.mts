// Body Timeline: a time slider over the person's own recorded numbers per organ
// system. Guards that the state at t uses only readings at or before t (no
// interpolation, no future leak), that ranges come only from JENIS_LAB, and that
// the page says plainly this is a trend, not a cause or a prediction.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { labLogToLongitudinalEvents } from '../../src/lib/labLongitudinalBridge.ts'
import { createLongitudinalPatientState, ingestLongitudinalEvent } from '../../src/lib/panaceaLongitudinalState.ts'
import { systemsAt, timelineStops } from '../../src/domains/body-exposure/engine/bodyTimeline.ts'

const kini = '2026-12-15T06:00:00.000Z'
const consent = { granted: true, purposes: ['personal-visualization'] as const, grantedAt: '1970-01-01T00:00:00.000Z' }
const { events } = labLogToLongitudinalEvents({
  gdp: [{ id: 'g1', tanggal: '2026-04-01', nilai: 90 }, { id: 'g2', tanggal: '2026-09-20', nilai: 108 }],
  kreatinin: [{ id: 'k1', tanggal: '2026-09-20', nilai: 0.9 }],
  hb: [{ id: 'b1', tanggal: '2026-06-01', nilai: 14 }],
}, 'p1', { consent, receivedAt: kini, confidence: 1 })
let s = createLongitudinalPatientState('p1', kini)
for (const e of events) s = ingestLongitudinalEvent(s, e).state

// Stops are the real reading times of mapped metrics only (hb has no system, so its date is not a stop).
const stops = timelineStops(s)
assert.equal(stops.length, 2, `stops: ${stops.join(', ')}`)
assert.ok(Date.parse(stops[0]) < Date.parse(stops[1]))

// At the first stop: only April glucose exists; creatinine is absent, not filled in.
const first = systemsAt(s, stops[0])
assert.deepEqual(first.map((x) => x.system), ['endocrine'])
const g1 = first[0].readings[0]
assert.equal(g1.value, 90)
assert.equal(g1.status, 'within')
assert.equal(g1.change, 'first')
assert.equal(g1.readingsSoFar, 1)

// Between stops (July): still April's glucose, with its real age; no interpolated value.
const july = systemsAt(s, '2026-07-01T00:00:00.000Z')
assert.equal(july[0].readings[0].value, 90)
assert.ok(july[0].readings[0].ageDays >= 90)

// At the last stop: September glucose 108 is above the recorded range and up from 90.
const last = systemsAt(s, stops[1])
assert.deepEqual(last.map((x) => x.system), ['endocrine', 'urinary'])
const g2 = last[0].readings[0]
assert.equal(g2.value, 108)
assert.equal(g2.status, 'above')
assert.equal(g2.change, 'up')
assert.equal(g2.previousValue, 90)
assert.equal(g2.range?.high, 100)
assert.match(g2.range?.source ?? '', /ADA/)

// Before any reading, and for a broken date: nothing, not a guess.
assert.deepEqual(systemsAt(s, '2026-01-01T00:00:00.000Z'), [])
assert.deepEqual(systemsAt(s, 'not-a-date'), [])
// Empty state: no stops.
assert.deepEqual(timelineStops(createLongitudinalPatientState('p2', kini)), [])

// Vital signs get no invented range.
const engine = readFileSync('src/domains/body-exposure/engine/bodyTimeline.ts', 'utf8')
assert.match(engine, /if \(!metric\.startsWith\('lab\.'\)\) return null/, 'vitals must not get a made-up range')

// UI: on the Body page, honest wording in both languages, no network call.
const ui = readFileSync('src/domains/body-exposure/ui/BodyTimeline.tsx', 'utf8')
assert.match(ui, /tren, bukan sebab, dan bukan prediksi klinis/)
assert.match(ui, /a trend, not a cause, and not a clinical prediction/)
assert.doesNotMatch(ui, /fetch\(|import\(/)
assert.match(readFileSync('src/app/BodyAnalyzerPage.tsx', 'utf8'), /<YourSystemsBoard selected=\{system\} onSelect=\{selectSystem\} \/>\s*<BodyTimeline \/>/)
console.log(`body-timeline: ${stops.length} stops, point-in-time readings only, ranges only from recorded lab ranges`)
