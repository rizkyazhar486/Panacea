// The search box asks for "conditions, drugs". Disease names are indexed in Indonesian, so the English name and the
// everyday name must lead to the same entry, and must never lead to a different disease.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cari, siapkanIndeks } from '../../src/lib/mesinCari.ts'
import { SINONIM_PENYAKIT } from '../../src/lib/sinonimPenyakit.ts'

await siapkanIndeks()
const titles = (q: string) => cari(q, 200).map((h) => h.judul.toLowerCase())
const FINDS: [string, string][] = [
  ['hypertension', 'hipertensi esensial'], ['darah tinggi', 'hipertensi esensial'], ['high blood pressure', 'hipertensi esensial'],
  ['heart failure', 'gagal jantung kronik'], ['heart attack', 'infark miokard'], ['myocardial infarction', 'infark miokard'],
  ['atrial fibrillation', 'fibrilasi atrial'], ['stroke', 'infark serebral'], ['migraine', 'migren'], ['epilepsy', 'epilepsi'],
  ['appendicitis', 'apendisitis akut'], ['usus buntu', 'apendisitis akut'], ['demam berdarah', 'demam dengue, dhf'],
  ['urinary tract infection', 'infeksi saluran kemih'], ['chronic kidney disease', 'penyakit ginjal kronik'], ['chickenpox', 'varisela tanpa komplikasi'],
  ['measles', 'morbili tanpa komplikasi'], ['leprosy', 'lepra'], ['schizophrenia', 'skizofrenia'], ['scabies', 'skabies'],
  ['cirrhosis', 'sirosis hepatis'], ['pulmonary embolism', 'emboli paru'], ['deep vein thrombosis', 'trombosis vena dalam'],
]
for (const [q, want] of FINDS) assert.ok(titles(q).includes(want), `"${q}" must find "${want}", got ${titles(q).slice(0, 4).join(' | ') || 'nothing'}`)

// Every pairing must point at something that exists, or the search still ends in "no results".
const dead = Object.keys(SINONIM_PENYAKIT).filter((k) => /^[a-z -]+$/.test(k) && ENGLISH().includes(k) && !cari(k, 5).length)
assert.deepEqual(dead, [], 'English names that lead nowhere')
function ENGLISH(): string[] {
  const src = readFileSync(new URL('../../src/lib/sinonimPenyakit.ts', import.meta.url), 'utf8')
  const block = src.split('// English names')[1]?.split('// End of English names')[0] ?? ''
  const keys = [...block.matchAll(/^\s+'?([a-z][a-z -]*?)'?: \[/gm)].map((m) => m[1])
  assert.ok(keys.length > 40, 'the English block was not read')
  return keys
}

// Never a different disease: short pairings must not match letters inside another word.
const NEVER: [string, RegExp][] = [
  ['otitis media akut', /lipoma|glaukoma|trakoma|melanoma|osteosarkoma/], ['sindroma nefrotik', /otitis/], ['glaukoma', /otitis/],
  ['radang panggul', /epididimitis/], ['afasia', /fibrilasi/], ['heart failure', /ginjal|hepar/], ['measles', /erupsi obat/], ['depression', /depresif/], ['hypertension', /hipotensi/], ['hypotension', /hipertensi/],
]
for (const [q, bad] of NEVER) for (const h of cari(q, 200)) assert.ok(!bad.test(h.judul.toLowerCase()) || h.ringkas.toLowerCase().includes(q) || h.judul.toLowerCase().includes(q), `"${q}" must not suggest "${h.judul}"`)

// A name that is still being typed already leads there, and a finished name is not widened to longer ones.
for (const q of ['hypert', 'hyperten', 'hypertensio']) assert.ok(titles(q).includes('hipertensi esensial'), `"${q}" must already find hypertension`)
for (const q of ['append', 'migrain', 'heart fail', 'chickenp', 'schizo']) assert.ok(titles(q).length, `"${q}" ends in "no results" while it is being typed`)
assert.deepEqual(titles('hyp').filter((t) => t.startsWith('hipertensi')), [], 'three letters are too few to guess a disease')
assert.deepEqual(titles('zzzzqq'), [])
// The box says it is searching until the index, people and hashtags have answered.
const box = readFileSync(new URL('../../src/components/layout/PencarianGlobal.tsx', import.meta.url), 'utf8')
assert.match(box, /masihMencari \? 'Searching…' : <>No matching results/)

// What was typed still wins over a pairing.
const gout = cari('gout', 50); assert.match(gout[0].judul.toLowerCase(), /gout/)
// The first screen must not download the table: it is loaded with the index, when the box opens.
assert.doesNotMatch(readFileSync(new URL('../../src/lib/mesinCari.ts', import.meta.url), 'utf8'), /^import .*sinonimPenyakit/m)
console.log('search finds conditions by their English and everyday names: OK')
