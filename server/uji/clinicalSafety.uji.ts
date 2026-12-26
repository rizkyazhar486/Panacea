// Kejadian keselamatan, kewajiban terbuka, dan kunci penutupan kunjungan. Data sintetis; tanpa jaringan, jam atau acak nyata.
// Menguji alur kerja, BUKAN validasi klinis atas aturan disposisinya.
import assert from 'node:assert/strict'
import type { Actor } from '../src/modules/labResults/domain/lifecycle.js'
import { catatTindakanKritis, TENANT_PRAKTIK, buatRujukan, majukanHasil, majukanRujukan, tandaiKritis, terimaHasil } from '../src/modules/labResults/service/labResultsService.js'
import type { HasilLabRekam, Konteks, RujukanRekam } from '../src/modules/labResults/service/labResultsService.js'
import { DISPOSITION_POLICY_VERSION, DISPOSITION_QUESTIONS, evaluateDisposition } from '../src/modules/clinicalSafety/domain/disposition.js'
import type { DispositionInput, Tri } from '../src/modules/clinicalSafety/domain/disposition.js'
import type { SafetyEvent } from '../src/modules/clinicalSafety/domain/safetyEvent.js'
import * as s from '../src/modules/clinicalSafety/service/clinicalSafetyService.js'

let t = Date.parse('2026-12-23T08:00:00Z'), n = 0
const maju = (menit: number) => { t += menit * 60_000 }
const mem = <T extends { id: string }>() => { const m = new Map<string, T>(); return { get: (id: string) => m.get(id), put: (r: T) => { m.set(r.id, structuredClone(r)) }, all: () => [...m.values()].map((x) => structuredClone(x)) } }
const P = 'p-A', LAIN = 'p-B'
const now = () => new Date(t), newId = (p: string) => `${p}-${++n}`
function dunia() {
  const events = mem<SafetyEvent>(), referrals = mem<RujukanRekam>(), results = mem<HasilLabRekam>()
  const k: s.SafetyContext = { events, referrals, results, now, newId, careTeamClinicians: (p) => (p === P ? ['d1', 'd2'] : ['d9']) }
  const lab: Konteks = { hasil: results, rujukan: referrals, now, newId }
  return { k, lab }
}
const d1: Actor = { actorId: 'd1', role: 'clinician', tenantId: TENANT_PRAKTIK, authorizedClinician: true, patientIds: [P] }
const d2: Actor = { ...d1, actorId: 'd2' }
const d9: Actor = { ...d1, actorId: 'd9', patientIds: [LAIN] }
const perawat: Actor = { actorId: 'n1', role: 'nurse', tenantId: TENANT_PRAKTIK, patientIds: [P] }
const admin: Actor = { actorId: 'a1', role: 'admin', tenantId: TENANT_PRAKTIK }
const pasien: Actor = { actorId: 'u1', role: 'patient', tenantId: TENANT_PRAKTIK, patientIds: [P] }

type R<T> = { ok: true; value: T } | { ok: false; reason: string; missing?: string[]; detail?: string }
const ok = <T>(r: R<T>): T => { assert.ok(r.ok, `diharapkan ok, dapat ${JSON.stringify(r)}`); return r.value }
const tolak = (r: R<unknown>, reason: string, missing?: string[]) => { assert.equal(r.ok, false, `diharapkan ditolak ${reason}`); if (r.ok) return; assert.equal(r.reason, reason); if (missing) assert.deepEqual(r.missing, missing) }

const AMAN: DispositionInput = { emergency: 'no', referralIndicated: 'no', withinCompetency: 'yes', withinFacilityCapability: 'yes', dangerousUncertainty: 'no', monitoringAvailable: 'yes' }
const LAPOR = { patientId: P, findings: 'Synthetic finding', rationale: 'Synthetic rationale', requiredResponse: 'Synthetic response' }

