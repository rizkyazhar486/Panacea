import { useEffect, useState, useRef } from 'react'
import { useStore, TOKEN_TO_IDR } from '../../lib/store'
import { parseWithdrawAmount } from '../../domains/wallet/index.ts'
import { Card, SectionTitle, Badge, Button, Field, inputClass, SearchableSelect } from '../../components/ui'
import { IconWallet, IconToken, IconCheck, IconShield, IconUpload } from '../../components/icons'
import { api, backendEnabled, type ManualTopup } from '../../lib/api'
import { MANUAL_BANK } from '../../lib/payment'
import { InstitutionInvoices } from '../../components/wallet/InstitutionInvoices'
import { Portal } from '../../components/Portal'
import type { SubscriptionPlan, TxType } from '../../lib/types'

const txMeta: Record<TxType, { label: string; tone: 'brand' | 'critical' | 'neutral' | 'high' }> = {
  deposit: { label: 'Deposit', tone: 'brand' },
  purchase: { label: 'Purchase', tone: 'critical' },
  payout: { label: 'Royalty', tone: 'brand' },
  subscription: { label: 'Subscription', tone: 'high' },
  withdraw: { label: 'Withdrawal', tone: 'high' },
  consult: { label: 'Consultation', tone: 'neutral' },
}

const PLANS: {
  id: SubscriptionPlan
  name: string
  price: number
  features: string[]
}[] = [
  {
    id: 'individu',
    name: 'Individual',
    price: 349,
    features: [
      'Full AI-EMR for 1 clinician',
      'Unlimited patient education',
      '10% discount on material purchases',
    ],
  },
  {
    id: 'rumah-sakit',
    name: 'Hospital',
    price: 5900,
    features: [
      'Multi-seat AI-EMR + patient identity integration',
      'Automatic patient education for all patients',
      'Hospital-approved template governance',
      'Priority support & onboarding',
    ],
  },
]

