import assert from 'node:assert/strict'
import { logKeBundelFhir, kodeUntuk, buatIzin, izinBerlaku, SISTEM_ASAL } from '../src/domains/clinical-records/labFhir.js'

const kini = new Date('2026-09-25T06:00:00Z')
const b = logKeBundelFhir({
  gdp: [{ id: 'g1', tanggal: '2026-09-20', nilai: 92, rujukanBawah: 74, rujukanAtas: 106 }],
  crp: [{ id: 'c1', tanggal: '2026-09-20', nilai: 0.8 }],
  wbc: [{ id: 'w1', tanggal: '2026-09-20', nilai: 6.1 }],
  misteri: [{ id: 'm1', tanggal: '2026-09-20', nilai: 1 }],
}, 'Patient/p-a', kini.toISOString()) as any
assert.equal(b.resourceType, 'Bundle')
const obsSaja = b.entry.filter((e: any) => e.resource.resourceType === 'Observation')
assert.equal(obsSaja.length, 3, 'jenis tak dikenal ikut diekspor')
const UUID = /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
for (const e of b.entry) assert.match(e.fullUrl, UUID, `fullUrl bukan UUID RFC 4122: ${e.fullUrl}`)
assert.equal(new Set(b.entry.map((e: any) => e.fullUrl)).size, b.entry.length, 'fullUrl ganda')
const again = logKeBundelFhir({ gdp: [{ id: 'g1', tanggal: '2026-09-20', nilai: 92 }] }, 'Patient/p-a', kini.toISOString()) as any
assert.equal(again.entry[0].fullUrl, obsSaja.find((e: any) => e.resource.id === 'lab-g1').fullUrl, 'identitas Observation tidak stabil antar-ekspor')
const prov = b.entry.find((e: any) => e.resource.resourceType === 'Provenance').resource
assert.equal(prov.target.length, 3); assert.deepEqual(prov.agent.map((a: any) => a.type[0].coding[0].code), ['assembler', 'enterer'])
const obs = (id: string) => b.entry.find((e: any) => e.resource.id === id).resource
assert.deepEqual(obs('lab-g1').code.coding[0], { system: 'http://loinc.org', code: '1558-6', display: 'Fasting glucose [Mass/volume] in Serum or Plasma' })
assert.equal(obs('lab-g1').valueQuantity.code, 'mg/dL')
assert.deepEqual(obs('lab-g1').referenceRange[0].low, { value: 74, unit: 'mg/dL', system: 'http://unitsofmeasure.org', code: 'mg/dL' })
assert.equal(obs('lab-w1').referenceRange, undefined, 'rentang dikarang untuk butir tanpa rentang dari lab')
assert.equal(obs('lab-g1').effectiveDateTime, '2026-09-20')
assert.deepEqual(obs('lab-g1').identifier, [{ system: 'https://panaceamed.id/fhir/NamingSystem/lab-entry', value: 'gdp/g1' }])
// hs-CRP tidak boleh menyamar sebagai CRP 1988-5.
assert.equal(obs('lab-c1').code.coding, undefined, 'hs-CRP diberi kode CRP biasa')
assert.equal(obs('lab-c1').code.text, 'hs-CRP')
assert.equal(obs('lab-w1').valueQuantity.code, '10*3/uL')
for (const e of obsSaja) {
  assert.equal(e.resource.meta.tag[0].system, SISTEM_ASAL); assert.equal(e.resource.meta.tag[0].code, 'patient-transcribed', 'asal data (disalin pasien) hilang')
  assert.equal(e.resource.subject.reference, 'Patient/p-a')
}
assert.equal(kodeUntuk('crp'), null); assert.equal(kodeUntuk('apob'), null); assert.ok(kodeUntuk('hba1c'))
assert.equal(kodeUntuk('chol'), null); assert.equal(kodeUntuk('natrium'), null); assert.equal(kodeUntuk('kalium'), null)
assert.equal(kodeUntuk('folat'), null); assert.equal(kodeUntuk('kalsium'), null); assert.equal(kodeUntuk('bilirubin'), null)
assert.equal(kodeUntuk('homosistein'), null); assert.equal(kodeUntuk('inr'), null); assert.equal(kodeUntuk('kortisol'), null)
assert.equal(kodeUntuk('bun'), null); assert.equal(kodeUntuk('ggt'), null)

