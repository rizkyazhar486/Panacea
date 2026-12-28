// Bagian layar operasi yang menyangkut wewenang dan centang keselamatan. Semua centang mulai kosong.
import { useCallback, useEffect, useState } from 'react'
import { authorityState, parseAuthorities, parseAuthorization, reasonText, surgeryErrorText, type AuthorityRow, type TickItem } from '../model/surgicalAuthority'

const KOTAK = 'mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal dark:border-white/15 dark:bg-slate-950'
const TOMBOL = 'min-h-[44px] rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white disabled:opacity-40'
const TOMBOL2 = 'min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white'

/** Centang yang harus diisi orangnya sendiri. Tombol baru aktif setelah semua butir wajib dicentang. */
export function TickForm({ title, items, submitLabel, onSubmit, requireAll = true, reasonLabel }: {
  title: string; items: readonly TickItem[]; submitLabel: string; requireAll?: boolean; reasonLabel?: string
  onSubmit: (ticked: string[], reason: string) => Promise<void>
}) {
  const [centang, setCentang] = useState<string[]>([])
  const [alasan, setAlasan] = useState('')
  const [busy, setBusy] = useState(false)
  const sisa = items.length - centang.length
  return (
    <fieldset className="w-full space-y-1 rounded-lg border border-slate-300 p-3 dark:border-white/15">
      <legend className="px-1 text-xs font-extrabold">{title}</legend>
      {items.map((i) => (
        <label key={i.id} className="flex min-h-[44px] items-center gap-2 text-xs">
          <input type="checkbox" className="h-5 w-5 shrink-0" checked={centang.includes(i.id)} onChange={(e) => setCentang((x) => (e.target.checked ? [...x, i.id] : x.filter((y) => y !== i.id)))} />
          {i.label}
        </label>
      ))}
      {reasonLabel && <label className="block text-xs font-bold">{reasonLabel}<textarea rows={2} maxLength={1000} value={alasan} onChange={(e) => setAlasan(e.target.value)} className={`${KOTAK} py-2`} /></label>}
      {requireAll && sisa > 0 && <p className="text-xs text-slate-600 dark:text-slate-300">{sisa} still to confirm.</p>}
      <button type="button" className={TOMBOL} disabled={busy || (requireAll && sisa > 0)} onClick={async () => { setBusy(true); try { await onSubmit(centang, alasan.trim()) } finally { setBusy(false) } }}>{submitLabel}</button>
    </fieldset>
  )
}

/** Apa yang belum terverifikasi pada jadwal ini. Jadwal lama tanpa catatan disebut belum pernah diperiksa. */
export function AuthorizationNote({ value }: { value: unknown }) {
  const a = parseAuthorization(value)
  if (!a) return <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">Authority was never checked for this case.</p>
  if (!a.reasons.length) return <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Surgeon, anaesthetist and hospital authority on record.</p>
  return (
    <div className="mt-1 text-xs text-amber-800 dark:text-amber-200">
      <p className="font-bold">{a.decision === 'EMERGENCY_BREAK_GLASS' ? 'Emergency, with items not verified:' : 'Not verified:'}</p>
      <ul className="list-disc pl-4">{a.reasons.map((r) => <li key={r}>{reasonText(r)}</li>)}</ul>
      {a.reviewEventId && <p>Another doctor has to review this decision.</p>}
    </div>
  )
}

const KOSONG = { kind: 'surgeon', subjectId: '', procedures: '', documentRef: '', decidedBy: '', validFrom: '', expiresAt: '' }
type Request = <T>(path: string, init?: RequestInit) => Promise<T>

