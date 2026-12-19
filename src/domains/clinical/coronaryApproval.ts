// Only the fixed educational copy can leave this screen. No answers, patient or wallet fields.
export const coronaryLesson = {
  organKey: 'heart',
  condition: 'Penyempitan pembuluh koroner',
  summary: 'Pembuluh koroner membawa darah ke otot jantung. Timbunan lemak pada dinding pembuluh dapat mempersempit jalur darah.',
  medications: [{ name: 'Statin', mechanism: 'Obat golongan statin mengurangi produksi kolesterol di hati sehingga kadar kolesterol LDL dapat turun. Tanyakan tujuan obat Anda kepada dokter sebelum mengubah pengobatan.' }],
  procedures: [
    'Pada angioplasti, dokter mengembangkan balon kecil untuk melebarkan bagian yang menyempit. Tabung jaring kecil (stent atau ring) dapat dipasang untuk menjaga pembuluh tetap terbuka.',
    'Penyempitan dapat terjadi lagi. Diskusikan manfaat, risiko bekuan darah dan pilihan lain seperti obat atau operasi bypass dengan dokter. Tidak semua orang membutuhkan ring.',
  ],
}

type Session = typeof coronaryLesson & {
  id: string
  clinicianId: string
  language: string
  status: string
  expiresAt?: string
  approvedAt?: string
}
type Result = { ok?: boolean; session?: Session }

function sameLesson(row: Session, owner: string) {
  const lesson = coronaryLesson
  return !!owner && row.clinicianId === owner && row.language === 'id' &&
    row.organKey === lesson.organKey && row.condition === lesson.condition &&
    row.summary === lesson.summary && row.medications?.length === 1 &&
    row.medications[0]?.name === lesson.medications[0].name &&
    row.medications[0]?.mechanism === lesson.medications[0].mechanism &&
    row.procedures?.length === lesson.procedures.length &&
    lesson.procedures.every((item, index) => row.procedures[index] === item)
}

export function draftId(response: unknown, owner: string): string {
  const result = response as Result
  const row = result?.session
  if (result?.ok !== true || !row || row.status !== 'draft' || !sameLesson(row, owner) ||
      typeof row.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(row.id)) throw new Error('Unconfirmed draft')
  return row.id
}

// Never return the server share token, clinician identity, or patient responses.
export function approvedUntil(response: unknown, owner: string, id: string, now: number): number {
  const result = response as Result
  const row = result?.session
  const expires = Date.parse(row?.expiresAt ?? '')
  const approved = Date.parse(row?.approvedAt ?? '')
  if (result?.ok !== true || !row || !id || row.id !== id || !sameLesson(row, owner) ||
      row.status !== 'approved' || !(approved < expires && expires > now && approved <= now + 60000)) {
    throw new Error('Unconfirmed approval')
  }
  return expires
}

// A successful transport alone cannot confirm revocation. Keep no token or answers.
export function confirmedRevocation(value: unknown, owner: string, id: string, now: number, approvalUnknown = false): boolean {
  const result = value as { ok?: boolean; session?: Session & { revokedAt?: string; createdAt?: string; shareToken?: string } }
  const row = result?.session
  if (result?.ok !== true || !row || row.status !== 'revoked' || !id ||
      row.id !== id || !sameLesson(row, owner) || typeof row.revokedAt !== 'string') return false
  const revoked = Date.parse(row.revokedAt)
  // A lost approval response leaves two possible server states. A revoked
  // draft must have never issued a link. Never relax the known approval path.
  if (approvalUnknown && row.approvedAt === undefined && row.expiresAt === undefined &&
      row.shareToken === undefined && typeof row.createdAt === 'string') {
    return Number.isFinite(now) && Date.parse(row.createdAt) <= revoked && revoked <= now + 60000
  }
  const approved = Date.parse(row.approvedAt ?? '')
  return Number.isFinite(now) && approved <= revoked && revoked <= now + 60000
}
