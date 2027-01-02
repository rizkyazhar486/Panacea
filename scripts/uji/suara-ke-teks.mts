// Dikte dan perekam konsultasi: suara tidak keluar perangkat untuk siapa pun, tulisan dokter tidak ditimpa.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hearsOnDevice, startSpeech, speechLanguage, type RecognitionClass, type SpeechProblem, type SpeechState } from '../../src/domains/voice/engine/speech.ts'
import { acceptsDictation, insertSpoken } from '../../src/domains/voice/engine/textField.ts'
import { mergeConsultDraft } from '../../src/domains/voice/engine/consultTranscript.ts'

const settle = () => new Promise((r) => setTimeout(r, 0))
function recognizer(status: string | null, install = true, mute = false) {
  const made: any[] = []
  class Fake {
    lang = ''; continuous = false; interimResults = false; started = 0
    onresult: any = null; onerror: any = null; onend: any = null; onaudiostart: any = null
    constructor() { made.push(this) }
    start() { this.started++; if (!mute) this.onaudiostart?.() }
    stop() { this.onend?.() }
    abort() { this.onend?.() }
    say(text: string, isFinal = true) { this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })] }) }
  }
  if (status) { Object.defineProperty(Fake.prototype, 'processLocally', { value: false, writable: true, configurable: true }); Object.assign(Fake, { available: async () => status, install: async () => install }) }
  return { Recognizer: Fake as unknown as RecognitionClass, made }
}
function run(r: ReturnType<typeof recognizer> | undefined, now = () => 0) {
  const log = { text: [] as string[], interim: '', states: [] as SpeechState[], problems: [] as SpeechProblem[] }
  const session = startSpeech({ lang: 'id-ID', Recognizer: r?.Recognizer, now, microphoneWaitMs: 30 }, { onText: (t) => log.text.push(t), onInterim: (t) => { log.interim = t }, onState: (s) => log.states.push(s), onProblem: (p) => log.problems.push(p) })
  return { log, session }
}

assert.deepEqual([speechLanguage('id'), speechLanguage('en')], ['id-ID', 'en-US'])

// Wajib di perangkat: tidak ada satu pun pengenal dibuat bila perangkat tidak mampu.
for (const [status, install, problem] of [[null, true, 'not-on-device'], ['unavailable', true, 'not-on-device'], ['downloadable', false, 'download-failed']] as const) {
  const r = recognizer(status, install), { log } = run(r); await settle()
  assert.equal(r.made.length, 0, `${status}: mikrofon dibuka padahal suara bisa keluar perangkat`)
  assert.deepEqual(log.problems, [problem]); assert.equal(log.states.at(-1), 'stopped')
}
for (const status of ['available', 'downloadable']) {
  const r = recognizer(status); run(r); await settle()
  assert.equal(r.made[0].processLocally, true); assert.equal(r.made[0].lang, 'id-ID')
}
{ const { log } = run(undefined); await settle(); assert.deepEqual(log.problems, ['unsupported']) }

// Hening memulai ulang; kata terakhir setelah Berhenti tetap masuk; setelah itu tidak hidup lagi.
{ let t = 0; const r = recognizer('available'), { log, session } = run(r, () => t); await settle()
  r.made[0].say('demam', false); assert.equal(log.interim, 'demam'); assert.deepEqual(log.text, [])
  r.made[0].say('demam tiga hari'); t = 60_000; r.made[0].onerror({ error: 'no-speech' }); r.made[0].onend()
  assert.equal(r.made.length, 2); assert.equal(r.made[1].processLocally, true, 'sambungan ulang juga wajib di perangkat')
  r.made[1].stop = function () { this.say('batuk'); this.onend() }
  session.stop(); assert.deepEqual(log.text, ['demam tiga hari', 'batuk']); assert.equal(log.states.at(-1), 'stopped'); assert.equal(r.made.length, 2) }
{ const r = recognizer('available'), { log } = run(r); await settle(); r.made[0].onerror({ error: 'not-allowed' }); r.made[0].onend()
  assert.deepEqual(log.problems, ['denied']); assert.equal(r.made.length, 1) }
