// Stage 1 of the four-stage hospital companion, as the patient sees it.
//
// The patient opens this from a link or QR their clinic gave them, with no
// account and no sign-in, before the consultation. They write in their own
// words why they came. The clinician reads it when the consultation starts.
//
// What this page must never do:
//   - ask for a name, a phone number, an email or an ID. The clinic already
//     knows who its patient is, and the server refuses an answer that looks
//     like it carries an identifier. The page says so before they type.
//   - tell the patient what their complaint is, how serious it is, or that
//     they are fine. The one judgement here is the server's red-flag match on
//     the patient's own words, which says "do not wait for this appointment",
//     never "this is nothing".
//
// Everything shown comes from the server for this one token. The page holds no
// catalogue and no clinical text of its own.
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { API_BASE } from '../../lib/api'

interface Prompt { id: string; prompt: string }
interface IntakeView {
  visitLabel: string
  clinicianName: string
  clinicianNote?: string
  prompts: Prompt[]
  limits: { fieldChars: number; reasonChars: number; listItems: number; listItemChars: number }
  expiresAt: string
}

type Keadaan =
  | { tahap: 'memuat' }
  | { tahap: 'siap'; view: IntakeView }
  | { tahap: 'terkirim'; redFlags: string[]; urgentNotice?: string }
  | { tahap: 'gagal'; alasan: string }

const ALASAN: Record<string, string> = {
  not_found_or_expired: 'Tautan ini sudah tidak berlaku. Hubungi klinik Anda untuk tautan baru.',
  already_submitted: 'Jawaban Anda sudah terkirim. Tidak perlu mengisi lagi.',
  reason_required: 'Bagian pertama wajib diisi, dan panjangnya melebihi batas bila terlalu panjang.',
  field_too_long: 'Salah satu jawaban terlalu panjang. Persingkat sedikit, lalu kirim lagi.',
  identifier_in_text: 'Ada yang tampak seperti nomor telepon, email atau nomor identitas. Hapus bagian itu — halaman ini memang tidak meminta identitas Anda.',
  rate_limited: 'Terlalu banyak percobaan dari jaringan ini. Coba lagi beberapa menit lagi.',
}

function pesan(kode: string): string {
  return ALASAN[kode] ?? 'Jawaban belum terkirim. Coba lagi sebentar lagi.'
}

