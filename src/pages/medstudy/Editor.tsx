import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore, uid } from '../../lib/store'
import { Card, SectionTitle, Button, Field, inputClass, SearchableSelect } from '../../components/ui'
import { IconBook, IconUpload, IconScissors, IconCheck } from '../../components/icons'
import { api, backendEnabled } from '../../lib/api'
import { modeRumahSakit } from '../../lib/governance/transkripKlinisBrowser'
import { simpanTeks } from '../../lib/unduh'
import { EDITOR_DRAFT_FILENAME, formatEditorDraft, editorSessionScope } from '../../domains/marketplace/engine/editorDraft'
import { validateMaterialPrice } from '../../domains/marketplace'
import type { Account, Material, MaterialCategory, ExamTrack } from '../../lib/types'

// English display labels for the stored (Indonesian) category/exam enum values.
const CAT_LABELS: Record<string, string> = { Catatan: 'Notes', Materi: 'Study Material', Jurnal: 'Journal', Artikel: 'Article' }
const EXAM_LABELS: Record<string, string> = { USMLE: 'USMLE', UKMPPD: 'UKMPPD', Umum: 'General' }

export function Editor() {
  const { account } = useStore()
  // A tab-local draft belongs only to the current account/session.
  const identity = account ? JSON.stringify([account.id, account.email, account.role, account.loggedAt]) : 'anonymous'
  return <BoundEditor key={identity} account={account} />
}

function BoundEditor({ account }: { account: Account | null }) {
  const [sessionCurrent] = useState(() => {
    const read = (key: string) => localStorage.getItem(key)
    const initial = editorSessionScope(read, account, backendEnabled)
    return () => initial !== null && editorSessionScope(read, account, backendEnabled) === initial
  })
  const [invalidated, setInvalidated] = useState(() => !sessionCurrent())
  const invalidate = () => setInvalidated(true)
  useEffect(() => {
    const check = () => { if (!sessionCurrent()) setInvalidated(true) }
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === 'panaceamed.session.v1' || event.key === 'pmd-token') check()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    check()
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [sessionCurrent])
  if (invalidated || !sessionCurrent()) return <Card><p role="alert">Session changed or is unavailable. The tab-local draft was cleared. Reopen the editor after signing in.</p></Card>
  return <MaterialEditor sessionCurrent={sessionCurrent} onInvalidated={invalidate} />
}

