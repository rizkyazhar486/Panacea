// Project Nusantara — uji unit klien offline: kontrak dengan server, antrean, validasi, pemetaan EMR, batas tanpa AI.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { canonicalJson, webCryptoSha256 } from '../../src/domains/offline-care/engine/canonical.ts'
import { jsonKanonik, sha256Hex, dasarSinkronDari, putuskanUpsert, validasiOperasi } from '../../server/src/modules/offlineSync/domain/sinkronOffline.ts'
import { applyResults, backoffMs, emptyQueue, enqueue, failBatch, opIdFor, recoverExpiredLeases, releaseBackoff, takeBatch, summarize, MIN_BATCH } from '../../src/domains/offline-care/engine/outbox.ts'
import { encounterToRecord, formatVitals, recordToDraft, SOAP_FIELDS } from '../../src/domains/offline-care/engine/soapToRecord.ts'
import { emptySoapDraft, parseVitalInput, validateSoapDraft, validateVitals } from '../../src/domains/offline-care/model/validation.ts'
import { SESSION_TOKEN_KEY } from '../../src/domains/offline-care/adapters/httpTransport.ts'
import { BIDANG_SOAP } from '../../server/src/modules/offlineSync/domain/sinkronOffline.ts'
import { pinIsAcceptable } from '../../src/domains/offline-care/adapters/encryptedVault.ts'

const T0 = '2026-12-14T00:00:00.000Z'

// --- kontrak klien == server ---
for (const v of [null, 1, 'é "q"', [3, { b: 1, a: undefined }], { z: { y: [1, null] }, a: '' }, { 'kunci-ü': true }]) {
  assert.equal(canonicalJson(v), jsonKanonik(v), `JSON kanonik identik untuk ${JSON.stringify(v)}`)
  assert.equal(await webCryptoSha256(canonicalJson(v)), sha256Hex(jsonKanonik(v)), 'SHA-256 klien == server')
}
assert.deepEqual([...SOAP_FIELDS], [...BIDANG_SOAP], 'daftar kolom SOAP klien == server')
const apiSrc = readFileSync(new URL('../../src/lib/api.ts', import.meta.url), 'utf8')
assert.match(apiSrc, new RegExp(`const TOKEN_KEY = '${SESSION_TOKEN_KEY}'`), 'kunci token sesi sama dengan src/lib/api.ts')

// --- pemetaan EMR: rekam yang dibuka lalu disimpan tanpa sunting = tidak berubah di server ---
{
  const server = {
    id: 'emr-server-00000001', patientId: 'pasien-sintetis-001', createdAt: T0, updatedAt: T0,
    anamnesis: { keluhanUtama: '  Sesak (sintetis) ', rps: 'x', rpd: '', riwayatPengobatan: '', riwayatAlergi: '', rpk: 'tidak dikirim' },
    physicalExam: { general: 'g', vitalsNote: 'TD 130/80', perSystem: '', doctorVerified: true, verifiedById: 'u-d' },
    problems: [{ id: 'pr1', title: 'Asma (sintetis)', basis: 'b', assessment: 'Dipikirkan… (sintetis)', source: 'Dokter', probability: 70 }],
    plan: [{ id: 'pl1', category: 'Edukasi', text: 'Inhaler (sintetis)', source: 'Dokter', status: 'diverifikasi', verifiedById: 'u-d', verifiedAt: T0 }],
    references: ['r'], signedAt: T0, signedById: 'u-d',
  }
  const base = dasarSinkronDari(server)
  const enc = { id: server.id, patientId: server.patientId, createdAt: T0, updatedAt: T0, draft: recordToDraft(server), syncBase: base as any }
  const rec = encounterToRecord(enc)
  const op = { opId: 'dev-1:enc:emr-server-00000001:1', kind: 'encounter.upsert', patientId: server.patientId, record: rec, recordDigest: sha256Hex(jsonKanonik(rec)), base: { hash: base.hash, fields: base.fields } }
  const v = validasiOperasi(op)
  assert.equal(v.ok, true, 'gema rencana terverifikasi tidak dianggap klaim tanda tangan')
  const unsigned = { ...server, signedAt: undefined, signedById: undefined }
  assert.equal(putuskanUpsert((v as any).op, unsigned).aksi, 'tanpa-perubahan', 'buka-simpan tanpa sunting tidak mengubah apa pun')
  // Sunting satu butir rencana -> kembali usulan, tanpa cap lama; butir lain utuh.
  enc.draft.plan.items[0]!.text = 'Inhaler + spacer (sintetis)'
  const rec2 = encounterToRecord(enc) as any
  assert.deepEqual(rec2.plan[0], { id: 'pl1', category: 'Edukasi', text: 'Inhaler + spacer (sintetis)', source: 'Dokter', status: 'usulan' })
  assert.equal(rec2.problems[0].probability, 70, 'masalah yang tidak disunting membawa provenance aslinya')
  assert.equal(rec2.physicalExam.doctorVerified, false, 'perangkat offline tidak pernah mengklaim verifikasi')
}
assert.equal(formatVitals({}), '', 'tanpa vital = string kosong, bukan nol')
assert.equal(formatVitals({ systolicMmHg: 120, diastolicMmHg: 80, spo2Percent: 97 }), 'BP 120/80 mmHg, SpO2 97 %')
assert.equal(formatVitals({ systolicMmHg: 90 }), 'SBP 90 mmHg')

