// Skenario C (direktif Aegis 2026-12-23): klinisi melampaui wewenang yang terverifikasi. Semua data sintetis.
// Menguji alur kerja, BUKAN validasi klinis aturannya. Jangan dilonggarkan tanpa tinjauan klinisi independen.
import assert from 'node:assert/strict'
import { ACTION_DECISIONS, SURGICAL_RESOURCES, decideSurgery, isPermitted } from '../src/modules/clinicalSafety/domain/actionPolicy.js'
import type { SurgeryFacts } from '../src/modules/clinicalSafety/domain/actionPolicy.js'
import { authorityStatus, createGrant } from '../src/modules/clinicalSafety/domain/clinicalAuthority.js'
import type { AuthorityGrant, AuthorityStatus } from '../src/modules/clinicalSafety/domain/clinicalAuthority.js'
import { SurgerySchedulerManager } from '../src/modules/orchestration/workflowSurgeryPublishingEngine.js'

const NOW = new Date('2026-12-25T00:00:00Z')
const ISI = { organizationId: 'rs-a', kind: 'surgeon', subjectId: 'dr-1', procedures: ['Appendectomy'], documentRef: 'SK-001 (synthetic)', decidedBy: 'Credentials committee', validFrom: '2026-01-01', expiresAt: '2027-01-01' }

// ── Mencatat wewenang ────────────────────────────────────────────────────────
{
  const g = createGrant(ISI, 'owner', NOW, 'a1'); assert.ok(g.ok); assert.equal(g.ok && g.value.recordedBy, 'owner')
  for (const f of ['organizationId', 'kind', 'subjectId', 'procedures', 'documentRef', 'decidedBy', 'validFrom', 'expiresAt'] as const) {
    const r = createGrant({ ...ISI, [f]: undefined }, 'owner', NOW, 'x'); assert.ok(!r.ok && 'missing' in r && r.missing.includes(f), f)
  }
  for (const [f, v] of [['procedures', []], ['procedures', ['']], ['procedures', '*'], ['kind', 'admin'], ['expiresAt', '2026-12-25T00:00:00Z'], ['expiresAt', '2025-12-31'], ['documentRef', 'x'.repeat(301)]] as const) {
    const r = createGrant({ ...ISI, [f]: v }, 'owner', NOW, 'x'); assert.ok(!r.ok && 'missing' in r && r.missing.includes(f), `${f}=${String(v).slice(0, 20)}`)
  }
  const diri = createGrant(ISI, 'dr-1', NOW, 'x'); assert.ok(!diri.ok && 'error' in diri && diri.error === 'self_grant_not_allowed', 'tidak ada yang memberi wewenang kepada dirinya sendiri')
  const f = createGrant({ ...ISI, kind: 'surgical-facility', subjectId: 'diabaikan' }, 'owner', NOW, 'x'); assert.equal(f.ok && f.value.subjectId, 'rs-a')
}

// ── Membaca wewenang ─────────────────────────────────────────────────────────
{
  const g = (x: Partial<AuthorityGrant> = {}): AuthorityGrant => { const r = createGrant(ISI, 'owner', NOW, 'g'); if (!r.ok) throw new Error('fixture'); return { ...r.value, ...x } }
  const s = (grants: AuthorityGrant[], x = {}) => authorityStatus(grants, { organizationId: 'rs-a', kind: 'surgeon', subjectId: 'dr-1', procedure: 'Appendectomy', startMs: Date.parse('2026-12-26T08:00:00Z'), endMs: Date.parse('2026-12-26T09:00:00Z'), ...x })
  assert.equal(s([]), 'not-recorded'); assert.equal(s([g()]), 'verified'); assert.equal(s([g()], { procedure: '  APPENDECTOMY ' }), 'verified')
  assert.equal(s([g()], { subjectId: 'dr-2' }), 'not-recorded'); assert.equal(s([g()], { organizationId: 'rs-b' }), 'not-recorded', 'wewenang tidak berpindah antar rumah sakit')
  assert.equal(s([g()], { kind: 'anesthesiologist' }), 'not-recorded')
  assert.equal(s([g()], { procedure: 'Craniotomy' }), 'outside-scope'); assert.equal(s([g()], { procedure: 'Append' }), 'outside-scope', 'tidak ada pencocokan sebagian'); assert.equal(s([g({ procedures: 'all' })], { procedure: '' }), 'outside-scope')
  const akhir = Date.parse('2027-01-01T00:00:00Z')
  assert.equal(s([g()], { endMs: akhir }), 'verified'); assert.equal(s([g()], { endMs: akhir + 1 }), 'expired', 'berlaku harus mencakup seluruh tindakan')
  assert.equal(s([g({ validFrom: '2026-12-27T00:00:00.000Z' })]), 'expired')
  const cabut = g({ revoked: { at: 'x', by: 'owner', reason: 'x' } }); assert.equal(s([cabut]), 'revoked'); assert.equal(s([cabut, g()]), 'verified', 'keputusan baru institusi berlaku')
}

