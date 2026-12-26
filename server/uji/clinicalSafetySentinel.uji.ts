// Skenario penjaga PERMANEN (direktif Aegis 2026-12-23). Semua pasien, nilai dan fasilitas sintetis.
// Yang dibuktikan: kewajiban tidak hilang diam-diam. Yang TIDAK dibuktikan: bahwa sistem mendeteksi perburukan sendiri.
// Jangan dilonggarkan atau dihapus tanpa tinjauan klinisi independen.
import assert from 'node:assert/strict'
import type { Actor } from '../src/modules/labResults/domain/lifecycle.js'
import { catatTindakanKritis, TENANT_PRAKTIK, buatRujukan, majukanHasil, majukanRujukan, terimaHasil } from '../src/modules/labResults/service/labResultsService.js'
import type { HasilLabRekam, Konteks, RujukanRekam } from '../src/modules/labResults/service/labResultsService.js'
import type { SafetyEvent } from '../src/modules/clinicalSafety/domain/safetyEvent.js'
import * as s from '../src/modules/clinicalSafety/service/clinicalSafetyService.js'

let t = Date.parse('2026-12-23T08:00:00Z'), n = 0
const mem = <T extends { id: string }>() => { const m = new Map<string, T>(); return { get: (id: string) => m.get(id), put: (r: T) => { m.set(r.id, structuredClone(r)) }, all: () => [...m.values()].map((x) => structuredClone(x)) } }
const P = 'sentinel-patient'
function dunia() {
  const events = mem<SafetyEvent>(), referrals = mem<RujukanRekam>(), results = mem<HasilLabRekam>()
  const now = () => new Date(t), newId = (p: string) => `${p}-${++n}`
  const k: s.SafetyContext = { events, referrals, results, now, newId, careTeamClinicians: () => ['surgeon', 'gp'] }
  return { k, lab: { hasil: results, rujukan: referrals, now, newId } satisfies Konteks }
}
const bedah: Actor = { actorId: 'surgeon', role: 'clinician', tenantId: TENANT_PRAKTIK, authorizedClinician: true, patientIds: [P] }
const umum: Actor = { ...bedah, actorId: 'gp' }
const perawat: Actor = { actorId: 'home-nurse', role: 'nurse', tenantId: TENANT_PRAKTIK, patientIds: [P] }
const ok = <T>(r: { ok: true; value: T } | { ok: false; reason: string }): T => { assert.ok(r.ok, JSON.stringify(r)); return r.value }
const alasan = (r: { ok: boolean; reason?: string }) => (r.ok ? 'ok' : r.reason)
const tertahan = (k: s.SafetyContext) => { const d = s.decideEncounterClose(k, P, 'surgeon', {}); return !d.ok && d.error === 'unresolved_safety_obligations' }
const TOLAK_LENGKAP = {
  declinedItem: 'Transfer to hospital', informationGiven: 'Risks explained in plain words', patientReasons: 'Wants to stay at home', questionsAsked: 'Asked about cost',
  comprehensionEvidence: 'Repeated the risks in own words', alternativesOffered: 'Day unit, home visit', recommendation: 'Transfer today', safetyNet: 'Call if short of breath', followUp: 'Visit tomorrow 09:00',
  capacity: { abilities: { understands: true, appreciates: true, reasons: true, communicates: true }, basis: 'Assessed at the bedside by the surgeon' },
}

// A. Perawatan pascaoperasi di rumah yang memburuk, tanpa pemantauan dan tanpa penanggung jawab yang jelas.
{
  const { k } = dunia()
  const e = ok(s.raiseEvent(k, perawat, {
    patientId: P, findings: 'Synthetic: new swelling, breathlessness at rest, heart rate not recorded since last night', rationale: 'Worse than yesterday after surgery',
    requiredResponse: 'Clinician assesses today and decides on hospital transfer',
    disposition: { emergency: 'unknown', referralIndicated: 'yes', withinCompetency: 'unknown', withinFacilityCapability: 'no', dangerousUncertainty: 'yes', monitoringAvailable: 'no' },
    due: { at: '2026-12-23T10:00:00Z', basis: 'Home-care agreement named by the nurse' },
  }))
  assert.equal(e.level, 3)
  assert.deepEqual(e.disposition.reasons, ['emergency-unknown', 'referral-indicated', 'withinCompetency-unknown', 'outside-facility-capability', 'dangerous-uncertainty', 'monitoring-unavailable'])
  assert.ok(s.needsTeamAlert(e)); assert.equal(e.owner, null); assert.ok(s.view(k, e).missing.includes('owner'), 'tidak adanya penanggung jawab terlihat')
  assert.ok(tertahan(k), 'episode tidak bisa ditutup seolah aman')
  t = Date.parse('2026-12-23T10:00:01Z'); assert.equal(s.listEvents(k, umum)[0].overdue, true, 'diamnya tim terlihat sebagai keterlambatan')
  ok(s.advanceEvent(k, umum, e.id, { to: 'acknowledged' })); assert.ok(tertahan(k), 'sekadar mengakui tidak cukup')
  assert.equal(alasan(s.advanceEvent(k, perawat, e.id, { to: 'dismissed', dismissal: { rationale: 'a', evidence: 'b', alternativePlan: 'c' } })), 'role-not-permitted')
  assert.equal(alasan(s.advanceEvent(k, umum, e.id, { to: 'resolved', resolution: { outcome: 'treated-here', note: 'fine' } })), 'not-allowed-step')
}

