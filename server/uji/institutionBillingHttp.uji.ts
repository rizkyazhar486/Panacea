// Institutional plans over real HTTP: request -> owner invoice -> exact bank transfer recorded -> seats get the plan.
// No payment gateway is called. Synthetic institutions and accounts only.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'
import { emvChecksum, readMerchantQr } from '../src/domains/payments/qris.ts'
import {
  grantUntil, invoiceTotal, issueInvoice, nextInvoiceNumber, reconcileInvoice, seatGrants, setMembers, validateInstitutionRequest,
  type InstitutionAccount,
} from '../src/domains/payments/institutionBilling.ts'

// --- pure rules ---------------------------------------------------------
const good = { name: 'Klinik Sintetis Sehat', type: 'klinik', city: 'Padang', plan: 'pro', seats: 3, months: 3, members: [' A@Klinik.test ', 'a@klinik.test', 'b@klinik.test'] }
const v = validateInstitutionRequest(good)
assert.ok(v.ok); assert.deepEqual(v.value.members, ['a@klinik.test', 'b@klinik.test'], 'members are trimmed, lower-cased and de-duplicated')
assert.deepEqual(validateInstitutionRequest({ ...good, name: 'x' }), { ok: false, status: 400, error: 'invalid_name' })
assert.deepEqual(validateInstitutionRequest({ ...good, name: '<script>' }), { ok: false, status: 400, error: 'invalid_name' })
assert.deepEqual(validateInstitutionRequest({ ...good, type: 'bank' }), { ok: false, status: 400, error: 'invalid_type' })
assert.deepEqual(validateInstitutionRequest({ ...good, plan: 'gold' }), { ok: false, status: 400, error: 'unknown_plan' })
for (const seats of [0, 2.5, 501, '3']) assert.deepEqual(validateInstitutionRequest({ ...good, seats }), { ok: false, status: 400, error: 'invalid_seats' })
for (const months of [2, 24, 0]) assert.deepEqual(validateInstitutionRequest({ ...good, months }), { ok: false, status: 400, error: 'invalid_months' })
assert.deepEqual(validateInstitutionRequest({ ...good, members: ['bukan-email'] }), { ok: false, status: 400, error: 'invalid_members' })
assert.deepEqual(validateInstitutionRequest({ ...good, seats: 1 }), { ok: false, status: 400, error: 'too_many_members' })
assert.deepEqual(invoiceTotal('pro', 3, 3), { unitPriceIdr: 199_000, totalIdr: 1_791_000 }, 'list price x seats x months, no hidden discount')
assert.deepEqual(invoiceTotal('plus', 10, 12), { unitPriceIdr: 49_000, totalIdr: 5_880_000 })
const t0 = new Date('2027-01-05T00:00:00.000Z')
assert.equal(nextInvoiceNumber([], t0), 'PNM-2027-0001')
assert.equal(nextInvoiceNumber(['PNM-2026-0042', 'PNM-2027-0007', 'PNM-2027-0003'], t0), 'PNM-2027-0008', 'numbers run per year')
const acct: InstitutionAccount = { id: 'i1', adminUserId: 'u1', adminEmail: 'admin@klinik.test', name: 'Klinik', type: 'klinik', city: 'Padang', plan: 'pro', seats: 2, months: 1, members: ['a@klinik.test'], status: 'requested', createdAt: t0.toISOString(), invoices: [] }
const iss = issueInvoice(acct, [], t0)
assert.ok(iss.ok); assert.equal(iss.invoice.totalIdr, 398_000); assert.equal(iss.invoice.dueAt, '2027-01-19T00:00:00.000Z')
acct.invoices.unshift(iss.invoice)
assert.deepEqual(issueInvoice(acct, [iss.invoice.number], t0), { ok: false, status: 409, error: 'open_invoice_exists' }, 'one open invoice at a time')
assert.deepEqual(reconcileInvoice(acct, iss.invoice.number, { paidAmountIdr: 397_999, transferRef: 'TRF001' }, t0), { ok: false, status: 409, error: 'amount_mismatch' }, 'short transfer is not accepted')
assert.deepEqual(reconcileInvoice(acct, iss.invoice.number, { paidAmountIdr: 398_001, transferRef: 'TRF001' }, t0), { ok: false, status: 409, error: 'amount_mismatch' }, 'excess transfer is not accepted')
assert.deepEqual(reconcileInvoice(acct, iss.invoice.number, { paidAmountIdr: '398000', transferRef: 'TRF001' }, t0), { ok: false, status: 400, error: 'invalid_amount' })
assert.deepEqual(reconcileInvoice(acct, iss.invoice.number, { paidAmountIdr: 398_000, transferRef: '' }, t0), { ok: false, status: 400, error: 'invalid_transfer_ref' })
assert.deepEqual(reconcileInvoice(acct, 'PNM-2027-9999', { paidAmountIdr: 398_000, transferRef: 'TRF001' }, t0), { ok: false, status: 404, error: 'invoice_not_found' })
const rec = reconcileInvoice(acct, iss.invoice.number, { paidAmountIdr: 398_000, transferRef: 'TRF001' }, t0)
assert.ok(rec.ok); assert.equal(rec.invoice.periodEnd, '2027-02-04T00:00:00.000Z')
acct.invoices = [rec.invoice]; acct.status = 'active'
assert.deepEqual(reconcileInvoice(acct, iss.invoice.number, { paidAmountIdr: 398_000, transferRef: 'TRF001' }, t0), { ok: false, status: 409, error: 'invoice_not_open' }, 'a payment is recorded once')
// A renewal paid early starts when the paid period ends; nobody loses days.
const t1 = new Date('2027-01-25T00:00:00.000Z')
const ren = issueInvoice(acct, [iss.invoice.number], t1); assert.ok(ren.ok); assert.equal(ren.invoice.number, 'PNM-2027-0002')
const renPaid = reconcileInvoice({ ...acct, invoices: [ren.invoice, ...acct.invoices] }, ren.invoice.number, { paidAmountIdr: 398_000, transferRef: 'TRF002' }, t1)
assert.ok(renPaid.ok); assert.equal(renPaid.invoice.periodStart, '2027-02-04T00:00:00.000Z'); assert.equal(renPaid.invoice.periodEnd, '2027-03-06T00:00:00.000Z')
// Seats: a member without an account waits; a longer personal plan is never shortened; a repeat sync writes nothing.
const expiries: Record<string, string | null | undefined> = { 'a@klinik.test': undefined, 'b@klinik.test': null, 'c@klinik.test': '2028-01-01T00:00:00.000Z' }
const plan = seatGrants({ ...acct, members: ['a@klinik.test', 'b@klinik.test', 'c@klinik.test'] }, t0, (e) => expiries[e])
assert.deepEqual(plan, { invoiceNumber: iss.invoice.number, grants: [{ email: 'a@klinik.test', settingKey: 'chronicSubExpires', expires: '2027-02-04T00:00:00.000Z' }], waitingForAccount: 1 })
assert.deepEqual(seatGrants(acct, t0, () => '2027-02-04T00:00:00.000Z')?.grants, [], 'idempotent')
assert.equal(seatGrants({ ...acct, invoices: [iss.invoice] }, t0, () => undefined), undefined, 'an unpaid invoice grants nothing')
assert.equal(grantUntil('2028-01-01T00:00:00.000Z', '2027-02-04T00:00:00.000Z'), '2028-01-01T00:00:00.000Z')
assert.equal(grantUntil(undefined, '2027-02-04T00:00:00.000Z'), '2027-02-04T00:00:00.000Z')
// The member list cannot be rotated to hand out more seats than were paid for in one period.
const used: InstitutionAccount = { ...acct, invoices: [{ ...rec.invoice, grantedEmails: ['a@klinik.test', 'b@klinik.test'] }] }
assert.deepEqual(setMembers(used, ['c@klinik.test'], t0), { ok: false, status: 409, error: 'seats_used_this_period' })
assert.deepEqual(setMembers(used, ['b@klinik.test'], t0), { ok: true, members: ['b@klinik.test'] }, 'dropping a member is fine')
assert.deepEqual(setMembers(used, ['c@klinik.test'], new Date('2027-03-01T00:00:00.000Z')), { ok: true, members: ['c@klinik.test'] }, 'a new period frees the seats')

