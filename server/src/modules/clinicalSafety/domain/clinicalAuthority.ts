// Wewenang klinis per institusi: siapa boleh melakukan tindakan apa, dan apakah fasilitasnya mampu.
// Sistem MENCATAT keputusan institusi (nomor dokumen, badan pemutus, masa berlaku); sistem tidak
// memutuskan kompetensi dan tidak memeriksa keaslian dokumennya. Yang tidak tercatat = tidak diketahui.
export const AUTHORITY_KINDS = ['surgeon', 'anesthesiologist', 'surgical-facility'] as const
export type AuthorityKind = (typeof AUTHORITY_KINDS)[number]

export interface AuthorityGrant {
  id: string
  organizationId: string
  kind: AuthorityKind
  /** Id akun klinisi; untuk fasilitas = organizationId. */
  subjectId: string
  /** 'all' hanya bila dokumen institusinya memang menyebut semua tindakan. */
  procedures: 'all' | string[]
  documentRef: string
  decidedBy: string
  validFrom: string
  expiresAt: string
  recordedBy: string
  recordedAt: string
  revoked: { at: string; by: string; reason: string } | null
}

export type AuthorityStatus = 'verified' | 'not-recorded' | 'outside-scope' | 'expired' | 'revoked'
export type AuthorityRejection = { ok: false; missing: string[] } | { ok: false; error: 'self_grant_not_allowed' }

const MAKS = 300
const teks = (v: unknown): string | undefined => { const t = typeof v === 'string' ? v.trim() : ''; return t && t.length <= MAKS ? t : undefined }
const waktu = (v: unknown): number | undefined => { const n = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? Date.parse(v) : NaN; return Number.isFinite(n) ? n : undefined }
export const normalizeProcedure = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()

export function createGrant(x: Record<string, unknown>, by: string, now: Date, id: string): { ok: true; value: AuthorityGrant } | AuthorityRejection {
  const missing: string[] = []
  const kind = AUTHORITY_KINDS.find((k) => k === x.kind)
  if (!kind) missing.push('kind')
  const organizationId = teks(x.organizationId), documentRef = teks(x.documentRef), decidedBy = teks(x.decidedBy)
  const subjectId = kind === 'surgical-facility' ? organizationId : teks(x.subjectId)
  if (!organizationId) missing.push('organizationId')
  if (!subjectId && kind !== 'surgical-facility') missing.push('subjectId')
  if (!documentRef) missing.push('documentRef')
  if (!decidedBy) missing.push('decidedBy')
  const daftar = Array.isArray(x.procedures) ? x.procedures.map(teks) : []
  const procedures = x.procedures === 'all' ? 'all' as const : daftar.length && daftar.length <= 200 && daftar.every((p): p is string => !!p) ? daftar : undefined
  if (!procedures) missing.push('procedures')
  const mulai = waktu(x.validFrom), akhir = waktu(x.expiresAt)
  if (mulai === undefined) missing.push('validFrom')
  // Wewenang tanpa akhir tidak diterima: harus ada saat ketika institusi meninjaunya lagi.
  if (akhir === undefined || akhir <= now.getTime() || (mulai !== undefined && akhir <= mulai)) missing.push('expiresAt')
  if (missing.length || !kind || !organizationId || !subjectId || !documentRef || !decidedBy || !procedures || mulai === undefined || akhir === undefined) return { ok: false, missing }
  if (subjectId === by) return { ok: false, error: 'self_grant_not_allowed' }
  return { ok: true, value: { id, organizationId, kind, subjectId, procedures, documentRef, decidedBy, validFrom: new Date(mulai).toISOString(), expiresAt: new Date(akhir).toISOString(), recordedBy: by, recordedAt: now.toISOString(), revoked: null } }
}

export interface AuthorityQuery { organizationId: string; kind: AuthorityKind; subjectId: string; procedure: string; /** Jendela tindakan, bukan saat menjadwalkan. */ startMs: number; endMs: number }

/** Sebab yang paling dekat dengan "boleh" dilaporkan, supaya orang tahu apa yang harus diperbaiki. */
export function authorityStatus(grants: readonly AuthorityGrant[], q: AuthorityQuery): AuthorityStatus {
  const milik = grants.filter((g) => g.organizationId === q.organizationId && g.kind === q.kind && g.subjectId === q.subjectId)
  if (!milik.length) return 'not-recorded'
  const nama = normalizeProcedure(q.procedure)
  const cakup = nama ? milik.filter((g) => g.procedures === 'all' || g.procedures.some((p) => normalizeProcedure(p) === nama)) : []
  if (!cakup.length) return 'outside-scope'
  const aktif = cakup.filter((g) => !g.revoked)
  if (!aktif.length) return 'revoked'
  return aktif.some((g) => Date.parse(g.validFrom) <= q.startMs && Date.parse(g.expiresAt) >= q.endMs) ? 'verified' : 'expired'
}
