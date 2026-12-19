import { useState } from 'react'
import { DEFAULT_TEACH_BACK } from '../../lib/knowledgeBridge'
import { canShare, handoutPath, prompts, publicHandout } from '../../domains/clinical/visualConsultation'
import { InstitutionalQuote } from './InstitutionalQuote'

export function VisualConsultation() {
  const [understood, setUnderstood] = useState<string[]>([])
  const [reviewed, setReviewed] = useState(false)
  const ids = DEFAULT_TEACH_BACK.map(item => item.id)
  const complete = canShare(ids, understood, reviewed, window.location.origin)
  const production = window.location.origin === new URL(publicHandout).origin

  function reset() {
    setUnderstood([])
    setReviewed(false)
  }

  return (
    <section lang="id" className="mx-auto max-w-5xl space-y-5 rounded-3xl bg-slate-950 p-5 text-base leading-relaxed text-slate-100">
      <header>
        <p className="text-sm font-semibold text-teal-300">Konsultasi visual · Jantung</p>
        <h2 className="text-2xl font-bold">Mengapa pembuluh koroner menyempit?</h2>
        <p className="mt-2">Gunakan bersama dokter. Tanpa identitas pasien, rekaman suara atau penyimpanan jawaban.</p>
      </header>
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <iframe title="Materi edukasi jantung koroner" sandbox="" referrerPolicy="no-referrer" src={handoutPath}
            className="h-[26rem] w-full rounded-2xl border border-white/20" />
          <a className="inline-block py-3 text-teal-200 underline" target="_blank" rel="noopener noreferrer" href={handoutPath}>Baca materi dan sumber</a>
          <p>Buka model referensi di tab terpisah. Pilih Heart. Jangan tampilkan data akun saat berbagi layar.</p>
          <a className="inline-block py-3 text-teal-200 underline" href="#/body-explorer" target="_blank" rel="noopener noreferrer">Lihat anatomi 3D</a>
        </div>
        <div className="space-y-4">
          <fieldset>
            <legend className="font-bold">Minta pasien menjelaskan kembali</legend>
            <p className="my-2 text-slate-300">Centang setelah pasien menjawab dengan kata sendiri. Jika belum jelas, ulangi penjelasan.</p>
            {DEFAULT_TEACH_BACK.map(({ id, prompt }) => (
              <label key={id} className="flex min-h-12 items-start gap-3 border-b border-white/15 py-3">
                <input className="mt-1 size-5 shrink-0" type="checkbox" checked={understood.includes(id)}
                  onChange={e => {
                    setReviewed(false)
                    setUnderstood(e.target.checked ? [...understood, id] : understood.filter(key => key !== id))
                  }} />
                {prompts[id] ?? prompt}
              </label>
            ))}
          </fieldset>
          <label className="flex gap-3">
            <input type="checkbox" className="mt-1 size-5 shrink-0" checked={reviewed}
              disabled={ids.some(id => !understood.includes(id))} onChange={e => setReviewed(e.target.checked)} />
            Dokter pendamping telah meninjau materi umum ini dan menyetujui pembagiannya.
          </label>
          <p className="text-sm text-slate-300">Konfirmasi lokal saja. Bukan tanda tangan elektronik atau persetujuan tindakan.</p>
          <div aria-live="polite">
            {complete ? (
              <div>
                <img src={handoutPath + 'qr.svg'} width="196" height="196" alt="Kode QR materi umum jantung koroner" />
                <a href={publicHandout} rel="noreferrer" className="break-all text-teal-200 underline">{publicHandout}</a>
              </div>
            ) : <p>{production ? 'QR tersedia setelah penjelasan dan tinjauan dokter.' : 'Mode pratinjau. QR publik dinonaktifkan.'}</p>}
          </div>
          <button type="button" className="min-h-11 rounded-xl bg-teal-200 px-4 font-bold text-slate-950" onClick={reset}>Akhiri dan bersihkan sesi</button>
        </div>
      </div>
      <InstitutionalQuote />
    </section>
  )
}