// B. Pasien menolak rujukan yang diperlukan. Penolakan didokumentasikan, dan kewajiban merawat tetap ada.
{
  const { k, lab } = dunia()
  const r = ok(buatRujukan(lab, bedah, { patientId: P, kind: 'specialist', reason: 'Synthetic indication', toFacility: 'Hospital A', urgency: 'urgent', transfer: true }))
  const go = (to: string, x = {}) => majukanRujukan(lab, bedah, r.id, { to, ...x })
  // Kesepuluh isian wajib dikosongkan satu per satu; galatnya harus menyebut isian itu, bukan sebab lain.
  const WAJIB = ['declinedItem', 'informationGiven', 'patientReasons', 'questionsAsked', 'comprehensionEvidence', 'alternativesOffered', 'recommendation', 'safetyNet', 'followUp', 'capacity'] as const
  assert.deepEqual([...WAJIB].sort(), Object.keys(TOLAK_LENGKAP).sort(), 'tidak ada isian wajib yang luput diuji')
  for (const bidang of WAJIB) {
    const g = go('patient_refused', { refusal: { ...TOLAK_LENGKAP, [bidang]: undefined } })
    assert.equal(alasan(g), 'evidence-required', bidang); assert.ok(!g.ok && g.detail?.split(',')[0].startsWith(bidang), `${bidang}: ${JSON.stringify(g)}`)
  }
  assert.equal(k.referrals.get(r.id)!.status, 'requested')
  const tolak = ok(go('patient_refused', { refusal: TOLAK_LENGKAP })); assert.equal(tolak.refusals?.[0].witness, null, 'saksi yang tidak ada dicatat tidak ada')
  assert.ok(tertahan(k), 'penolakan tidak mengakhiri tanggung jawab')
  assert.equal(alasan(go('closed_without_transfer', { alternativePlan: 'x' })), 'evidence-required')
  // Pasien berubah pikiran: rujukan hidup lagi, penolakan lama tetap tersimpan.
  const lagi = ok(go('requested', { closeReason: 'Patient now agrees' })); assert.equal(lagi.refusals?.length, 1); assert.equal(lagi.attempts?.[0].endedAs, 'patient_refused')
  ok(go('patient_refused', { refusal: { ...TOLAK_LENGKAP, patientReasons: 'Changed mind again' } }))
  const tutup = ok(go('closed_without_transfer', { alternativePlan: 'Daily home review', followUp: 'Visit tomorrow 09:00' }))
  assert.equal(tutup.refusals?.length, 2); assert.notEqual(tutup.status, 'closed', 'tidak pernah terhitung rujukan berhasil'); assert.ok(!tertahan(k))
}

// D. Hasil kritis keluar setelah pasien pulang: menutup kunjungan tidak menutup hasilnya.
{
  const { k, lab } = dunia()
  const h = ok(terimaHasil(lab, bedah, { patientId: P, source: 'lab-intake', item: { name: 'Synthetic potassium', valueText: 'reported critical', collectedAt: '2026-12-22' }, critical: { basis: 'Phoned by the laboratory' } }))
  assert.ok(tertahan(k))
  const d = s.decideEncounterClose(k, P, 'surgeon', { override: { ids: [h.id], rationale: 'Patient already home', evidence: 'Phone call made', alternativePlan: 'GP sees patient tonight' } })
  assert.ok(d.ok); assert.ok(d.ok && s.recordCloseOverride(k, bedah, P, d)?.ok)
  assert.ok(s.patientObligations(k, P).some((o) => o.id === h.id && o.blocking), 'hasil kritis tetap terbuka setelah kunjungan ditutup')
  ok(majukanHasil(lab, bedah, h.id, { to: 'pending_review' })); ok(majukanHasil(lab, bedah, h.id, { to: 'reviewed' }))
  assert.ok(tertahan(k), 'dibaca belum ditangani')
  ok(catatTindakanKritis(lab, bedah, h.id, { note: 'Synthetic: patient called back, repeat sample and ECG' }))
  assert.ok(!tertahan(k), 'ditindak: tidak lagi menahan'); assert.ok(s.patientObligations(k, P).some((o) => o.id === h.id), 'tetap terlihat sampai pasien diberi tahu dan hasil ditutup')
}

