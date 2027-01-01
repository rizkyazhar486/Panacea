// Label tetap untuk laporan konsultasi AI yang langsung dibaca pasien.
// Keputusan pemilik 2026-12-22: jawabannya tetap instan dan berlabel edukasi. Labelnya ditambahkan server, bukan
// diminta dari model, supaya selalu ada, termasuk pada jawaban yang diputar ulang, disalin atau diekspor.
export const CONSULT_EDUCATION_LABEL =
  '**Edukasi, bukan diagnosis.** Kemungkinan di bawah ini disusun AI dan belum ditinjau dokter. Periksakan diri ke dokter sebelum mengambil keputusan. Jika keadaan darurat, segera ke IGD.'

/** Idempoten: teks yang sudah berlabel tidak dilabeli dua kali; teks kosong tetap kosong. */
export function withConsultEducationLabel(text: string): string {
  if (!text.trim() || text.startsWith(CONSULT_EDUCATION_LABEL)) return text
  return `${CONSULT_EDUCATION_LABEL}\n\n${text}`
}
