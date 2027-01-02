import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  api,
  type VisualConsultOrgan,
  type VisualConsultPrompt,
  type VisualConsultSession,
} from '../../lib/api'
import {
  VISUAL_CONSULT_LIMITS,
  groupOrgansBySystem,
  parseMedicationLines,
  parseProcedureLines,
  qrPath,
  visualConsultErrorText,
  visualConsultShareUrl,
} from '../../lib/clinical/visualConsultUi'

// Visual Consultation, doctor side. The doctor writes the explanation, approves
// it (the MD gate), and only then gets a 30-day link and QR for the patient.
// Nothing is shared while a session is a draft.

const FIELD = 'mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none focus:border-emerald-400'
const BUTTON = 'min-h-[44px] rounded-full px-4 text-xs font-extrabold transition disabled:opacity-50'

function ShareQr({ url }: { url: string }) {
  const [grid, setGrid] = useState<{ size: number; d: string } | null>(null)
  useEffect(() => {
    let live = true
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const qr = qrcode(0, 'M')
      qr.addData(url)
      qr.make()
      const size = qr.getModuleCount()
      if (live) setGrid({ size, d: qrPath((r, c) => qr.isDark(r, c), size) })
    })
    return () => { live = false }
  }, [url])
  if (!grid) return <div className="h-40 w-40 rounded-xl bg-white/10" aria-hidden="true" />
  return (
    <svg
      role="img"
      aria-label="Kode QR tautan pasien"
      viewBox={`-2 -2 ${grid.size + 4} ${grid.size + 4}`}
      className="h-40 w-40 rounded-xl bg-white"
      shapeRendering="crispEdges"
    >
      <path d={grid.d} fill="#000" />
    </svg>
  )
}