// ── Kebijakan disposisi: seluruh 3^6 = 729 kombinasi dibandingkan dengan rumus direktif, ditulis terpisah ──
{
  const pilihan: Tri[] = ['yes', 'no', 'unknown']
  let kombinasi = 0
  for (let i = 0; i < 3 ** 6; i++) {
    const v = DISPOSITION_QUESTIONS.map((_, j) => pilihan[Math.floor(i / 3 ** j) % 3])
    const [E, Rr, C, F, U, M] = v
    const d = evaluateDisposition(Object.fromEntries(DISPOSITION_QUESTIONS.map((q, j) => [q, v[j]])))
    const wajib = E !== 'no' || Rr !== 'no' || C !== 'yes' || F !== 'yes' || U !== 'no' || M !== 'yes'
    assert.equal(d.escalationRequired, wajib, JSON.stringify(v))
    assert.equal(d.minimumLevel, E === 'yes' ? 4 : Rr === 'yes' || C === 'no' || F === 'no' ? 3 : wajib ? 2 : 0, JSON.stringify(v))
    if (v.includes('unknown')) assert.ok(d.minimumLevel >= 2, 'tidak tahu tidak pernah aman')
    assert.equal(d.reasons.length > 0, wajib)
    kombinasi++
  }
  assert.equal(kombinasi, 729)
  // Prioritas darurat di depan; deterministik dan berversi.
  const semua = evaluateDisposition({ ...AMAN, emergency: 'yes', monitoringAvailable: 'no', withinCompetency: 'no' })
  assert.deepEqual(semua.reasons, ['emergency-present', 'outside-competency', 'monitoring-unavailable'])
  assert.deepEqual(evaluateDisposition(structuredClone(semua.input)), semua, 'replay menghasilkan keputusan yang sama')
  assert.equal(semua.policyVersion, DISPOSITION_POLICY_VERSION)
  for (const buruk of [undefined, null, 'yes', [], {}, { emergency: false, monitoringAvailable: true }, { emergency: 'NO' }]) {
    const d = evaluateDisposition(buruk)
    assert.equal(d.minimumLevel, 2, `masukan rusak ${JSON.stringify(buruk)} harus dianggap tidak diketahui`)
    assert.equal(d.input.emergency, 'unknown')
  }
}

// ── Membuat kejadian ─────────────────────────────────────────────────────────
{
  const { k } = dunia()
  const e = ok(s.raiseEvent(k, d1, { ...LAPOR, disposition: { ...AMAN, referralIndicated: 'yes' } }))
  assert.equal(e.level, 3); assert.equal(e.owner?.id, 'd1'); assert.equal(e.due, null); assert.equal(e.protocol, null)
  assert.deepEqual(s.view(k, e).missing, ['due', 'patient-informed'], 'yang belum ada dilaporkan, tidak dikarang')
  // Perawat: pemilik kosong tidak menghalangi pelaporan, tetapi terlihat.
  const pn = ok(s.raiseEvent(k, perawat, { ...LAPOR }))
  assert.equal(pn.owner, null); assert.equal(pn.level, 2); assert.deepEqual(s.view(k, pn).missing, ['owner', 'due', 'patient-informed'])
  // Tingkat boleh dinaikkan, tidak diturunkan di bawah kebijakan (batas tepat 3).
  assert.equal(ok(s.raiseEvent(k, d1, { ...LAPOR, disposition: AMAN, level: 1 })).level, 1)
  assert.equal(ok(s.raiseEvent(k, d1, { ...LAPOR, disposition: { ...AMAN, withinCompetency: 'no' }, level: 3 })).level, 3)
  const sebelum = k.events.all().length
  tolak(s.raiseEvent(k, d1, { ...LAPOR, disposition: { ...AMAN, withinCompetency: 'no' }, level: 2 }), 'level-below-policy')
  tolak(s.raiseEvent(k, d1, { ...LAPOR, level: 5 }), 'invalid-input', ['level'])
  tolak(s.raiseEvent(k, d1, { patientId: P }), 'evidence-required', ['findings', 'rationale', 'requiredResponse'])
  tolak(s.raiseEvent(k, d1, { ...LAPOR, findings: 'x'.repeat(1001) }), 'evidence-required', ['findings'])
  tolak(s.raiseEvent(k, d9, LAPOR), 'forbidden')
  tolak(s.raiseEvent(k, admin, LAPOR), 'role-not-permitted'); tolak(s.raiseEvent(k, pasien, LAPOR), 'role-not-permitted')
  tolak(s.raiseEvent(k, { ...d1, tenantId: 'klinik-lain' }, LAPOR), 'tenant-mismatch')
  tolak(s.raiseEvent(k, d1, { ...LAPOR, ownerId: 'd9' }), 'owner-not-in-care-team'); tolak(s.raiseEvent(k, d1, { ...LAPOR, ownerId: 'n1' }), 'owner-not-in-care-team')
  tolak(s.raiseEvent(k, d1, { ...LAPOR, due: { at: '2026-12-23T09:00:00Z' } }), 'evidence-required', ['due.basis'])
  tolak(s.raiseEvent(k, d1, { ...LAPOR, due: { at: now().toISOString(), basis: 'x' } }), 'invalid-input', ['due.at'])
  tolak(s.raiseEvent(k, d1, { ...LAPOR, referralId: 'ref-tidak-ada' }), 'invalid-input', ['referralId'])
  assert.equal(k.events.all().length, sebelum, 'penolakan tidak menyimpan apa pun')
}

