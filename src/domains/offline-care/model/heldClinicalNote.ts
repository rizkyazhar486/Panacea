// Isi satu tulisan klinis yang tertahan, disiapkan untuk dibaca ulang penulisnya sebelum ia mengirimnya.

/** Bagian dari OperasiKlinis (src/lib/antreanKlinis.ts) yang dibaca di sini. */
interface TulisanTertahan { jenis: string; patientId: string; payload: unknown }
type Rekam = { id?: string; updatedAt?: string }
export interface DataServer { records?: Record<string, Rekam>; recordEncounters?: Record<string, Rekam[]>; education?: Record<string, { generatedAt?: string }> }

// Cap teknis; penulis tetap melihat bila catatannya bertanda tangan lewat peringatanKirim.
const TEKNIS = new Set(['id', 'patientId', 'asalIsian', 'signedBy', 'signedById', 'signedAt', 'verifiedBy', 'verifiedById', 'avatarColor', 'previousEncounterId'])
const label = (k: string) => { const t = k.replace(/_/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase(); return t[0].toUpperCase() + t.slice(1) }

/** Semua isi yang terisi, apa adanya: yang tidak ditampilkan di sini tidak boleh ikut terkirim tanpa diketahui penulis. */
export function isiTerbaca(nilai: unknown, jalur = ''): { label: string; nilai: string }[] {
  if (nilai === null || nilai === undefined || nilai === '') return []
  if (typeof nilai !== 'object') {
    const teks = String(nilai)
    return [{ label: jalur || 'Content', nilai: /^data:[^,]{0,80},/.test(teks) ? '[attached file]' : teks }]
  }
  if (Array.isArray(nilai)) {
    if (nilai.every((x) => typeof x !== 'object')) return nilai.length ? [{ label: jalur || 'Content', nilai: nilai.join(', ') }] : []
    return nilai.flatMap((x, i) => isiTerbaca(x, `${jalur} ${i + 1}`.trim()))
  }
  return Object.entries(nilai).filter(([k]) => !TEKNIS.has(k)).flatMap(([k, v]) => isiTerbaca(v, jalur ? `${jalur} · ${label(k)}` : label(k)))
}

const lebihBaru = (a?: string, b?: string) => Boolean(a && b && Date.parse(a) > Date.parse(b))

/** Yang berubah bila tulisan ini dikirim sekarang, dibandingkan dengan isi server saat ini. */
export function peringatanKirim(op: TulisanTertahan, server: DataServer): string[] {
  const keluar: string[] = []
  if (op.jenis === 'record') {
    const isi = (op.payload ?? {}) as Rekam & { signedAt?: string }
    const kini = server.records?.[op.patientId]
    const sama = server.recordEncounters?.[op.patientId]?.find((r) => r.id === isi.id) ?? (kini?.id === isi.id ? kini : undefined)
    if (lebihBaru(sama?.updatedAt, isi.updatedAt)) keluar.push('This record was changed on the server after you wrote this. Sending replaces it; the replaced version stays in the record history.')
    if (kini && kini.id !== isi.id) keluar.push('The server shows a different visit for this patient. Sending makes this older visit the current one; the other visit is kept.')
    if (isi.signedAt) keluar.push('You signed this note. The server signs it again with your name and the time you send it.')
  }
  if (op.jenis === 'education' && lebihBaru(server.education?.[op.patientId]?.generatedAt, (op.payload as { generatedAt?: string } | null)?.generatedAt)) {
    keluar.push('The server has a newer education sheet for this patient. Sending replaces it.')
  }
  return keluar
}
