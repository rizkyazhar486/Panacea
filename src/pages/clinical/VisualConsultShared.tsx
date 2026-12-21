import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, type VisualConsultPublicView } from '../../lib/api'
import { barisAsal } from '../../lib/organModels'
import { visualConsultModel } from '../../lib/clinical/visualConsultModel'
import { VISUAL_CONSULT_LIMITS, visualConsultErrorText } from '../../lib/clinical/visualConsultUi'

const OrganModel3D = lazy(() => import('../../components/OrganModel3D'))

// Visual Consultation, patient side. Opened from the doctor's link or QR, with
// no sign-in. It shows only what the doctor approved, the organ in 3D, and the
// three teach-back questions whose answers go back to that doctor.

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; view: VisualConsultPublicView }

export function VisualConsultShared() {
  const { token = '' } = useParams()
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) {
    return <p role="alert">{visualConsultErrorText('not_found_or_expired')}</p>
  }
  // A new link must never inherit the previous recipient's answers or status.
  return <Consultation key={token} token={token} />
}

function Consultation({ token }: { token: string }) {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [sendError, setSendError] = useState('')

  useEffect(() => {
    let generation = 0
    const refresh = async () => {
      const current = ++generation
      setLoad({ state: 'loading' })
      // Skip a discarded mount before spending a public request.
      await Promise.resolve()
      if (generation !== current) return
      try {
        const view = await api.getSharedVisualConsult(token)
        if (generation === current) setLoad({ state: 'ready', view })
      } catch (e) {
        if (generation !== current) return
        setAnswers({})
        setLoad({ state: 'error', message: visualConsultErrorText(e) })
      }
    }
    const visibility = () => {
      if (document.hidden) {
        generation++
        setLoad({ state: 'loading' })
      } else void refresh()
    }
    document.addEventListener('visibilitychange', visibility)
    visibility()
    return () => {
      generation++
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [token])

  // Recheck long-lived links in chunks below the browser timer limit.
  useEffect(() => {
    if (load.state !== 'ready') return
    const remaining = Date.parse(load.view.expiresAt ?? '') - Date.now()
    const expire = () => {
      setAnswers({})
      setLoad({ state: 'error', message: visualConsultErrorText('not_found_or_expired') })
    }
    if (!Number.isFinite(remaining) || remaining <= 0) { expire(); return }
    const timer = window.setTimeout(() => {
      if (Date.parse(load.view.expiresAt!) <= Date.now()) expire()
      else setLoad({ ...load })
    }, Math.min(remaining, 2147483647))
    return () => window.clearTimeout(timer)
  }, [load])

  const model = useMemo(() => (load.state === 'ready' ? visualConsultModel(load.view.organ.key) : undefined), [load])

  if (load.state === 'loading') return <p className="py-10 text-center text-sm text-neutral-500">Memuat materi dari dokter Anda…</p>
  if (load.state === 'error') {
    return (
      <div role="alert" className="mx-auto max-w-xl rounded-2xl border border-neutral-200 p-6 text-sm dark:border-white/10">
        {load.message}
      </div>
    )
  }

  const { view } = load
  const allAnswered = view.teachBack.every((p) => (answers[p.id] ?? '').trim().length > 0)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSending(true); setSendError('')
    try {
      await api.submitVisualConsultTeachBack(token, view.teachBack.map((p) => ({ promptId: p.id, text: (answers[p.id] ?? '').trim() })))
      setSent(true)
    } catch (e) {
      setSendError(visualConsultErrorText(e))
    } finally {
      setSending(false)
    }
  }

  return (
    <article className="mx-auto max-w-3xl space-y-6" data-testid="visual-consult-shared">
      <header className="space-y-1">
        <p className="text-xs font-bold uppercase tracking-wide text-emerald-600">
          {view.organ.label}{view.organ.system ? ` · ${view.organ.system}` : ''}
        </p>
        <h1 className="text-2xl font-black tracking-tight">{view.condition}</h1>
        <p className="text-xs text-neutral-500">
          Disetujui oleh {view.approvedBy}
          {view.approvedAt ? `, ${new Date(view.approvedAt).toLocaleDateString('id-ID')}` : ''}
          {view.expiresAt ? `. Berlaku sampai ${new Date(view.expiresAt).toLocaleDateString('id-ID')}.` : '.'}
        </p>
      </header>

      {model && (
        <figure className="space-y-1">
          <Suspense fallback={<div className="h-[300px] rounded-2xl bg-neutral-100 dark:bg-white/5" />}>
            <OrganModel3D organ={model} />
          </Suspense>
          <figcaption className="text-[11px] text-neutral-500">Model rujukan, bukan gambar tubuh Anda. {barisAsal(model)}</figcaption>
        </figure>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-black">Penjelasan dari dokter</h2>
        <p className="whitespace-pre-line text-sm leading-relaxed">{view.summary}</p>
      </section>

      {view.medications.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-black">Contoh obat dalam materi edukasi</h2>
          <ul className="space-y-1 text-sm">
            {view.medications.map((m) => (
              <li key={`${m.name}-${m.mechanism}`}><strong>{m.name}</strong>: {m.mechanism}</li>
            ))}
          </ul>
        </section>
      )}

      {view.procedures.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-black">Contoh tindakan dalam materi edukasi</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {view.procedures.map((p) => <li key={p}>{p}</li>)}
          </ul>
        </section>
      )}

      <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{view.notice}</p>

      <section className="space-y-3 border-t border-neutral-200 pt-4 dark:border-white/10">
        <h2 className="text-sm font-black">Cek pemahaman Anda</h2>
        {sent ? (
          <p role="status" className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
            Terima kasih. Jawaban Anda sudah dikirim ke dokter Anda.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1 text-xs text-neutral-500">
              <p>Gunakan jawaban fiktif saja. Jangan tulis data pribadi atau kesehatan.</p>
              <p>Siapa pun yang memiliki tautan ini dapat mengirim jawaban. Materi ini bukan formulir persetujuan tindakan.</p>
            </div>
            {view.teachBack.map((p) => (
              <label key={p.id} className="block text-sm font-bold">
                {p.prompt}
                <textarea
                  required
                  rows={3}
                  maxLength={VISUAL_CONSULT_LIMITS.answerChars}
                  value={answers[p.id] ?? ''}
                  onChange={(e) => setAnswers((a) => ({ ...a, [p.id]: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-transparent px-3 py-2 text-sm font-normal outline-none focus:border-emerald-500 dark:border-white/15"
                />
              </label>
            ))}
            <button
              type="submit"
              disabled={!allAnswered || sending}
              className="min-h-[44px] rounded-full bg-emerald-600 px-5 text-sm font-extrabold text-white disabled:opacity-50"
            >
              {sending ? 'Mengirim…' : 'Kirim jawaban ke dokter'}
            </button>
            {sendError && <p role="alert" className="text-xs font-bold text-red-600">{sendError}</p>}
          </form>
        )}
      </section>
    </article>
  )
}

export default VisualConsultShared