// Pengenal yang langsung mati berulang tidak berputar tanpa akhir.
{ const r = recognizer('available'), { log } = run(r); await settle(); for (let i = 0; i < 20 && !log.problems.length; i++) r.made.at(-1).onend()
  assert.deepEqual(log.problems, ['failed']); assert.ok(r.made.length <= 5) }
// Mikrofon macet: tidak pernah mengaku merekam, lalu memberi tahu.
{ const r = recognizer('available', true, true), { log } = run(r); await new Promise((d) => setTimeout(d, 60)); assert.deepEqual(log.problems, ['silent']); assert.deepEqual(log.states, ['preparing', 'stopped']); assert.equal(r.made.length, 1) }
{ const r = recognizer('available'), { log } = run(r); await new Promise((d) => setTimeout(d, 60)); assert.deepEqual(log.problems, [], 'mikrofon hidup tidak dihentikan oleh batas tunggu'); assert.equal(log.states.at(-1), 'listening') }
// Dihentikan saat paket bahasa diunduh: mikrofon tidak menyala belakangan.
{ const r = recognizer('downloadable'), { log, session } = run(r); session.stop(); await settle(); assert.equal(r.made.length, 0); assert.equal(log.states.at(-1), 'stopped') }

// Kolom yang menerima dikte.
const field = (o: object) => ({ tagName: 'INPUT', type: 'text', getAttribute: () => null, closest: () => null, ...o })
assert.ok(acceptsDictation(field({}))); assert.ok(acceptsDictation(field({ tagName: 'TEXTAREA', type: 'textarea' }))); assert.ok(acceptsDictation(field({ type: 'search' })))
for (const o of [{ type: 'password' }, { type: 'number' }, { type: 'email' }, { type: 'checkbox' }, { readOnly: true }, { disabled: true }, { inputMode: 'numeric' }, { getAttribute: () => 'one-time-code' }, { getAttribute: () => 'cc-number' }, { closest: () => ({}) }, { tagName: 'DIV' }]) assert.equal(acceptsDictation(field(o)), false, JSON.stringify(o))
assert.equal(acceptsDictation(null), false)
assert.deepEqual(insertSpoken('', 0, 0, ' halo '), { value: 'halo', caret: 4 })
assert.deepEqual(insertSpoken('nyeri perut', 5, 5, 'hebat'), { value: 'nyeri hebat perut', caret: 11 })
assert.deepEqual(insertSpoken('a salah b', 2, 7, 'benar'), { value: 'a benar b', caret: 7 })

// Persetujuan dicabut, ganti akun, ganti pasien: yang masih di jalan dibuang, mikrofon mati, tidak hidup lagi.
{ const r = recognizer('available'), { log, session } = run(r); await settle(); r.made[0].say('demam')
  const mic = r.made[0]; mic.abort = function () { this.aborted = true; this.say('rahasia pasien lama'); this.onend() }
  session.abort(); mic.say('terlambat'); mic.onend(); session.abort(); session.stop()
  assert.equal(mic.aborted, true); assert.deepEqual(log.text, ['demam']); assert.equal(r.made.length, 1); assert.equal(log.states.filter((x) => x === 'stopped').length, 1) }
{ const r = recognizer('downloadable'), { log, session } = run(r); session.abort(); await settle(); assert.equal(r.made.length, 0, 'dibatalkan saat bersiap: mikrofon tidak pernah dibuka'); assert.deepEqual(log.text, []) }
// Peramban yang mengaku bisa tetapi membuang penanda "di perangkat" tidak pernah dinyalakan.
{ const r = recognizer('available'); Object.defineProperty(r.Recognizer.prototype, 'processLocally', { get: () => false, set: () => {}, configurable: true })
  const { log } = run(r); await settle(); assert.equal(r.made[0].started, 0); assert.deepEqual(log.problems, ['not-on-device']) }
assert.equal(hearsOnDevice(undefined), false); assert.equal(hearsOnDevice(recognizer(null).Recognizer), false); assert.equal(hearsOnDevice(recognizer('available').Recognizer), true)

