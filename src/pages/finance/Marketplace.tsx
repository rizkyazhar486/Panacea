import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore, uid } from '../../lib/store'
import { Card, SectionTitle, Badge, Button, Field, inputClass, SearchableSelect } from '../../components/ui'
import { IconStore, IconUpload, IconToken, IconBook, IconShield, IconCheck } from '../../components/icons'
import { backendEnabled } from '../../lib/api'
import { modeRumahSakit } from '../../lib/governance/transkripKlinisBrowser'
import { ButtonGroup } from '../../components/Carousel'
import { simpanTeks } from '../../lib/unduh'
import { validateMaterialPrice } from '../../domains/marketplace'
import type { Material, MaterialCategory, ExamTrack, FileType } from '../../lib/types'

const EXAMS: (ExamTrack | 'Semua')[] = ['Semua', 'USMLE', 'UKMPPD', 'Umum']
const CATS: (MaterialCategory | 'Semua')[] = ['Semua', 'Catatan', 'Materi', 'Jurnal', 'Artikel']
const EXAM_LABELS: Record<string, string> = { Semua: 'All', USMLE: 'USMLE', UKMPPD: 'UKMPPD', Umum: 'General' }
const CAT_LABELS: Record<string, string> = { Semua: 'All', Catatan: 'Notes', Materi: 'Study Material', Jurnal: 'Journal', Artikel: 'Article' }

function fileTypeFromName(name: string): FileType {
  const n = name.toLowerCase()
  if (n.endsWith('.pdf')) return 'PDF'
  if (n.endsWith('.ppt') || n.endsWith('.pptx')) return 'PowerPoint'
  return 'Word'
}

async function downloadDemoSummary(m: Material) {
  if (backendEnabled || modeRumahSakit()) return 'gagal' as const
  const summary = [
    'PANACEAMED — DEMO SUMMARY ONLY',
    'Not the original file, an independently verified document, a real purchase or a license.',
    '', m.title,
    `Category: ${CAT_LABELS[m.category] ?? m.category} · ${EXAM_LABELS[m.exam] ?? m.exam} · ${m.specialty}`,
    '', m.description,
  ].join('\n')
  return simpanTeks(summary, 'panaceamed-demo-reference-summary.txt')
}

