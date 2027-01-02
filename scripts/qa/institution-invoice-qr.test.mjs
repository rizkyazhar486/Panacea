// The QR must be the bank's own code, unedited, and appear only with an unpaid invoice.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('institutional billing uses the merchant QR and no payment gateway', () => {
  for (const file of ['server/src/domains/payments/qris.ts', 'server/src/domains/payments/institutionBilling.ts', 'src/components/wallet/InstitutionInvoices.tsx']) {
    assert.doesNotMatch(read(file), /midtrans|snap\.|fetch\(/i, file)
  }
  const server = read('server/src/index.ts')
  const issue = server.slice(server.indexOf("app.post('/api/institutions/:id/invoice'"))
  assert.ok(issue.indexOf('merchant_qr_not_configured') < issue.indexOf('issueInvoice('), 'no QR, no invoice')
})

test('the payer sees the exact amount, the recipient name and the unedited code', () => {
  const card = read('src/components/wallet/InstitutionInvoices.tsx')
  assert.match(card, /<QrCode text=\{billing\.payment\.payload\}/)
  assert.match(card, /rupiah\(invoice\.totalIdr\)/)
  assert.match(card, /nama penerima: <b>\{billing\.payment\.merchantName\}/)
  assert.match(card, /invoice\.status === 'issued'/)
})

test('the code keeps its own white background, so dark mode cannot hide it', () => {
  const code = read('src/components/QrCode.tsx')
  assert.match(code, /<rect [^>]*fill="#fff" \/>\s*<path d=\{grid\.d\} fill="#000"/)
  assert.doesNotMatch(code.slice(code.indexOf('<svg')), /bg-white"/)
})