// F. Kapasitas terganggu: penolakan tidak sah, dan kegawatdaruratan tidak terhalang.
{
  const { k, lab } = dunia()
  const r = ok(buatRujukan(lab, bedah, { patientId: P, kind: 'specialist', reason: 'Synthetic emergency', toFacility: 'Hospital A', urgency: 'emergency', transfer: true }))
  const go = (to: string, x = {}) => majukanRujukan(lab, bedah, r.id, { to, ...x })
  const g = go('patient_refused', { refusal: { ...TOLAK_LENGKAP, capacity: { abilities: { understands: true, appreciates: false, reasons: true, communicates: true }, basis: 'Confused' } } })
  assert.equal(alasan(g), 'evidence-required'); assert.equal(!g.ok && g.detail, 'capacity-not-established')
  ok(go('capacity_review', { closeReason: 'Confused, capacity in doubt' })); assert.ok(tertahan(k))
  ok(go('requested', { closeReason: 'Emergency transfer', consent: { status: 'emergency-basis', note: 'Basis stated by the surgeon' } }))
  ok(go('accepted', { acceptance: { acceptedBy: 'dr. Synthetic', channel: 'phone' } })); ok(go('scheduled'))
  assert.equal(ok(go('completed', { handover: { situation: 's', background: 'b', assessment: 'a', recommendation: 'r', receivedBy: 'ED nurse' } })).consent?.status, 'emergency-basis')
}

// G. Rumah sakit tujuan menolak atau penuh: kewajiban tetap terbuka sampai dialihkan atau ada rencana pengganti.
{
  const { k, lab } = dunia()
  for (const akhir of ['declined', 'facility_unavailable'] as const) {
    const r = ok(buatRujukan(lab, bedah, { patientId: P, kind: 'specialist', reason: 'Synthetic', toFacility: 'Hospital A', urgency: 'urgent' }))
    const go = (to: string, x = {}) => majukanRujukan(lab, bedah, r.id, { to, ...x })
    assert.equal(alasan(go(akhir)), 'evidence-required')
    ok(go(akhir, { closeReason: 'No bed' })); assert.ok(tertahan(k), akhir)
    assert.equal(alasan(go('accepted', { acceptance: { acceptedBy: 'x', channel: 'y' } })), 'not-allowed-step', 'penerimaan tidak bisa dikarang setelah ditolak')
    const alih = ok(go('requested', { closeReason: 'Redirected', toFacility: 'Hospital B' }))
    assert.deepEqual([alih.toFacility, alih.attempts?.[0].toFacility, alih.attempts?.[0].endedAs, alih.attempts?.[0].reason], ['Hospital B', 'Hospital A', akhir, 'No bed'])
    ok(go('accepted', { acceptance: { acceptedBy: 'dr. B', channel: 'phone' } }))
    const batal = ok(go('facility_unavailable', { closeReason: 'Bed lost' })); assert.equal(batal.acceptance?.acceptedBy, 'dr. B')
    assert.equal(ok(go('requested', { closeReason: 'Try C', toFacility: 'Hospital C' })).acceptance, undefined, 'penerimaan RS lama tidak terbawa')
    // Pembatalan bukan jalan pintas: rujukan mendesak tidak hilang tanpa klinisi dan rencana pengganti.
    const batal2 = { to: 'cancelled', closeReason: 'Synthetic cleanup', alternativePlan: 'Treated at the clinic', followUp: 'Review tomorrow' }
    assert.equal(alasan(go('cancelled', { closeReason: 'Synthetic cleanup' })), 'evidence-required')
    assert.equal(alasan(majukanRujukan(lab, { actorId: 'desk', role: 'admin', tenantId: TENANT_PRAKTIK }, r.id, batal2)), 'clinician-not-authorized')
    assert.ok(tertahan(k)); ok(majukanRujukan(lab, bedah, r.id, batal2)); assert.ok(!tertahan(k))
  }
}
console.log('clinicalSafetySentinel.uji: ok (A, B, D, F, G; C, E, H diuji di batch lain, I di clinicalSafety.uji)')
