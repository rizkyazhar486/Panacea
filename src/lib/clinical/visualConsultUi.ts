// Visual Consultation: the pure pieces the doctor screen and the patient page
// share. No React, no network, so they run in scripts/uji without a browser.

import type { VisualConsultMedication, VisualConsultOrgan } from '../api'
import { VISUAL_CONSULT_ROUTE_PREFIX } from './visualConsultRoute'

export { VISUAL_CONSULT_ROUTE_PREFIX, isVisualConsultSharePath } from './visualConsultRoute'

/** Same caps the server enforces, so the screen refuses before the server does. */
export const VISUAL_CONSULT_LIMITS = Object.freeze({
  conditionChars: 120,
  summaryChars: 4000,
  itemChars: 300,
  items: 12,
  answerChars: 1000,
})

/** Full link to hand the patient. `origin` is the page the doctor is on. */
export function visualConsultShareUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}/#${VISUAL_CONSULT_ROUTE_PREFIX}${encodeURIComponent(token)}`
}

export type ParsedLines<T> = { ok: true; items: T[] } | { ok: false; line: number; reason: 'too_long' | 'too_many' | 'missing_use' }

function lines(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
}

/**
 * One medicine per line, written as "Name — what it does" (also accepts " - " or ":").
 * Refuses rather than trims, the same way the server does.
 */
export function parseMedicationLines(text: string): ParsedLines<VisualConsultMedication> {
  const rows = lines(text)
  if (rows.length > VISUAL_CONSULT_LIMITS.items) return { ok: false, line: VISUAL_CONSULT_LIMITS.items + 1, reason: 'too_many' }
  const items: VisualConsultMedication[] = []
  for (let i = 0; i < rows.length; i++) {
    const m = rows[i].match(/^(.+?)\s*(?:—|–|\s-\s|:)\s*(.+)$/)
    if (!m) return { ok: false, line: i + 1, reason: 'missing_use' }
    const name = m[1].trim()
    const mechanism = m[2].trim()
    if (!name || !mechanism) return { ok: false, line: i + 1, reason: 'missing_use' }
    if (name.length > VISUAL_CONSULT_LIMITS.itemChars || mechanism.length > VISUAL_CONSULT_LIMITS.itemChars) {
      return { ok: false, line: i + 1, reason: 'too_long' }
    }
    items.push({ name, mechanism })
  }
  return { ok: true, items }
}

/** One procedure or instruction per line. */
export function parseProcedureLines(text: string): ParsedLines<string> {
  const rows = lines(text)
  if (rows.length > VISUAL_CONSULT_LIMITS.items) return { ok: false, line: VISUAL_CONSULT_LIMITS.items + 1, reason: 'too_many' }
  const tooLong = rows.findIndex((r) => r.length > VISUAL_CONSULT_LIMITS.itemChars)
  if (tooLong >= 0) return { ok: false, line: tooLong + 1, reason: 'too_long' }
  return { ok: true, items: rows }
}

/** Organs grouped by organ system, in catalog order, for a grouped picker. */
export function groupOrgansBySystem(organs: readonly VisualConsultOrgan[]): { system: string; organs: VisualConsultOrgan[] }[] {
  const groups: { system: string; organs: VisualConsultOrgan[] }[] = []
  for (const o of organs) {
    let g = groups.find((x) => x.system === o.system)
    if (!g) { g = { system: o.system, organs: [] }; groups.push(g) }
    g.organs.push(o)
  }
  return groups
}

const SERVER_ERRORS: Record<string, string> = {
  unknown_organ: 'Pilih organ dari daftar.',
  invalid_condition: 'Tulis nama kondisi dalam satu baris, paling banyak 120 huruf.',
  invalid_summary: 'Penjelasan untuk pasien wajib diisi, paling banyak 4.000 huruf.',
  invalid_medications: 'Periksa daftar obat: paling banyak 12 baris, tiap baris berisi nama dan kegunaannya.',
  invalid_procedures: 'Periksa daftar tindakan: paling banyak 12 baris.',
  identifier_in_text: 'Hapus nama, nomor telepon, email atau nomor rekam medis pasien. Materi ini dibagikan lewat tautan.',
  not_a_draft: 'Sesi ini sudah disetujui dan tidak bisa diubah lagi.',
  not_your_session: 'Hanya dokter pembuat sesi yang bisa menyetujuinya.',
  not_found_or_expired: 'Tautan ini tidak ditemukan, sudah dicabut, atau sudah lewat 30 hari. Minta tautan baru ke dokter Anda.',
  invalid_answers: 'Jawab ketiga pertanyaan tanpa email, nomor telepon, atau nomor identitas.',
  response_limit_reached: 'Jawaban untuk materi ini sudah mencapai batas. Sampaikan langsung ke dokter Anda.',
}

/** Plain-language message for a server error code; never echo untrusted response text. */
export function visualConsultErrorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  for (const [code, text] of Object.entries(SERVER_ERRORS)) {
    if (raw.includes(code)) return text
  }
  // A bare status, with no code from the server (proxy, static host, cold start).
  if (/^HTTP 404$/.test(raw)) return SERVER_ERRORS.not_found_or_expired
  if (/^HTTP 5\d\d$|Failed to fetch|NetworkError|Load failed/i.test(raw)) {
    return 'Server sedang tidak bisa dihubungi. Coba lagi beberapa saat lagi.'
  }
  return /^HTTP [45]\d\d$/.test(raw) ? raw : 'Terjadi kesalahan. Coba lagi.'
}

/** Square QR module grid as an SVG path, so the screen draws it without injecting HTML. */
export function qrPath(isDark: (row: number, col: number) => boolean, size: number): string {
  let d = ''
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
    }
  }
  return d
}