function SessionCard({
  session,
  organs,
  prompts,
  onChange,
}: {
  session: VisualConsultSession
  organs: VisualConsultOrgan[]
  prompts: VisualConsultPrompt[]
  onChange: (next: VisualConsultSession) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [educationOnly, setEducationOnly] = useState(false)
  const organ = organs.find((o) => o.organKey === session.organKey)
  const url = session.status === 'approved' && session.shareToken
    ? visualConsultShareUrl(window.location.origin, session.shareToken)
    : ''
  const expired = session.expiresAt ? new Date(session.expiresAt).getTime() <= Date.now() : false

  const run = async (fn: () => Promise<VisualConsultSession>) => {
    setBusy(true); setError('')
    try { onChange(await fn()) } catch (e) { setError(visualConsultErrorText(e)) } finally { setBusy(false) }
  }

  const review = async (responseId: string, understood: boolean) => {
    setBusy(true); setError('')
    try {
      const r = await api.reviewVisualConsultResponse(session.id, responseId, understood)
      onChange({ ...session, responses: session.responses.map((x) => (x.id === responseId ? r.response : x)) })
    } catch (e) { setError(visualConsultErrorText(e)) } finally { setBusy(false) }
  }

  return (
    <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-4" data-testid="visual-consult-session">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-black text-white">{session.condition}</h4>
        <span className="text-[11px] font-bold text-white/60">
          {organ ? `${organ.labelId} · ${organ.system}` : session.organKey} ·{' '}
          {session.status === 'draft' ? 'Draf, belum dibagikan' : session.status === 'revoked' ? 'Tautan dicabut' : expired ? 'Tautan kedaluwarsa' : 'Disetujui'}
        </span>
      </header>
      <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-white/75">{session.summary}</p>

      {session.status === 'draft' && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex w-full items-center gap-2 text-sm">
            <input type="checkbox" checked={educationOnly} onChange={event => setEducationOnly(event.target.checked)} />
            Saya sudah memeriksa materi ini. Isinya hanya contoh fiktif tanpa data pasien.
          </label>
          <button
            type="button"
            disabled={busy || !educationOnly}
            onClick={() => run(async () => (await api.approveVisualConsult(session.id)).session)}
            className={`${BUTTON} bg-emerald-500 text-black hover:bg-emerald-400`}
          >
            Setujui dan buat tautan
          </button>
          <span className="text-[11px] text-white/55">Setelah disetujui, isi tidak bisa diubah. Tautan berlaku 30 hari.</span>
        </div>
      )}

      {url && !expired && (
        <div className="mt-3 flex flex-wrap items-start gap-4">
          <ShareQr url={url} />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="break-all rounded-lg bg-black/30 px-2 py-1 font-mono text-[11px] text-emerald-300">{url}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => { setCopied(false); setError(''); void Promise.resolve().then(() => navigator.clipboard.writeText(url)).then(() => setCopied(true)).catch(() => setError('Tautan gagal disalin. Pilih dan salin teks tautan secara manual.')) }}
                className={`${BUTTON} border border-white/20 text-white hover:border-emerald-400`}
              >
                {copied ? 'Tersalin' : 'Salin tautan'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => run(async () => (await api.revokeVisualConsult(session.id)).session)}
                className={`${BUTTON} border border-red-400/40 text-red-200 hover:border-red-400`}
              >
                Cabut tautan
              </button>
            </div>
            {session.expiresAt && (
              <p className="text-[11px] text-white/55">Berlaku sampai {new Date(session.expiresAt).toLocaleDateString('id-ID')}.</p>
            )}
          </div>
        </div>
      )}

      {session.responses.length > 0 && (
        <section className="mt-4 space-y-3 border-t border-white/10 pt-3">
          <h5 className="text-[11px] font-black uppercase tracking-wide text-white/60">Jawaban teach-back pasien</h5>
          {session.responses.map((resp) => (
            <div key={resp.id} className="rounded-xl bg-black/20 p-3">
              <p className="text-[11px] text-white/50">{new Date(resp.at).toLocaleString('id-ID')}</p>
              <dl className="mt-1 space-y-1">
                {resp.answers.map((a) => (
                  <div key={a.promptId}>
                    <dt className="text-[11px] font-bold text-white/60">{prompts.find((p) => p.id === a.promptId)?.prompt ?? a.promptId}</dt>
                    <dd className="whitespace-pre-line text-xs text-white/85">{a.text}</dd>
                  </div>
                ))}
              </dl>
              {resp.review ? (
                <p className="mt-2 text-[11px] font-bold text-emerald-300">
                  {resp.review.understood ? 'Ditandai sudah paham' : 'Ditandai perlu dijelaskan ulang'}
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => review(resp.id, true)} className={`${BUTTON} border border-emerald-400/40 text-emerald-200`}>
                    Sudah paham
                  </button>
                  <button type="button" disabled={busy} onClick={() => review(resp.id, false)} className={`${BUTTON} border border-amber-400/40 text-amber-200`}>
                    Perlu dijelaskan ulang
                  </button>
                </div>
              )}
            </div>
          ))}
        </section>
      )}
      {error && <p role="alert" className="mt-2 text-xs font-bold text-red-300">{error}</p>}
    </article>
  )
}

