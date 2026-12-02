import { type ReactNode } from 'react'
import { Reveal } from '../Reveal'
import { MANUAL_BANK } from '../../lib/payment'
import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

// Clean Apple-inspired "Services & Prices" section embedded directly in the
// public Landing flow. Opts out of legacy v43 copy-clamping and v45 liquid
// overrides so checklists stay single-row inline and taglines never truncate.
//
// Tier pricing is benchmarked against direct competitors: Halodoc/Alodokter
// charge ~Rp25.000-51.000 per single consult session (promo-driven), while
// international longevity memberships bundle diagnostics/coaching into one
// flat fee rather than selling features à la carte.

function PriceLine({ label, price, note }: { label: string; price: string; note?: string }) {
  return (
    <div
      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 last:pb-0 first:pt-0"
      style={{ borderBottom: '1px solid var(--separator)' }}
    >
      <span className="text-xs font-medium sm:text-[13px]" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </span>
      <span className="pmd-num shrink-0 text-right">
        <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          {price}
        </span>
        {note && (
          <span className="ml-1.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            {note}
          </span>
        )}
      </span>
    </div>
  )
}

function Check({ children }: { children: ReactNode }) {
  return (
    <li className="list-none">
      {/* Keep flex on an inner div so legacy v43 `li { display: revert }` can never stack icon over text */}
      <div className="flex items-start gap-2.5 text-[13px] leading-relaxed sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
        <span
          aria-hidden="true"
          className="mt-[3px] grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full"
          style={{ backgroundColor: 'var(--accent-brand-soft)', color: 'var(--accent-brand)' }}
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
            <path d="M2.5 6.3 4.8 8.6 9.5 3.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">{children}</span>
      </div>
    </li>
  )
}

type Tier = {
  name: string
  badge?: string
  tagline: string
  price: string
  note?: string
  features: ReactNode[]
  highlight?: boolean
}

function daftarTier(): Tier[] {
  return [
  {
    name: tr('Free'),
    tagline: tr('For everyone, forever'),
    price: 'Rp0',
    features: [
      <>{tr('AI history taking & evidence-based health education')}</>,
      <>{tr('Healthy-living community, GPS facility radar & SOS emergency')}</>,
      <>{tr('Access to standard clinical calculators (initial scoring)')}</>,
    ],
  },
  {
    name: 'Plus',
    badge: tr('Most popular'),
    tagline: tr('AI-powered personal longevity insight'),
    price: 'Rp49.000',
    note: '/bulan',
    highlight: true,
    features: [
      <>{tr('Everything in the Free plan')}</>,
      <>{tr('AI longevity calculator — nutrition, activity, sleep & sun-exposure estimates')}</>,
      <>{tr('2× in-depth AI consultation sessions per month')}</>,
      <>{tr('Full access to 34 standardised clinical scores & calculators')}</>,
    ],
  },
  {
    name: tr('Professional'),
    tagline: tr('Comprehensive monitoring & chronic conditions'),
    price: 'Rp199.000',
    note: '/bulan',
    features: [
      <>{tr('Everything in the Plus plan')}</>,
      <>{tr('Chronic monitoring — biomarker trends & periodic review')}</>,
      <>{tr('Unlimited in-depth AI consultations')}</>,
      <>{tr('Priority support & structured summaries for doctors')}</>,
    ],
  },
  ]
}

const PAYMENT_METHODS = ['QRIS', 'BCA', 'Mandiri', 'BNI', 'GoPay', 'Kartu Kredit'] as const

