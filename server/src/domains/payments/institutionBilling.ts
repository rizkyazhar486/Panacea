// Institutional plans paid by manual invoice and the owner's merchant QR.
//
// A clinic, hospital, university or company asks for N seats of Plus or Pro for
// a number of months. The owner checks the request and issues an invoice
// (tagihan). The institution scans the merchant QR shown in the app (see qris.ts)
// and pays the exact total. The owner matches it and records it; only then do
// the seats get the plan, until the end of the paid period.
//
// No merchant or payment gateway is involved (constitution art. 94). Nothing
// here moves money: it records what the owner saw on the bank statement.
//
// Pure functions (no I/O, `now` injected) so every rule is testable offline.

import { SUBSCRIPTION_PLANS, isPlanId, type PlanId } from './subscriptions.js'

export const INSTITUTION_TYPES = ['klinik', 'rumah_sakit', 'universitas', 'perusahaan', 'lainnya'] as const
export type InstitutionType = (typeof INSTITUTION_TYPES)[number]
export const BILLING_MONTHS = [1, 3, 6, 12] as const
export const INSTITUTION_LIMITS = Object.freeze({ nameChars: 120, cityChars: 80, maxSeats: 500, invoiceDueDays: 14, daysPerMonth: 30, maxAccountsPerUser: 5 })

export type InvoiceStatus = 'issued' | 'paid' | 'void'
export interface InstitutionInvoice {
  number: string
  issuedAt: string
  dueAt: string
  plan: PlanId
  seats: number
  months: number
  unitPriceIdr: number
  totalIdr: number
  status: InvoiceStatus
  paidAt?: string
  paidAmountIdr?: number
  transferRef?: string
  periodStart?: string
  periodEnd?: string
  /** Every email that received the plan from this invoice. A seat is used once per period. */
  grantedEmails?: string[]
  voidedAt?: string
}

export type InstitutionStatus = 'requested' | 'invoiced' | 'active' | 'rejected'
export interface InstitutionAccount {
  id: string
  adminUserId: string
  adminEmail: string
  name: string
  type: InstitutionType
  city: string
  plan: PlanId
  seats: number
  months: number
  members: string[]
  status: InstitutionStatus
  createdAt: string
  invoices: InstitutionInvoice[]
}

export type InstitutionError =
  | 'invalid_name' | 'invalid_type' | 'invalid_city' | 'unknown_plan' | 'invalid_seats' | 'invalid_months'
  | 'invalid_members' | 'too_many_members' | 'seats_used_this_period'
  | 'not_requested' | 'open_invoice_exists' | 'rejected_account' | 'invoice_not_found' | 'invoice_not_open'
  | 'amount_mismatch' | 'invalid_transfer_ref' | 'invalid_amount'

type Fail = { ok: false; status: 400 | 404 | 409; error: InstitutionError }
const fail = (status: 400 | 404 | 409, error: InstitutionError): Fail => ({ ok: false, status, error })

const EMAIL = /^[^\s@<>()[\],;:"]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/
const CONTROL = /[\u0000-\u001f\u007f<>]/

function cleanLine(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const s = value.trim()
  if (s.length < 2 || s.length > max || CONTROL.test(s)) return undefined
  return s
}

/** Lower-cased, de-duplicated emails; undefined if any entry is not an email. */
export function normalizeMembers(value: unknown): string[] | undefined {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > INSTITUTION_LIMITS.maxSeats) return undefined
  const out: string[] = []
  for (const v of value) {
    if (typeof v !== 'string') return undefined
    const e = v.trim().toLowerCase()
    if (!EMAIL.test(e)) return undefined
    if (!out.includes(e)) out.push(e)
  }
  return out
}

export interface InstitutionRequestInput {
  name: string
  type: InstitutionType
  city: string
  plan: PlanId
  seats: number
  months: number
  members: string[]
}

