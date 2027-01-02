// Buku sakit: satu jawaban per tempat per hari, data rusak tidak ditimpa, cerita untuk dokter muat di satu QR.
import assert from 'node:assert/strict'
import { addEntry, daysOf, parseDiary, storyForDoctor, type PainEntry } from '../../src/domains/pain-diary/engine/painDiary.ts'

const e = (day: string, region: string, pain: PainEntry['pain'], side?: 'right' | 'left'): PainEntry => ({ day, region, pain, side })
let d = addEntry([], e('2027-01-02', 'knee', 'bad', 'left'))
d = addEntry(d, e('2027-01-01', 'knee', 'medium', 'left'))
d = addEntry(d, e('2027-01-02', 'knee', 'mild', 'left'))
d = addEntry(d, e('2027-01-02', 'knee', 'bad', 'right'))
assert.equal(d.length, 3, 'jawaban baru mengganti hari dan sisi yang sama saja')
assert.equal(d.find((x) => x.day === '2027-01-02' && x.side === 'left')!.pain, 'mild')
assert.deepEqual(daysOf(d), ['2027-01-01', '2027-01-02'])
assert.deepEqual(parseDiary(JSON.stringify(d)), JSON.parse(JSON.stringify(d)))
assert.deepEqual(parseDiary(null), [])
for (const bad of ['{', '{}', '[{"day":"x"}]', '[{"day":"2027-01-01","region":"knee","pain":"9"}]']) assert.equal(parseDiary(bad), null, bad)
const words = { title: 'CERITA SAKIT', place: (x: PainEntry) => x.region, pain: { mild: 'ringan', medium: 'sedang', bad: 'berat' }, onset: { sudden: 'tiba-tiba', slow: 'pelan-pelan' }, end: 'Dicatat sendiri.' }
let long: PainEntry[] = []
for (let i = 1; i <= 28; i++) long = addEntry(long, e(`2026-12-${String(i).padStart(2, '0')}`, 'lower-abdomen', 'medium'))
const story = storyForDoctor(long, words)
assert.ok(new TextEncoder().encode(story).length <= 520)
assert.ok(story.includes('2026-12-28') && !story.includes('2026-12-01'), 'hari terbaru didahulukan')
assert.ok(story.startsWith('CERITA SAKIT') && story.endsWith('Dicatat sendiri.'))
console.log('buku-sakit: satu jawaban per hari, data rusak dijaga, cerita muat di QR')
