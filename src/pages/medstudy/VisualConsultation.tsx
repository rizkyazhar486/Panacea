import { useEffect, useState } from 'react'
import { api, backendEnabled, GalatApi } from '../../lib/api'
import { useStoreSelector } from '../../lib/store'
import { approvedUntil, confirmedRevocation, coronaryLesson, draftId } from '../../domains/clinical/coronaryApproval'
import { DEFAULT_TEACH_BACK } from '../../lib/knowledgeBridge'
import { canShare, handoutPath, prompts, publicHandout } from '../../domains/clinical/visualConsultation'
import { InstitutionalQuote } from './InstitutionalQuote'

export function VisualConsultation() {
  const account = useStoreSelector(state => state.account)
  const owner = account?.role === 'dokter' && account.strStatus === 'verified' ? account.id : undefined
  return <ConsultationSession key={JSON.stringify([account?.id, account?.loggedAt, owner])} owner={owner} />
}

function ConsultationSession({ owner }: { owner?: string }) {
  const [understood, setUnderstood] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [until, setUntil] = useState(0)
  const [busy, setBusy] = useState(false)
  const [seatDenied, setSeatDenied] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [access, setAccess] = useState<'open' | 'confirm' | 'unknown' | 'revoked' | 'hidden'>('open')
  const approvalUnknown = uncertain && !!draft && !until
  const ids = DEFAULT_TEACH_BACK.map(item => item.id)
  const complete = access === 'open' && canShare(ids, understood, until > Date.now(), window.location.origin)
  const production = window.location.origin === new URL(publicHandout).origin

  const ready = production && backendEnabled && !!owner && ids.every(id => understood.includes(id))

  useEffect(() => {
    if (!until) return
    // Hide a displayed code after two minutes even if the server record lasts longer.
    const hide = () => setAccess(previous => previous === 'open' ? 'hidden' : previous)
    const background = () => { if (document.hidden) hide() }
    const timer = window.setTimeout(hide, Math.min(120000, until - Date.now()))
    document.addEventListener('visibilitychange', background)
    background()
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', background)
    }
  }, [until])

  async function submit() {
    if (!ready || !owner || busy || uncertain || until) return
    setSeatDenied(false)
    setBusy(true)
    try {
      if (!draft) {
        setDraft(draftId(await api.visualConsultDraft(coronaryLesson), owner))
      } else {
        setUntil(approvedUntil(await api.visualConsultApprove(draft), owner, draft, Date.now()))
      }
    } catch (error) {
      if (error instanceof GalatApi && error.status === 403 && error.message === 'visual_seat_required') {
        setSeatDenied(true)
      } else setUncertain(true)
    } finally {
      setBusy(false)
    }
  }

  async function revoke() {
    if (!owner || !draft || (!until && !approvalUnknown) || busy || (access !== 'confirm' && access !== 'unknown')) return
    setBusy(true)
    try {
      const result = await api.visualConsultRevoke(draft)
      setAccess(confirmedRevocation(result, owner, draft, Date.now(), approvalUnknown) ? 'revoked' : 'unknown')
    } catch {
      setAccess('unknown')
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setAccess('open')
    setUnderstood([])
    setDraft('')
    setUntil(0)
    setSeatDenied(false)
    setUncertain(false)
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
          <fieldset disabled={busy || !!draft || uncertain}>
            <legend className="font-bold">Minta pasien menjelaskan kembali</legend>
            <p className="my-2 text-slate-300">Centang setelah pasien menjawab dengan kata sendiri. Jika belum jelas, ulangi penjelasan.</p>
            {DEFAULT_TEACH_BACK.map(({ id, prompt }) => (
              <label key={id} className="flex min-h-12 items-start gap-3 border-b border-white/15 py-3">
                <input className="mt-1 size-5 shrink-0" type="checkbox" checked={understood.includes(id)}
                  onChange={e => {
                    setUnderstood(e.target.checked ? [...understood, id] : understood.filter(key => key !== id))
                  }} />
                {prompts[id] ?? prompt}
              </label>
            ))}
          </fieldset>
          <div className="space-y-1 text-sm text-slate-300">
            <p>Hanya dokter terverifikasi yang dapat menyimpan draf lalu menyetujui materi umum.</p>
            <p>Server mencatat materi dan persetujuan dokter, sementara jawaban pasien tetap di perangkat.</p>
          </div>
          {production && backendEnabled && owner && !uncertain && !until && (
            <button type="button" className="min-h-11 rounded-xl bg-teal-200 px-4 font-bold text-slate-950 disabled:opacity-50"
              disabled={!ready || busy} onClick={submit}>
              {busy ? 'Menunggu server…' : draft ? 'Saya sudah meninjau dan menyetujui materi ini' : 'Simpan draf materi untuk ditinjau'}
            </button>
          )}
          <div aria-live="polite">
            {complete ? (
              <div>
                <img src={handoutPath + 'qr.svg'} width="196" height="196" alt="Kode QR materi umum jantung koroner" />
                <a href={publicHandout} rel="noreferrer" className="break-all text-teal-200 underline">{publicHandout}</a>
              </div>
            ) : <p>{!production ? 'Mode pratinjau. QR publik dinonaktifkan.'
              : access === 'revoked' ? 'Server mengonfirmasi pencabutan akses sesi. Materi umum tetap tersedia.'
              : access === 'unknown' ? 'Pencabutan belum terkonfirmasi. Coba lagi sebelum membersihkan layar.'
              : access === 'confirm' ? 'Cabut akses sesi ini? Catatan dokter tetap tersimpan.'
              : approvalUnknown ? 'Persetujuan belum terkonfirmasi. QR disembunyikan. Anda dapat membatalkan sesi ini meski masih berupa draf.'
              : access === 'hidden' ? 'QR disembunyikan. Akses sesi belum dicabut.'
              : seatDenied ? 'Lisensi institusi belum terkonfirmasi. Hubungi pengelola institusi, lalu coba lagi.'
              : uncertain ? 'Status belum terkonfirmasi. Periksa catatan di server sebelum mengulangi. QR disembunyikan.'
                : !owner || !backendEnabled ? 'Masuk dengan akun dokter terverifikasi untuk melanjutkan.'
                  : draft ? 'Draf tersimpan. Tinjau materi sebelum menyetujui.'
                    : 'Selesaikan tiga pertanyaan sebelum menyimpan draf.'}</p>}
          </div>
          {(!!until || approvalUnknown) && access !== 'revoked' && (
            <div className="space-y-2">
              <p>Kontrol ini berlaku untuk akses sesi di server, sedangkan QR hanya berisi tautan umum yang tidak dapat dicabut.</p>
              <button type="button" disabled={busy} className="min-h-12 rounded-xl border border-rose-300 px-4 text-rose-100"
                onClick={() => access === 'confirm' || access === 'unknown' ? void revoke() : setAccess('confirm')}>
                {busy ? 'Menunggu server…' : access === 'confirm' ? 'Ya, cabut akses sesi'
                  : access === 'unknown' ? 'Coba cabut lagi' : 'Cabut akses sesi'}
              </button>
              {access === 'confirm' && <button type="button" className="min-h-12 px-4" onClick={() => setAccess('hidden')} disabled={busy}>Batal</button>}
            </div>
          )}
          <button type="button" className="min-h-11 rounded-xl bg-teal-200 px-4 font-bold text-slate-950" disabled={busy} onClick={reset}>Bersihkan layar</button>
          <p className="text-sm text-slate-300">QR hanya membuka materi publik dan disembunyikan setelah dua menit, sedangkan membersihkan layar tidak menghapus catatan server.</p>
        </div>
      </div>
      <InstitutionalQuote />
    </section>
  )
}
