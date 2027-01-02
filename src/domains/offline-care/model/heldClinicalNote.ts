// Tulisan klinis yang tertahan: dibaca ulang penulisnya, lalu dikirimnya sendiri. Dimuat hanya saat ada yang tertahan.
import { bacaAntrean, bergiliran, catatGalat, catatPenolakan, isServerAuthor, needsReview, reviewInMemory, tahanUntukTinjau, tulis, UPSERT, type HasilKirim, type Kirim, type OperasiKlinis, type Penyimpan, type TerimaBalasan } from '../../../lib/antreanKlinis.ts'
import { galatSementara } from '../../../lib/galatApi.ts'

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
export function peringatanKirim(op: Pick<OperasiKlinis, 'jenis' | 'patientId' | 'payload'>, server: DataServer): string[] {
  const keluar: string[] = []
  if (op.jenis === 'record') {
    const isi = (op.payload ?? {}) as Rekam & { signedAt?: string }
    const kini = server.records?.[op.patientId]
    const sama = server.recordEncounters?.[op.patientId]?.find((r) => r.id === isi.id) ?? (kini?.id === isi.id ? kini : undefined)
    if (lebihBaru(sama?.updatedAt, isi.updatedAt)) keluar.push('This record was changed on the server after you wrote this. Sending replaces it; the replaced version stays in the record history.')
    if (kini && kini.id !== isi.id) keluar.push('The server shows a different visit for this patient. Sending makes this older visit the current one; the other visit is kept.')
    if (isi.signedAt) keluar.push('You signed this note. The server signs it again with your name and the time you send it.')
  }
  if (op.jenis === 'education' && lebihBaru(server.education?.[op.patientId]?.generatedAt, (op.payload as { generatedAt?: string } | null)?.generatedAt)) keluar.push('The server has a newer education sheet for this patient. Sending replaces it.')
  return keluar
}

const sejenis = (a: OperasiKlinis, b: OperasiKlinis) => UPSERT.includes(a.jenis) && a.jenis === b.jenis
/** Yang harus tiba lebih dulu: pasiennya, dan versi lama catatan yang sama. Isi yang sudah ditolak server tidak menahan perbaikannya. */
const menungguYangLain = (milik: OperasiKlinis[], op: OperasiKlinis) => milik.slice(0, milik.indexOf(op))
  .some(x => x.patientId === op.patientId && !x.digantikan && !x.ditolak && (x.jenis === 'patient' || sejenis(x, op)))

/** Tulisan `akun` yang tidak berangkat sendiri, urut waktu tulis. Tulisan akun lain atau tanpa penulis tidak pernah dikembalikan. */
export function daftarTertahan(s: Penyimpan, akun: string | undefined): { op: OperasiKlinis; bisaDikirim: boolean }[] {
  if (!isServerAuthor(akun)) return []
  const milik = bacaAntrean(s).filter(x => x.akun === akun)
  const pasienTertahan = new Set(milik.filter(needsReview).map(x => x.patientId))
  return milik.filter(x => x.digantikan || pasienTertahan.has(x.patientId))
    .map(op => ({ op, bisaDikirim: !op.digantikan && !menungguYangLain(milik, op) }))
}

/** Kirim SATU tulisan tertahan atas perintah penulisnya. Dibaca ulang saat gilirannya tiba, jadi ketukan ganda hanya mengirim sekali. */
export function kirimTertahan(s: Penyimpan, opId: string, kirim: Kirim, terima: TerimaBalasan | undefined, akun: string | undefined): Promise<HasilKirim | 'tidak-ada'> {
  return bergiliran(async () => {
    const butir = daftarTertahan(s, akun).find(x => x.op.opId === opId)
    if (!butir?.bisaDikirim) return 'tidak-ada'
    const op = butir.op; let hasil: unknown
    try { hasil = await kirim(op) } catch (e) {
      if (galatSementara(e)) return 'diantre'
      tahanUntukTinjau(s, op, true); catatPenolakan(s, op, e); return 'ditolak'
    }
    try {
      const antrean = bacaAntrean(s), batas = antrean.findIndex(x => x.opId === opId)
      tulis(s, antrean.flatMap((x, i) => x.opId === opId ? []
        : i < batas && x.akun === op.akun && x.patientId === op.patientId && sejenis(x, op) ? [{ ...x, digantikan: true as const }] : [x]))
      reviewInMemory.delete(opId)
    } catch {
      tahanUntukTinjau(s, op)
      catatGalat(s, 'Server confirmed the change; local queue needs reconciliation before retry.', op.akun, 'confirmed_cleanup')
    }
    try { terima?.(op, hasil) } catch { catatGalat(s, 'Server confirmed the change; local view needs reconciliation.', op.akun, 'confirmed_cleanup') }
    return 'terkirim'
  })
}