export function AuthorityPanel({ request, canRecord }: { request: Request; canRecord: boolean }) {
  const [baris, setBaris] = useState<AuthorityRow[] | 'loading' | 'error'>('loading')
  const [isi, setIsi] = useState(KOSONG)
  const [cabut, setCabut] = useState<{ id: string; reason: string } | null>(null)
  const [pesan, setPesan] = useState('')
  const [busy, setBusy] = useState(false)
  const muat = useCallback(async () => {
    try { setBaris(parseAuthorities(await request('/api/orchestration/authorities')) ?? 'error') } catch { setBaris('error') }
  }, [request])
  useEffect(() => { void muat() }, [muat])
  const kirim = async (path: string, body: unknown, selesai: () => void) => {
    setBusy(true); setPesan('')
    try { await request(path, { method: 'POST', body: JSON.stringify(body) }); selesai() }
    catch (e) { setPesan(surgeryErrorText(e instanceof Error ? e.message : 'unknown')) }
    finally { await muat(); setBusy(false) }
  }
  const set = (k: keyof typeof KOSONG) => (e: { target: { value: string } }) => setIsi((x) => ({ ...x, [k]: e.target.value }))
  const fasilitas = isi.kind === 'surgical-facility'
  const simpan = () => kirim('/api/orchestration/authorities', {
    organizationId: 'default', kind: isi.kind, subjectId: isi.subjectId.trim(), documentRef: isi.documentRef, decidedBy: isi.decidedBy, validFrom: isi.validFrom, expiresAt: isi.expiresAt,
    procedures: isi.procedures.split('\n').map((p) => p.trim()).filter(Boolean),
  }, () => { setIsi(KOSONG); setPesan('Recorded.') })
  return (
    <details className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
      <summary className="min-h-[44px] cursor-pointer py-3 text-sm font-extrabold">Who may operate</summary>
      <p className="text-xs text-slate-600 dark:text-slate-300">What the hospital decided, as recorded by the owner. PanaceaMed does not check that a document is genuine.</p>
      {baris === 'loading' && <p className="mt-2 text-xs">Loading…</p>}
      {baris === 'error' && <div role="alert" className="mt-2 text-xs"><p>Records could not be loaded, so do not assume there are none.</p><button type="button" className={`${TOMBOL2} mt-1`} onClick={() => void muat()}>Try again</button></div>}
      {Array.isArray(baris) && !baris.length && <p className="mt-2 text-xs">Nothing recorded yet. Planned operations will be refused until it is.</p>}
      {Array.isArray(baris) && <ul className="mt-2 space-y-2">{baris.map((r) => (
        <li key={r.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-white/10">
          <p className="break-words font-bold">{r.kind === 'surgical-facility' ? `Hospital ${r.organizationId}` : `${r.kind === 'surgeon' ? 'Surgeon' : 'Anaesthetist'} ${r.subjectId}`}</p>
          <p className="break-words">{r.procedures === 'all' ? 'All procedures' : r.procedures.join(', ')}</p>
          <p className="break-words">{authorityState(r, Date.now())} · {r.documentRef}, {r.decidedBy} · until {r.expiresAt.slice(0, 10)}</p>
          {canRecord && !r.revoked && (cabut?.id === r.id ? (
            <div className="mt-2 space-y-2">
              <label className="block font-bold">Reason for revoking<input value={cabut.reason} maxLength={1000} onChange={(e) => setCabut({ id: r.id, reason: e.target.value })} className={KOTAK} /></label>
              <button type="button" className={TOMBOL} disabled={busy || !cabut.reason.trim()} onClick={() => void kirim(`/api/orchestration/authorities/${encodeURIComponent(r.id)}/revoke`, { reason: cabut.reason }, () => setCabut(null))}>Revoke now</button>{' '}
              <button type="button" className={TOMBOL2} onClick={() => setCabut(null)}>Keep it</button>
            </div>
          ) : <button type="button" className={`${TOMBOL2} mt-2`} onClick={() => setCabut({ id: r.id, reason: '' })}>Revoke</button>)}
        </li>
      ))}</ul>}
      {canRecord && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-bold">Type<select value={isi.kind} onChange={set('kind')} className={KOTAK}><option value="surgeon">Surgeon</option><option value="anesthesiologist">Anaesthetist</option><option value="surgical-facility">Hospital</option></select></label>
          {!fasilitas && <label className="block text-xs font-bold">Doctor account ID<input value={isi.subjectId} onChange={set('subjectId')} className={KOTAK} /></label>}
          <label className="block text-xs font-bold sm:col-span-2">Procedures, one per line, exactly as scheduled<textarea rows={3} value={isi.procedures} onChange={set('procedures')} className={`${KOTAK} py-2`} /></label>
          <label className="block text-xs font-bold">Document number<input value={isi.documentRef} maxLength={300} onChange={set('documentRef')} className={KOTAK} /></label>
          <label className="block text-xs font-bold">Decided by<input value={isi.decidedBy} maxLength={300} onChange={set('decidedBy')} placeholder="e.g., Credentials committee" className={KOTAK} /></label>
          <label className="block text-xs font-bold">Valid from<input type="date" value={isi.validFrom} onChange={set('validFrom')} className={KOTAK} /></label>
          <label className="block text-xs font-bold">Valid until<input type="date" value={isi.expiresAt} onChange={set('expiresAt')} className={KOTAK} /></label>
          <div className="sm:col-span-2"><button type="button" className={TOMBOL} disabled={busy} onClick={() => void simpan()}>Record authority</button></div>
        </div>
      )}
      {pesan && <p role="status" className="mt-2 text-xs font-semibold">{pesan}</p>}
    </details>
  )
}
