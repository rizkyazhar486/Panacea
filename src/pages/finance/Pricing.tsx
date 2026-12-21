import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../../lib/store'
import { Card, SectionTitle, Badge, Button } from '../../components/ui'
import { IconWallet, IconStethoscope, IconHeart } from '../../components/icons'
import { MANUAL_BANK } from '../../lib/payment'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'

// In-app pricing page (mirrors the public landing page's "Layanan & Harga"
// section for signed-in users). Keep purchases paused until settlement is durable.
type Tier = {
  name: string
  tagline: string
  price: string
  note?: string
  features: string[]
  cta: string
  to: string
  plan?: 'plus' | 'pro'
  highlight?: boolean
}

const purchasesPaused = true

const TIERS: Tier[] = [
  {
    name: 'Free',
    tagline: 'For everyone, forever',
    price: 'Rp0',
    features: [
      'AI Chatbot — history-taking & health education',
      'Community, Facility GPS & Emergency SOS',
      'Clinical Calculators — free for the first 50 sign-ups',
    ],
    cta: 'Get Started on Home',
    to: '/',
  },
  {
    name: 'Plus',
    tagline: 'Personal longevity insight, powered by AI',
    price: 'Rp49,000',
    note: '/month',
    highlight: true,
    features: [
      'Everything in the Free plan',
      'AI Longevity Calculator — diet, exercise, sleep & sun exposure',
      '2× In-depth AI Consultations per month (worth Rp98,000)',
      'Full access to Clinical Calculators (beyond the free quota)',
    ],
    cta: 'Subscribe with 49 PNC',
    to: '/billing',
    plan: 'plus',
  },
  {
    name: 'Pro',
    tagline: 'For chronic conditions & ongoing monitoring',
    price: 'Rp199,000',
    note: '/month',
    features: [
      'Everything in the Plus plan',
      'Chronic Monitoring — biomarker trends & ongoing recommendations',
      'Unlimited In-depth AI Consultations',
      'Priority support',
    ],
    cta: 'Subscribe with 199 PNC',
    to: '/billing',
    plan: 'pro',
  },
]

