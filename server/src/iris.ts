// Midtrans Iris — automatic bank disbursement (payout) for PNC withdrawals.
//
// When IRIS_API_KEY is configured the withdraw endpoint disburses the rupiah
// equivalent straight to the user's bank account. Without a key it runs in
// "manual" mode: funds are reserved durably and the request is logged for the
// owner to settle by hand — so the product works either way.
//
// Ambiguous external outcomes (timeouts, network drops, 408/429/5xx, malformed
// success responses, or failures after payout creation) throw PayoutError with
// `definiteFailure = false`. Callers MUST keep funds reserved in
// `pending_reconciliation` instead of auto-refunding.
import { config } from './config.js'

const IS_PROD = process.env.IRIS_IS_PRODUCTION === 'true'
const BASE = IS_PROD
  ? 'https://app.midtrans.com/iris/api/v1'
  : 'https://app.sandbox.midtrans.com/iris/api/v1'

// Iris (creator) API key — used as Basic-auth username, blank password.
const CREATOR_KEY = process.env.IRIS_API_KEY || process.env.IRIS_CREATOR_KEY || ''
// Optional approver key, only needed when the account requires a 2nd approval.
const APPROVER_KEY = process.env.IRIS_APPROVER_KEY || ''

export const irisLive = Boolean(CREATOR_KEY)
export const IRIS_REQUEST_TIMEOUT_MS = 15_000

// Map common Indonesian bank display names to Iris bank codes.
const BANK_CODES: Record<string, string> = {
  mandiri: 'mandiri', bca: 'bca', bni: 'bni', bri: 'bri', btn: 'btn',
  cimb: 'cimb', 'cimb niaga': 'cimb', permata: 'permata', danamon: 'danamon',
  bsi: 'bsi', 'bank syariah indonesia': 'bsi', mega: 'mega', panin: 'panin',
  ocbc: 'ocbc', 'ocbc nisp': 'ocbc', maybank: 'maybank', sinarmas: 'sinarmas',
  jago: 'bank_jago', 'bank jago': 'bank_jago', seabank: 'seabank',
  gopay: 'gopay', ovo: 'ovo', dana: 'dana', shopeepay: 'shopeepay',
}

export function bankCode(name: string): string {
  const k = name.trim().toLowerCase()
  return BANK_CODES[k] || k.replace(/\s+/g, '_')
}

function authHeader(key: string): string {
  return 'Basic ' + Buffer.from(key + ':').toString('base64')
}

export interface PayoutResult {
  live: boolean
  status: 'queued' | 'processed' | 'manual'
  referenceNo?: string
  detail?: string
}

/**
 * Typed error classifying whether an Iris payout failure is unambiguously
 * rejected (`definiteFailure: true`, safe to refund) or uncertain
 * (`definiteFailure: false`, MUST hold funds for manual/provider reconciliation).
 */
export class PayoutError extends Error {
  readonly definiteFailure: boolean
  readonly code: string
  readonly httpStatus?: number
  readonly referenceNo?: string

  constructor(opts: {
    code: string
    message: string
    definiteFailure: boolean
    httpStatus?: number
    referenceNo?: string
  }) {
    super(opts.message)
    this.name = 'PayoutError'
    this.code = opts.code
    this.definiteFailure = opts.definiteFailure
    this.httpStatus = opts.httpStatus
    this.referenceNo = opts.referenceNo
  }
}

export function isDefiniteCreateRejectionStatus(httpStatus: number): boolean {
  return httpStatus === 400 || httpStatus === 401 || httpStatus === 403 || httpStatus === 404 || httpStatus === 422
}

