// Detektif tubuh: menemukan pola yang sengaja ditanam, termasuk yang tertunda, dan tidak mengarang pola dari hari acak.
import assert from 'node:assert/strict'
import { DAY_TAGS, MIN_DAYS, investigate, playAhead, usualDaysAWeek, type DayTag, type DetectiveDay } from '../../src/domains/pain-diary/engine/bodyDetective.ts'

const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const date = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
const randomTags = (r: () => number) => DAY_TAGS.filter(() => r() < 0.3)
function person(seed: number, n: number, plant?: { tag: DayTag; lag: number }): DetectiveDay[] {
  const r = rng(seed); const tags = Array.from({ length: n }, () => randomTags(r)); let drift = 1
  return tags.map((t, i) => {
    drift = Math.min(3, Math.max(0, drift + (r() < 0.5 ? 0 : r() < 0.5 ? 1 : -1)))  // sakit yang naik turun pelan
    const hit = plant && i >= plant.lag && tags[i - plant.lag].includes(plant.tag)
    return { day: date(i), pain: plant ? (hit ? (r() < 0.85 ? 3 : 1) : (r() < 0.85 ? 0 : 2)) : drift, tags: t }
  })
}

// Terlalu sedikit hari: meminta waktu, tidak menebak.
assert.deepEqual(investigate(person(1, MIN_DAYS - 1)), { kind: 'need-days', have: MIN_DAYS - 1, need: MIN_DAYS })
assert.equal(investigate([]).kind, 'need-days')
// Semua hari sama: tidak ada pola.
assert.equal(investigate(Array.from({ length: 50 }, (_, i) => ({ day: date(i), pain: 2, tags: ['stress'] as DayTag[] }))).kind, 'chance')

// Pola tertanam pada hari yang sama dan dua hari sebelumnya ditemukan dengan pelaku dan jeda yang benar.
for (const lag of [0, 1, 2]) {
  let found = 0
  for (let s = 0; s < 60; s++) { const f = investigate(person(1000 + s, 45, { tag: 'long-sitting', lag })); if (f.kind === 'pattern') { assert.equal(f.tag, 'long-sitting'); assert.equal(f.lag, lag); assert.ok(f.more && f.chance <= 0.05); found++ } }
  assert.ok(found >= 54, `jeda ${lag}: hanya ${found} dari 60 ditemukan`)
}
// Hari acak yang naik turun pelan: salah tuduh tetap jarang.
let wrong = 0; const trials = 2000
for (let s = 0; s < trials; s++) if (investigate(person(50_000 + s, 45)).kind === 'pattern') wrong++
assert.ok(wrong / trials <= 0.06, // rancangan 0,05 ditambah dua galat baku sampel
  `salah tuduh ${wrong} dari ${trials}`)
// Hari kosong bukan hari sehat, dan "sehari sebelumnya" benar-benar kalender.
const gappy = person(7, 60, { tag: 'cold', lag: 1 }).filter((_, i) => i % 9 !== 4); const g = investigate(gappy)
assert.ok(g.kind === 'pattern' && g.tag === 'cold' && g.lag === 1 && g.withTag.total + g.withoutTag.total <= gappy.length)
// Hari yang tidak cocok dengan pola ditunjuk.
const odd = person(9, 45, { tag: 'stress', lag: 0 }).map((d, i) => i === 40 ? { ...d, pain: 3, tags: [] } : d); const o = investigate(odd)
assert.ok(o.kind === 'pattern' && o.oddDay === date(40))
// Sebulan ke depan: hanya dari hari orang itu sendiri, makin jarang pemicunya makin sedikit hari sakit, dan selalu sama untuk masukan sama.
const me = person(1003, 60, { tag: 'long-sitting', lag: 1 }), p = { tag: 'long-sitting' as DayTag, lag: 1 as const }
const week = [0, 2, 4, 7].map((n) => playAhead(me, p, n)!)
week.forEach((f) => { assert.ok(f.low <= f.middle && f.middle <= f.high && f.month.length === 30); assert.equal(f.month.filter((x) => x >= 2).length, f.middle) })
assert.ok(week[0].middle < week[1].middle && week[1].middle < week[2].middle && week[2].middle < week[3].middle)
assert.deepEqual(playAhead(me, p, 3), playAhead(me, p, 3)); assert.deepEqual(playAhead(me, p, 99), playAhead(me, p, 7))
assert.equal(playAhead(me.slice(0, 3), p, 3), null)
const used = usualDaysAWeek(me, 'long-sitting'); assert.ok(used >= 1 && used <= 4); assert.equal(usualDaysAWeek([], 'stress'), 0)
console.log(`detektif-tubuh: pola tertanam ditemukan pada jeda 0-2 hari; salah tuduh ${wrong} dari ${trials} orang acak`)