// --- merchant QR: shown unedited, and only if it is complete, reusable and in rupiah ---
const signed = (body: string) => { const text = `${body}6304`; return text + emvChecksum(text) }
const MERCHANT = '00020101021126180014ID.CO.QRIS.WWW52048062'
const QR = signed(`${MERCHANT}53033605802ID5914KLINIK CONTOH 6006PADANG`)
assert.equal(emvChecksum('123456789'), '29B1', 'published CRC-16/CCITT-FALSE check value')
assert.deepEqual(readMerchantQr(` ${QR}\n`), { method: 'qris', payload: QR, merchantName: 'KLINIK CONTOH' })
assert.equal(readMerchantQr(''), null)
assert.equal(readMerchantQr(QR.replace('CONTOH', 'CONT0H')), null, 'one wrong character is caught')
assert.equal(readMerchantQr(QR.slice(0, -6)), null, 'a cut-off code is refused')
assert.equal(readMerchantQr(signed(`${MERCHANT}53038405802ID5914KLINIK CONTOH 6006PADANG`)), null, 'not rupiah')
assert.equal(readMerchantQr(signed(`${MERCHANT}5303360540510000 5802ID5914KLINIK CONTOH 6006PADANG`)), null, 'a broken amount field')
assert.equal(readMerchantQr(signed(`${MERCHANT}53033605405100005802ID5914KLINIK CONTOH 6006PADANG`)), null, 'a code for one fixed amount')
assert.equal(readMerchantQr(signed(`${MERCHANT.replace('010211', '010212')}53033605802ID5914KLINIK CONTOH 6006PADANG`)), null, 'a one-time code')

