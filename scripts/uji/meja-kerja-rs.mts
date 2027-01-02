// Meja kerja rumah sakit: satu catatan, banyak keluaran; yang kosong tetap kosong, yang berbahaya disebut. Semua data sintetis.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { allergyConflicts, CARE_TYPES, checkNote, CLAIM_DOCUMENTS, consultMessage, dischargeFields, drugNames, emptyNote, fieldsToText, greeting, handoverMessage, practiceNote, referralLetter, soapFields, type CaseNote, type CareType } from '../../src/domains/hospital-desk/engine/caseNote.ts'

const note = (over: Partial<CaseNote>): CaseNote => ({ ...emptyNote('inap'), ...over })
const texts = (n: CaseNote) => checkNote(n).map((f) => f.text)
const has = (n: CaseNote, re: RegExp) => texts(n).some((t) => re.test(t))

// Kosong tetap kosong: tidak ada diagnosis, kode, atau angka yang dikarang.
for (const jenis of Object.keys(CARE_TYPES) as CareType[]) {
  const n = emptyNote(jenis)
  assert.equal(fieldsToText(soapFields(n)), ''); assert.equal(fieldsToText(dischargeFields(n)), ''); assert.equal(handoverMessage(n), '')
  assert.doesNotMatch(consultMessage(n, 9) + referralLetter(n), /\d|undefined|null|mmHg/)
  assert.ok(CLAIM_DOCUMENTS[jenis].length >= 4 && new Set(CLAIM_DOCUMENTS[jenis]).size === CLAIM_DOCUMENTS[jenis].length)
}

// Setiap kata yang diketik sampai ke keluaran yang tepat, tanpa berubah.
const p = practiceNote()
const pesan = consultMessage(p, 21)
for (const k of ['Selamat malam dr. Contoh, Sp.PD', 'Ny. X / 58 tahun / Perempuan / Mawar 2', 'TD 150/90 mmHg', 'SpO2 92%', '- Pneumonia', 'Infiltrat paru kanan bawah']) assert.ok(pesan.includes(k), k)
const soap = Object.fromEntries(soapFields(p).map((f) => [f.label, f.text]))
assert.equal(soap['A, penilaian'], 'Pneumonia\nHipertensi'); assert.ok(soap['O, pemeriksaan'].includes('Leukosit 16.200'))
const resume = Object.fromEntries(dischargeFields(p).map((f) => [f.label, f.text]))
assert.equal(resume['ICD10 Utama'], 'J18.9'); assert.equal(resume['ICD10 Sek 1'], 'I10'); assert.equal(resume['Diagnosa Sekunder 1'], 'Hipertensi')
assert.deepEqual([3, 4, 10, 11, 14, 15, 17, 18, 0].map(greeting).map((x) => x.split(' ')[1]), ['malam', 'pagi', 'pagi', 'siang', 'siang', 'sore', 'sore', 'malam', 'malam'])

// Alergi: nama dagang dan nama generik obat yang sama tetap tertangkap, dan muncul paling atas.
assert.deepEqual(allergyConflicts(p), ['Bactesyn 1,5 g tiap 8 jam']); assert.equal(checkNote(p)[0].level, 'bahaya')
assert.equal(allergyConflicts(note({ alergi: 'ampicillin-sulbactam', obat: 'Bactesyn 1,5 g' })).length, 1)
assert.equal(allergyConflicts(note({ alergi: 'Obatbaru', obat: 'obatbaru 10 mg' })).length, 1, 'obat di luar kamus tetap dicocokkan namanya')
for (const alergi of ['tidak ada', '', '-', 'udang']) assert.equal(allergyConflicts(note({ alergi, obat: 'Bactesyn 1,5 g\nLasix' })).length, 0, alergi)

// Nama obat: hanya yang dikenal utuh; yang tidak dikenal tidak ditebak.
assert.equal(drugNames(note({ obat: 'Lasix 1 ampul' }))[0].simrs, 'furosemide')
for (const obat of ['Lasi 1 ampul', 'Lasixan', 'Obatbaru']) assert.equal(drugNames(note({ obat }))[0].simrs, '', obat)

// Salah ketik dan ketidakcocokan, beserta pasangan yang benar.
assert.ok(has(note({ nadi: '1040' }), /Nadi/)); assert.ok(!has(note({ nadi: '104' }), /Nadi/))
assert.ok(has(note({ suhu: '384' }), /Suhu/)); assert.ok(!has(note({ suhu: '38,4' }), /Suhu/))
assert.ok(has(note({ tensi: '90/150' }), /Tekanan darah/)); assert.ok(!has(note({ tensi: '150/90' }), /Tekanan darah/))
assert.ok(has(note({ tanggalMasuk: '2027-01-07', tanggalKeluar: '2027-01-04' }), /lebih awal/)); assert.ok(!has(p, /lebih awal/))
assert.ok(has(note({ diagnosis: 'Pneumonia', sekunder: 'Hipertensi', kodeDiagnosis: 'J18.9' }), /2 diagnosis tetapi 1 kode/)); assert.ok(!has(p, /diagnosis tetapi/))
assert.ok(has(note({ kodeDiagnosis: '18.9' }), /bukan bentuk ICD-10/)); assert.ok(has(note({ kodeTindakan: 'J18' }), /bukan bentuk ICD-9/))
const vent = (jamVentilator: string, kodeTindakan: string) => note({ tindakan: 'Ventilator', kodeTindakan, jamVentilator })
assert.ok(has(vent('120', '96.71'), /kurang dari 96/)); assert.ok(!has(vent('120', '96.72'), /kode 96/))
assert.ok(has(vent('95', '96.72'), /96 jam atau lebih/)); assert.ok(!has(vent('95', '96.71'), /kode 96/)); assert.ok(has(vent('96', '96.71'), /kurang dari 96/))
assert.ok(has(vent('', '96.72'), /lama pemakaiannya/))
assert.ok(!has(note({ jenis: 'jalan' }), /Keadaan pulang/)); assert.ok(has(note({ jenis: 'bedah' }), /operasi belum/))

// Tidak ada jalan keluar untuk data: tanpa jaringan, penyimpanan, atau log. Tidak ada tarif atau kode grup yang dikarang.
for (const dir of ['engine', 'ui']) for (const f of readdirSync(`src/domains/hospital-desk/${dir}`)) {
  const s = readFileSync(`src/domains/hospital-desk/${dir}/${f}`, 'utf8')
  assert.doesNotMatch(s, /fetch\(|localStorage|sessionStorage|indexedDB|console\.|lib\/api|lib\/ai|sendBeacon/, f)
  assert.doesNotMatch(s, /[A-Z]-\d-\d{2}-I/, f)
}
// Alergi penisilin harus menangkap obat yang isinya penisilin walau mereknya beda.
const penisilin = (alergi: string, obat: string) => checkNote({ ...emptyNote('inap'), alergi, obat }).filter((f) => f.step === 'obat').map((f) => f.level)
assert.deepEqual(penisilin('penisilin', 'Bactesyn 1,5 g'), ['bahaya', 'cek'])
assert.deepEqual(penisilin('Penicillin', 'Amoxicillin 500 mg'), ['bahaya', 'cek'])
assert.deepEqual(penisilin('penisilin', 'amoksisilin 500 mg'), ['bahaya', 'cek'])
assert.deepEqual(penisilin('penisilin', 'Sanmol 500 mg'), ['cek'], 'golongan lain tetap diingatkan untuk dicek')
assert.deepEqual(penisilin('tidak ada', 'Bactesyn 1,5 g'), [])

console.log('meja-kerja-rs: ok')