export function Marketplace() {
  const { state, account, buyMaterial, uploadMaterial, buySubscription, setAuthorSubPrice, subscribeAuthor } = useStore()
  const buyerId = account?.email ?? 'guest@panaceamed.id'
  const subActive = (authorEmail: string) => {
    const exp = state.authorSubs[authorEmail]
    return !!exp && new Date(exp) > new Date()
  }
  const [exam, setExam] = useState<(typeof EXAMS)[number]>('Semua')
  const [cat, setCat] = useState<(typeof CATS)[number]>('Semua')
  const [toast, setToast] = useState('')

  // Material upload, review, delivery and purchases are still local demo state.
  const demoMaterials = !backendEnabled && !modeRumahSakit()
  const listed = demoMaterials ? state.materials.filter(
    (m) =>
      m.status === 'verified' &&
      (exam === 'Semua' || m.exam === exam) &&
      (cat === 'Semua' || m.category === cat),
  ) : []

  function notify(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(''), 2600)
  }

  function buy(m: Material) {
    if (backendEnabled || modeRumahSakit()) return
    const res = buyMaterial(m.id)
    notify(res.ok ? `Demo purchase recorded for “${m.title}”; no real payment.` : res.reason ?? 'Failed.')
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-xl bg-ink px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* AI Longevity subscription */}
      {(() => {
        const active = !!state.longevitySubExpires && new Date(state.longevitySubExpires) > new Date()
        const daysLeft = state.longevitySubExpires ? Math.max(0, Math.ceil((new Date(state.longevitySubExpires).getTime() - Date.now()) / 86400000)) : 0
        return (
          <Card className="!p-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-br from-brand to-brand-dark p-5 text-white">
              <div>
                <div className="flex items-center gap-2">
                  <IconShield size={20} />
                  <h3 className="text-lg font-extrabold">AI Longevity Subscription</h3>
                  {active && <Badge tone="neutral">Active · {daysLeft} days</Badge>}
                </div>
                <p className="mt-1 max-w-lg text-sm text-white/90">
                  Unlock AI-powered Longevity Scores in the Nutrition & Calories menu. Valid for 30 days, renew monthly.
                </p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-extrabold">Rp49.000<span className="text-sm font-medium text-white/90">/30 days</span></div>
                <Button variant="outline" className="tombol-di-hijau mt-1" onClick={async () => { const r = await buySubscription('plus'); notify(r.ok ? (active ? 'Plus extended by 30 days. 49 PNC was charged.' : 'Plus is active for 30 days. 49 PNC was charged.') : r.reason ?? 'Payment failed.') }}>
                  {active ? 'Renew' : 'Subscribe Now'}
                </Button>
              </div>
            </div>
          </Card>
        )
      })()}

      <Card>
        <SectionTitle
          icon={<IconStore size={20} />}
          title="Medical Reference Hub"
          subtitle={demoMaterials ? 'Offline demo only: sample metadata and simulated transactions, not real publication.' : 'Live reference publishing and purchases are paused until server-backed verification and delivery are available.'}
          right={
            <span className="flex items-center gap-1.5 rounded-xl bg-ink px-3 py-1.5 text-sm font-bold text-white">
              <IconToken size={16} className="text-brand" /> {state.wallet.balance} PNC
            </span>
          }
        />
        {!demoMaterials && <div role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          Live reference marketplace paused. No material will be uploaded, verified, sold, or delivered from local state.
          {' '}<Link className="font-semibold underline" to="/editor">Prepare an unpublished draft</Link>.
        </div>}
        {demoMaterials && <div className="flex flex-wrap items-center gap-3">
          <ButtonGroup value={exam} options={EXAMS.map((e) => ({ id: e, label: EXAM_LABELS[e] ?? e }))} onChange={setExam} />
          <ButtonGroup value={cat} options={CATS.map((c) => ({ id: c, label: CAT_LABELS[c] ?? c }))} onChange={setCat} />
        </div>}
      </Card>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {listed.map((m) => {
          const subbed = subActive(m.authorId)
          const owned = state.ownedMaterialIds.includes(m.id) || subbed
          const subPrice = state.authorSubPrices[m.authorId] ?? 0
          return (
            <Card key={m.id} className="flex flex-col">
              <div className="mb-2 flex items-center gap-2">
                <Badge tone="brand">{EXAM_LABELS[m.exam] ?? m.exam}</Badge>
                <Badge tone="neutral">{CAT_LABELS[m.category] ?? m.category}</Badge>
                <span className="ml-auto rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-bold text-neutral-500">
                  {m.fileType}
                </span>
              </div>
              <h3 className="font-bold leading-tight">{m.title}</h3>
              <p className="mt-1 line-clamp-3 text-sm text-neutral-500">{m.description}</p>
              <div className="mt-3 flex items-center gap-1.5 text-xs text-neutral-500">
                <IconShield size={13} className="text-brand" />
                Demo review status · {m.specialty}
              </div>
              <div className="mt-1 text-xs text-neutral-500">
                by {m.authorName} · ★ {m.rating || '—'} · {m.downloads}× downloaded
                {subbed && <span className="ml-1 font-semibold text-brand-dark">· subscription active</span>}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-neutral-100 pt-3">
                <span>
                  <span className="flex items-center gap-1 text-lg font-extrabold">
                    <IconToken size={16} className="text-brand" />
                    {m.priceTokens}
                    <span className="text-xs font-medium text-neutral-500">PNC</span>
                  </span>
                  <span className="text-[10px] text-neutral-500">
                    Author receives {Math.max(0, m.priceTokens - 5)} · platform fee 5 PNC
                  </span>
                </span>
                {owned ? (
                  <Button variant="outline" onClick={async () => {
                    try {
                      const result = await downloadDemoSummary(m)
                      if (result === 'gagal') notify('Demo summary export failed.')
                      else if (result !== 'dibatalkan') notify('Demo summary export requested. No material or license was delivered.')
                    } catch { notify('Demo summary export failed.') }
                  }}>
                    <IconCheck size={14} /> Download demo summary
                  </Button>
                ) : (
                  <Button onClick={() => buy(m)}>Demo buy {m.priceTokens} PNC</Button>
                )}
              </div>
              {!owned && subPrice > 0 && m.authorId !== buyerId && (
                <button
                  onClick={() => { if (backendEnabled || modeRumahSakit()) return; const r = subscribeAuthor(m.authorId); notify(r.ok ? `Demo subscription recorded for ${m.authorName}; no real payment.` : r.reason ?? 'Failed.') }}
                  className="mt-2 w-full rounded-xl border border-brand bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-dark hover:bg-brand-100"
                >
                  Demo author subscription · {subPrice} PNC/mo
                </button>
              )}
            </Card>
          )
        })}
        {demoMaterials && listed.length === 0 && (
          <Card className="md:col-span-2 lg:col-span-3 text-center text-sm text-neutral-500">
            No materials match this filter.
          </Card>
        )}
      </div>

      {demoMaterials && <UploadPanel
        onUpload={(m) => {
          if (backendEnabled || modeRumahSakit()) return
          uploadMaterial(m)
          notify('Demo metadata queued locally — no file upload, AI review or publication occurred.')
        }}
        authorId={buyerId}
        authorName={account?.name ?? 'Me'}
        subPrice={state.authorSubPrices[buyerId] ?? 0}
        onSubPrice={(p) => { if (!backendEnabled && !modeRumahSakit()) setAuthorSubPrice(buyerId, p) }}
      />}
    </div>
  )
}