export function VisualConsultWorkbench() {
  const [organs, setOrgans] = useState<VisualConsultOrgan[]>([])
  const [prompts, setPrompts] = useState<VisualConsultPrompt[]>([])
  const [sessions, setSessions] = useState<VisualConsultSession[]>([])
  const [loadError, setLoadError] = useState('')
  const [organKey, setOrganKey] = useState('')
  const [condition, setCondition] = useState('')
  const [summary, setSummary] = useState('')
  const [meds, setMeds] = useState('')
  const [procedures, setProcedures] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const [cat, list] = await Promise.all([api.getVisualConsultCatalog(), api.listVisualConsults()])
      setOrgans(cat.organs)
      setPrompts(cat.teachBack)
      setSessions([...list.sessions].sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
      setLoadError('')
    } catch (e) {
      setLoadError(visualConsultErrorText(e))
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const groups = useMemo(() => groupOrgansBySystem(organs), [organs])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setFormError('')
    const m = parseMedicationLines(meds)
    if (!m.ok) {
      setFormError(m.reason === 'too_many'
        ? 'Paling banyak 12 obat.'
        : `Obat baris ${m.line}: tulis "Nama — kegunaannya", paling banyak 300 huruf per bagian.`)
      return
    }
    const p = parseProcedureLines(procedures)
    if (!p.ok) {
      setFormError(p.reason === 'too_many' ? 'Paling banyak 12 tindakan.' : `Tindakan baris ${p.line} terlalu panjang.`)
      return
    }
    setSaving(true)
    try {
      const r = await api.createVisualConsult({ organKey, condition: condition.trim(), summary: summary.trim(), medications: m.items, procedures: p.items })
      setSessions((xs) => [r.session, ...xs])
      setCondition(''); setSummary(''); setMeds(''); setProcedures('')
    } catch (e) {
      setFormError(visualConsultErrorText(e))
    } finally {
      setSaving(false)
    }
  }

  if (loadError) return <p role="alert" className="py-3 text-xs font-bold text-red-300">{loadError}</p>

  return (
    <div className="space-y-4 border-t border-white/10 pt-3" data-testid="visual-consult-workbench">
      <p className="text-[11px] leading-snug text-white/65">
        Demo edukasi umum. Siapa pun yang memiliki tautan atau kode QR dapat membaca materi dan mengirim jawaban.
        Gunakan contoh fiktif saja. Jangan masukkan data pasien atau instruksi pengobatan individual.
      </p>

      <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-white/10 p-4 sm:grid-cols-2">
        <label className="text-[11px] font-bold text-white/70">
          Organ
          <select required value={organKey} onChange={(e) => setOrganKey(e.target.value)} className={FIELD}>
            <option value="">Pilih organ</option>
            {groups.map((g) => (
              <optgroup key={g.system} label={g.system}>
                {g.organs.map((o) => <option key={o.organKey} value={o.organKey}>{o.labelId}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-bold text-white/70">
          Kondisi
          <input
            required
            maxLength={VISUAL_CONSULT_LIMITS.conditionChars}
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
            placeholder="Contoh: Gagal jantung"
            className={FIELD}
          />
        </label>
        <label className="text-[11px] font-bold text-white/70 sm:col-span-2">
          Penjelasan untuk pasien
          <textarea
            required
            rows={5}
            maxLength={VISUAL_CONSULT_LIMITS.summaryChars}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className={FIELD}
          />
        </label>
        <label className="text-[11px] font-bold text-white/70">
          Obat, satu per baris: Nama — kegunaannya
          <textarea rows={4} value={meds} onChange={(e) => setMeds(e.target.value)} className={FIELD} />
        </label>
        <label className="text-[11px] font-bold text-white/70">
          Tindakan atau anjuran, satu per baris
          <textarea rows={4} value={procedures} onChange={(e) => setProcedures(e.target.value)} className={FIELD} />
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={saving} className={`${BUTTON} bg-white text-black hover:bg-emerald-200`}>
            {saving ? 'Menyimpan…' : 'Simpan draf'}
          </button>
          {formError && <p role="alert" className="text-xs font-bold text-red-300">{formError}</p>}
        </div>
      </form>

      <section className="space-y-3" aria-label="Sesi Visual Consultation">
        {sessions.length === 0 ? (
          <p className="text-xs text-white/55">Belum ada sesi.</p>
        ) : (
          sessions.map((s) => (
            <SessionCard
              key={s.id}
              session={s}
              organs={organs}
              prompts={prompts}
              onChange={(next) => setSessions((xs) => xs.map((x) => (x.id === next.id ? next : x)))}
            />
          ))
        )}
      </section>
    </div>
  )
}

export default VisualConsultWorkbench