// ── Mengakui bukan menangani; penyelesaian butuh tindakan, kabar ke pasien dan hasil ──
{
  const { k } = dunia()
  const e = ok(s.raiseEvent(k, perawat, { ...LAPOR, disposition: { ...AMAN, emergency: 'yes' }, due: { at: '2026-12-23T08:30:00Z', basis: 'Set by the ward protocol named by the nurse' } }))
  const go = (a: Actor, to: string, x: Partial<s.AdvanceInput> = {}) => s.advanceEvent(k, a, e.id, { to, ...x })
  const HASIL = { resolution: { outcome: 'treated-here', note: 'Synthetic outcome' } }
  tolak(go(d1, 'resolved', HASIL), 'not-allowed-step')
  assert.equal(ok(go(d2, 'acknowledged')).owner?.id, 'd2', 'klinisi yang mengambil alih menjadi pemilik')
  tolak(go(perawat, 'acting'), 'role-not-permitted')
  assert.equal(s.patientObligations(k, P)[0].blocking, true, 'sudah diakui tetap menahan')
  // Terlambat: tepat pada batas belum, satu milidetik setelahnya ya.
  const batas = Date.parse('2026-12-23T08:30:00Z')
  t = batas; assert.equal(s.listEvents(k, d1)[0].overdue, false)
  t = batas + 1; assert.equal(s.listEvents(k, d1)[0].overdue, true); assert.equal(s.patientObligations(k, P)[0].overdue, true)
  ok(go(d2, 'acting'))
  tolak(go(d2, 'resolved'), 'evidence-required', ['resolution.outcome', 'resolution.note', 'action', 'patient-informed'])
  tolak(s.addEntry(k, perawat, e.id, { kind: 'action', text: 'x' }), 'role-not-permitted')
  tolak(s.addEntry(k, d2, e.id, { kind: 'action', text: ' ' }), 'evidence-required', ['text'])
  tolak(s.addEntry(k, d2, e.id, { kind: 'ai-decision', text: 'x' }), 'invalid-input', ['kind'])
  ok(s.addEntry(k, d2, e.id, { kind: 'action', text: 'Synthetic treatment given' }))
  tolak(go(d2, 'resolved', HASIL), 'evidence-required', ['patient-informed'])
  ok(s.addEntry(k, perawat, e.id, { kind: 'patient-informed', text: 'Told in person' }))
  tolak(go(d2, 'resolved', { ...HASIL, expectedStatus: 'open' }), 'stale-status')
  // Mengaku sudah dirujuk tanpa serah terima yang tercatat ditolak.
  tolak(go(d2, 'resolved', { resolution: { outcome: 'referred-and-handed-over', note: 'x' } }), 'evidence-required', ['referral.handover'])
  tolak(go(d2, 'resolved', { resolution: { outcome: 'transferred-emergency', note: 'x' } }), 'evidence-required', ['referral.handover'])
  tolak(go(d2, 'resolved', { resolution: { outcome: 'patient-refused-with-plan', note: 'x' } }), 'evidence-required', ['referral.refusal'])
  assert.equal(ok(go(d2, 'resolved', HASIL)).resolution?.by, 'd2')
  assert.deepEqual(s.patientObligations(k, P), []); assert.equal(s.listEvents(k, d1)[0].overdue, false, 'yang selesai tidak terlambat')
  tolak(s.addEntry(k, d2, e.id, { kind: 'action', text: 'late' }), 'not-allowed-step')
  // Dibuka lagi: tindakan lama tidak dipakai ulang sebagai bukti baru.
  maju(1); tolak(go(d1, 'open'), 'evidence-required', ['reason']); ok(go(d1, 'open', { reason: 'Symptoms came back' }))
  maju(1); ok(go(d1, 'acknowledged')); ok(go(d1, 'acting')); tolak(go(d1, 'resolved', HASIL), 'evidence-required', ['action', 'patient-informed'])
  // Jejak rusak: berhenti, bukan menebak.
  k.events.put({ ...k.events.get(e.id)!, status: 'resolved' })
  tolak(go(d1, 'open', { reason: 'x' }), 'trail-corrupt'); assert.equal(s.patientObligations(k, P)[0].reason, 'record-integrity')
}

