import { useEffect, useState } from 'react'
import { api, type InstitutionBilling } from '../../../lib/api'
import { QrCode } from '../../../components/QrCode'

const rupiah = (amount: number) => `Rp${amount.toLocaleString('id-ID')}`

/** Unpaid invoices of the institutions this account manages, with the merchant QR to pay them. Empty for everyone else. */
export function InstitutionInvoices() {
  const [billing, setBilling] = useState<InstitutionBilling | null>(null)
  useEffect(() => {
    let live = true
    api.myInstitutions().then((found) => { if (live) setBilling(found) }).catch(() => { /* the rest of Billing still works */ })
    return () => { live = false }
  }, [])

  const unpaid = (billing?.institutions ?? []).flatMap((institution) =>
    institution.invoices.filter((invoice) => invoice.status === 'issued').map((invoice) => ({ ...invoice, institution: institution.name })))
  if (!billing || unpaid.length === 0) return null

  return (
    <section aria-label="Tagihan institusi" data-institution-invoices data-pmd-unclamped="true" className="rounded-2xl border border-neutral-200 bg-white p-4 text-neutral-900 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-100">
      <h2 className="text-sm font-bold">Tagihan institusi</h2>
      <ul className="mt-2 space-y-3">
        {unpaid.map((invoice) => (
          <li key={invoice.number} className="text-sm">
            <p className="font-semibold">{invoice.institution} · {invoice.number}</p>
            <p className="mt-0.5 text-2xl font-bold">{rupiah(invoice.totalIdr)}</p>
            <p className="text-neutral-600 dark:text-neutral-400">{invoice.seats} kursi, {invoice.months} bulan. Jatuh tempo {invoice.dueAt.slice(0, 10)}.</p>
          </li>
        ))}
      </ul>
      {billing.payment ? (
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <QrCode text={billing.payment.payload} label={`QRIS ${billing.payment.merchantName}`} />
          <div className="min-w-0 text-sm" style={{ flex: '1 1 12rem' }}>
            <p>Pindai dengan aplikasi bank atau dompet digital, lalu ketik jumlah persis seperti di atas.</p>
            <p className="mt-2">Pastikan nama penerima: <b>{billing.payment.merchantName}</b></p>
            <p className="mt-2 text-neutral-600 dark:text-neutral-400">Paket aktif setelah pembayaran kami cocokkan.</p>
          </div>
        </div>
      ) : <p className="mt-3 text-sm">QR pembayaran belum tersedia. Jangan membayar dulu; hubungi kami.</p>}
    </section>
  )
}