{
  const teks = logKeBundelFhir({
    chol: [{ id: 'ch1', tanggal: '2026-09-20', nilai: 190 }],
    natrium: [{ id: 'na1', tanggal: '2026-09-20', nilai: 138 }],
    kalium: [{ id: 'k1', tanggal: '2026-09-20', nilai: 4.1 }],
    asamUrat: [{ id: 'ua1', tanggal: '2026-09-20', nilai: 5.8 }],
    trombosit: [{ id: 'pl1', tanggal: '2026-09-20', nilai: 220 }],
    homosistein: [{ id: 'hcy1', tanggal: '2026-09-20', nilai: 9 }],
    bun: [{ id: 'bun1', tanggal: '2026-09-20', nilai: 14 }],
    misteri: [{ id: 'm2', tanggal: '2026-09-20', nilai: 9 }],
  }, 'Patient/p-a', kini.toISOString()) as any
  const hanya = teks.entry.filter((e: any) => e.resource.resourceType === 'Observation')
  assert.equal(hanya.length, 7, 'analit katalog tanpa LOINC tetap diekspor sebagai teks')
  const chol = hanya.find((e: any) => e.resource.id === 'lab-ch1').resource
  assert.equal(chol.code.coding, undefined, 'kolesterol total tidak boleh dapat LOINC tebakan')
  assert.equal(chol.code.text, 'Total cholesterol')
  assert.equal(chol.valueQuantity.unit, 'mg/dL')
  const hcy = hanya.find((e: any) => e.resource.id === 'lab-hcy1').resource
  assert.equal(hcy.code.coding, undefined)
  assert.equal(hcy.code.text, 'Homocysteine')
  assert.equal(hcy.valueQuantity.unit, 'umol/L')
  const bun = hanya.find((e: any) => e.resource.id === 'lab-bun1').resource
  assert.equal(bun.code.coding, undefined)
  assert.equal(bun.code.text, 'Blood urea nitrogen')
  assert.equal(bun.valueQuantity.unit, 'mg/dL')
  assert.equal(hanya.some((e: any) => e.resource.id === 'lab-m2'), false)
}

// Izin
assert.throws(() => buatIzin('a@x.test', 'bukan-email', 30, kini))
assert.throws(() => buatIzin('a@x.test', 'a@x.test', 30, kini), 'berbagi ke diri sendiri')
assert.throws(() => buatIzin('a@x.test', 'dr@x.test', 0, kini)); assert.throws(() => buatIzin('a@x.test', 'dr@x.test', 91, kini)); assert.throws(() => buatIzin('a@x.test', 'dr@x.test', 1.5, kini))
const iz = buatIzin('a@x.test', ' DR@X.test ', 30, kini)
assert.equal(iz.dokterEmail, 'dr@x.test'); assert.equal(iz.id.length, 24)
assert.ok(izinBerlaku(iz, 'dr@x.test', kini))
assert.ok(!izinBerlaku(iz, 'lain@x.test', kini), 'dokter lain membaca lewat izin orang lain')
assert.ok(!izinBerlaku(iz, 'dr@x.test', new Date(kini.getTime() + 31 * 864e5)), 'izin kedaluwarsa masih berlaku')
assert.ok(!izinBerlaku({ ...iz, dicabut: kini.toISOString() }, 'dr@x.test', kini), 'izin dicabut masih berlaku')
assert.ok(!izinBerlaku(undefined, 'dr@x.test', kini))
console.log('labFhir: LOINC hanya dari registry terverifikasi (hs-CRP tidak dikodekan), asal disalin-pasien ditandai, izin terikat dokter/waktu/pencabutan')

// Tinjauan klinisi
{
  const { buatTinjauan, MAKS_CATATAN } = await import('../src/domains/clinical-records/labFhir.js')
  const iz2 = buatIzin('a@x.test', 'dr@x.test', 30, kini)
  const t = buatTinjauan(iz2, { tes: 'gdp', catatan: ' Repeat fasting glucose; no action now. ', cekUlangSebelum: '2026-12-01' }, kini)
  assert.equal(t.dokterEmail, 'dr@x.test'); assert.equal(t.pasienEmail, 'a@x.test'); assert.equal(t.catatan, 'Repeat fasting glucose; no action now.')
  assert.equal(t.cekUlangSebelum, '2026-12-01')
  assert.equal(buatTinjauan(iz2, { tes: 'hba1c' }, kini).cekUlangSebelum, undefined)
  for (const buruk of [{ tes: '' }, { tes: 'Fasting glucose' }, { tes: 'x', catatan: 'a'.repeat(MAKS_CATATAN + 1) }, { tes: 'x', cekUlangSebelum: '2026-09-24' }, { tes: 'x', cekUlangSebelum: '2029-01-01' }, { tes: 'x', cekUlangSebelum: 'besok' }]) {
    assert.throws(() => buatTinjauan(iz2, buruk, kini), `tinjauan buruk diterima: ${JSON.stringify(buruk).slice(0, 60)}`)
  }
  console.log('labFhir: tinjauan klinisi tervalidasi (tes wajib, catatan ≤500, cek ulang hari ini–2 tahun)')
}

// Prototype-inherited object keys (toString, constructor, etc.) must never emit malformed FHIR Observations.
{
  const protoBundle = logKeBundelFhir(
    { toString: [{ id: 'proto-1', value: 1, unit: 'u', at: '2026-12-01' }], constructor: [{ id: 'proto-2', value: 2, unit: 'u', at: '2026-12-01' }] } as never,
    'Patient/p1',
    '2026-12-01T00:00:00Z',
  )
  assert.equal(protoBundle.entry.filter((e) => e.resource.resourceType === 'Observation').length, 0)
  assert.equal(kodeUntuk('toString'), null)
  assert.equal(kodeUntuk('constructor'), null)
  console.log('labFhir: prototype-inherited keys rejected before FHIR export')
}