// ── Akses, penugasan, dan peninjauan kedua ───────────────────────────────────
{
  const { k } = dunia()
  const e = ok(s.raiseEvent(k, d1, { ...LAPOR, level: 3 }))
  tolak(s.readEvent(k, d9, e.id), 'not-found'); tolak(s.readEvent(k, pasien, e.id), 'not-found'); assert.ok(s.readEvent(k, admin, e.id).ok)
  tolak(s.advanceEvent(k, d9, e.id, { to: 'acknowledged' }), 'not-found'); tolak(s.advanceEvent(k, admin, e.id, { to: 'acknowledged' }), 'role-not-permitted')
  assert.equal(s.listEvents(k, d9).length, 0); assert.equal(s.listEvents(k, d1, { openOnly: true }).length, 1)
  tolak(s.listObligations(k, d9, P), 'forbidden'); tolak(s.listObligations(k, pasien, P), 'forbidden')
  tolak(s.assignEvent(k, d1, e.id, { ownerId: 'd2' }), 'evidence-required', ['reason']); tolak(s.assignEvent(k, d1, e.id, { ownerId: 'd9', reason: 'x' }), 'owner-not-in-care-team')
  tolak(s.assignEvent(k, perawat, e.id, { ownerId: 'd2', reason: 'x' }), 'role-not-permitted')
  tolak(s.assignEvent(k, admin, e.id, { due: { at: '2027-01-01T00:00:00Z', basis: 'x' }, reason: 'x' }), 'role-not-permitted')
  const pindah = ok(s.assignEvent(k, admin, e.id, { ownerId: 'd2', reason: 'd1 is off shift' }))
  assert.equal(pindah.owner?.id, 'd2'); assert.match(pindah.entries[0].text, /^d1 -> d2;.*d1 is off shift$/, 'riwayat pergantian tersimpan')
  // Scenario I: peringatan tidak tepat dikesampingkan dengan alasan; tingkat tinggi menunggu klinisi lain.
  tolak(s.advanceEvent(k, d1, e.id, { to: 'dismissed', dismissal: { rationale: 'Wrong patient device' } }), 'evidence-required', ['dismissal.evidence', 'dismissal.alternativePlan'])
  ok(s.advanceEvent(k, d1, e.id, { to: 'dismissed', dismissal: { rationale: 'Wrong patient device', evidence: 'Device id checked', alternativePlan: 'Routine review' } }))
  const o = s.patientObligations(k, P); assert.equal(o[0].reason, 'dismissal-needs-second-clinician'); assert.equal(o[0].blocking, false)
  tolak(s.advanceEvent(k, d1, e.id, { to: 'dismissal_confirmed' }), 'second-clinician-required')
  ok(s.advanceEvent(k, d2, e.id, { to: 'dismissal_confirmed' })); assert.deepEqual(s.patientObligations(k, P), [])
}

