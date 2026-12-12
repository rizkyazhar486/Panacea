// Atestasi klinis berkredensial (keputusan pemilik 2026-12-12, HUMAN_VERIFICATION_OPTIONAL §6). Fungsi murni: tanpa jam, acak atau I/O.
// PanaceaMed dan semua model AI hanya PEMASOK; fitur klinis/ilmiah terbuka hanya setelah manusia bersertifikat menandatangani versi itu.
// Kredensial DINYATAKAN SENDIRI oleh penanda tangan: PanaceaMed mencatatnya, tidak menerbitkan atau memverifikasinya ke registri.
import { leaksPatientData } from './review.js'
import type { Author, HumanReviewEntry, Result } from './review.js'

export const ATTESTATION_DECISIONS = ['approve', 'reject'] as const
export type AttestationDecision = (typeof ATTESTATION_DECISIONS)[number]
export const CREDENTIAL_TYPES = ['STR', 'SIP', 'OTHER'] as const
export type CredentialType = (typeof CREDENTIAL_TYPES)[number]

export type AttestationInput = {
  featureId: unknown; version: unknown; decision: unknown; transcript: unknown; termsAccepted?: unknown
  reviewer?: { name?: unknown; role?: unknown }
  credential?: { type?: unknown; number?: unknown; issuer?: unknown }
  checklist?: unknown
}

export type AttestationRecord = {
  id: string; type: 'attestation'; featureId: string; version: string; decision: AttestationDecision
  reviewer: { name: string; role: string }
  credential: { type: CredentialType; number: string; issuer: string; status: 'self-declared' }
  checklist: Array<{ item: string; checked: boolean }>
  transcript: string; termsAccepted: true; createdAt: string; authorUserId: string
}

export type AttestationRejection =
  | 'ai-author-forbidden' | 'sign-in-required' | 'invalid-clock' | 'terms-not-accepted' | 'invalid-feature' | 'invalid-version'
  | 'invalid-decision' | 'attribution-incomplete' | 'invalid-credential' | 'invalid-checklist' | 'checklist-incomplete'
  | 'invalid-transcript' | 'possible-patient-data'

const FEATURE_ID = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+){1,6}$/
const VERSION = /^[0-9a-f]{7,40}$/
const CREDENTIAL_NUMBER = /^[A-Za-z0-9./ -]{3,64}$/
const MAX_ITEMS = 30
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** Satu atestasi baru. Menyetujui berarti SETIAP butir daftar periksa dicentang oleh penanda tangan; tidak ada centang tersirat. */
export function createAttestation(input: AttestationInput, author: Author, at: string, id: string): Result<AttestationRecord, AttestationRejection> {
  if (author.kind !== 'human') return { ok: false, reason: 'ai-author-forbidden' }
  // tanda tangan harus bisa ditelusuri ke akun yang masuk; anonim tidak bisa membuka fitur klinis
  if (!author.userId) return { ok: false, reason: 'sign-in-required' }
  if (!Number.isFinite(Date.parse(at))) return { ok: false, reason: 'invalid-clock' }
  if (input.termsAccepted !== true) return { ok: false, reason: 'terms-not-accepted' }
  const featureId = text(input.featureId), version = text(input.version)
  if (!FEATURE_ID.test(featureId)) return { ok: false, reason: 'invalid-feature' }
  if (!VERSION.test(version)) return { ok: false, reason: 'invalid-version' }
  if (typeof input.decision !== 'string' || !(ATTESTATION_DECISIONS as readonly string[]).includes(input.decision)) return { ok: false, reason: 'invalid-decision' }
  const decision = input.decision as AttestationDecision
  const name = text(input.reviewer?.name), role = text(input.reviewer?.role)
  if (!name || !role || name.length > 120 || role.length > 120) return { ok: false, reason: 'attribution-incomplete' }
  const credType = input.credential?.type, credNumber = text(input.credential?.number), issuer = text(input.credential?.issuer)
  if (typeof credType !== 'string' || !(CREDENTIAL_TYPES as readonly string[]).includes(credType)) return { ok: false, reason: 'invalid-credential' }
  if (!CREDENTIAL_NUMBER.test(credNumber) || issuer.length > 120 || (credType === 'OTHER' && !issuer)) return { ok: false, reason: 'invalid-credential' }
  const raw = input.checklist
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_ITEMS) return { ok: false, reason: 'invalid-checklist' }
  const checklist: AttestationRecord['checklist'] = []
  for (const c of raw) {
    const item = text((c as { item?: unknown })?.item), checked = (c as { checked?: unknown })?.checked
    if (!item || item.length > 500 || typeof checked !== 'boolean') return { ok: false, reason: 'invalid-checklist' }
    checklist.push({ item, checked })
  }
  if (decision === 'approve' && checklist.some((c) => !c.checked)) return { ok: false, reason: 'checklist-incomplete' }
  const transcript = text(input.transcript)
  if (transcript.length < 20 || transcript.length > 4000) return { ok: false, reason: 'invalid-transcript' }
  // nomor kredensial milik penanda tangan sendiri, bukan data pasien: tidak dipindai (STR bisa berbentuk 16 digit)
  if ([name, role, issuer, transcript, ...checklist.map((c) => c.item)].some(leaksPatientData)) return { ok: false, reason: 'possible-patient-data' }
  return { ok: true, value: { id, type: 'attestation', featureId, version, decision, reviewer: { name, role },
    credential: { type: credType as CredentialType, number: credNumber, issuer, status: 'self-declared' },
    checklist, transcript, termsAccepted: true, createdAt: new Date(at).toISOString(), authorUserId: author.userId } }
}

export const maskCredential = (n: string) => (n.length <= 4 ? '••••' : `${'•'.repeat(Math.min(n.length - 4, 8))}${n.slice(-4)}`)

export type FeatureGate =
  | { status: 'locked'; reason: 'no-attestation' | 'stale' | 'rejected'; text: string; attestationId?: string }
  | { status: 'unlocked'; text: string; attestationId: string; version: string }

/** Gerbang fitur: terbuka HANYA bila atestasi terbaru yang belum ditarik untuk versi saat ini adalah "approve". Gagal tertutup. */
export function gateFor(log: readonly HumanReviewEntry[], featureId: string, currentVersion: string): FeatureGate {
  const withdrawn = new Set(log.filter((e) => e.type === 'withdrawal').map((e) => e.supersedes))
  const live = log.filter((e): e is AttestationRecord => e.type === 'attestation' && e.featureId === featureId && !withdrawn.has(e.id))
  const latest = live.filter((a) => a.version === currentVersion).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1)
  if (!latest) {
    return live.length
      ? { status: 'locked', reason: 'stale', text: 'Locked: the feature changed after its last signature. A certified reviewer must sign this version.' }
      : { status: 'locked', reason: 'no-attestation', text: 'Locked: no certified reviewer has signed this version yet.' }
  }
  if (latest.decision === 'reject') {
    return { status: 'locked', reason: 'rejected', attestationId: latest.id, text: `Locked: ${latest.reviewer.name} (${latest.reviewer.role}) declined this version on ${latest.createdAt.slice(0, 10)}.` }
  }
  return { status: 'unlocked', attestationId: latest.id, version: latest.version,
    text: `Signed by ${latest.reviewer.name} (${latest.reviewer.role}, ${latest.credential.type} ${maskCredential(latest.credential.number)}) on ${latest.createdAt.slice(0, 10)} for version ${latest.version.slice(0, 7)}. Credential stated by the signer; PanaceaMed records it and does not issue it.` }
}