// Disburse `amountIdr` to a bank account. Returns a result describing whether it
// went out automatically (Iris) or was queued for manual settlement.
export async function disburse(args: {
  amountIdr: number
  bank: string
  accountNumber: string
  accountHolder: string
  email: string
  timeoutMs?: number
}): Promise<PayoutResult> {
  if (!irisLive) {
    return { live: false, status: 'manual', detail: 'Iris belum dikonfigurasi — penarikan diproses manual oleh tim.' }
  }
  const timeoutMs = args.timeoutMs ?? IRIS_REQUEST_TIMEOUT_MS

  // 1) Create the payout request. Never blindly retry POST /payouts on timeout.
  let createRes: Response
  try {
    createRes = await fetch(`${BASE}/payouts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Accept: 'application/json', Authorization: authHeader(CREATOR_KEY) },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        payouts: [
          {
            beneficiary_name: args.accountHolder,
            beneficiary_account: args.accountNumber,
            beneficiary_bank: bankCode(args.bank),
            beneficiary_email: args.email,
            amount: String(Math.round(args.amountIdr)),
            notes: 'Penarikan saldo Panaceamed',
          },
        ],
      }),
    })
  } catch (err) {
    const name = (err as Error)?.name || 'NetworkError'
    throw new PayoutError({
      code: name === 'TimeoutError' || name === 'AbortError' ? 'iris_create_timeout' : 'iris_create_network_error',
      message: `iris_create_uncertain:${name}`,
      definiteFailure: false,
    })
  }

  const createData = (await createRes.json().catch(() => null)) as Record<string, unknown> | null
  if (!createRes.ok) {
    const definite = isDefiniteCreateRejectionStatus(createRes.status)
    throw new PayoutError({
      code: definite ? `iris_create_rejected_${createRes.status}` : `iris_create_uncertain_${createRes.status}`,
      message: `iris_create_${createRes.status}`,
      definiteFailure: definite,
      httpStatus: createRes.status,
    })
  }
  const payoutsArr = Array.isArray(createData?.payouts) ? (createData.payouts as Array<Record<string, unknown>>) : []
  const ref = typeof payoutsArr[0]?.reference_no === 'string' && payoutsArr[0].reference_no.trim()
    ? payoutsArr[0].reference_no.trim()
    : undefined
  if (!ref) {
    // 2xx without reference_no is ambiguous: payout may already exist at Iris.
    throw new PayoutError({
      code: 'iris_missing_reference',
      message: 'iris_no_reference',
      definiteFailure: false,
      httpStatus: createRes.status,
    })
  }

  // 2) Approve it (required before funds move). Uses the approver key when set,
  // otherwise the creator key for accounts with auto/self-approval.
  // Once `ref` exists, ANY approve HTTP/network/timeout outcome stays `queued`
  // — never throw or auto-refund a payout that Iris already accepted.
  try {
    const approveRes = await fetch(`${BASE}/payouts/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Accept: 'application/json', Authorization: authHeader(APPROVER_KEY || CREATOR_KEY) },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ reference_nos: [ref], otp: '' }),
    })
    if (!approveRes.ok) {
      return { live: true, status: 'queued', referenceNo: ref, detail: 'Payout dibuat, menunggu persetujuan.' }
    }
    return { live: true, status: 'processed', referenceNo: ref }
  } catch {
    return { live: true, status: 'queued', referenceNo: ref, detail: 'Payout dibuat; status persetujuan perlu rekonsiliasi.' }
  }
}

// Look up an existing payout by Iris reference number for safe reconciliation.
export async function irisLookupPayoutStatus(referenceNo: string, timeoutMs = IRIS_REQUEST_TIMEOUT_MS): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  if (!irisLive) return { ok: false, error: 'iris_not_configured' }
  const ref = referenceNo.trim()
  if (!ref || !/^[A-Za-z0-9_-]{4,80}$/.test(ref)) return { ok: false, error: 'invalid_reference_no' }
  try {
    const r = await fetch(`${BASE}/payouts/${encodeURIComponent(ref)}`, {
      headers: { Authorization: authHeader(CREATOR_KEY), Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!r.ok) return { ok: false, error: `iris_lookup_${r.status}` }
    const d = (await r.json().catch(() => null)) as Record<string, unknown> | null
    const status = typeof d?.status === 'string' ? d.status : ''
    return status ? { ok: true, status } : { ok: false, error: 'iris_lookup_missing_status' }
  } catch (err) {
    return { ok: false, error: (err as Error)?.name || 'iris_lookup_network_error' }
  }
}

// Account-level Iris balance (handy for the owner dashboard / preflight checks).
export async function irisBalance(timeoutMs = IRIS_REQUEST_TIMEOUT_MS): Promise<number | null> {
  if (!irisLive) return null
  try {
    const r = await fetch(`${BASE}/balance`, {
      headers: { Authorization: authHeader(CREATOR_KEY), Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    const d = (await r.json()) as any
    return r.ok ? Number(d.balance) : null
  } catch {
    return null
  }
}

void config