export function validateInstitutionRequest(body: unknown): { ok: true; value: InstitutionRequestInput } | Fail {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const name = cleanLine(b.name, INSTITUTION_LIMITS.nameChars)
  if (!name) return fail(400, 'invalid_name')
  if (!(INSTITUTION_TYPES as readonly unknown[]).includes(b.type)) return fail(400, 'invalid_type')
  const city = cleanLine(b.city, INSTITUTION_LIMITS.cityChars)
  if (!city) return fail(400, 'invalid_city')
  if (!isPlanId(b.plan)) return fail(400, 'unknown_plan')
  const seats = b.seats
  if (typeof seats !== 'number' || !Number.isInteger(seats) || seats < 1 || seats > INSTITUTION_LIMITS.maxSeats) return fail(400, 'invalid_seats')
  if (!(BILLING_MONTHS as readonly unknown[]).includes(b.months)) return fail(400, 'invalid_months')
  const members = normalizeMembers(b.members)
  if (!members) return fail(400, 'invalid_members')
  if (members.length > seats) return fail(400, 'too_many_members')
  return { ok: true, value: { name, type: b.type as InstitutionType, city, plan: b.plan, seats, months: b.months as number, members } }
}

export function invoiceTotal(plan: PlanId, seats: number, months: number): { unitPriceIdr: number; totalIdr: number } {
  const unitPriceIdr = SUBSCRIPTION_PLANS[plan].priceIdr
  return { unitPriceIdr, totalIdr: unitPriceIdr * seats * months }
}