export function Billing() {
  const { state, subscribe, withdrawTokens } = useStore()
  const { wallet, subscription } = state
  const [withdraw, setWithdraw] = useState('')
  const [bank, setBank] = useState('BCA')
  const [msg, setMsg] = useState('')
  const [buyPlan, setBuyPlan] = useState<SubscriptionPlan | null>(null)

  return (
    <div className="space-y-6">
      {(state.account?.role === 'owner' || state.account?.isOwner) && <ProofVerification />}
      {backendEnabled && <BackendWallet />}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Balance + deposit */}
        <Card className="lg:col-span-2">
          <SectionTitle
            icon={<IconWallet size={20} />}
            title="PanaceaToken Wallet"
            subtitle={`1 PNC = Rp${TOKEN_TO_IDR.toLocaleString('en-GB')}`}
          />
          <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-ink p-5 text-white">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-ink/50">Balance</div>
              <div className="flex items-center gap-2 text-4xl font-extrabold">
                <IconToken size={28} className="text-brand" />
                {wallet.balance}
                <span className="text-base font-medium text-ink/50">PNC</span>
              </div>
              <div className="mt-1 text-sm text-ink/60">
                ≈ Rp{(wallet.balance * TOKEN_TO_IDR).toLocaleString('en-GB')}
              </div>
            </div>
            <IconShield size={40} className="text-ink/20" />
          </div>

          <div className="mt-5 space-y-5">
            {backendEnabled && <InstitutionInvoices />}
            <ManualBankTransfer />
            {msg && <p className="text-xs font-semibold text-brand-dark">{msg}</p>}

            {/* Offline demo ledger; real payouts use BackendWallet above. */}
            {!backendEnabled && <div className="mt-5 rounded-xl border border-neutral-200 p-4">
              <div className="mb-2 text-sm font-bold">Demo withdrawal</div>
              <p className="mb-3 text-xs text-neutral-600">This simulation changes only your local demo balance. It does not send money or create a bank payout request.</p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-32">
                  <Field label="Amount (PNC)">
                    <input className={inputClass} type="number" min={1} step={1} value={withdraw} onChange={(e) => setWithdraw(e.target.value)} />
                  </Field>
                </div>
                <div className="w-32">
                  <Field label="Bank">
                    <SearchableSelect className={inputClass} value={bank} onChange={(e) => setBank(e.target.value)}>
                      {['BCA', 'Mandiri', 'BNI', 'BRI'].map((b) => <option key={b}>{b}</option>)}
                    </SearchableSelect>
                  </Field>
                </div>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (backendEnabled) return
                    const parsed = parseWithdrawAmount(withdraw)
                    if (!parsed.ok) {
                      setMsg(parsed.reason)
                      return
                    }
                    const r = withdrawTokens(parsed.amount, bank)
                    setMsg(r.ok ? `Demo debit of ${parsed.amount} PNC recorded. No money was sent to ${bank}.` : r.reason ?? 'Failed.')
                    setTimeout(() => setMsg(''), 2800)
                  }}
                >
                  Simulate withdrawal to {bank}
                </Button>
              </div>
            </div>}
          </div>
        </Card>

        {/* Subscription status */}
        <Card>
          <SectionTitle title="Subscription Status" />
          <div className="mb-3 rounded-xl bg-brand-50 p-3 text-center">
            <div className="text-xs uppercase tracking-wide text-brand-dark">Active plan</div>
            <div className="text-xl font-extrabold text-brand-dark">
              {subscription.plan === 'none'
                ? 'Not subscribed'
                : subscription.plan === 'individu'
                  ? 'Individual'
                  : 'Hospital'}
            </div>
            {subscription.since && (
              <div className="text-xs text-neutral-500">
                since {new Date(subscription.since).toLocaleDateString('en-GB')}
              </div>
            )}
          </div>
          <p className="text-sm leading-relaxed text-neutral-500">
            A subscription unlocks the full AI-EMR and <b>automatic patient education</b> — so patients
            understand their condition, briefly yet thoroughly, and know how to care for their health.
          </p>
        </Card>
      </div>

      {/* Plans */}
      <Card>
        <SectionTitle title="Choose a Subscription Plan" subtitle="For individual clinicians and for hospital institutions" />
        {backendEnabled && (
          <p role="status" className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
            AI-EMR plan purchases are paused while durable server settlement is finalized. Existing access is unchanged. Contact our team for institutional onboarding — please do not transfer money for these plans.
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {PLANS.map((pl) => {
            const active = subscription.plan === pl.id
            return (
              <div
                key={pl.id}
                className={`rounded-2xl border-2 p-5 ${active ? 'border-brand bg-brand-50/40' : 'border-neutral-100'}`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold">{pl.name}</h3>
                  {active && <Badge tone="brand">Active</Badge>}
                </div>
                <div className="mt-1 text-2xl font-extrabold">
                  {pl.price} <span className="text-sm font-medium text-neutral-500">PNC / month</span>
                </div>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {pl.features.map((fe) => (
                    <li key={fe} className="flex items-start gap-2">
                      <IconCheck size={16} className="mt-0.5 shrink-0 text-brand" />
                      {fe}
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-4 w-full"
                  variant={active ? 'outline' : 'primary'}
                  disabled={backendEnabled || active || wallet.balance < pl.price}
                  onClick={() => { if (!backendEnabled) setBuyPlan(pl.id) }}
                >
                  {backendEnabled
                    ? 'Purchases paused'
                    : active
                    ? 'Currently active'
                    : wallet.balance < pl.price
                      ? 'Insufficient balance — deposit first'
                      : `Demo subscribe (${pl.price} PNC)`}
                </Button>
              </div>
            )
          })}
        </div>
      </Card>

      {!backendEnabled && buyPlan && (
        <EmrPurchaseModal
          plan={buyPlan}
          price={PLANS.find((p) => p.id === buyPlan)?.price ?? 0}
          onClose={() => setBuyPlan(null)}
          onConfirm={(seats) => {
            subscribe(buyPlan, seats)
            setBuyPlan(null)
            setMsg('Demo AI-EMR subscription recorded locally only. No payment or credential verification occurred.')
            setTimeout(() => setMsg(''), 3000)
          }}
        />
      )}

      {/* Transactions */}
      <Card>
        <SectionTitle title="Transaction History" subtitle="Deposit · purchase · author royalty · subscription" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
                <th className="pb-2 pr-4 font-semibold">Time</th>
                <th className="pb-2 pr-4 font-semibold">Type</th>
                <th className="pb-2 pr-4 font-semibold">Description</th>
                <th className="pb-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {wallet.transactions.map((t) => (
                <tr key={t.id} className="border-t border-neutral-100">
                  <td className="py-2.5 pr-4 text-neutral-500">
                    {new Date(t.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td className="py-2.5 pr-4">
                    <Badge tone={txMeta[t.type].tone}>{txMeta[t.type].label}</Badge>
                  </td>
                  <td className="py-2.5 pr-4">{t.note}</td>
                  <td
                    className={`py-2.5 text-right font-bold ${t.amount >= 0 ? 'text-brand-dark' : 'text-accent'}`}
                  >
                    {t.amount >= 0 ? '+' : ''}
                    {t.amount} PNC
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

// AI-EMR is sold to certified buyers only. Individuals submit their STR;
// companies (hospital/institution) submit an NPWP plus each doctor's STR (JPGs).
function EmrPurchaseModal({
  plan, price, onClose, onConfirm,
}: {
  plan: SubscriptionPlan
  price: number
  onClose: () => void
  onConfirm: (seats: number) => void
}) {
  const isCompany = plan === 'rumah-sakit'
  const [buyer, setBuyer] = useState<'perusahaan' | 'individu'>(isCompany ? 'perusahaan' : 'individu')
  const [orgType, setOrgType] = useState<'Hospital' | 'Institution'>('Hospital')
  const [orgName, setOrgName] = useState('')
  const [npwp, setNpwp] = useState('')
  const [str, setStr] = useState('')
  const [strFiles, setStrFiles] = useState<string[]>([])
  const [seats, setSeats] = useState(isCompany ? 25 : 1)
  const [err, setErr] = useState('')

  function submit() {
    if (buyer === 'individu') {
      if (!str.trim()) return setErr('STR number is required for individual purchases.')
    } else {
      if (!orgName.trim()) return setErr('Company/institution name is required.')
      if (!npwp.trim()) return setErr('Company NPWP (tax ID) is required.')
      if (strFiles.length === 0) return setErr('Upload at least one doctor STR (JPG).')
    }
    onConfirm(seats)
  }

  return (
    <Portal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 text-brand-dark">
          <IconShield size={20} />
          <h3 className="text-lg font-bold">AI-EMR Purchase — Credential Verification</h3>
        </div>
        <p className="mt-1 text-sm text-neutral-500">
          AI-EMR is sold only to certified buyers. <b>{isCompany ? 'Hospital' : 'Individual'}</b> plan · {price} PNC/month.
        </p>

        <div className="mt-4 flex gap-2">
          {(['individu', 'perusahaan'] as const).map((b) => (
            <button
              key={b}
              onClick={() => setBuyer(b)}
              className={`flex-1 rounded-xl px-3 py-2 text-sm font-bold ${buyer === b ? 'bg-brand-50 text-brand-dark ring-1 ring-brand' : 'bg-neutral-100 text-neutral-500'}`}
            >
              {b === 'individu' ? 'Individual (Doctor)' : 'Company / Institution'}
            </button>
          ))}
        </div>

        {buyer === 'individu' ? (
          <div className="mt-4 space-y-3">
            <Field label="STR Number / Practice Certificate">
              <input className={inputClass} value={str} onChange={(e) => setStr(e.target.value)} placeholder="Required — active STR" />
            </Field>
            <UploadBox label="Upload STR scan (JPG/PDF) — optional" onFiles={(f) => setStrFiles(f)} files={strFiles} />
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <Field label="Buyer Type">
              <SearchableSelect className={inputClass} value={orgType} onChange={(e) => setOrgType(e.target.value as 'Hospital' | 'Institution')}>
                <option>Hospital</option>
                <option>Institution</option>
              </SearchableSelect>
            </Field>
            <Field label={`${orgType === 'Hospital' ? 'Hospital' : 'Institution'} Name`}>
              <input className={inputClass} value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder={`e.g. ${orgType === 'Hospital' ? 'Sehat Sentosa Hospital' : 'City Health Department'}`} />
            </Field>
            <Field label="Company NPWP (Tax ID)">
              <input className={inputClass} value={npwp} onChange={(e) => setNpwp(e.target.value)} placeholder="00.000.000.0-000.000" />
            </Field>
            <Field label="Number of doctor seats">
              <input className={inputClass} type="number" min={1} value={seats} onChange={(e) => setSeats(Number(e.target.value))} />
            </Field>
            <UploadBox label="Practice licence for each doctor (several JPG files allowed)" multiple onFiles={(f) => setStrFiles(f)} files={strFiles} />
          </div>
        )}

        {err && <p className="mt-3 text-xs font-semibold text-accent">{err}</p>}
        <div className="mt-5 flex gap-2">
          <Button variant="ghost" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button className="flex-1" onClick={submit}>Pay {price} PNC & Submit</Button>
        </div>
      </div>
    </div>
    </Portal>
  )
}

function UploadBox({ label, multiple, onFiles, files }: { label: string; multiple?: boolean; onFiles: (names: string[]) => void; files: string[] }) {
  return (
    <div>
      <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-neutral-300 bg-neutral-50 py-5 text-neutral-500 hover:border-brand">
        <IconUpload size={22} />
        <span className="text-xs font-semibold">{label}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          multiple={multiple}
          className="hidden"
          onChange={(e) => onFiles(Array.from(e.target.files ?? []).map((f) => f.name))}
        />
      </label>
      {files.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {files.map((f) => (
            <span key={f} className="flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-dark">
              <IconCheck size={12} /> {f}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// Manual bank-transfer destination (no Midtrans/NPWP needed). Confirmed by owner.
// Shared via lib/payment so every page quotes the same account.

// Sole valid payment path: manual transfer to the owner's own Mandiri account,
// confirmed with a photo proof. PNC is credited only after owner verification
// (see ProofVerification below) — never auto-credited from the upload alone.
function ManualBankTransfer() {
  const [amount, setAmount] = useState(25)
  const [proof, setProof] = useState<string>('')
  const [reqMsg, setReqMsg] = useState('')
  const [reqErr, setReqErr] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [copied, setCopied] = useState(false)
  const proofRef = useRef<HTMLInputElement>(null)

  async function pickProof(file: File | null) {
    if (!file) return
    if (file.size > 8 * 1024 * 1024) { setReqErr('Proof photo is too large (max 8MB).'); return }
    setReqErr('')
    const reader = new FileReader()
    reader.onload = () => setProof(String(reader.result || ''))
    reader.readAsDataURL(file)
  }

  async function submitManual() {
    setReqMsg(''); setReqErr('')
    if (!Number.isSafeInteger(amount) || amount <= 0) { setReqErr('Enter a whole positive PNC amount.'); return }
    if (!proof) { setReqErr('Attach a photo of the transfer proof before confirming.'); return }
    const idr = (amount * TOKEN_TO_IDR).toLocaleString('en-GB')
    let refId = ''
    if (backendEnabled) {
      setSubmitting(true)
      try {
        const res = await api.topupRequest(amount)
        if (!res.ok || !res.request?.id) throw new Error('topup_request_unconfirmed')
        refId = res.request.id
      } catch (e) {
        const code = e instanceof Error ? e.message : 'network_error'
        setReqErr(code === 'bad_amount' ? 'Amount was rejected by the server.' : 'Could not record your top-up request on the server. Please retry before contacting admin — your balance has not changed.')
        setSubmitting(false)
        return
      }
      setSubmitting(false)
    } else {
      setReqMsg('Local demo mode: no server request was created. Transfer proof stays in memory only on this tab.')
      return
    }
    setReqMsg(`Top-up request ${refId} recorded for ${amount} PNC (Rp${idr}) and awaiting owner approval. Attach the receipt photo in WhatsApp; the image is not stored in browser storage.`)
    const text = `Hello, I'd like to top up Panaceamed.id%0A%0ARef: ${encodeURIComponent(refId)}%0AAmount: ${amount} PNC (Rp${idr})%0AI've transferred to ${MANUAL_BANK.bank} ${MANUAL_BANK.number} a.n. ${MANUAL_BANK.holder}.%0AI've attached the transfer proof (photo) in this chat.%0A%0APlease verify & approve the request. Thank you.`
    window.open(`https://wa.me/${MANUAL_BANK.waNumber}?text=${text}`, '_blank')
  }

  function copyNumber() {
    navigator.clipboard?.writeText(MANUAL_BANK.number).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }).catch(() => {})
  }

  return (
    <div className="rounded-2xl border-2 border-brand/20 bg-brand-50/40 p-4">
      <div className="flex items-center gap-2 text-sm font-bold text-brand-dark">
        🏦 Top-up via Bank Transfer
        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-neutral-500">the only payment method</span>
      </div>
      <p className="mt-1 text-[12px] text-neutral-500">
        Transfer to the following account for the exact amount, then confirm via WhatsApp. PNC balance is added once payment is verified.
      </p>
      <div className="mt-3 rounded-xl bg-white p-3 text-sm">
        <div className="flex items-center justify-between py-1">
          <span className="text-neutral-500">Bank</span><span className="font-bold">{MANUAL_BANK.bank}</span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-neutral-500">Account No.</span>
          <span className="flex items-center gap-2">
            <span className="font-mono text-base font-extrabold">{MANUAL_BANK.number}</span>
            <button onClick={copyNumber} className="rounded-lg bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-dark">{copied ? 'Copied ✓' : 'Copy'}</button>
          </span>
        </div>
        <div className="flex items-center justify-between py-1">
          <span className="text-neutral-500">Account Holder</span><span className="font-bold">{MANUAL_BANK.holder}</span>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="w-28"><Field label="Amount (PNC)"><input className={inputClass} type="number" min={1} value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></Field></div>
        <div className="rounded-xl bg-white px-3 py-2 text-sm">
          Total transfer: <b>Rp{(amount * TOKEN_TO_IDR).toLocaleString('en-GB')}</b>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-dashed border-brand/40 bg-white p-3">
        <div className="flex items-center justify-between">
          <div className="text-[12px] font-bold text-brand-dark">📸 Transfer Proof (required)</div>
          {proof && <button onClick={() => setProof('')} className="text-[11px] font-semibold text-red-500 hover:underline">Remove</button>}
        </div>
        <input ref={proofRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pickProof(e.target.files?.[0] ?? null)} />
        {proof ? (
          <img src={proof} alt="Transfer proof" className="mt-2 max-h-44 w-full rounded-lg object-contain ring-1 ring-neutral-200" />
        ) : (
          <button onClick={() => proofRef.current?.click()} className="mt-2 grid w-full place-items-center rounded-lg border border-neutral-200 bg-neutral-50 py-6 text-xs font-semibold text-neutral-500 hover:bg-neutral-100">
            Tap to upload / photograph the transfer receipt
          </button>
        )}
      </div>

      <div className="mt-3">
        <Button onClick={() => void submitManual()} disabled={submitting || !Number.isSafeInteger(amount) || amount <= 0 || !proof} className="!bg-[#25D366] hover:!bg-[#1ebe5a]">
          {submitting ? 'Submitting…' : '✅ Record Request & Send Proof'}
        </Button>
      </div>
      {reqErr && <p role="alert" className="mt-2 text-[12px] font-semibold text-red-600">{reqErr}</p>}
      {reqMsg && <p role="status" className="mt-2 text-[12px] font-semibold text-brand-dark">{reqMsg}</p>}
      <p className="mt-1 text-[11px] text-neutral-500">Admin: {MANUAL_BANK.waLabel} · balance is credited only after the owner approves the server request.</p>
    </div>
  )
}

// Owner-only: review server-persisted top-up requests and credit only via the server API.
function ProofVerification() {
  const [reqs, setReqs] = useState<ManualTopup[]>([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function reload() {
    if (!backendEnabled) { setReqs([]); return }
    setLoading(true); setError('')
    try {
      setReqs(await api.listTopups())
    } catch {
      setError('Could not load top-up requests from the server.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { void reload() }, [])

  async function decide(id: string, approve: boolean) {
    if (!backendEnabled || busyId !== null) return
    setBusyId(id); setError('')
    try {
      const res = await api.decideTopup(id, approve)
      setReqs((prev) => prev.map((x) => (x.id === id ? res.request : x)))
    } catch {
      setError('Decision failed on the server. Refresh and verify before retrying.')
    } finally {
      setBusyId(null)
    }
  }

  const pending = reqs.filter((r) => r.status === 'pending')

  return (
    <Card className="border-2 border-amber-300">
      <SectionTitle
        icon={<IconShield size={20} />}
        title="Verify Top-Up Requests (Owner)"
        subtitle="Decisions credit or reject via the server wallet — never locally"
        right={<div className="flex items-center gap-2"><Badge tone={pending.length ? 'high' : 'brand'}>{pending.length} pending</Badge>{backendEnabled && <button type="button" onClick={() => void reload()} disabled={loading} className="text-xs font-bold text-brand-dark underline disabled:opacity-50">{loading ? 'Loading…' : 'Refresh'}</button>}</div>}
      />
      {!backendEnabled && <p className="text-sm text-neutral-500">Backend offline — real bank-transfer verification requires the server API.</p>}
      {error && <p role="alert" className="mb-2 text-xs font-semibold text-red-600">{error}</p>}
      {backendEnabled && reqs.length === 0 && !loading ? (
        <p className="text-sm text-neutral-500">No server top-up requests yet.</p>
      ) : (
        <div className="space-y-2">
          {reqs.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-xl border border-neutral-200 p-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold">{r.amountPnc} PNC <span className="font-normal text-neutral-500">· Rp{r.amountIdr.toLocaleString('en-GB')} · {r.id}</span></div>
                <div className="text-[11px] text-neutral-500">{r.email} · {new Date(r.at).toLocaleString('en-GB')}</div>
              </div>
              {r.status === 'pending' ? (
                <div className="flex shrink-0 gap-2">
                  <button type="button" disabled={busyId !== null} onClick={() => void decide(r.id, true)} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50">Approve</button>
                  <button type="button" disabled={busyId !== null} onClick={() => void decide(r.id, false)} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-500 hover:bg-red-50 disabled:opacity-50">Reject</button>
                </div>
              ) : (
                <Badge tone={r.status === 'approved' ? 'brand' : 'high'}>{r.status === 'approved' ? 'Approved ✓' : 'Rejected'}</Badge>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

// Real backend wallet — server-side balance & bank-payout for withdrawals.
function BackendWallet() {
  const { syncWalletBalance } = useStore()
  const [balance, setBalance] = useState(0)
  const [live, setLive] = useState(false)
  const [amount, setAmount] = useState(25)
  const [bank, setBank] = useState('Mandiri')
  const [accountNumber, setAccountNumber] = useState('')
  const [accountHolder, setAccountHolder] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [refreshErr, setRefreshErr] = useState('')
  const [pendingKey, setPendingKey] = useState<{ sig: string; key: string } | null>(null)

  function makeKey(prefix: string): string {
    const bytes = new Uint8Array(12)
    crypto.getRandomValues(bytes)
    return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
  }

  function refresh() {
    setRefreshErr('')
    api.wallet()
      .then((w) => { setBalance(w.balance); syncWalletBalance(w.balance) })
      .catch(() => setRefreshErr('Could not refresh server balance.'))
    api.health()
      .then((h) => setLive(h.features.payments))
      .catch(() => setRefreshErr((prev) => prev || 'Could not verify payment server status.'))
  }
  useEffect(refresh, [])

  async function withdraw() {
    if (busy) return
    if (!accountNumber.trim() || !accountHolder.trim()) {
      setMsg('Enter the account holder name & account number to withdraw funds.')
      return
    }
    const parsed = parseWithdrawAmount(String(amount))
    if (!parsed.ok) {
      setMsg(parsed.reason)
      return
    }
    const sig = JSON.stringify([parsed.amount, bank, accountNumber.trim(), accountHolder.trim()])
    const idemKey = pendingKey?.sig === sig ? pendingKey.key : makeKey('wd')
    setPendingKey({ sig, key: idemKey })
    setBusy(true)
    try {
      const r = await api.withdraw(parsed.amount, bank, accountNumber.trim(), accountHolder.trim(), idemKey)
      setBalance(r.balance)
      syncWalletBalance(r.balance)
      setPendingKey(null)
      const idr = `Rp${(parsed.amount * TOKEN_TO_IDR).toLocaleString('en-GB')}`
      setMsg(
        r.status === 'pending_reconciliation'
          ? `⏳ Withdrawal of ${idr} is awaiting provider reconciliation (ref ${r.withdrawalId ?? '-'}). Funds remain reserved; do not submit a duplicate request.`
          : r.payout?.status === 'processed'
          ? `✅ ${idr} is being sent automatically (Iris) to ${bank} a.n. ${accountHolder}. Ref ${r.payout.referenceNo ?? '-'}.`
          : r.payout?.status === 'queued'
          ? `⏳ Withdrawal of ${idr} created & awaiting approval (Iris). Ref ${r.payout.referenceNo ?? '-'}.`
          : `Withdrawal of ${idr} to ${bank} ${accountNumber} a.n. ${accountHolder} received — being processed by the team.`,
      )
    } catch (e) {
      const m = e instanceof Error ? e.message : 'Failed.'
      if (m.includes('insufficient_funds') || m.includes('missing_account') || m.includes('payout_rejected') || m.includes('withdrawal_already_refunded')) {
        setPendingKey(null)
      }
      setMsg(
        m.includes('payout_status_uncertain')
          ? 'Withdrawal status is uncertain after contacting the payout provider. Funds remain held for reconciliation — do not retry with a new request.'
          : m.includes('withdrawal_in_progress')
          ? 'A withdrawal request is already being processed. Please refresh in a moment.'
          : m.includes('withdrawal_storage_unavailable')
          ? 'Withdrawal service is temporarily unavailable. No funds were moved.'
          : m.includes('payout_rejected')
          ? 'The payout provider rejected this transfer and your reservation was refunded.'
          : m.includes('insufficient_funds')
          ? 'Insufficient balance.'
          : m.includes('missing_account')
          ? 'Complete the account details.'
          : 'Failed to process withdrawal. Retrying the exact same request reuses its idempotency key.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="border-2 border-brand">
      <SectionTitle
        icon={<IconShield size={20} />}
        title="Real Wallet (Backend)"
        subtitle="Balance and withdrawals are processed by the server"
        right={<Badge tone={live ? 'brand' : 'high'}>{live ? 'Backend Active' : 'Local Mode'}</Badge>}
      />
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-brand p-5 text-white">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-ink/70">Server balance</div>
          <div className="text-3xl font-extrabold">{balance} <span className="text-base font-medium text-ink/70">PNC</span></div>
        </div>
        <Button variant="ghost" className="bg-white/15 text-white hover:bg-white/25" onClick={refresh}>Refresh</Button>
      </div>
      {refreshErr && <p role="alert" className="mt-2 text-xs font-semibold text-amber-700">{refreshErr}</p>}

      <div className="mt-5 rounded-2xl border border-neutral-200 p-4">
        <div className="mb-2 text-sm font-semibold text-neutral-600">Withdraw funds to a bank account</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Bank"><SearchableSelect className={inputClass} value={bank} onChange={(e) => setBank(e.target.value)}>{['Mandiri', 'BCA', 'BNI', 'BRI', 'BSI', 'CIMB Niaga', 'Permata'].map((b) => <option key={b}>{b}</option>)}</SearchableSelect></Field>
          <Field label="Account Number"><input className={inputClass} inputMode="numeric" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="e.g. 1260007276065" /></Field>
          <Field label="Account Holder Name"><input className={inputClass} value={accountHolder} onChange={(e) => setAccountHolder(e.target.value.toUpperCase())} placeholder="e.g. RIZKY MUHAMMAD AZRIS" /></Field>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="w-28"><Field label="Amount (PNC)"><input className={inputClass} type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></Field></div>
          <Button variant="outline" onClick={withdraw} disabled={busy}>
            {busy ? 'Submitting…' : `Withdraw Rp${(amount * TOKEN_TO_IDR).toLocaleString('en-GB')} to Bank`}
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-neutral-500">Funds are withdrawn to an account in your name. Make sure the details are correct — account errors are not the platform's responsibility.</p>
      </div>
      {msg && <p className="mt-2 text-xs font-semibold text-brand-dark">{msg}</p>}
    </Card>
  )
}