// --- real HTTP ------------------------------------------------------------
const ownerEmail = 'inst-owner@localhost.test'
const running = await startIsolatedServer('institution-billing', ownerEmail, { env: { QRIS_PAYLOAD: QR } })
try {
  const { call } = running
  const login = async (email: string, role = 'pasien') => {
    const r = await call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(r.status, 200, `login ${email}`)
    return r.body as { token: string; user: { id: string } }
  }
  const tier = async (token: string) => (await call('GET', '/api/subscriptions/me', token)).body as { tier: string; pro: { expires: string | null } }
  const owner = await login(ownerEmail)
  const admin = await login('inst-admin@localhost.test')
  const member = await login('inst-member@localhost.test')
  const outsider = await login('inst-outsider@localhost.test', 'dokter')
  const body = { name: 'RS Sintetis Nusantara', type: 'rumah_sakit', city: 'Jakarta', plan: 'pro', seats: 2, months: 1, members: ['inst-member@localhost.test', 'inst-later@localhost.test'] }

  // 1. Request: signed-in only, validated, visible to its admin and nobody else.
  assert.equal((await call('POST', '/api/institutions', undefined, body)).status, 401)
  assert.deepEqual((await call('POST', '/api/institutions', admin.token, { ...body, seats: 0 })).body, { error: 'invalid_seats' })
  const created = await call('POST', '/api/institutions', admin.token, body)
  assert.equal(created.status, 200); assert.equal(created.body.institution.status, 'requested')
  const id = created.body.institution.id as string
  assert.equal((await call('GET', '/api/institutions/mine', admin.token)).body.institutions.length, 1)
  assert.equal((await call('GET', '/api/institutions/mine', outsider.token)).body.institutions.length, 0)
  assert.equal((await call('PUT', `/api/institutions/${id}/members`, outsider.token, { members: [] })).status, 404, 'another account cannot touch it')
  for (const [m, p] of [['GET', '/api/institutions'], ['POST', `/api/institutions/${id}/invoice`], ['POST', `/api/institutions/${id}/sync`]] as const) {
    assert.equal((await call(m, p, admin.token, m === 'POST' ? {} : undefined)).status, 403, `admin cannot ${m} ${p}`)
  }
  assert.equal((await tier(member.token)).tier, 'free', 'nothing before payment')
  assert.equal((await call('GET', '/api/institutions/mine', admin.token)).body.payment, null, 'no QR before there is a bill to pay')

  // 2. Owner issues one invoice; the plan is still not granted.
  const inv = await call('POST', `/api/institutions/${id}/invoice`, owner.token, {})
  assert.equal(inv.status, 200)
  const number = inv.body.institution.invoices[0].number as string
  assert.match(number, /^PNM-\d{4}-0001$/); assert.equal(inv.body.institution.invoices[0].totalIdr, 398_000); assert.equal(inv.body.institution.status, 'invoiced')
  assert.deepEqual((await call('POST', `/api/institutions/${id}/invoice`, owner.token, {})).body, { error: 'open_invoice_exists' })
  assert.equal((await tier(member.token)).tier, 'free', 'an issued invoice grants nothing')

  assert.deepEqual((await call('GET', '/api/institutions/mine', admin.token)).body.payment, { method: 'qris', payload: QR, merchantName: 'KLINIK CONTOH' })
  assert.equal((await call('GET', '/api/institutions/mine', outsider.token)).body.payment, null)

  // 3. The transfer must match to the rupiah and is recorded once.
  assert.deepEqual((await call('POST', `/api/institutions/${id}/invoices/${number}/reconcile`, owner.token, { paidAmountIdr: 390_000, transferRef: 'MANDIRI-001' })).body, { error: 'amount_mismatch' })
  assert.equal((await tier(member.token)).tier, 'free', 'a mismatched transfer grants nothing')
  const paid = await call('POST', `/api/institutions/${id}/invoices/${number}/reconcile`, owner.token, { paidAmountIdr: 398_000, transferRef: 'MANDIRI-001' })
  assert.equal(paid.status, 200); assert.equal(paid.body.institution.status, 'active')
  assert.deepEqual(paid.body.seats, { granted: 1, waitingForAccount: 1 })
  const periodEnd = paid.body.institution.invoices[0].periodEnd as string
  const me = await tier(member.token)
  assert.equal(me.tier, 'pro'); assert.equal(me.pro.expires, periodEnd)
  assert.deepEqual((await call('POST', `/api/institutions/${id}/invoices/${number}/reconcile`, owner.token, { paidAmountIdr: 398_000, transferRef: 'MANDIRI-001' })).body, { error: 'invoice_not_open' })
  assert.equal((await tier(admin.token)).tier, 'free', 'the admin is not a seat unless listed')
  assert.equal((await tier(outsider.token)).tier, 'free')

  // 4. A listed email that signs up after payment gets its seat on first look.
  const later = await login('inst-later@localhost.test')
  assert.equal((await tier(later.token)).tier, 'pro')

  // 5. Seats cannot be rotated within the paid period; the admin view hides the transfer reference and who used a seat.
  assert.deepEqual((await call('PUT', `/api/institutions/${id}/members`, admin.token, { members: ['inst-x@localhost.test'] })).body, { error: 'seats_used_this_period' })
  const view = (await call('GET', '/api/institutions/mine', admin.token)).body.institutions[0]
  assert.equal(view.invoices[0].status, 'paid'); assert.equal(view.invoices[0].transferRef, undefined); assert.equal(view.invoices[0].grantedEmails, undefined)
  assert.equal((await call('POST', `/api/institutions/${id}/sync`, owner.token, {})).body.seats.granted, 0, 'sync is idempotent')

  console.log('institutionBillingHttp: request, owner invoice, exact transfer, seat grants, late signup, no seat rotation; passed')
} finally {
  await running.stop()
}

// Without a valid merchant QR there is no way to pay, so no invoice is issued.
const unset = await startIsolatedServer('institution-billing-no-qr', ownerEmail, { env: { QRIS_PAYLOAD: QR.slice(0, -1) } })
try {
  const signIn = async (email: string) => (await unset.call('POST', '/api/auth/dev-login', undefined, { email, role: 'pasien', name: email })).body.token as string
  const [ownerToken, adminToken] = [await signIn(ownerEmail), await signIn('inst-admin@localhost.test')]
  const id = (await unset.call('POST', '/api/institutions', adminToken, good)).body.institution.id as string
  const refused = await unset.call('POST', `/api/institutions/${id}/invoice`, ownerToken, {})
  assert.equal(refused.status, 503); assert.deepEqual(refused.body, { error: 'merchant_qr_not_configured' })
} finally {
  await unset.stop()
}