/** PNM-2026-0007: per-year running number, counted over every invoice ever issued. */
export function nextInvoiceNumber(existing: readonly string[], now: Date): string {
  const year = now.getUTCFullYear()
  const prefix = `PNM-${year}-`
  let max = 0
  for (const n of existing) {
    if (!n.startsWith(prefix)) continue
    const k = Number(n.slice(prefix.length))
    if (Number.isInteger(k) && k > max) max = k
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`
}

export const openInvoice = (a: InstitutionAccount) => a.invoices.find((i) => i.status === 'issued')

/** The paid invoice whose period covers `now`, if any. */
export function currentPaidInvoice(a: InstitutionAccount, now: Date): InstitutionInvoice | undefined {
  const t = now.getTime()
  return a.invoices.find((i) => i.status === 'paid' && !!i.periodStart && !!i.periodEnd &&
    Date.parse(i.periodStart) <= t && Date.parse(i.periodEnd) > t)
}

/** Owner issues an invoice for the requested terms (first one) or a renewal (active account). */
export function issueInvoice(a: InstitutionAccount, allNumbers: readonly string[], now: Date): { ok: true; invoice: InstitutionInvoice } | Fail {
  if (a.status === 'rejected') return fail(409, 'rejected_account')
  if (openInvoice(a)) return fail(409, 'open_invoice_exists')
  const { unitPriceIdr, totalIdr } = invoiceTotal(a.plan, a.seats, a.months)
  return {
    ok: true,
    invoice: {
      number: nextInvoiceNumber(allNumbers, now),
      issuedAt: now.toISOString(),
      dueAt: new Date(now.getTime() + INSTITUTION_LIMITS.invoiceDueDays * 86_400_000).toISOString(),
      plan: a.plan, seats: a.seats, months: a.months, unitPriceIdr, totalIdr, status: 'issued',
    },
  }
}

export function voidInvoice(a: InstitutionAccount, number: string, now: Date): { ok: true; invoice: InstitutionInvoice } | Fail {
  const inv = a.invoices.find((i) => i.number === number)
  if (!inv) return fail(404, 'invoice_not_found')
  if (inv.status !== 'issued') return fail(409, 'invoice_not_open')
  return { ok: true, invoice: { ...inv, status: 'void', voidedAt: now.toISOString() } }
}

/**
 * Record a bank transfer against an open invoice. The amount must equal the
 * total to the rupiah: a short or excess transfer is settled by a person, not
 * silently accepted. A renewal starts when the current paid period ends.
 */
export function reconcileInvoice(
  a: InstitutionAccount,
  number: string,
  input: { paidAmountIdr?: unknown; transferRef?: unknown },
  now: Date,
): { ok: true; invoice: InstitutionInvoice } | Fail {
  const inv = a.invoices.find((i) => i.number === number)
  if (!inv) return fail(404, 'invoice_not_found')
  if (inv.status !== 'issued') return fail(409, 'invoice_not_open')
  const paid = input.paidAmountIdr
  if (typeof paid !== 'number' || !Number.isSafeInteger(paid) || paid <= 0) return fail(400, 'invalid_amount')
  if (paid !== inv.totalIdr) return fail(409, 'amount_mismatch')
  const ref = typeof input.transferRef === 'string' ? input.transferRef.trim() : ''
  if (ref.length < 3 || ref.length > 80 || CONTROL.test(ref)) return fail(400, 'invalid_transfer_ref')
  const latestEnd = a.invoices
    .filter((i) => i.status === 'paid' && i.periodEnd)
    .reduce((m, i) => Math.max(m, Date.parse(i.periodEnd!)), 0)
  const start = Math.max(now.getTime(), latestEnd)
  const end = start + inv.months * INSTITUTION_LIMITS.daysPerMonth * 86_400_000
  return {
    ok: true,
    invoice: {
      ...inv, status: 'paid', paidAt: now.toISOString(), paidAmountIdr: paid, transferRef: ref,
      periodStart: new Date(start).toISOString(), periodEnd: new Date(end).toISOString(), grantedEmails: [],
    },
  }
}

/**
 * Institution admin replaces the member list. Within a paid period a seat that
 * was already given out stays used, so the list cannot be rotated to give the
 * plan to more people than were paid for.
 */
export function setMembers(a: InstitutionAccount, value: unknown, now: Date): { ok: true; members: string[] } | Fail {
  if (a.status === 'rejected') return fail(409, 'rejected_account')
  const members = normalizeMembers(value)
  if (!members) return fail(400, 'invalid_members')
  if (members.length > a.seats) return fail(400, 'too_many_members')
  const paid = currentPaidInvoice(a, now)
  if (paid) {
    const used = new Set([...(paid.grantedEmails ?? []), ...members])
    if (used.size > paid.seats) return fail(409, 'seats_used_this_period')
  }
  return { ok: true, members }
}

/** Expiry after an institutional grant: never shortens a longer personal period. */
export function grantUntil(currentIso: unknown, periodEndIso: string): string {
  const cur = typeof currentIso === 'string' ? Date.parse(currentIso) : NaN
  const end = Date.parse(periodEndIso)
  return Number.isFinite(cur) && cur > end ? new Date(cur).toISOString() : new Date(end).toISOString()
}

export interface SeatGrant { email: string; settingKey: 'longevitySubExpires' | 'chronicSubExpires'; expires: string }

/**
 * Which members get which expiry now. `expiryFor(email)` returns the member's
 * current expiry for the plan, or null when the email has no account yet (that
 * seat is granted later, when the account exists). Already-current members are
 * skipped so a repeated sync writes nothing.
 */
export function seatGrants(
  a: InstitutionAccount,
  now: Date,
  expiryFor: (email: string, key: SeatGrant['settingKey']) => string | null | undefined,
): { invoiceNumber: string; grants: SeatGrant[]; waitingForAccount: number } | undefined {
  const inv = currentPaidInvoice(a, now)
  if (!inv || !inv.periodEnd) return undefined
  const key = SUBSCRIPTION_PLANS[inv.plan].settingKey
  const grants: SeatGrant[] = []
  let waitingForAccount = 0
  for (const email of a.members) {
    const cur = expiryFor(email, key)
    if (cur === null) { waitingForAccount++; continue }
    const next = grantUntil(cur, inv.periodEnd)
    if (next !== cur) grants.push({ email, settingKey: key, expires: next })
  }
  return { invoiceNumber: inv.number, grants, waitingForAccount }
}

/** What the institution admin sees: no other customer's data, no account-existence hints. */
export function adminView(a: InstitutionAccount) {
  return {
    id: a.id, name: a.name, type: a.type, city: a.city, plan: a.plan, seats: a.seats, months: a.months,
    members: a.members, status: a.status, createdAt: a.createdAt,
    invoices: a.invoices.map(({ grantedEmails: _g, transferRef: _t, ...rest }) => rest),
  }
}
