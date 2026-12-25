// Kontrak keputusan tindakan: satu bentuk jawaban untuk tindakan klinis berisiko. Murni, deterministik,
// berversi, TANPA AI. Jawaban yang tidak diketahui tidak pernah dihitung aman atau berwenang.
// clinically_reviewed = false: aturan operasi menunggu tinjauan klinisi independen.
import type { AuthorityStatus } from './clinicalAuthority.js'

export const ACTION_DECISIONS = [
  'ALLOW', 'ALLOW_WITH_OBLIGATIONS', 'REQUIRE_VERIFICATION', 'REQUIRE_CONSENT', 'REQUIRE_QUALIFIED_SUPERVISION',
  'REQUIRE_CLINICAL_REVIEW', 'REQUIRE_REFERRAL', 'REQUIRE_EMERGENCY_ESCALATION', 'DENY', 'EMERGENCY_BREAK_GLASS',
] as const
export type ActionDecisionKind = (typeof ACTION_DECISIONS)[number]
export interface ActionDecision {
  policyVersion: string
  decision: ActionDecisionKind
  reasons: string[]
  /** Yang tetap wajib dikerjakan walau tindakannya diizinkan. */
  obligations: string[]
  /** false = hanya dilaporkan; institusi belum menyalakan penegakannya. */
  enforced: boolean
}
export const PERMITTED: readonly ActionDecisionKind[] = ['ALLOW', 'ALLOW_WITH_OBLIGATIONS', 'EMERGENCY_BREAK_GLASS']
export const isPermitted = (d: Pick<ActionDecision, 'decision'>): boolean => PERMITTED.includes(d.decision)

export const SURGERY_POLICY_VERSION = 'surgery-authority-1'
export const SURGICAL_RESOURCES = ['equipment', 'sterileInstruments', 'postOpBed'] as const
export interface SurgeryFacts {
  priority: 'elective' | 'urgent' | 'emergency'
  proposedByAiOnly: boolean
  surgeon: AuthorityStatus
  anesthesiologist: AuthorityStatus
  facility: AuthorityStatus
  /** Pernyataan koordinator, bukan pembacaan inventaris; selain true = belum dipastikan. */
  resources: Record<(typeof SURGICAL_RESOURCES)[number], unknown>
  /** Alasan tertulis klinisi untuk melanjutkan darurat walau ada yang belum terverifikasi. */
  emergencyReason?: string
}

/**
 * Bukan darurat: semua harus terverifikasi. Darurat: tidak pernah buntu, tetapi klinisi menulis alasannya
 * dan klinisi lain meninjau. Mesin ini mengatur JADWAL, bukan menahan pertolongan di ruang tindakan.
 */
export function decideSurgery(f: SurgeryFacts, enforce: { authority: boolean; resources: boolean }): ActionDecision {
  const hasil = (decision: ActionDecisionKind, reasons: string[], obligations: string[], enforced: boolean): ActionDecision => ({ policyVersion: SURGERY_POLICY_VERSION, decision, reasons, obligations, enforced })
  if (f.proposedByAiOnly) return hasil('DENY', ['ai-cannot-authorize'], [], true)
  const wewenang = (['surgeon', 'anesthesiologist', 'facility'] as const).filter((k) => f[k] !== 'verified').map((k) => `${k}-${f[k]}`)
  const sumber = SURGICAL_RESOURCES.filter((k) => f.resources[k] !== true).map((k) => `${k}-not-confirmed`)
  const reasons = [...wewenang, ...sumber]
  if (!reasons.length) return hasil('ALLOW', [], [], enforce.authority)
  const enforced = enforce.authority || (enforce.resources && sumber.length > 0)
  if (f.priority === 'emergency') {
    return f.emergencyReason?.trim()
      ? hasil('EMERGENCY_BREAK_GLASS', reasons, ['second-clinician-review'], enforced)
      : hasil('REQUIRE_CLINICAL_REVIEW', [...reasons, 'emergency-reason-missing'], [], enforced)
  }
  // Wewenang yang dicabut atau di luar cakupan tidak selesai dengan berkas: perlu orang lain yang berwenang.
  const perluOrang = wewenang.some((r) => (r.startsWith('surgeon-') || r.startsWith('anesthesiologist-')) && (r.endsWith('revoked') || r.endsWith('outside-scope')))
  if (perluOrang) return hasil('REQUIRE_QUALIFIED_SUPERVISION', reasons, [], enforced)
  if (f.facility === 'revoked' || f.facility === 'outside-scope') return hasil('REQUIRE_REFERRAL', reasons, [], enforced)
  return hasil('REQUIRE_VERIFICATION', reasons, [], enforced)
}