// ── Keputusan: seluruh kombinasi status, prioritas dan sumber daya ───────────
const AMAN: SurgeryFacts = { priority: 'elective', proposedByAiOnly: false, surgeon: 'verified', anesthesiologist: 'verified', facility: 'verified', resources: { equipment: true, sterileInstruments: true, postOpBed: true } }
const TEGAK = { authority: true, resources: true }
{
  const st: AuthorityStatus[] = ['verified', 'not-recorded', 'outside-scope', 'expired', 'revoked']
  let n = 0
  for (const priority of ['elective', 'urgent', 'emergency'] as const) for (const surgeon of st) for (const anesthesiologist of st) for (const facility of st) for (const bed of [true, false, undefined, 'yes']) {
    const f: SurgeryFacts = { ...AMAN, priority, surgeon, anesthesiologist, facility, resources: { ...AMAN.resources, postOpBed: bed } }
    const semua = [surgeon, anesthesiologist, facility].every((x) => x === 'verified') && bed === true
    const d = decideSurgery(f, TEGAK)
    assert.ok(ACTION_DECISIONS.includes(d.decision)); assert.equal(d.decision === 'ALLOW', semua, JSON.stringify(f)); assert.equal(isPermitted(d), semua, JSON.stringify(f))
    assert.equal(d.reasons.length === 0, semua)
    const darurat = decideSurgery({ ...f, emergencyReason: 'Perforation, no other surgeon' }, TEGAK)
    assert.equal(isPermitted(darurat), semua || priority === 'emergency', 'alasan darurat hanya berlaku untuk tindakan darurat')
    if (priority === 'emergency' && !semua) { assert.equal(darurat.decision, 'EMERGENCY_BREAK_GLASS'); assert.deepEqual(darurat.obligations, ['second-clinician-review']); assert.deepEqual(darurat.reasons, d.reasons.filter((r) => r !== 'emergency-reason-missing')) }
    n++
  }
  assert.equal(n, 1500)
  assert.equal(decideSurgery({ ...AMAN, proposedByAiOnly: true }, { authority: false, resources: false }).enforced, true, 'AI tidak pernah menjadi pengesah, apa pun setelannya')
  assert.equal(decideSurgery({ ...AMAN, surgeon: 'outside-scope' }, TEGAK).decision, 'REQUIRE_QUALIFIED_SUPERVISION'); assert.equal(decideSurgery({ ...AMAN, facility: 'outside-scope' }, TEGAK).decision, 'REQUIRE_REFERRAL')
  assert.equal(decideSurgery({ ...AMAN, surgeon: 'expired' }, TEGAK).decision, 'REQUIRE_VERIFICATION')
  assert.equal(decideSurgery({ ...AMAN, priority: 'emergency', surgeon: 'not-recorded', emergencyReason: '  ' }, TEGAK).decision, 'REQUIRE_CLINICAL_REVIEW')
  for (const r of SURGICAL_RESOURCES) assert.equal(decideSurgery({ ...AMAN, resources: { ...AMAN.resources, [r]: false } }, { authority: false, resources: true }).enforced, true)
  assert.equal(decideSurgery({ ...AMAN, surgeon: 'revoked' }, { authority: false, resources: true }).enforced, false)
}

