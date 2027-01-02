// A recorded consultation stays on this device. Below: how a draft from the hospital's own model joins an open note
// without touching anything a person wrote.
import type { Anamnesis, EMRRecord, PlanItem } from '../../../lib/types'
import type { EMRDraft } from '../../../lib/ai'

/** About 50 minutes of talk; beyond that the screen asks to continue in a new part. */
export const MAX_TRANSCRIPT_CHARS = 40_000

const ANAMNESIS: (keyof Anamnesis)[] = [
  'keluhanUtama', 'rps', 'rpd', 'rpk', 'riwayatKehamilan', 'riwayatPengobatan', 'riwayatAlergi',
  'riwayatTumbuhKembang', 'riwayatNutrisi', 'riwayatImunisasi', 'riwayatSosialEkonomi',
]
const SUGGESTION = '• [AI SUGGESTION — NOT EXAMINED] '

/**
 * History fields are filled only where they are empty or still hold an AI draft.
 * Problems and plan items are appended as AI proposals; the physical examination,
 * diagnosis and signature are never changed.
 */
export function mergeConsultDraft(
  record: EMRRecord, draft: EMRDraft, missing: string, now: string, newId: () => string,
): { record: EMRRecord; filled: number; kept: number } {
  const anamnesis = { ...record.anamnesis }
  const asalIsian = { ...(record.asalIsian ?? {}) }
  let filled = 0, kept = 0
  for (const key of ANAMNESIS) {
    const said = draft[key as keyof EMRDraft]
    if (typeof said !== 'string' || !said.trim() || said === missing) continue
    const origin = asalIsian[`anamnesis.${key}`]?.asal
    if (anamnesis[key]?.trim() && origin !== 'AI') { kept++; continue }
    anamnesis[key] = said
    asalIsian[`anamnesis.${key}`] = { asal: 'AI' }
    filled++
  }
  const known = new Set(record.problems.map((p) => p.title.trim().toLowerCase()))
  const planned = new Set(record.plan.map((p) => p.text.trim().toLowerCase()))
  const exams = draft.suggestedExams.map((e) => SUGGESTION + e).join('\n')
  return {
    filled, kept,
    record: {
      ...record, anamnesis, asalIsian, updatedAt: now,
      aiExamDraft: exams ? { vitalsNote: record.aiExamDraft?.vitalsNote ?? '', perSystem: exams } : record.aiExamDraft,
      problems: [...record.problems, ...draft.problems.filter((p) => !known.has(p.title.trim().toLowerCase())).map((p) => ({ id: newId(), source: 'AI' as const, ...p }))],
      plan: [...record.plan, ...draft.draftPlan.filter((p) => !planned.has(p.text.trim().toLowerCase())).map((p): PlanItem => ({ id: newId(), category: p.category as PlanItem['category'], text: p.text, source: 'AI', status: 'usulan' }))],
    },
  }
}