// --- validasi: batas kemungkinan fisik, bukan rentang normal ---
assert.deepEqual(validateVitals({ temperatureC: 46 }), [], 'batas atas suhu diterima')
assert.deepEqual(validateVitals({ temperatureC: 46.1 }), [{ field: 'vitals.temperatureC', code: 'impossible_value' }])
assert.deepEqual(validateVitals({ spo2Percent: 100 }), [])
assert.deepEqual(validateVitals({ spo2Percent: 101 }), [{ field: 'vitals.spo2Percent', code: 'impossible_value' }])
assert.deepEqual(validateVitals({ heartRateBpm: 0 }), [], 'henti jantung (0) dapat dicatat')
assert.deepEqual(validateVitals({ heartRateBpm: Number.NaN }), [{ field: 'vitals.heartRateBpm', code: 'not_a_number' }])
assert.deepEqual(validateVitals({ systolicMmHg: 80, diastolicMmHg: 80 }), [{ field: 'vitals.diastolicMmHg', code: 'diastolic_not_below_systolic' }])
assert.deepEqual(validateVitals({ systolicMmHg: 81, diastolicMmHg: 80 }), [])
assert.equal(parseVitalInput(''), undefined)
assert.equal(parseVitalInput('37,5'), 37.5, 'koma desimal diterima')
assert.equal(parseVitalInput('37.5C'), 'invalid')
const d = emptySoapDraft()
assert.deepEqual(validateSoapDraft(d), [{ field: 'subjective.chiefComplaint', code: 'required' }])
d.subjective.chiefComplaint = 'x'.repeat(501)
assert.deepEqual(validateSoapDraft(d), [{ field: 'subjective.chiefComplaint', code: 'too_long' }])
d.subjective.chiefComplaint = 'x'.repeat(500)
assert.deepEqual(validateSoapDraft(d), [])
assert.equal(pinIsAcceptable('482915'), true)
for (const weak of ['12345', '000000', '123456', '987654', '']) assert.equal(pinIsAcceptable(weak), false, `PIN lemah ditolak: ${weak}`)

// --- jeda mundur dilepas hanya untuk entri yang menunggu ---
{
  const entri = (opId: string, state: 'pending' | 'inflight', nextAttemptAt: string) => ({ opId, kind: 'encounter.upsert' as const, entityId: opId, revision: 1, state, attempts: 3, nextAttemptAt })
  const nanti = '2026-12-14T00:30:00.000Z'
  const lepas = releaseBackoff({ batchSize: 10, entries: [entri('a', 'pending', nanti), entri('b', 'pending', T0), entri('c', 'inflight', nanti)] }, T0)
  assert.deepEqual(lepas.entries.map((e) => [e.nextAttemptAt, e.attempts]), [[T0, 3], [T0, 3], [nanti, 3]], 'hanya entri menunggu yang dimajukan; hitungan percobaan tetap')
}