// ── Penjadwal: penolakan, darurat, kesiapan ──────────────────────────────────
{
  const m = new SurgerySchedulerManager()
  const jadwal = { organizationId: 'rs-a', patientUserId: 'p', procedureName: 'Appendectomy', operatingRoomId: 'OR-1', surgeonUserId: 's1', anesthesiologistUserId: 'a1', nurseUserIds: [], startMs: 1000, endMs: 2000, confirmedByCoordinatorId: 'c' }
  const go = (f: Partial<SurgeryFacts>, x = {}, tegak = TEGAK) => m.scheduleCase({ ...jadwal, priority: f.priority ?? 'elective', authorization: decideSurgery({ ...AMAN, ...f }, tegak), ...x })
  const galat = (r: { ok: boolean; error?: string }) => (r.ok ? 'ok' : r.error)
  assert.equal(galat(go({ surgeon: 'outside-scope' })), 'required_clinical_privileges_missing'); assert.equal(galat(go({ resources: { ...AMAN.resources, equipment: undefined } })), 'mandatory_surgical_resources_unavailable')
  assert.equal(galat(go({ proposedByAiOnly: true })), 'coordinator_confirmation_required'); assert.equal(m.listCases().length, 0)
  const lapor = go({ surgeon: 'not-recorded' }, {}, { authority: false, resources: true }); assert.ok(lapor.ok); assert.deepEqual(lapor.ok && [lapor.data.authorization?.enforced, lapor.data.authorization?.decision], [false, 'REQUIRE_VERIFICATION'], 'tanpa penegakan pun, yang belum terverifikasi tertulis')
  // Tinjauan darurat dibuat tepat sekali, dan hanya untuk jadwal yang benar-benar masuk.
  let tinjauan = 0; const recordOverride = () => ({ eventId: `ev-${++tinjauan}` }), darurat = { priority: 'emergency' as const, surgeon: 'not-recorded' as const, emergencyReason: 'Synthetic' }
  assert.equal(galat(go(darurat, { recordOverride })), 'operating_room_conflict'); assert.equal(tinjauan, 0)
  assert.equal(galat(go(darurat, { operatingRoomId: 'OR-2', surgeonUserId: 's2', anesthesiologistUserId: 'a2', recordOverride: () => null })), 'override_not_recorded')
  const d = go(darurat, { operatingRoomId: 'OR-2', surgeonUserId: 's2', anesthesiologistUserId: 'a2', recordOverride }); assert.ok(d.ok); assert.equal(d.ok && d.data.authorization?.reviewEventId, 'ev-1'); assert.equal(tinjauan, 1)

  // Usulan darurat: tidak mengarang kesiapan, tidak dikonfirmasi dua kali, tidak menggusur jadwal yang belum dilihat.
  const izin = decideSurgery({ ...AMAN, priority: 'emergency' }, TEGAK)
  const usul = m.proposeEmergencyInsertion({ ...jadwal, startMs: 5000, endMs: 6000 }); assert.deepEqual(usul.affectedConfirmedCaseIds, [])
  const baru = go({}, { startMs: 5500, endMs: 6500 }); assert.ok(baru.ok)
  assert.equal(galat(m.confirmEmergencyProposal(usul.proposalId, 'c', izin)), 'schedule_changed_since_proposal'); assert.equal(baru.ok && m.getCase(baru.data.caseId)?.status, 'provisional_scheduled')
  const usul2 = m.proposeEmergencyInsertion({ ...jadwal, startMs: 5000, endMs: 6000 })
  assert.equal(galat(m.confirmEmergencyProposal(usul2.proposalId, 'c', decideSurgery({ ...AMAN, priority: 'emergency', facility: 'expired' }, TEGAK))), 'required_clinical_privileges_missing')
  const masuk = m.confirmEmergencyProposal(usul2.proposalId, 'c', izin); assert.ok(masuk.ok); assert.equal(masuk.ok && masuk.data.readiness.preopWorkupComplete, false)
  assert.equal(galat(m.confirmEmergencyProposal(usul2.proposalId, 'c', izin)), 'proposal_already_confirmed')

  // Kesiapan: Sign-In WHO harus benar-benar tercatat, dan penyatanya disimpan.
  const id = masuk.ok ? masuk.data.caseId : '', siap = { preopWorkupComplete: true, anesthesiaCleared: true, informedConsentSigned: true }, oleh = { userId: 'dr', atMs: 1 }
  assert.equal(galat(m.markReadiness(id, siap, oleh)), 'mandatory_preop_safety_checks_incomplete')
  assert.ok(m.recordWhoStage({ caseId: id, stage: 'sign_in', verifiedItems: ['patient_identity_site_consent', 'anesthesia_safety_check', 'pulse_oximeter_functional', 'allergy_airway_bloodloss_assessed'], actorUserId: 'dr', nowMs: 1 }).ok)
  assert.equal(galat(m.markReadiness(id, { ...siap, informedConsentSigned: false }, oleh)), 'mandatory_preop_safety_checks_incomplete')
  const r = m.markReadiness(id, siap, oleh); assert.ok(r.ok); assert.deepEqual(r.ok && r.data.readinessAttestedBy, oleh); assert.equal(galat(m.markReadiness(id, siap, oleh)), 'surgical_case_not_awaiting_readiness')

  // Pencabutan sekali jalan, dan semuanya bertahan setelah server dimulai ulang.
  const g = createGrant(ISI, 'owner', NOW, 'g1'); if (!g.ok) throw new Error('fixture'); m.putAuthority(g.value)
  const cap = { at: 'x', by: 'owner', reason: 'Left the hospital' }; assert.ok(m.revokeAuthority('g1', cap).ok); assert.equal(galat(m.revokeAuthority('g1', cap)), 'authority_already_revoked'); assert.equal(galat(m.revokeAuthority('tidak-ada', cap)), 'authority_not_found')
  const ulang = new SurgerySchedulerManager(); ulang.hydrateSnapshot(structuredClone(m.exportSnapshot())); assert.deepEqual(ulang.listAuthorities('rs-a'), m.listAuthorities()); assert.equal(ulang.listAuthorities('rs-b').length, 0)
  const lama = new SurgerySchedulerManager(); lama.hydrateSnapshot({ cases: [], proposals: [], seq: 3 }); assert.deepEqual(lama.listAuthorities(), [], 'data lama tanpa catatan wewenang tetap terbaca')
}
console.log('clinicalAuthority.uji: ok (skenario C)')