export function Pricing() {
  const navigate = useNavigate()
  const { buySubscription } = useStore()
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  async function choose(t: Tier) {
    if (!t.plan) { navigate(t.to); return }
    if (purchasesPaused || busy !== null) return
    setBusy(t.plan); setMsg(null)
    const r = await buySubscription(t.plan)
    setBusy(null)
    setMsg(r.ok ? { ok: true, text: `${t.name} is active for 30 days.` } : { ok: false, text: r.reason ?? 'Payment failed.' })
  }
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <SectionTitle icon={<IconWallet size={20} />} title="Services & Pricing" subtitle="Compare plans and services" />
      <BatasKlaimKesehatan permukaan="care.pricing" />

      {purchasesPaused && <p className="rounded-xl bg-neutral-50 px-4 py-3 text-sm text-ink">
        Plus and Pro purchases are paused. Existing access is unchanged.
        Please do not transfer money for these plans.
      </p>}

      {msg && (
        <div role="status" className={`rounded-xl px-4 py-3 text-sm ${msg.ok ? 'bg-brand-50 text-brand-dark' : 'bg-red-50 text-red-700'}`}>
          {msg.text}
          {!msg.ok && <button type="button" className="ml-2 font-bold underline" onClick={() => navigate('/billing')}>Review wallet</button>}
        </div>
      )}

      <div className="grid gap-4">
        {TIERS.map((t) => (
          <Card key={t.name} className={t.highlight ? '!border-brand ring-1 ring-brand/30' : ''}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black text-ink">{t.name}</h3>
                  {t.highlight && <Badge tone="brand">Most popular</Badge>}
                </div>
                <p className="mt-0.5 text-sm text-neutral-500">{t.tagline}</p>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-xl font-black text-ink">{t.price}</div>
                {t.note && <div className="text-[11px] text-neutral-500">{t.note}</div>}
              </div>
            </div>
            <ul className="mt-3 space-y-1.5">
              {t.features.map((f) => (
                <li key={f} className="flex items-start gap-2 text-[13px] text-neutral-600">
                  <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-brand-50 text-[10px] text-brand-dark">✓</span>
                  {f}
                </li>
              ))}
            </ul>
            <Button className="mt-4 w-full" variant={t.highlight ? 'primary' : 'outline'} disabled={(!!t.plan && purchasesPaused) || busy !== null} onClick={() => void choose(t)}>
              {t.plan && purchasesPaused ? 'Purchases paused' : busy === t.plan && t.plan ? 'Processing…' : t.cta}
            </Button>
          </Card>
        ))}
      </div>

      <Card className="!border-brand/20">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wide text-brand-dark">
          <IconStethoscope size={14} /> Clinical Calculators — one-time payment access
        </div>
        <p className="mt-2 text-sm text-neutral-600">
          34 internationally standard clinical scores & decision-support tools — for those who don't want a monthly subscription.
        </p>
        <div className="mt-3 flex items-center justify-between border-b border-neutral-100 py-2 text-sm">
          <span className="text-neutral-500">Pay from your PanaceaToken balance</span>
          <span className="font-extrabold text-brand-dark">500 PNC</span>
        </div>
        <div className="flex items-center justify-between py-2 text-sm">
          <span className="text-neutral-500">Equivalent bank transfer</span>
          <span className="font-extrabold text-brand-dark">{purchasesPaused ? 'Paused' : 'Rp500,000'}</span>
        </div>
        <Button className="mt-3 w-full" variant="outline" onClick={() => navigate('/clinical-calculators')}>Open Clinical Calculators</Button>
      </Card>

      <Card className="!border-neutral-100">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wide text-neutral-500">
          <IconHeart size={14} /> Chronic — lifetime account option
        </div>
        <div className="mt-3 flex items-center justify-between py-2 text-sm">
          <span className="text-neutral-500">Chronic Monitoring Lifetime</span>
          <span className="font-extrabold text-ink">Rp19,900,000</span>
        </div>
        <div className="flex items-center justify-between border-t border-neutral-100 py-2 text-sm">
          <span className="text-neutral-500">1 PanaceaToken (PNC)</span>
          <span className="font-extrabold text-ink">Rp1,000</span>
        </div>
      </Card>

      {purchasesPaused ? (
        <Card className="!border-amber-200 bg-amber-50/70">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wide text-amber-800">
            <IconWallet size={14} /> How to Pay — Paused
          </div>
          <p role="status" className="mt-2 text-sm text-amber-900">
            New plan purchases and bank-transfer top-ups are paused while durable server settlement is finalized. Existing access is unchanged — please do not transfer money right now.
          </p>
        </Card>
      ) : (
        <Card className="!border-brand/20 bg-brand-50/50">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wide text-brand-dark">
            <IconWallet size={14} /> How to Pay
          </div>
          <p className="mt-2 text-sm text-neutral-600">
            All payments are made via <b>bank transfer</b> to Panaceamed.id's official account:
          </p>
          <div className="mt-3 rounded-xl bg-white p-4">
            <div className="text-sm font-black text-ink">{MANUAL_BANK.bank}</div>
            <div className="mt-0.5 text-lg font-black tracking-wide text-brand-dark">{MANUAL_BANK.number}</div>
            <div className="text-xs text-neutral-500">Account holder: {MANUAL_BANK.holder}</div>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
            After transferring, upload your proof on the Billing page — PNC balance is added once the proof is verified (1 PNC = Rp1,000).
          </p>
          <Button className="mt-3 w-full" variant="outline" onClick={() => navigate('/billing')}>Top Up Balance in Billing</Button>
        </Card>
      )}

      <p className="text-center text-[11px] leading-relaxed text-neutral-500">
        AI-EMR and clinician decision support for licensed clinicians and institutions: contact us for subscription pricing. This product is not clinically validated.
        Medical Materials Hub: pricing set by authors, royalties paid automatically to contributors.
      </p>
    </div>
  )
}

export default Pricing