function MaterialEditor({ sessionCurrent, onInvalidated }: { sessionCurrent: () => boolean; onInvalidated: () => void }) {
  const { state, account, uploadMaterial } = useStore()
  const [title, setTitle] = useState('')
  const [specialty, setSpecialty] = useState('')
  const [category, setCategory] = useState<MaterialCategory>('Catatan')
  const [exam, setExam] = useState<ExamTrack>('UKMPPD')
  const [price, setPrice] = useState(6)
  const [body, setBody] = useState('')
  const [status, setStatus] = useState('')
  const [priceProblem, setPriceProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [profile, setProfile] = useState<'checking' | 'public' | 'restricted'>(backendEnabled ? 'checking' : 'public')
  useEffect(() => {
    if (!backendEnabled) return
    let active = true
    api.health().then(h => {
      if (active) setProfile(h.deploymentProfile === 'public' ? 'public' : 'restricted')
    }).catch(() => { if (active) setProfile('restricted') })
    return () => { active = false }
  }, [])
  const canExport = sessionCurrent() && profile === 'public' && !modeRumahSakit() && (!backendEnabled || Boolean(account))
  const completeDraft = Boolean(title.trim() && body.trim())
  const taRef = useRef<HTMLTextAreaElement>(null)

  function cutSelection() {
    const ta = taRef.current
    if (!ta) return
    const { selectionStart: s, selectionEnd: e } = ta
    if (s === e) return
    setBody(body.slice(0, s) + body.slice(e))
  }

  async function exportDraft() {
    if (!completeDraft || busy) return
    if (!sessionCurrent()) { onInvalidated(); return }
    // Enforce the current deployment policy inside the action as well as the UI.
    if (!canExport || modeRumahSakit()) { setStatus('Draft export is unavailable in this environment.'); return }
    setBusy(true)
    try {
      const result = await simpanTeks(formatEditorDraft({ title, specialty, category: CAT_LABELS[category], exam: EXAM_LABELS[exam], body }), EDITOR_DRAFT_FILENAME)
      const message = {
        dibagikan: 'Draft handed to the share sheet. Use approved storage.',
        diunduh: 'Draft download requested. Check that the file was saved.',
        dibuka: 'Draft opened in a new tab. Save it in approved storage.',
        dibatalkan: 'Export cancelled. Your draft is still here.',
        gagal: 'Export failed. Your draft is still here.',
      }[result]
      setStatus(message + ' Nothing was submitted for review.')
    } catch {
      setStatus('Export failed. Your draft is still here.')
    } finally { setBusy(false) }
  }

  function queueDemoMetadata() {
    if (!sessionCurrent()) { onInvalidated(); return }
    if (backendEnabled || modeRumahSakit() || !completeDraft) return
    const priceCheck = validateMaterialPrice(price)
    if (!priceCheck.ok) {
      setPriceProblem(priceCheck.problem)
      return
    }
    setPriceProblem('')
    const m: Material = {
      id: uid(),
      title: title.trim(),
      description: body.trim().slice(0, 160) + (body.length > 160 ? '…' : ''),
      category,
      exam,
      specialty: specialty.trim() || 'General',
      authorId: account?.email ?? state.currentUserId,
      authorName: account?.name ?? 'Author',
      fileType: 'Word',
      fileName: 'demo-metadata-only-no-file',
      priceTokens: priceCheck.priceTokens,
      status: 'pending-ai',
      createdAt: new Date().toISOString(),
      downloads: 0,
      rating: 0,
    }
    uploadMaterial(m)
    setStatus('Demo metadata queued locally. Full text remains in the editor; export it separately. No AI review, publication or payment occurred.')
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle
          icon={<IconBook size={20} />}
          title="Write Medical Material / Notes"
          subtitle="Prepare an unpublished educational draft. Live submission and verification are not available yet."
          right={!backendEnabled ? <Link to="/my-materials"><Button variant="outline">Demo materials →</Button></Link> : undefined}
        />
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Title"><input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Specialty / Topic"><input className={inputClass} value={specialty} onChange={(e) => setSpecialty(e.target.value)} /></Field>
          <Field label="Category">
            <SearchableSelect className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as MaterialCategory)}>
              {(['Catatan', 'Materi', 'Jurnal', 'Artikel'] as MaterialCategory[]).map((c) => <option key={c} value={c}>{CAT_LABELS[c]}</option>)}
            </SearchableSelect>
          </Field>
          <Field label="Exam Track">
            <SearchableSelect className={inputClass} value={exam} onChange={(e) => setExam(e.target.value as ExamTrack)}>
              {(['USMLE', 'UKMPPD', 'Umum'] as ExamTrack[]).map((c) => <option key={c} value={c}>{EXAM_LABELS[c]}</option>)}
            </SearchableSelect>
          </Field>
        </div>
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Material content (editor)</span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={cutSelection}><IconScissors size={14} /> Cut selection</Button>
            <span className="text-xs text-neutral-500">{body.length} characters</span>
          </div>
        </div>
        <textarea
          ref={taRef}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={12}
          placeholder="Write your notes/journal here… select text then 'Cut selection' to tidy it up."
          className="w-full resize-y rounded-xl border border-neutral-200 p-3 font-mono text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
        <div className="mt-3 flex flex-wrap items-end gap-3">
          {!backendEnabled && !modeRumahSakit() && <>
            <div className="w-32">
              <Field label="Price (PNC)"><input className={inputClass} type="number" min={0} value={Number.isNaN(price) ? '' : price} onChange={(e) => setPrice(e.target.value === '' ? NaN : Number(e.target.value))} /></Field>
              {priceProblem && <p role="alert" className="mt-1 text-xs font-semibold text-red-600">{priceProblem}</p>}
            </div>
            <Button onClick={queueDemoMetadata} disabled={!completeDraft}>Queue demo metadata</Button>
          </>}
          <Button onClick={exportDraft} disabled={!completeDraft || !canExport || busy}><IconUpload size={16} /> Export draft (.txt)</Button>
          {status && <p role="status" className="text-sm text-neutral-600 dark:text-neutral-300">{status}</p>}
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-neutral-500">
          <IconCheck size={12} className="text-brand" /> {backendEnabled ? 'Draft text stays in this tab; export before leaving or changing your session. ' : 'Demo queue stores metadata on this browser, not a full document. Export the draft separately. '}Do not include identifiable patient information. No automatic AI upload or clinical review.
        </p>
        {!canExport && <p role="status" className="mt-2 text-xs text-amber-700 dark:text-amber-300">{profile === 'checking' ? 'Checking export policy…' : 'Local draft export is unavailable under the current deployment policy.'}</p>}
      </Card>
    </div>
  )
}