export function PricingSection({
  onMasuk,
  promo,
}: {
  onMasuk: () => void
  promo?: { slotsLeft: number; discountPct: number } | null
}) {
  useBahasa() // menggambar ulang saat bahasanya berganti
  return (
    <section
      id="pricing"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="pmd-surface-canvas relative px-5 py-20 sm:px-8 sm:py-28"
      style={{ borderTop: '1px solid var(--separator)' }}
    >
      <div className="mx-auto max-w-5xl">
        {/* Clean Apple-style section header: single quiet eyebrow, crisp display title, centered subtitle + compliance badge */}
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="pmd-type-eyebrow">{tr('Pricing & plans')}</p>
          <h2 className="pmd-type-display mt-3 text-3xl font-bold sm:text-5xl">
            {tr('Services & subscription pricing')}
          </h2>
          <p className="pmd-type-body mx-auto mt-4 max-w-xl text-sm sm:text-base">
            {tr('Three structured plans — pick what fits you, and upgrade or adjust any time with no hidden commitment.')}
          </p>
          <div className="mt-4 flex justify-center">
            <BatasKlaimKesehatan permukaan="care.pricing" className="mt-0 inline-block text-left" />
          </div>
        </Reveal>

        {promo && promo.slotsLeft > 0 && (
          <Reveal delay={60}>
            <div
              className="mx-auto mt-8 flex max-w-xl flex-wrap items-center justify-center gap-2 rounded-2xl px-4 py-3 text-center text-xs font-medium sm:text-sm"
              style={{
                backgroundColor: 'var(--accent-brand-soft)',
                border: '1px solid var(--separator)',
                color: 'var(--text-primary)',
              }}
            >
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: 'var(--accent-brand-solid)', color: 'var(--accent-brand-ink)' }}
              >
                Penawaran Terbatas
              </span>
              <span>
                Potongan <strong className="pmd-num">{promo.discountPct}%</strong> untuk semua paket bagi{' '}
                <strong className="pmd-num">{promo.slotsLeft}</strong> pendaftar pertama.
              </span>
            </div>
          </Reveal>
        )}

        {/* Three aligned pricing cards */}
        <div className="mt-12 grid items-stretch gap-5 lg:grid-cols-3">
          {daftarTier().map((t, i) => (
            <Reveal key={t.name} delay={40 + i * 45} className="h-full">
              <article
                className="pmd-surface-card flex h-full flex-col p-6 transition-transform duration-200 hover:-translate-y-0.5 sm:p-7"
                style={
                  t.highlight
                    ? {
                        borderColor: 'var(--accent-brand-solid)',
                        boxShadow: '0 0 0 1px var(--accent-brand-solid), var(--shadow-card-hover)',
                      }
                    : undefined
                }
              >
                {/* Uniform top label row so all three cards align horizontally */}
                <div className="flex min-h-[28px] items-center justify-between gap-2">
                  <span
                    className="text-xs font-semibold uppercase tracking-[0.12em]"
                    style={{ color: t.highlight ? 'var(--accent-brand)' : 'var(--text-tertiary)' }}
                  >
                    {t.name}
                  </span>
                  {t.highlight && (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: 'var(--accent-brand-soft)',
                        color: 'var(--accent-brand)',
                      }}
                    >
                      {t.badge ?? 'Paling Populer'}
                    </span>
                  )}
                </div>

                {/* Unclamped tagline with uniform minimum height */}
                <h3 className="pmd-type-title mt-3 min-h-[44px] text-lg font-semibold sm:text-[19px]">
                  {t.tagline}
                </h3>

                {/* Tabular price row */}
                <div className="pmd-num mt-4 flex items-baseline gap-1.5">
                  <span className="pmd-type-display text-3xl font-bold sm:text-[38px]">{t.price}</span>
                  {t.note && (
                    <span className="text-xs font-medium sm:text-sm" style={{ color: 'var(--text-tertiary)' }}>
                      {t.note}
                    </span>
                  )}
                </div>

                {/* Hairline divider */}
                <hr className="my-5 border-0" style={{ height: '1px', backgroundColor: 'var(--separator)' }} />

                {/* Single-row aligned feature checklist */}
                <ul className="m-0 flex-1 space-y-3 p-0">
                  {t.features.map((f, fi) => (
                    <Check key={fi}>{f}</Check>
                  ))}
                </ul>

                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={onMasuk}
                  className={`mt-7 flex min-h-[46px] w-full cursor-pointer items-center justify-center rounded-full px-5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                    t.highlight ? 'pmd-btn-primary' : 'pmd-btn-secondary'
                  }`}
                >
                  {t.name === 'Gratis' ? 'Mulai Gratis' : `Pilih Paket ${t.name}`}
                </button>
              </article>
            </Reveal>
          ))}
        </div>

        {/* One-time options in matching calm surface cards */}
        <Reveal delay={60}>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <article className="pmd-surface-card flex flex-col p-6 sm:p-7">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                  style={{ backgroundColor: 'var(--accent-brand-soft)', color: 'var(--accent-brand)' }}
                >
                  {tr('New')}
                </span>
                <span className="text-xs font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--text-tertiary)' }}>
                  {tr('Clinical calculators — one-time payment')}
                </span>
              </div>
              <p className="pmd-type-body mt-3 text-xs sm:text-sm">
                {tr('34 internationally standardised clinical scores & decision aids (APGAR, GCS, CURB-65, NIHSS, Parkland, blood gas analysis, and more) for users without a monthly subscription.')}
              </p>
              <div className="mt-5">
                <PriceLine label={tr('Pay with your PanaceaToken balance')} price="500 PNC" />
                <PriceLine label={tr('Bank transfer equivalent')} price="Rp500.000" note={tr('one-time payment, lifetime access')} />
              </div>
            </article>

            <article className="pmd-surface-card flex flex-col p-6 sm:p-7">
              <span className="text-xs font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--text-tertiary)' }}>
                {tr('Chronic monitoring — lifetime account')}
              </span>
              <p className="pmd-type-body mt-3 text-xs sm:text-sm">
                {tr('The best fit for patients on long-term monitoring who prefer a single payment with no monthly renewal.')}
              </p>
              <div className="mt-5">
                <PriceLine label="Pemantauan Kronis Seumur Hidup" price="Rp19.900.000" note="sekali bayar" />
                <PriceLine label="1 PanaceaToken (PNC)" price="Rp1.000" note="isi ulang fleksibel" />
              </div>
            </article>
          </div>
        </Reveal>

        {/* Payment Gateway Deck — clean, trustworthy, uncluttered */}
        <Reveal delay={70}>
          <div className="pmd-surface-card mx-auto mt-6 max-w-3xl p-6 text-center sm:p-8">
            <p className="pmd-type-eyebrow">Pembayaran Terintegrasi</p>
            <p className="pmd-type-title mt-2 text-base font-semibold sm:text-lg">
              Verifikasi otomatis via saluran pembayaran resmi
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {PAYMENT_METHODS.map((method) => (
                <span
                  key={method}
                  className="pmd-surface-grouped px-3.5 py-1.5 text-xs font-semibold"
                >
                  {method}
                </span>
              ))}
            </div>

            <div className="pmd-surface-grouped mx-auto mt-6 max-w-md px-5 py-4">
              <div className="text-[11px] font-medium uppercase tracking-[0.1em]" style={{ color: 'var(--text-tertiary)' }}>
                Rekening Resmi Platform
              </div>
              <div className="pmd-num mt-1 text-lg font-bold tracking-tight sm:text-xl" style={{ color: 'var(--text-primary)' }}>
                {MANUAL_BANK.bank} · {MANUAL_BANK.number}
              </div>
              <div className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                {tr('Account holder:')} <strong style={{ color: 'var(--text-primary)' }}>{MANUAL_BANK.holder}</strong>{' '}
                <span style={{ color: 'var(--text-tertiary)' }}>(PT Panacea Digital Nusantara)</span>
              </div>
            </div>

            <p className="mx-auto mt-4 max-w-xl text-xs leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
              Setiap transaksi diproteksi enkripsi 256-bit SSL. Saldo PanaceaToken atau langganan aktif otomatis setelah bukti transfer terunggah atau notifikasi QRIS terverifikasi.
            </p>
          </div>
        </Reveal>

        <Reveal delay={80}>
          <p className="mx-auto mt-6 max-w-2xl text-center text-[11px] leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
            AI-EMR dan dukungan keputusan klinis untuk dokter dan institusi berizin (STR/NPWP): hubungi tim kami untuk kemitraan institusi. Produk ini bukan verifikasi diagnosis final sepihak tanpa klinisi.
            Medical Materials Hub: harga ditentukan oleh penulis, royalti dibayarkan otomatis ke kontributor.
            Semua harga dalam mata uang Rupiah Indonesia (IDR), sudah termasuk PPN yang berlaku.
          </p>
        </Reveal>
      </div>
    </section>
  )
}