// --- antrean ---
{
  let q = emptyQueue()
  q = enqueue(q, { opId: opIdFor('dev', 'encounter.upsert', 'e1', 1), kind: 'encounter.upsert', entityId: 'e1', revision: 1 }, T0)
  q = enqueue(q, { opId: opIdFor('dev', 'encounter.upsert', 'e1', 2), kind: 'encounter.upsert', entityId: 'e1', revision: 2 }, T0)
  assert.deepEqual(q.entries.map((e) => e.revision), [2], 'revisi yang belum dikirim digabung')
  const t = takeBatch(q, T0, (e) => ({ opId: e.opId }))
  assert.equal(t.batch.length, 1)
  // Revisi 3 saat revisi 2 di jalan: tidak dikirim bersamaan (dasar sinkron harus urut).
  let q2 = enqueue(t.queue, { opId: opIdFor('dev', 'encounter.upsert', 'e1', 3), kind: 'encounter.upsert', entityId: 'e1', revision: 3 }, T0)
  assert.equal(takeBatch(q2, T0, (e) => ({ opId: e.opId })).batch.length, 0, 'satu operasi di jalan per entitas')
  assert.equal(q2.entries.length, 2, 'entri inflight tidak dibuang oleh revisi baru')
  // Lease habis -> kembali pending dengan isi beku.
  q2 = recoverExpiredLeases(q2, '2026-12-14T00:03:00.000Z')
  const kembali = q2.entries.find((e) => e.revision === 2)!
  assert.deepEqual([kembali.state, kembali.payload], ['pending', { opId: kembali.opId }])
  assert.deepEqual(recoverExpiredLeases(t.queue, '2026-12-14T00:01:59.000Z'), t.queue, 'lease belum habis tidak diganggu')
  // Kegagalan: mundur bertahap deterministik dan batch mengecil.
  const gagal = failBatch(t.queue, [t.batch[0]!.opId], T0, 'timeout')
  assert.equal(gagal.batchSize, 5)
  assert.equal(backoffMs(1, 'a'), backoffMs(1, 'a'), 'jeda deterministik')
  assert.ok(backoffMs(3, 'a') > backoffMs(1, 'a'))
  assert.ok(backoffMs(40, 'a') <= 30 * 60_000 * 1.2, 'jeda dibatasi')
  let kecil = { ...t.queue, batchSize: 1 }
  kecil = failBatch(kecil, [], T0, 'timeout')
  assert.equal(kecil.batchSize, MIN_BATCH, 'batch tidak pernah 0')
  // Hasil hilang di jawaban server -> dianggap gagal sementara, bukan selesai.
  const hilang = applyResults(t.queue, [t.batch[0]!.opId], [], T0)
  assert.equal(summarize(hilang).pending, 1)
  const ok = applyResults(t.queue, [t.batch[0]!.opId], [{ opId: t.batch[0]!.opId, status: 'applied' }], T0)
  assert.equal(summarize(ok).done, 1)
  // Kunjungan pasien yang belum terdaftar tidak dikirim lebih dulu dari registrasinya.
  let q3 = emptyQueue()
  q3 = enqueue(q3, { opId: 'dev:enc:e9:1', kind: 'encounter.upsert', entityId: 'e9', revision: 1 }, T0)
  q3 = enqueue(q3, { opId: 'dev:pt:p9:1', kind: 'patient.register', entityId: 'p9', revision: 1 }, T0)
  const b3 = takeBatch(q3, T0, (e) => (e.kind === 'encounter.upsert' ? { patientId: 'p9' } : { id: 'p9' }))
  assert.deepEqual(b3.batch.map((e) => e.kind), ['patient.register', 'encounter.upsert'], 'registrasi dikirim sebelum kunjungannya')
  const tanpaReg = takeBatch({ ...q3, batchSize: 1 }, T0, (e) => (e.kind === 'encounter.upsert' ? { patientId: 'p9' } : { id: 'p9' }))
  assert.deepEqual(tanpaReg.batch.map((e) => e.kind), ['patient.register'])
}

// --- batas tanpa AI: domain offline-care tidak memanggil layanan AI dan hanya satu berkas boleh fetch ---
{
  const akar = new URL('../../src/domains/offline-care/', import.meta.url)
  const berkas: string[] = []
  const jalan = (dir: URL, rel = '') => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) jalan(new URL(`${e.name}/`, dir), `${rel}${e.name}/`)
      else if (/\.(ts|tsx)$/.test(e.name)) berkas.push(`${rel}${e.name}`)
    }
  }
  jalan(akar)
  assert.ok(berkas.length >= 10)
  for (const f of berkas) {
    const src = readFileSync(new URL(f, akar), 'utf8')
    assert.doesNotMatch(src, /\/api\/(ai|chat|consult|anthropic|openrouter)|anthropic|openrouter|openai/i, `${f} tidak menyentuh layanan AI`)
    assert.doesNotMatch(src, /from ['"][^'"]*lib\/ai/, `${f} tidak mengimpor klien AI`)
    if (f !== 'adapters/httpTransport.ts') assert.doesNotMatch(src, /\bfetch\(/, `${f} tidak melakukan I/O jaringan sendiri`)
    if (f.startsWith('model/') || f.startsWith('engine/')) {
      assert.doesNotMatch(src, /Date\.now\(|Math\.random\(|document\.|window\.|localStorage/, `${f} murni (aturan §2.2)`)
    }
  }
}

console.log('offline-care-protocol: kontrak klien==server, pemetaan EMR, validasi, antrean, batas tanpa AI: lulus')