export function IntakePraKonsultasi() {
  const { token = '' } = useParams()
  const [keadaan, setKeadaan] = useState<Keadaan>({ tahap: 'memuat' })
  const [jawaban, setJawaban] = useState<Record<string, string>>({})
  const [mengirim, setMengirim] = useState(false)

  useEffect(() => {
    let batal = false
    const muat = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/pre-consultation/shared/${encodeURIComponent(token)}`, { cache: 'no-store' })
        const data = (await res.json().catch(() => ({}))) as IntakeView & { error?: string }
        if (batal) return
        if (!res.ok) { setKeadaan({ tahap: 'gagal', alasan: pesan(String(data.error ?? '')) }); return }
        setKeadaan({ tahap: 'siap', view: data })
      } catch {
        if (!batal) setKeadaan({ tahap: 'gagal', alasan: 'Tidak bisa menghubungi server. Periksa sambungan Anda, lalu muat ulang.' })
      }
    }
    void muat()
    return () => { batal = true }
  }, [token])

  const kirim = useCallback(async () => {
    if (keadaan.tahap !== 'siap' || mengirim) return
    setMengirim(true)
    try {
      const res = await fetch(`${API_BASE}/api/pre-consultation/shared/${encodeURIComponent(token)}/answers`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          reason: jawaban.reason ?? '',
          ideas: jawaban.ideas ?? '',
          concerns: jawaban.concerns ?? '',
          expectations: jawaban.expectations ?? '',
          functionalImpact: jawaban.functionalImpact ?? '',
        }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string; redFlags?: string[]; urgentNotice?: string }
      if (!res.ok) { setKeadaan({ tahap: 'gagal', alasan: pesan(String(data.error ?? '')) }); return }
      setKeadaan({ tahap: 'terkirim', redFlags: data.redFlags ?? [], ...(data.urgentNotice ? { urgentNotice: data.urgentNotice } : {}) })
    } catch {
      setKeadaan({ tahap: 'gagal', alasan: 'Tidak bisa menghubungi server. Jawaban Anda belum terkirim.' })
    } finally {
      setMengirim(false)
    }
  }, [keadaan, jawaban, mengirim, token])

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6" aria-labelledby="intake-title">
      <h1 id="intake-title" className="text-xl font-black tracking-tight">Sebelum kunjungan Anda</h1>

      {keadaan.tahap === 'memuat' && <p className="mt-3 text-sm text-neutral-500">Memuat pertanyaan…</p>}

      {keadaan.tahap === 'gagal' && (
        <p role="alert" className="mt-3 rounded-xl border border-rose-500/25 bg-rose-500/[.06] p-3 text-sm leading-relaxed text-rose-800 dark:text-rose-200">
          {keadaan.alasan}
        </p>
      )}

      {keadaan.tahap === 'terkirim' && (
        <div className="mt-3 space-y-3" data-intake-sent="v1">
          {keadaan.urgentNotice && (
            <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/[.1] p-3 text-sm font-bold leading-relaxed text-amber-900 dark:text-amber-100">
              {keadaan.urgentNotice}
            </p>
          )}
          <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/[.06] p-3 text-sm leading-relaxed text-emerald-900 dark:text-emerald-100">
            Terima kasih. Jawaban Anda sudah sampai ke dokter, dengan kata-kata Anda sendiri. Tidak perlu mengisi lagi.
          </p>
          {keadaan.redFlags.length > 0 && (
            <p className="text-[12px] leading-relaxed text-neutral-600 dark:text-neutral-300">
              Yang ditandai dari tulisan Anda: {keadaan.redFlags.join(' · ')}. Ini bukan diagnosis, hanya penanda agar tidak terlewat.
            </p>
          )}
        </div>
      )}

      {keadaan.tahap === 'siap' && (
        <form
          className="mt-3 space-y-4"
          onSubmit={(e) => { e.preventDefault(); void kirim() }}
        >
          <div className="rounded-xl border border-neutral-200/70 bg-neutral-50 p-3 text-[12.5px] leading-relaxed dark:border-white/10 dark:bg-white/5">
            <p className="font-bold">{keadaan.view.visitLabel}</p>
            <p className="mt-1 text-neutral-600 dark:text-neutral-300">Untuk {keadaan.view.clinicianName}.</p>
            {keadaan.view.clinicianNote && <p className="mt-2 text-neutral-700 dark:text-neutral-200">{keadaan.view.clinicianNote}</p>}
          </div>

          <p className="text-[12.5px] leading-relaxed text-neutral-700 dark:text-neutral-200">
            Jawab sebisanya, dengan kata-kata Anda sendiri. Hanya bagian pertama yang wajib.
            <strong className="font-bold"> Jangan tulis nama, nomor telepon, email atau nomor identitas di sini</strong> — klinik Anda sudah punya data itu, dan halaman ini sengaja tidak menyimpannya.
          </p>

          {keadaan.view.prompts.map((p, i) => {
            const batas = p.id === 'reason' ? keadaan.view.limits.reasonChars : keadaan.view.limits.fieldChars
            const isi = jawaban[p.id] ?? ''
            return (
              <div key={p.id}>
                <label htmlFor={`intake-${p.id}`} className="block text-[13px] font-bold leading-snug">
                  {p.prompt}{i === 0 && <span className="text-rose-600 dark:text-rose-300"> *</span>}
                </label>
                <textarea
                  id={`intake-${p.id}`}
                  value={isi}
                  maxLength={batas}
                  rows={p.id === 'reason' ? 5 : 3}
                  onChange={(e) => setJawaban((j) => ({ ...j, [p.id]: e.target.value }))}
                  className="mt-1.5 w-full rounded-xl border border-neutral-300/70 bg-transparent p-2.5 text-[14px] leading-relaxed dark:border-white/15"
                />
                <p className="mt-1 text-right text-[11px] text-neutral-500">{isi.length} / {batas}</p>
              </div>
            )
          })}

          <button
            type="submit"
            disabled={mengirim || !(jawaban.reason ?? '').trim()}
            className="min-h-12 w-full rounded-xl bg-brand px-4 text-sm font-black text-white disabled:opacity-60"
          >
            {mengirim ? 'Mengirim…' : 'Kirim ke dokter'}
          </button>
          <p className="text-[11.5px] leading-relaxed text-neutral-500">
            Jawaban Anda hanya dibaca oleh dokter yang membuka tautan ini. Tautan berlaku sampai {new Date(keadaan.view.expiresAt).toLocaleDateString('id-ID')} dan hanya bisa dipakai satu kali.
          </p>
        </form>
      )}
    </main>
  )
}
