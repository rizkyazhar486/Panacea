// A recorded consultation: remove known identifiers, then merge the AI draft
// into the open note without touching anything a person wrote.
import type { Anamnesis, EMRRecord, PlanItem } from '../../../lib/types'
import type { EMRDraft } from '../../../lib/ai'

/** Keeps the request under the server's text limit (about 50 minutes of talk). */
export const MAX_TRANSCRIPT_CHARS = 40_000

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Replaces the patient's own name, emails and long numbers (phone, NIK, record number).
 * It cannot recognise other people's names said aloud; the screen says so.
 */
export function redactTranscript(text: string, patientName: string): string {
  const names = patientName.split(/\s+/).map((n) => n.replace(/[^\p{L}'-]/gu, '')).filter((n) => n.length >= 3)
  const withoutContacts = text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
    .replace(/(?:\+?\d[\s.-]?){8,}/g, '[nomor] ')
  return names.reduce((out, name) => out.replace(new RegExp(`(?<!\\p{L})${escape(name)}(?!\\p{L})`, 'giu'), '[pasien]'), withoutContacts)
}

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