// ── Kunci penutupan kunjungan ────────────────────────────────────────────────
{
  const { k, lab } = dunia()
  assert.deepEqual(s.decideEncounterClose(k, P, 'd1', {}), { ok: true, record: null, overridden: [] }, 'tanpa kewajiban: tidak ada isian tambahan')
  const rutin = ok(buatRujukan(lab, d1, { patientId: P, kind: 'specialist', reason: 'Routine consult', toFacility: 'Clinic Y' }))
  const milikLain = ok(buatRujukan(lab, d9, { patientId: LAIN, kind: 'specialist', reason: 'x', toFacility: 'y', urgency: 'emergency' }))
  assert.ok(!s.patientObligations(k, P).some((x) => x.id === milikLain.id), 'pasien lain tidak ikut')
  const kurang = s.decideEncounterClose(k, P, 'd1', {}); assert.ok(!kurang.ok && kurang.error === 'carry_forward_required')
  assert.deepEqual(!kurang.ok && kurang.missing, [`carryForward.ids:${rutin.id}`, 'carryForward.followUp', 'carryForward.responsibleId'])
  const bawa = { ids: [rutin.id], followUp: 'Clinic visit next week', responsibleId: 'd2' }
  const asing = s.decideEncounterClose(k, P, 'd1', { carryForward: { ...bawa, responsibleId: 'd9' } }); assert.ok(!asing.ok); assert.deepEqual(!asing.ok && asing.missing, ['carryForward.responsibleId'])
  const boleh = s.decideEncounterClose(k, P, 'd1', { carryForward: bawa }); assert.ok(boleh.ok); assert.deepEqual(boleh.ok && boleh.record?.carriedForward, bawa)

  const e = ok(s.raiseEvent(k, d1, { ...LAPOR, level: 3 }))
  const tahan = s.decideEncounterClose(k, P, 'd1', { carryForward: { ...bawa, ids: [rutin.id, e.id] } })
  assert.ok(!tahan.ok && tahan.error === 'unresolved_safety_obligations', 'yang menahan tidak bisa sekadar dibawa')
  const penuh = { ids: [e.id], rationale: 'Transferring care now', evidence: 'Spoke to the ward', alternativePlan: 'Ward team reviews tonight' }
  for (const [ganti, missing] of [[{ ids: [] }, [`override.ids:${e.id}`]], [{ rationale: ' ' }, ['override.rationale']], [{ evidence: undefined }, ['override.evidence']], [{ alternativePlan: 1 }, ['override.alternativePlan']]] as const) {
    const r = s.decideEncounterClose(k, P, 'd1', { carryForward: bawa, override: { ...penuh, ...ganti } }); assert.ok(!r.ok); assert.deepEqual(!r.ok && r.missing, missing)
  }
  const lewat = s.decideEncounterClose(k, P, 'd1', { carryForward: bawa, override: penuh }); assert.ok(lewat.ok)
  const jejak = lewat.ok ? s.recordCloseOverride(k, d1, P, lewat) : null
  assert.ok(jejak?.ok); if (!jejak?.ok) throw new Error('unreachable')
  assert.equal(jejak.value.source, 'close-override'); assert.ok(Object.values(jejak.value.disposition.input).every((v) => v === 'unknown'), 'tidak ada jawaban disposisi yang dikarang')
  assert.ok(s.patientObligations(k, P).some((x) => x.id === e.id && x.blocking), 'pengesampingan tidak menghapus kewajibannya')
  // Pembuat pengesampingan tidak bisa menutup peninjauannya sendiri.
  const go = (a: Actor, to: string, x: Partial<s.AdvanceInput> = {}) => s.advanceEvent(k, a, jejak.value.id, { to, ...x })
  tolak(go(d1, 'dismissed', { dismissal: { rationale: 'a', evidence: 'b', alternativePlan: 'c' } }), 'second-clinician-required')
  ok(go(d1, 'acknowledged')); ok(go(d1, 'acting')); ok(s.addEntry(k, d1, jejak.value.id, { kind: 'action', text: 'x' })); ok(s.addEntry(k, d1, jejak.value.id, { kind: 'patient-informed', text: 'x' }))
  tolak(go(d1, 'resolved', { resolution: { outcome: 'treated-here', note: 'x' } }), 'second-clinician-required')
  ok(go(d2, 'resolved', { resolution: { outcome: 'treated-here', note: 'Reviewed' } }))
}

