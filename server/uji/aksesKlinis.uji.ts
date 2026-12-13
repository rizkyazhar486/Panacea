import assert from 'node:assert/strict'
import { bolehAksesPasien, saringKlinis, idPasienDiri, idPasienDiriLegacy, timDariJejakKlinis } from '../src/domains/clinical-records/aksesKlinis.js'

const pasien = { id: 'u1', email: 'budi.santoso@example.com', role: 'pasien' }
const lain = { id: 'u2', email: 'ani@example.com', role: 'pasien' }
const dokter = { id: 'd1', email: 'dr@example.com', role: 'dokter' }
const diri = idPasienDiri(pasien.id)
const diriLegacy = idPasienDiriLegacy(pasien.email)
const lainId = idPasienDiri(lain.id)
const lainLegacy = idPasienDiriLegacy(lain.email)
const pemilikRekam = (pid: string) =>
  pid === diri || pid === diriLegacy ? { id: 'u1' }
  : pid === lainId || pid === lainLegacy ? { id: 'u2' }
  : undefined

assert.equal(bolehAksesPasien(pasien, diri, false, pemilikRekam), true)
assert.equal(bolehAksesPasien(pasien, diriLegacy, false, pemilikRekam), true, 'rekam legacy milik sendiri harus tetap dapat dibaca saat migrasi')
assert.equal(bolehAksesPasien(pasien, lainId, false, pemilikRekam), false, 'pasien dapat mengakses rekam stabil pasien lain')
assert.equal(bolehAksesPasien(pasien, lainLegacy, false, pemilikRekam), false, 'pasien dapat mengakses rekam legacy pasien lain')
assert.equal(bolehAksesPasien(pasien, 'p-clinic-001', false, pemilikRekam), false, 'pasien dapat mengakses pasien praktik')
// Tim perawatan (2026-12-13): dokter TIDAK lagi melihat semua pasien platform.
const timD1 = (pid: string) => pid === 'p-clinic-001'
assert.equal(bolehAksesPasien(dokter, 'p-clinic-001', false, pemilikRekam), false, 'dokter tanpa penugasan tidak boleh membaca pasien (gagal tertutup)')
assert.equal(bolehAksesPasien(dokter, 'p-clinic-001', false, pemilikRekam, undefined, timD1), true, 'dokter dalam tim perawatan boleh membaca pasiennya')
assert.equal(bolehAksesPasien(dokter, 'p-clinic-002', false, pemilikRekam, undefined, timD1), false, 'dokter membaca pasien di luar timnya (lintas tenant)')
assert.equal(bolehAksesPasien(dokter, diri, false, pemilikRekam, undefined, () => false), false, 'dokter membaca rekam diri pasien lain tanpa penugasan')
assert.equal(bolehAksesPasien(dokter, 'p-clinic-001', false, pemilikRekam, undefined, () => true), true)
assert.equal(bolehAksesPasien(dokter, '__proto__', false, pemilikRekam, undefined, () => true), false, 'id warisan objek tetap ditolak walau penugasan menjawab ya')
assert.equal(bolehAksesPasien(dokter, '', false, pemilikRekam, undefined, () => true), false, 'id kosong tidak boleh lolos lewat penugasan')
assert.equal(bolehAksesPasien({ ...pasien, role: 'perawat' }, 'p-clinic-001', false, pemilikRekam, undefined, () => true), false, 'peran non-klinisi tidak memakai jalur tim klinisi di rute rekam')
assert.equal(bolehAksesPasien({ ...lain, id: 'u9' }, lainLegacy, false, pemilikRekam), false, 'tabrakan id rekam diri legacy tidak gagal tertutup')
assert.equal(bolehAksesPasien({ ...pasien, email: 'alamat-baru@example.com' }, diri, false, pemilikRekam), true, 'id stabil putus saat email berubah')
assert.equal(bolehAksesPasien({ ...pasien, email: 'alamat-baru@example.com' }, diriLegacy, false, pemilikRekam), false, 'alias email lama tidak boleh menjadi identitas primer setelah email berubah')
assert.equal(bolehAksesPasien(pasien, '', false, pemilikRekam), false)
assert.equal(bolehAksesPasien(pasien, 'p-clinic-001', true, pemilikRekam), true, 'pemilik (owner) harus melihat data praktik')

const c = {
  patients: [{ id: diri, name: 'Budi' }, { id: 'p-clinic-001', name: 'Other' }],
  vitals: { [diri]: [{ sbp: 120 }], 'p-clinic-001': [{ sbp: 150 }] },
  supportive: { 'p-clinic-001': [{}] }, records: { 'p-clinic-001': { dx: 'x' } },
  recordEncounters: { [diri]: [{ id: 'enc-self' }], 'p-clinic-001': [{ id: 'enc-private' }] },
  recordHistory: { [diri]: [{ id: 'enc-self', v: 1 }], 'p-clinic-001': [{ id: 'enc-private', v: 1 }] },
  education: {},
}
const s = saringKlinis(c, (pid) => bolehAksesPasien(pasien, pid, false, pemilikRekam))
assert.deepEqual(s.patients.map((p) => p.id), [diri])
assert.deepEqual(Object.keys(s.vitals), [diri]); assert.deepEqual(s.records, {}); assert.deepEqual(s.supportive, {})
assert.deepEqual(Object.keys(s.recordEncounters ?? {}), [diri], 'encounter pasien lain bocor melalui /api/clinical')
assert.deepEqual(Object.keys(s.recordHistory ?? {}), [diri], 'riwayat versi pasien lain bocor melalui /api/clinical')
// Isi awal tim perawatan dari jejak klinis: hanya id yang terbukti klinisi.
const jejak = timDariJejakKlinis({
  records: { 'p-a': { id: 'emr-1', signedById: 'd1', signedBy: 'Dr A' }, 'p-b': { id: 'emr-2', signedById: 'u1' } },
  recordHistory: { 'p-a': [{ id: 'emr-0', verifiedById: 'd2' }] },
  vitals: { 'p-c': [{ sbp: 120, dicatatOleh: { id: 'd3', klinisi: true } }, { sbp: 121, dicatatOleh: { id: 'u1', klinisi: false } }] },
  supportive: { 'p-d': [{ dicatatOleh: { id: 'u1', klinisi: false } }] },
  encounters: Object.assign(Object.create(null), { constructor: [{ signedById: 'd1' }] }),
}, (id) => ['d1', 'd2', 'd3'].includes(id))
assert.deepEqual(jejak, { 'p-a': ['d1', 'd2'], 'p-c': ['d3'] }, 'tim awal hanya klinisi yang terbukti merawat; pasien dan id warisan objek tidak masuk')
assert.deepEqual(timDariJejakKlinis({}, () => true), {}, 'simpanan kosong tidak menghasilkan tim')
console.log('aksesKlinis: id rekam diri stabil terhadap perubahan email, legacy kompatibel, tabrakan gagal tertutup, dokter dibatasi tim perawatan')