// Hanya satu pintu ke mikrofon, dan perekam tidak punya jalan ke AI, jaringan, atau penyimpanan.
const baca = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')
for (const f of ['src/components/voice/ConsultRecorder.tsx', 'src/domains/voice/engine/speech.ts', 'src/domains/voice/engine/heardBody.ts', 'src/components/voice/BodyListens.tsx'])
  assert.doesNotMatch(baca(f), /lib\/(ai|api)'|fetch\(|localStorage|sessionStorage|indexedDB|sendBeacon|console\./, f)
for (const f of ['src/components/frontier/PanaceaRealityEngine.tsx', 'src/pages/clinical/Chatbot.tsx', 'src/components/voice/DictationButton.tsx'])
  assert.doesNotMatch(baca(f), /webkitSpeechRecognition|new \w*Recognition\(/, f)
assert.doesNotMatch(baca('src/lib/ai.ts'), /RECORDED CONSULTATION|draftEMRFromConsult/, 'ringkasan rekaman tidak punya pintu yang bisa dijalankan')

// Penggabungan draf.
const kosong = Object.fromEntries(['keluhanUtama', 'rps', 'rpd', 'rpk', 'riwayatKehamilan', 'riwayatPengobatan', 'riwayatAlergi', 'riwayatTumbuhKembang', 'riwayatNutrisi', 'riwayatImunisasi', 'riwayatSosialEkonomi'].map((k) => [k, '']))
const HILANG = 'tidak ada'
const record: any = { id: 'r', patientId: 'p', createdAt: '', updatedAt: '', anamnesis: { ...kosong, rps: 'tulisan dokter', rpd: 'draf AI lama' }, asalIsian: { 'anamnesis.rpd': { asal: 'AI' } },
  physicalExam: { general: 'baik', vitalsNote: '', perSystem: '', doctorVerified: true }, problems: [{ id: '1', title: 'Demam', source: 'Dokter' }], plan: [], references: [], primaryDiagnosis: { code: 'R50', title: 'Demam' } }
const potret = structuredClone(record)
const draft: any = { ...Object.fromEntries(Object.keys(kosong).map((k) => [k, HILANG])), keluhanUtama: 'demam', rps: 'versi AI', rpd: 'asma', suggestedExams: ['auskultasi'], problems: [{ title: 'demam', basis: '', assessment: '', differentials: [] }, { title: 'Batuk', basis: '', assessment: '', differentials: [] }], draftPlan: [{ category: 'Edukasi', text: 'minum cukup' }], references: [] }
let n = 0
const hasil = mergeConsultDraft(record, draft, HILANG, '2027-01-01T00:00:00Z', () => `n${n++}`)
assert.deepEqual(record, potret, 'rekam asal berubah')
assert.deepEqual([hasil.filled, hasil.kept], [2, 1])
assert.deepEqual([hasil.record.anamnesis.keluhanUtama, hasil.record.anamnesis.rps, hasil.record.anamnesis.rpd, hasil.record.anamnesis.rpk], ['demam', 'tulisan dokter', 'asma', ''])
assert.equal(hasil.record.asalIsian!['anamnesis.keluhanUtama']!.asal, 'AI'); assert.equal(hasil.record.asalIsian!['anamnesis.rps'], undefined)
assert.deepEqual(hasil.record.problems.map((p) => [p.title, p.source]), [['Demam', 'Dokter'], ['Batuk', 'AI']])
assert.equal(hasil.record.plan[0]!.status, 'usulan'); assert.match(hasil.record.aiExamDraft!.perSystem, /NOT EXAMINED/)
assert.deepEqual([hasil.record.physicalExam, hasil.record.primaryDiagnosis, hasil.record.signedAt], [potret.physicalExam, potret.primaryDiagnosis, undefined])
assert.equal(mergeConsultDraft(hasil.record, draft, HILANG, '', () => 'x').record.problems.length, 2, 'meringkas ulang tidak menggandakan')
console.log('suara-ke-teks: selalu di perangkat, yang terlambat dibuang, tidak ada jalan keluar, tulisan dokter tidak ditimpa')