// ── Hasil lab kritis: dinyatakan orang, menahan sampai ada tindakan ──────────
{
  const { k, lab } = dunia()
  const item = { name: 'Potassium', value: 6.9, unit: 'mmol/L', referenceRange: '3.5-5.1', collectedAt: '2026-12-22' }
  const h = ok(terimaHasil(lab, d1, { patientId: P, item, source: 'lab-intake' }))
  assert.equal(h.critical, undefined, 'server tidak menyimpulkan kritis dari angka'); assert.equal(s.patientObligations(k, P)[0].blocking, false)
  tolak(terimaHasil(lab, d1, { patientId: P, item, source: 'lab-intake', critical: true }), 'evidence-required')
  tolak(tandaiKritis(lab, perawat, h.id, {}), 'evidence-required'); tolak(tandaiKritis(lab, admin, h.id, { basis: 'x' }), 'role-not-permitted'); tolak(tandaiKritis(lab, d9, h.id, { basis: 'x' }), 'not-found')
  ok(tandaiKritis(lab, perawat, h.id, { basis: 'Phoned by the laboratory as a critical value' })); tolak(tandaiKritis(lab, perawat, h.id, { basis: 'again' }), 'not-allowed-step')
  const go = (a: Actor, to: string, x = {}) => majukanHasil(lab, a, h.id, { to, ...x })
  ok(go(perawat, 'pending_review')); ok(go(d1, 'reviewed')); ok(go(perawat, 'communicated', { communication: { channel: 'phone', note: 'told' } }))
  const o = s.patientObligations(k, P)[0]; assert.equal(o.reason, 'critical-result-not-acted-on'); assert.equal(o.blocking, true, 'sudah ditinjau dan diberitahukan tetap belum ditangani')
  tolak(go(perawat, 'closed', { criticalAction: 'x' }), 'role-not-permitted'); tolak(go(d1, 'closed'), 'evidence-required')
  assert.equal(ok(go(d1, 'closed', { criticalAction: 'Synthetic: treated and repeat sample ordered' })).criticalAction?.by, 'd1'); assert.deepEqual(s.patientObligations(k, P), [])

  // Tindakan dicatat saat dilakukan, sebelum hasil ditinjau atau diberitahukan; hasilnya tetap terbuka.
  const biasa = ok(terimaHasil(lab, d1, { patientId: P, item, source: 'lab-intake' }))
  const act = (a: Actor, note: unknown, id = biasa.id) => catatTindakanKritis(lab, a, id, { note })
  tolak(act(d1, 'x'), 'not-allowed-step') // tidak ditandai kritis: tidak ada yang ditindak
  ok(tandaiKritis(lab, perawat, biasa.id, { basis: 'Phoned by the laboratory' })); const sebelum = structuredClone(lab.hasil.get(biasa.id))
  tolak(act(perawat, 'x'), 'role-not-permitted'); tolak(act({ ...d1, authorizedClinician: false }, 'x'), 'clinician-not-authorized'); tolak(act(d9, 'x'), 'not-found')
  for (const kosong of [undefined, '', '   ', 5, {}, 'x'.repeat(501)]) tolak(act(d1, kosong), 'evidence-required')
  assert.deepEqual(lab.hasil.get(biasa.id), sebelum, 'penolakan tidak mengubah rekaman'); assert.equal(s.patientObligations(k, P)[0].blocking, true)
  const ditindak = ok(act(d1, ' Synthetic: calcium given ')); assert.equal(ditindak.status, 'received'); assert.equal(ditindak.criticalAction?.note, 'Synthetic: calcium given'); assert.equal(ditindak.criticalAction?.by, 'd1')
  const sisa = s.patientObligations(k, P); assert.equal(sisa.length, 1, 'ditindak belum selesai'); assert.equal(sisa[0].reason, 'result-not-reviewed'); assert.equal(sisa[0].blocking, false)
  tolak(act(d1, 'second'), 'not-allowed-step'); assert.deepEqual(lab.hasil.get(biasa.id)?.criticalAction, ditindak.criticalAction, 'tindakan pertama tidak ditimpa')
  const maju = (a: Actor, to: string, x = {}) => majukanHasil(lab, a, biasa.id, { to, ...x })
  ok(maju(perawat, 'pending_review')); ok(maju(d1, 'reviewed')); assert.equal(s.patientObligations(k, P)[0].reason, 'result-not-closed')
  ok(maju(perawat, 'communicated', { communication: { channel: 'phone', note: 'told' } }))
  tolak(maju(perawat, 'closed'), 'role-not-permitted'); tolak(maju(d1, 'closed', { criticalAction: 'rewrite' }), 'not-allowed-step')
  assert.deepEqual(ok(maju(d1, 'closed')).criticalAction, ditindak.criticalAction, 'waktu dan pelaku tindakan tetap yang asli'); assert.deepEqual(s.patientObligations(k, P), [])
  tolak(act(d1, 'x'), 'not-allowed-step')
  const rusak = ok(terimaHasil(lab, d1, { patientId: P, item, source: 'lab-intake', critical: { basis: 'Phoned' } })); lab.hasil.put({ ...rusak, status: 'reviewed' })
  tolak(act(d1, 'x', rusak.id), 'trail-corrupt')
}