function UploadPanel({
  onUpload,
  authorId,
  authorName,
  subPrice,
  onSubPrice,
}: {
  onUpload: (m: Material) => void
  authorId: string
  authorName: string
  subPrice: number
  onSubPrice: (price: number) => void
}) {
  const [f, setF] = useState({
    title: '',
    description: '',
    category: 'Catatan' as MaterialCategory,
    exam: 'UKMPPD' as ExamTrack,
    specialty: '',
    price: 5,
    fileName: '',
    fileType: 'PDF' as FileType,
  })
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [priceProblem, setPriceProblem] = useState('')

  async function submit() {
    if (!f.title.trim() || !f.fileName) return
    const price = validateMaterialPrice(f.price)
    if (!price.ok) {
      setPriceProblem(price.problem)
      return
    }
    setPriceProblem('')
    setBusy(true)
    const m: Material = {
      id: uid(),
      title: f.title.trim(),
      description: f.description.trim() || 'No description.',
      category: f.category,
      exam: f.exam,
      specialty: f.specialty.trim() || 'General',
      authorId,
      authorName,
      fileType: f.fileType,
      fileName: f.fileName,
      priceTokens: price.priceTokens,
      status: 'pending-ai',
      createdAt: new Date().toISOString(),
      downloads: 0,
      rating: 0,
    }
    await onUpload(m)
    setF({ ...f, title: '', description: '', specialty: '', fileName: '' })
    setBusy(false)
  }

  return (
    <Card>
      <SectionTitle
        icon={<IconUpload size={18} />}
        title="Demo reference metadata"
        subtitle="Synthetic sample metadata only. No file is uploaded, reviewed or published."
      />
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Title">
          <input className={inputClass} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. DKA Management Summary" />
        </Field>
        <Field label="Specialty / Topic">
          <input className={inputClass} value={f.specialty} onChange={(e) => setF({ ...f, specialty: e.target.value })} placeholder="e.g. Endocrinology" />
        </Field>
        <div className="md:col-span-2">
          <Field label="Description">
            <textarea className={inputClass} rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </Field>
        </div>
        <Field label="Category">
          <SearchableSelect className={inputClass} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as MaterialCategory })}>
            {(['Catatan', 'Materi', 'Jurnal', 'Artikel'] as MaterialCategory[]).map((c) => (
              <option key={c} value={c}>{CAT_LABELS[c]}</option>
            ))}
          </SearchableSelect>
        </Field>
        <Field label="Exam Track">
          <SearchableSelect className={inputClass} value={f.exam} onChange={(e) => setF({ ...f, exam: e.target.value as ExamTrack })}>
            {(['USMLE', 'UKMPPD', 'Umum'] as ExamTrack[]).map((c) => (
              <option key={c} value={c}>{EXAM_LABELS[c]}</option>
            ))}
          </SearchableSelect>
        </Field>
        <Field label="Unit purchase price (PNC)">
          <input className={inputClass} type="number" min={0} value={Number.isNaN(f.price) ? '' : f.price} onChange={(e) => setF({ ...f, price: e.target.value === '' ? NaN : Number(e.target.value) })} />
          {priceProblem && <p role="alert" className="mt-1 text-xs text-red-600">{priceProblem}</p>}
        </Field>
        <Field label="Author subscription price (PNC/mo · 0 = disabled)">
          <input className={inputClass} type="number" min={0} value={subPrice} onChange={(e) => onSubPrice(Number(e.target.value))} />
        </Field>
        <Field label="File (.docx / .pdf / .pptx)">
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".doc,.docx,.pdf,.ppt,.pptx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) setF((s) => ({ ...s, fileName: file.name, fileType: fileTypeFromName(file.name) }))
              }}
            />
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <IconUpload size={14} /> Choose File
            </Button>
            <span className="truncate text-sm text-neutral-500">{f.fileName || 'No file yet'}</span>
          </div>
        </Field>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Button onClick={submit} disabled={busy || !f.title.trim() || !f.fileName}>
          <IconBook size={16} /> {busy ? 'Queuing demo…' : 'Queue demo metadata'}
        </Button>
        <p className="text-xs text-neutral-500">
          Demo author <b>{authorName}</b>. Any displayed royalties are simulated, not real earnings.
        </p>
      </div>
    </Card>
  )
}