// ── Rujukan berisiko: penerimaan bernama, persetujuan, serah terima ──────────
{
  const { k, lab } = dunia()
  tolak(buatRujukan(lab, d1, { patientId: P, kind: 'specialist', reason: 'x', toFacility: 'y', urgency: 'soon' }), 'invalid-input')
  tolak(buatRujukan(lab, d1, { patientId: P, kind: 'specialist', reason: 'x', toFacility: 'y', transfer: 'yes' }), 'invalid-input')
  const r = ok(buatRujukan(lab, d1, { patientId: P, kind: 'specialist', reason: 'Synthetic', toFacility: 'Hospital A', urgency: 'urgent', transfer: true, consent: { status: 'pending', note: 'Family is on the way' } }))
  const go = (a: Actor, to: string, x = {}) => majukanRujukan(lab, a, r.id, { to, ...x })
  const status = () => k.referrals.get(r.id)!.status
  tolak(go(d1, 'accepted'), 'evidence-required'); assert.equal(status(), 'requested', 'tidak ada penerimaan tanpa nama penerima')
  ok(go(d1, 'accepted', { acceptance: { acceptedBy: 'dr. Synthetic, ED', channel: 'phone' } })); ok(go(perawat, 'scheduled'))
  const SBAR = { situation: 's', background: 'b', assessment: 'a', recommendation: 'r', receivedBy: 'Nurse Synthetic' }
  tolak(go(d1, 'completed', { handover: SBAR }), 'evidence-required') // persetujuan masih pending
  tolak(go(d1, 'completed', { consent: { status: 'consented', note: 'Signed form' }, handover: { ...SBAR, receivedBy: '' } }), 'evidence-required')
  assert.equal(s.patientObligations(k, P)[0].blocking, true)
  ok(go(d1, 'completed', { consent: { status: 'consented', note: 'Signed form' }, handover: SBAR }))
  assert.deepEqual(s.patientObligations(k, P).map((x) => [x.reason, x.blocking]), [['awaiting-specialist-answer', false]])
}
console.log('clinicalSafety.uji: ok')
