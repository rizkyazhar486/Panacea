
// A real price submission shared across every user comparing the same
// facility — this IS the "real-time price" feature: no external pricing API
// exists to connect to, so every visitor sees every submission the instant
// it's saved, timestamped and attributed, instead of a single device's guess.
export interface FacilityPriceSubmission {
  id: string
  facilityId: string
  diagnosisCode?: string
  diagnosisTitle?: string
  currency: string
  low?: number
  high?: number
  confidence: 'estimated' | 'verified'
  source?: string
  /** Tidak lagi dikirim server: papan harga publik hanya menampilkan nama kontributor. */
  submittedByEmail?: string
  submittedByName: string
  at: string
}

/** Tanda tangan klinisi (server/src/modules/humanReview). Nomor izin sudah disamarkan server. */
export interface ClinicalAttestations {
  attestations: { id: string; version: string; decision: 'approve' | 'reject'; reviewer: { name: string; role: string }; createdAt: string }[]
}
export interface AttestationDraft {
  featureId: string; version: string; decision: 'approve' | 'reject'; transcript: string; termsAccepted: boolean
  reviewer: { name: string; role: string }; credential: { type: 'STR' | 'SIP'; number: string }; checklist: { item: string; checked: boolean }[]
}
/** Hak pemilik atas datanya (server/src/modules/accountData). Semua tanggal dan jumlah berasal dari server. */
export interface PermintaanDataAkun { dimintaPada: string; jatuhTempo: string; dijalankanPada?: string }
export interface AccountDataStatus {
  /** false = permintaan dicatat, tetapi server belum menghapus apa pun. */
  penghapusanAktif: boolean
  masaTungguHari: number
  hapusAkun: PermintaanDataAkun | null
  persetujuanKesehatanDitarik: PermintaanDataAkun | null
  ditahan: Record<string, number>
  tidakDapatDihapusSendiri: 'owner_account' | 'account_managed_by_institution' | null
}

export interface MarketInstrument { symbol: string; label: string; group: string; unggulan?: boolean }
export interface KatalogMetrik { kunci: string; label: string; kategori: string; satuan: string }
export interface SyncFinding { level: 'error' | 'warn' | 'ok'; judul: string; detail: string; setelan?: string; ubahKe?: string }
export interface WebhookDelivery {
  at: string
  metricGroups: { name: string; samples: number }[]
  workouts: number
  hrSamples: number
  sleepNights: number
  matched: string[]
  newestSampleDate: string | null
}
export interface SymbolHit { symbol: string; name: string; exchange: string | null; type: string | null }
export interface OntologyTerm { id: string; label: string; ontology: 'doid' | 'hp' | 'uberon' | 'fma'; description: string; iri: string }
/** Gambar anatomi/patologi dari Wikimedia Commons. license & artist WAJIB
 *  ditampilkan bersama gambarnya — itu syarat lisensi CC-nya, bukan hiasan. */
/** Ragam citra yang bisa diminta untuk satu struktur. 'xray'/'ct'/'mri'
 *  mengambil citra modalitas NYATA, bukan render 3D bergaya radiologi. */
export type ImageKind = 'anatomy' | 'pathology' | 'histology' | 'xray' | 'ct' | 'mri' | 'exercise'

export interface IcdEntry {
  code: string
  title: string
  chapter?: string
  definition?: string
  uri?: string
  /** 'icd11' = WHO ICD-11 MMS; 'icd10cm' = jalur cadangan NLM. Selalu tampil. */
  sumber: 'icd11' | 'icd10cm'
}

export interface DrugClass {
  id: string
  nama: string
  jenis: string
  relasi: string
  sumber: string
}

export interface PharmProfile {
  nama: string
  rxcui: string
  mekanisme: DrugClass[]
  efekFisiologis: DrugClass[]
  kelasFarmakologi: DrugClass[]
  atc: DrugClass[]
  indikasi: DrugClass[]
}

export interface TranslateLanguage { kode: string; nama: string; asli: string }
export interface TranslateResult {
  teks: string; dari: string; ke: string; register: string
  /** Istilah yang dilindungi dan dikembalikan utuh — ditampilkan supaya
   *  pembaca bisa melihat sendiri apa yang TIDAK diserahkan ke model. */
  dilindungi: string[]
  catatan: string[]
}

export interface PubmedArticle { pmid: string; title: string; authors: string; journal: string; year: string; url: string }

export interface AnatomyImage {
  title: string
  url: string
  sourcePage: string
  license: string
  licenseUrl: string
  artist: string
  description: string
}
export interface DrugLabelInfo { brandName: string; genericName: string; purpose: string; mechanismOfAction: string; adverseReactions: string; warnings: string; dosage: string; indications: string }
export interface MarketCandle { t: number; c: number; o?: number; h?: number; l?: number; v?: number }
export interface MarketQuote {
  symbol: string; name: string; currency: string
  price: number | null; previousClose: number | null
  change: number | null; changePct: number | null
  marketTime: string | null; exchange: string | null
  series: MarketCandle[]
  delayed: true
  source: string
}
// Frontend client for the Panaceamed backend (real Google login + Midtrans
// payments). When VITE_API_URL is unset (e.g. the GitHub Pages demo), the app
// falls back to its in-browser simulation and none of this is used.

import type { Role, Account, Patient, VitalSign, SupportiveResult, EMRRecord, EducationSheet, MedReminder } from './types'

import { galatDariRespons, SesiBerubah } from './galatApi'
import { resolveApiOrigin } from '../domains/identity/apiOrigin'
export { GalatApi, galatDariRespons } from './galatApi'

const BROWSER_HOST =
  typeof globalThis !== 'undefined' && 'location' in globalThis
    ? String((globalThis as { location?: { hostname?: string } }).location?.hostname ?? '')
    : ''
const API = import.meta.env?.VITE_STATIC_BODY_PREVIEW === true ? '' : resolveApiOrigin(import.meta.env.VITE_API_URL as string | undefined, BROWSER_HOST)
export const API_BASE = API
export const backendEnabled = Boolean(API)

export interface VisualConsultOrgan { organKey: string; labelId: string; system: string }
export interface VisualConsultPrompt { id: string; prompt: string }
export interface VisualConsultMedication { name: string; mechanism: string }
export interface VisualConsultResponse {
  id: string
  at: string
  answers: { promptId: string; text: string }[]
  review?: { at: string; understood: boolean; note?: string }
}
export interface VisualConsultSession {
  id: string
  organKey: string
  condition: string
  summary: string
  medications: VisualConsultMedication[]
  procedures: string[]
  status: 'draft' | 'approved' | 'revoked'
  createdAt: string
  approvedAt?: string
  revokedAt?: string
  shareToken?: string
  expiresAt?: string
  responses: VisualConsultResponse[]
}
export interface VisualConsultDraftInput {
  organKey: string
  condition: string
  summary: string
  medications: VisualConsultMedication[]
  procedures: string[]
}
/** What a patient sees behind a share link: no ids, no token, no other answers. */
export interface VisualConsultPublicView {
  condition: string
  organ: { key: string; label: string; system: string | null }
  summary: string
  medications: VisualConsultMedication[]
  procedures: string[]
  teachBack: VisualConsultPrompt[]
  approvedBy: string
  approvedAt?: string
  expiresAt?: string
  notice: string
}

export interface SubscriptionStatus {
  tier: 'free' | 'plus' | 'pro'
  plus: { active: boolean; expires: string | null }
  pro: { active: boolean; expires: string | null; lifetime: boolean }
  plans?: { id: 'plus' | 'pro'; name: string; priceIdr: number; pricePnc: number | null; days: number }[]
  balance: number
}
export interface IzinLabKlien { id: string; dokterEmail: string; dibuat: string; berakhir: string; dicabut?: string }
export interface FhirObservasiLab {
  id: string
  code: { coding?: { system: string; code: string; display: string }[]; text: string }
  effectiveDateTime: string
  valueQuantity: { value: number; unit: string; code?: string }
  meta?: { tag?: { code: string }[] }
  identifier?: { system: string; value: string }[]
  referenceRange?: { low?: { value: number }; high?: { value: number }; text?: string }[]
}
export interface TinjauanLabKlien { id: string; tes: string; dokterEmail: string; ditinjau: string; catatan?: string; cekUlangSebelum?: string }
export interface FhirBundelLab { resourceType: 'Bundle'; total: number; entry: { resource: FhirObservasiLab }[] }
export const apiBaseUrl = API

export interface Health {
  ok: boolean
  features: { google: boolean; payments: boolean; ai?: boolean; clinicalAi?: boolean; push?: boolean; email?: boolean; payout?: boolean; otpEmail?: boolean }
  /**
   * Kemampuan server yang terpasang. TIDAK ADA pada server versi lama, dan
   * ketiadaannya itulah keterangannya — dari situ aplikasi tahu membedakan
   * server yang belum dipasang ulang dari kegagalan yang sesungguhnya.
   */
  kemampuan?: { evidenceJson?: boolean }
  /**
   * Bentuk penyimpanan server. 'berkas' berarti seluruh data hanya ada di
   * cakram sementara dan HILANG pada deploy ulang berikutnya — akun tidak
   * dapat dipakai masuk lagi, dan catatan yang sudah tersinkron lenyap.
   * Tidak ada pada server versi lama; ketiadaannya berarti tidak diketahui,
   * bukan berarti aman.
   */
  penyimpanan?: 'mongo' | 'berkas'
  /**
   * Profil deployment server. 'hospital' berarti transkrip klinis tidak boleh
   * disimpan atau diekspor dari peramban. Tidak ada pada server versi lama.
   */
  deploymentProfile?: 'public' | 'hospital'
  aiConsultPnc?: number
  tokenToIdr: number
  midtransClientKey: string | null
  googleClientId: string | null
  promo?: { limit: number; used: number; slotsLeft: number; discountPct: number }
}

interface BackendUser {
  id: string
  email: string
  name: string
  role: Role
  picture?: string
}

// Bearer token (set on login) — robust to third-party cookie blocking when the
// frontend and backend live on different domains. Cookie auth still works too.
const TOKEN_KEY = 'pmd-token'
let authToken: string | null = (() => {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
})()
let authGeneration = 0
const authSessionListeners = new Set<() => void>()
export function subscribeAuthSessionChanges(listener: () => void): () => void {
  authSessionListeners.add(listener)
  return () => { authSessionListeners.delete(listener) }
}
export function setAuthToken(token: string | null) {
  authGeneration += 1
  authToken = token
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* ignore */
  }
  for (const listener of authSessionListeners) { try { listener() } catch { /* independent UI observer */ } }
}

// A tab must never send its old bearer under a replacement remembered login.
// This private identity is compared only; tokens/session payloads are never logged.
function requestIdentity(): string {
  try {
    const rememberedToken = localStorage.getItem(TOKEN_KEY)
    if (rememberedToken !== authToken) throw new SesiBerubah('Session changed; reload before retrying.')
    return JSON.stringify([authGeneration, authToken, localStorage.getItem('panaceamed.session.v1')])
  } catch {
    throw new SesiBerubah('Session changed or unavailable; reload before retrying.')
  }
}

/**
 * Ikat pengiriman yang ditunda ke sesi `akun` SAAT INI. Token dibaca saat permintaan berangkat, jadi antrean milik dokter A
 * yang baru mendapat giliran setelah dokter B masuk akan berangkat dengan token B. Panggil hasilnya tepat sebelum setiap
 * permintaan; ia melempar SesiBerubah (sementara, tulisan tetap diantre) bila sesinya bukan lagi sesi itu.
 */
export function ikatSesi(akun: string | undefined): () => void {
  const identitasAkun = () => {
    const identitas = requestIdentity()
    let masuk: unknown
    try { masuk = JSON.parse(localStorage.getItem('panaceamed.session.v1') ?? 'null')?.account?.id } catch { /* tidak terbaca: bukan sesi akun ini */ }
    if (!akun || masuk !== akun) throw new SesiBerubah('Another account is signed in; this change waits for its author.')
    return identitas
  }
  let awal: string | null = null
  try { awal = identitasAkun() } catch { /* sesi sudah berganti: pengiriman ini tidak pernah berangkat */ }
  return () => {
    if (identitasAkun() !== awal) throw new SesiBerubah('Session changed; this change waits for its author.')
  }
}

/** Pengirim antrean yang terikat ke sesi penulisnya: sesi diikat sekarang dan diperiksa tepat sebelum setiap kiriman. */
export function kirimDalamSesi<A, H>(akun: string | undefined, kirim: (a: A) => Promise<H>): (a: A) => Promise<H> {
  const pastikanSesi = ikatSesi(akun)
  let terverifikasi = false
  return async (a) => {
    pastikanSesi()
    if (!terverifikasi) {
      // Local account/token metadata alone is not proof of the server principal.
      // An unavailable identity check must keep the clinical write pending, not
      // classify its clinical contents as rejected or attribute it to another account.
      try {
        const principal = await api.me()
        pastikanSesi()
        if (!akun || principal.id !== akun) throw new SesiBerubah('Server account does not match the clinical author.')
        terverifikasi = true
      } catch { throw new SesiBerubah('Clinical author could not be verified; the change waits for its author.') }
    }
    pastikanSesi()
    return kirim(a)
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const identity = requestIdentity()
  const ensureCurrent = () => {
    if (requestIdentity() !== identity) throw new SesiBerubah('Session changed; reload before retrying.')
  }
  const publicConsult = path.startsWith('/api/visual-consult/shared/')
  const res = await fetch(API + path, {
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(!publicConsult && authToken ? { authorization: `Bearer ${authToken}` } : {}),
    },
    ...init,
    ...(publicConsult ? { credentials: 'omit' as const, cache: 'no-store' as const, referrerPolicy: 'no-referrer' as const } : {}),
  })
  ensureCurrent()
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    ensureCurrent()
    throw galatDariRespons(res.status, body, res.headers.get('x-request-id'))
  }
  const body = await res.json() as T
  ensureCurrent()
  return body
}


function toAccount(u: BackendUser): Account {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    isSubscriber: false,
    patientId: u.role === 'pasien' || u.role === 'dokter' ? 'p1' : undefined,
    loggedAt: new Date().toISOString(),
  }
}

/**
 * Nothing that may describe a person's health leaves this browser unless the server says, now, that its clinical AI
 * runs locally. The server refuses on its own as well; this also covers an older server that did not.
 */
async function clinicalAi(): Promise<void> {
  const identity = requestIdentity()
  const { features } = await req<Health>('/api/health')
  if (requestIdentity() !== identity) throw new SesiBerubah('Session changed; reload before retrying.')
  if (features?.clinicalAi !== true) throw new Error('ai_not_configured')
}

export const api = {
  visualConsultDraft: (lesson: typeof import('../domains/clinical/coronaryApproval').coronaryLesson) =>
    req<unknown>('/api/visual-consult/sessions', { method: 'POST', body: JSON.stringify(lesson) }),
  visualConsultRevoke: (id: string) =>
    req<unknown>(`/api/visual-consult/sessions/${encodeURIComponent(id)}/revoke`, { method: 'POST', body: '{}' }),
  visualConsultApprove: (id: string) =>
    req<unknown>(`/api/visual-consult/sessions/${encodeURIComponent(id)}/approve`, { method: 'POST', body: '{}' }),
  // Hasil lab (B7): kontrak server adalah otoritas; body advance dibangun oleh domains/lab-results.
  labResultsList: (patientId?: string) => req<unknown>(`/api/lab-results${patientId ? `?patientId=${encodeURIComponent(patientId)}` : ''}`),
  labResultAdvance: (id: string, body: { to: string; expectedStatus: string; communication?: { channel: string; note: string } }) =>
    req<unknown>(`/api/lab-results/${encodeURIComponent(id)}/advance`, { method: 'POST', body: JSON.stringify(body) }),
  // Meja hasil lab perawat/staf lab (F1): akses hanya ke pasien yang ditugaskan owner; server menegakkan.
  labResultCreate: (body: { patientId: string; item: { name: string; value: number; unit?: string; collectedAt: string }; source: 'lab-intake' | 'manual-entry' }) =>
    req<unknown>('/api/lab-results', { method: 'POST', body: JSON.stringify(body) }),
  staffMine: () => req<{ patientIds: string[] }>('/api/staff/assignments').then((r) => r.patientIds),
  ownerStaff: () => req<{ staff: { id: string; name: string; email: string; role: Role; hospital?: string | null; patientIds: string[] }[]; doctors?: { id: string; name: string; hospital: string | null }[] }>('/api/owner/staff'),
  ownerStaffHospital: (userId: string, hospital: string | null) =>
    req<{ hospital: string | null }>('/api/owner/staff-hospital', { method: 'POST', body: JSON.stringify({ userId, hospital }) }),
  ownerStaffRole: (userId: string, role: 'perawat' | 'lab' | 'pasien') =>
    req<unknown>('/api/owner/staff-role', { method: 'POST', body: JSON.stringify({ userId, role }) }),
  ownerStaffAssign: (userId: string, patientId: string, revoke = false) =>
    req<{ ok: boolean; changed: boolean }>('/api/owner/staff-assignments', { method: 'POST', body: JSON.stringify({ userId, patientId, ...(revoke ? { revoke: true } : {}) }) }),
  health: () => req<Health>('/api/health'),
  promo: () => req<{ limit: number; used: number; slotsLeft: number; discountPct: number; eligible: boolean }>('/api/promo'),
  me: () => req<{ user: BackendUser }>('/api/auth/me').then((r) => toAccount(r.user)),
  devLogin: (email: string, name: string, role: Role) =>
    req<{ user: BackendUser; token?: string }>('/api/auth/dev-login', {
      method: 'POST',
      body: JSON.stringify({ email, name, role }),
    }).then((r) => {
      if (r.token) setAuthToken(r.token)
      return toAccount(r.user)
    }),
  googleLogin: (credential: string, role: Role) =>
    req<{ user: BackendUser; token?: string }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential, role }),
    }).then((r) => {
      if (r.token) setAuthToken(r.token)
      return toAccount(r.user)
    }),
  emailOtpStart: (email: string) =>
    req<{ ok: boolean; email: string }>('/api/auth/otp/email/start', { method: 'POST', body: JSON.stringify({ email }) }),
  emailOtpVerify: (email: string, code: string, name: string, role: Role) =>
    req<{ user: BackendUser; token?: string }>('/api/auth/otp/email/verify', {
      method: 'POST',
      body: JSON.stringify({ email, code, name, role }),
    }).then((r) => {
      if (r.token) setAuthToken(r.token)
      return toAccount(r.user)
    }),
  logout: async () => {
    requestIdentity()
    const generation = authGeneration
    const token = authToken
    const session = localStorage.getItem('panaceamed.session.v1')
    try {
      return await req<{ ok: boolean }>('/api/auth/logout', { method: 'POST' })
    } finally {
      // An old logout cannot delete the token established by a newer login/tab.
      try {
        const rememberedSession = localStorage.getItem('panaceamed.session.v1')
        // Shell removes its own remembered session immediately, before this request settles.
        if (authGeneration === generation && authToken === token
          && localStorage.getItem(TOKEN_KEY) === token
          && (rememberedSession === session || rememberedSession === null)) setAuthToken(null)
      } catch { /* session unavailable: never delete an unknown replacement token */ }
    }
  },
  wallet: () =>
    req<{ balance: number; transactions: { id: string; type: string; amountPnc: number; note: string; at: string }[]; tokenToIdr: number }>(
      '/api/wallet',
    ),
  createPayment: (amountPnc: number, method: string, purpose?: string) =>
    req<{ live: boolean; orderId: string; amountIdr: number; token?: string; redirectUrl?: string; clientKey?: string }>(
      '/api/payments/create',
      { method: 'POST', body: JSON.stringify({ amountPnc, method, purpose }) },
    ),
  confirmPayment: (orderId: string) =>
    req<{ ok: boolean }>('/api/payments/confirm', { method: 'POST', body: JSON.stringify({ orderId }) }),
  paymentStatus: (orderId: string) =>
    req<{ status: 'pending' | 'paid' | 'failed' }>(`/api/payments/status/${orderId}`),
  myInstitutions: () => req<InstitutionBilling>('/api/institutions/mine'),
  topupRequest: (amountPnc: number) =>
    req<{ ok: boolean; request: ManualTopup }>('/api/wallet/topup-request', { method: 'POST', body: JSON.stringify({ amountPnc }) }),
  listTopups: () => req<{ requests: ManualTopup[] }>('/api/wallet/topups').then((r) => r.requests),
  listWithdrawals: (status?: WithdrawalRow['status']) =>
    req<{ withdrawals: WithdrawalRow[] }>(`/api/wallet/withdrawals${status ? `?status=${encodeURIComponent(status)}` : ''}`).then((r) => r.withdrawals),
  reconcileWithdrawal: (id: string, body: { action: 'confirm_paid' | 'confirm_failed_refund'; referenceNo?: string; reason?: string }) =>
    req<{ ok: boolean; withdrawal: WithdrawalRow; balance?: number }>(`/api/wallet/withdrawals/${encodeURIComponent(id)}/reconcile`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  submitApplication: (info: Record<string, string>) =>
    req<{ ok: boolean; application: Application }>('/api/applications', { method: 'POST', body: JSON.stringify(info) }),
  listApplications: () => req<{ applications: Application[] }>('/api/applications').then((r) => r.applications),
  decideApplication: (id: string, grant: boolean) =>
    req<{ ok: boolean; application: Application }>('/api/applications/decide', { method: 'POST', body: JSON.stringify({ id, grant }) }),
  decideTopup: (id: string, approve: boolean) =>
    req<{ ok: boolean; request: ManualTopup }>('/api/wallet/topups/decide', { method: 'POST', body: JSON.stringify({ id, approve }) }),
  withdraw: (amountPnc: number, bank: string, accountNumber: string, accountHolder: string, idempotencyKey?: string) =>
    req<{
      ok: boolean
      balance: number
      withdrawalId?: string
      status?: 'reserved' | 'manual' | 'queued' | 'processed' | 'pending_reconciliation' | 'failed_refunded'
      replayed?: boolean
      payout?: { live: boolean; status: 'queued' | 'processed' | 'manual'; referenceNo?: string; detail?: string }
    }>('/api/wallet/withdraw', {
      method: 'POST',
      ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
      body: JSON.stringify({ amountPnc, bank, accountNumber, accountHolder, ...(idempotencyKey ? { idempotencyKey } : {}) }),
    }),
  // compliance — audit log (owner-only) & SATUSEHAT integration status
  audit: () => req<{ entries: AuditEntry[] }>('/api/audit').then((r) => r.entries),
  stats: () => req<Stats>('/api/stats'),
  ownerUsers: () => req<{ users: UserDirectoryRow[] }>('/api/owner/users').then((r) => r.users),
  submitFeedback: (kind: FeedbackKind, text: string) =>
    req<{ ok: boolean; entry: FeedbackEntry }>('/api/feedback', { method: 'POST', body: JSON.stringify({ kind, text }) }),
  listFeedback: () => req<{ feedback: FeedbackEntry[] }>('/api/feedback').then((r) => r.feedback),
  markFeedbackRead: (id: string) => req<{ ok: boolean }>(`/api/feedback/${id}/read`, { method: 'POST' }),
  satusehatSubmit: (patient: unknown, record: unknown) =>
    req<{ ok: boolean; configured: boolean; summary: { resources: number; conditions: number; observations: number } }>(
      '/api/satusehat/encounter',
      { method: 'POST', body: JSON.stringify({ patient, record }) },
    ),
  doctors: () => req<{ doctors: DoctorRow[] }>('/api/doctors').then((r) => r.doctors),
  amVerifiedDoctor: () => req<{ verifiedDoctor: boolean }>('/api/doctors/me').then((r) => r.verifiedDoctor),
  verifyDoctor: (id: string, status: 'verified' | 'pending' = 'verified') =>
    req<{ ok: boolean }>(`/api/doctors/${id}/verify`, { method: 'POST', body: JSON.stringify({ status }) }),
  satusehatStatus: () => req<{ configured: boolean; env: string; note: string }>('/api/satusehat/status'),
  // verifier/admin/owner → notify a specific user by email
  notifyUser: (email: string, title: string, body: string, url?: string) =>
    req<{ ok: boolean; sent: number }>('/api/notify/user', { method: 'POST', body: JSON.stringify({ email, title, body, url }) }),
  // creator subscriptions (exclusive content, PNC split)
  creatorSubs: () => req<{ authors: string[]; price: number }>('/api/creator/subs'),
  creatorSubscribe: (authorEmail: string) =>
    req<{ ok: boolean; balance: number; expires: string; authorCut: number; adminCut: number }>('/api/creator/subscribe', { method: 'POST', body: JSON.stringify({ authorEmail }) }),
  // live medical news (server-proxied Google News RSS; free, keyless)
  news: () => req<{ items: LiveNewsItem[]; fetchedAt: number }>('/api/news'),
  // Live market data (server-proxied Yahoo Finance; free, keyless).
  // `delayed: true` always rides along so no caller can present it as live ticks.
  marketInstruments: () =>
    req<{ instruments: MarketInstrument[]; ranges: string[] }>('/api/markets/instruments'),
  marketQuote: (symbol: string, range: string) =>
    req<MarketQuote>(`/api/markets/quote?symbol=${encodeURIComponent(symbol)}&range=${encodeURIComponent(range)}`),
  marketWatchlist: (symbols: string[], range: string) =>
    req<{ quotes: MarketQuote[]; failed: string[] }>(
      `/api/markets/watchlist?symbols=${encodeURIComponent(symbols.join(','))}&range=${encodeURIComponent(range)}`),
  deviceWorkouts: () =>
    req<{ workouts: Record<string, unknown>[]; count: number }>('/api/workouts'),
  metricCatalog: () =>
    req<{ metrics: KatalogMetrik[]; kategori: string[]; total: number }>('/api/health-metrics/catalog'),
  deviceHrNotifications: () =>
    req<{ notifications: Record<string, unknown>[]; count: number }>('/api/hr-notifications'),
  syncDiagnosis: () =>
    req<{ findings: SyncFinding[]; deliveries: number; lastAt: string | null; recent: WebhookDelivery[] }>(
      '/api/health-sync/diagnosis'),
  marketSearch: (q: string) =>
    req<{ results: SymbolHit[] }>(`/api/markets/search?q=${encodeURIComponent(q)}`),
  marketNews: () => req<{ items: LiveNewsItem[]; fetchedAt: number }>('/api/markets/news'),
  anatomyOntology: (terms: string[]) =>
    req<{ diseases: OntologyTerm[]; phenotypes: OntologyTerm[] }>(
      `/api/anatomy/ontology?terms=${encodeURIComponent(terms.join(','))}`),
  drugInfo: (name: string) =>
    req<DrugLabelInfo>(`/api/anatomy/drug?name=${encodeURIComponent(name)}`),
  anatomyStructure: (terms: string[]) =>
    req<{ structures: OntologyTerm[] }>(
      `/api/anatomy/structure?terms=${encodeURIComponent(terms.join(','))}`),
  // ICD-11 (WHO) dengan jalur cadangan ICD-10-CM. `icd11` menyatakan jalur
  // mana yang benar-benar dipakai — layar WAJIB menampilkannya apa adanya.
  icdSearch: (q: string) =>
    req<{ results: IcdEntry[]; icd11: boolean }>(`/api/icd/search?q=${encodeURIComponent(q)}`),

  // Profil farmakologi RxClass — dasar untuk menyorot tempat kerja obat di 3D.
  drugPharmacology: (name: string) =>
    req<PharmProfile>(`/api/drug/pharmacology?name=${encodeURIComponent(name)}`),

  // Bank data zat aktif RxNorm (belasan ribu entri).
  drugIngredients: (q: string) =>
    req<{ results: Array<{ rxcui: string; nama: string }>; total: number }>(
      `/api/drug/ingredients?q=${encodeURIComponent(q)}`),

  anatomyImages: (q: string, kind: ImageKind = 'anatomy') =>
    req<{ images: AnatomyImage[] }>(
      `/api/anatomy/images?q=${encodeURIComponent(q)}&kind=${kind}`),
  // in-app notification inbox
  notifications: () => req<{ notifications: Notif[] }>('/api/notifications').then((r) => r.notifications),
  // Heart-rate log. `since` is epoch ms; omit for the last 24 hours.
  hrSeries: (since?: number) =>
    req<{ samples: HrSample[]; from: number; count: number }>(
      `/api/health-series/heart-rate${since ? `?since=${since}` : ''}`,
    ),
  sleepSeries: () => req<{ sessions: SleepNight[] }>('/api/health-series/sleep').then((r) => r.sessions),
  clearHealthSeries: () => req<{ ok: boolean }>('/api/health-series', { method: 'DELETE' }),
  healthAlertContext: () =>
    req<{ suggestedBedtime: string | null; zones: { zone: number; name: string; from: number; to: number; meaning: string }[] }>(
      '/api/health-alerts/context',
    ),
  markNotificationsRead: () => req<{ ok: boolean }>('/api/notifications/read', { method: 'POST' }),
  // web push
  pushKey: () => req<{ key: string | null }>('/api/push/key').then((r) => r.key),
  pushSubscribe: (subscription: unknown) =>
    req<{ ok: boolean }>('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription }) }),
  pushUnsubscribe: (endpoint: string) =>
    req<{ ok: boolean }>('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint }) }),
  /** Keadaan push tanpa mengirim notifikasi apa pun. */
  pushStatusServer: () =>
    req<{
      vapidDiisi: boolean; vapidDicoba: boolean; vapidGalat?: string; langganan: number
      penyimpanan: 'mongo' | 'berkas'; detakDetikLalu?: number | null; hidupDetik?: number
    }>('/api/push/status'),
  pushTest: () => req<{ ok: boolean; sent: number; reason?: string }>('/api/push/test', { method: 'POST' }),
  pushBroadcast: (title: string, body: string) =>
    req<{ ok: boolean; sent: number; recipients: number }>('/api/push/broadcast', {
      method: 'POST',
      body: JSON.stringify({ title, body }),
    }),
  listReminders: () => req<{ reminders: MedReminder[] }>('/api/reminders').then((r) => r.reminders),
  addReminder: (r: { medName: string; dose: string; timeOfDay: string; nextFireAt: string }) =>
    req<{ reminder: MedReminder }>('/api/reminders', { method: 'POST', body: JSON.stringify(r) }).then((r) => r.reminder),
  updateReminder: (id: string, patch: Partial<{ medName: string; dose: string; timeOfDay: string; nextFireAt: string; active: boolean }>) =>
    req<{ reminder: MedReminder }>(`/api/reminders/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).then((r) => r.reminder),
  removeReminder: (id: string) => req<{ ok: boolean }>(`/api/reminders/${id}`, { method: 'DELETE' }),
  // server-side Claude proxy — AI works without the user supplying a key
  aiVision: (image: string, prompt?: string) =>
    clinicalAi().then(() => req<{ text: string }>('/api/ai/vision', { method: 'POST', body: JSON.stringify({ image, prompt }) })),
  aiConsult: (messages: { role: 'user' | 'assistant'; content: string }[], idempotencyKey?: string) =>
    clinicalAi().then(() => req<{ text: string; charged: number; balance: number; consultId?: string; replayed?: boolean }>('/api/ai/consult', {
      method: 'POST',
      ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
      body: JSON.stringify({ messages, ...(idempotencyKey ? { idempotencyKey } : {}) }),
    })),
  aiMessages: (payload: {
    model: string
    system: string
    messages: { role: 'user' | 'assistant'; content: string }[]
    max_tokens?: number
    /** Optional local synthetic-research retrieval; never canonical patient truth. */
    clinical_knowledge_query?: string
    clinical_knowledge_purpose?: 'chatbot' | 'ai-emr'
    /** Reply will be machine-parsed — ask the provider for a bare JSON object. */
    json?: boolean
  }) => clinicalAi().then(() => req<{
    text: string
    knowledge?: {
      sourceId: string
      revision: string
      truthClass: 'synthetic-research-context'
      purpose: 'chatbot' | 'ai-emr'
      hitCount: number
      hits: { name: string; icd10: string; score: number }[]
    }
  }>('/api/ai/messages', { method: 'POST', body: JSON.stringify(payload) })),
  aiOperator: (mode: 'briefing' | 'content' | 'social' | 'seo' | 'ads' | 'ops') =>
    req<{ text: string; mode: string; pending?: { topups: number; topupIdr: number; doctors: number } }>(
      '/api/ai/operator',
      { method: 'POST', body: JSON.stringify({ mode }) },
    ),
  codemaxDoctorEmr: (payload: {
    encounterId: string
    careSetting: string
    rawClinicalNote: string
    ambientExposure?: {
      ambientTempC: number
      relativeHumidityPct: number
      pm25UgM3: number
      uvIndex: number
      altitudeM: number
    }
    vitals?: {
      heartRateBpm?: number
      systolicMmHg?: number
      spo2Pct?: number
      respRatePerMin?: number
      tempC?: number
    }
  }) =>
    req<{ ok: true; result?: { modelRouteUsed?: string; remoteSynthesisHint?: string } }>(
      '/api/ai/codemax/doctor-emr',
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  // user preferences (cross-device sync; never carries the API key)
  getSettings: () => req<{ settings: Record<string, unknown> }>('/api/settings').then((r) => r.settings),
  saveSettings: (settings: Record<string, unknown>) =>
    req<{ ok: boolean }>('/api/settings', { method: 'PUT', body: JSON.stringify({ settings }) }),
  clinicalAttestations: (featureId: string, version: string) => req<ClinicalAttestations>(`/api/clinical-attestations/${encodeURIComponent(featureId)}?version=${version}`),
  signClinicalAttestation: (draft: AttestationDraft) => req<unknown>('/api/clinical-attestations', { method: 'POST', body: JSON.stringify(draft) }),
  accountData: () => req<AccountDataStatus>('/api/account/data'),
  accountExport: () => req<Record<string, unknown>>('/api/account/export'),
  requestAccountDeletion: () => req<unknown>('/api/account/deletion', { method: 'POST', body: JSON.stringify({ konfirmasi: 'HAPUS' }) }),
  cancelAccountDeletion: () => req<unknown>('/api/account/deletion', { method: 'DELETE' }),
  withdrawHealthConsent: () => req<unknown>('/api/account/health-consent/withdraw', { method: 'POST', body: '{}' }),
  restoreHealthConsent: () => req<unknown>('/api/account/health-consent/restore', { method: 'POST', body: '{}' }),
  posts: () => req<{ posts: BackendPost[] }>('/api/posts').then((r) => r.posts),
  // Shared provider price board — see FacilityPriceSubmission above.
  facilityPrices: (facilityId: string, diagnosisCode?: string) =>
    req<{ prices: FacilityPriceSubmission[] }>(
      `/api/facility-prices?facilityId=${encodeURIComponent(facilityId)}${diagnosisCode ? `&diagnosisCode=${encodeURIComponent(diagnosisCode)}` : ''}`,
    ).then((r) => r.prices),
  submitFacilityPrice: (p: {
    facilityId: string
    diagnosisCode?: string
    diagnosisTitle?: string
    low?: number
    high?: number
    confidence: 'estimated' | 'verified'
    source?: string
  }) => req<{ price: FacilityPriceSubmission }>('/api/facility-prices', { method: 'POST', body: JSON.stringify(p) }).then((r) => r.price),
  // ── Connect: verifikasi, kredit kepercayaan, laporan, blokir ──────────────
  connectSaya: () => req<{
    status: string; alasanReject?: string; kredit: number; bahaya: boolean
    hapusPada?: string; radiusKm: number; diblokir: string[]
    persetujuan: { tujuan: string; pada: string; versiPemberitahuan: string; dicabutPada?: string }[]
    versiPemberitahuan: string
    teleponAkhir?: string
    teleponTerdaftar: boolean
    pelanggaran: { id: string; pada: string; alasan: string; poin: number }[]
    ambang: { awal: number; bahaya: number; hapus: number }
  }>('/api/connect/saya'),
  connectVerifikasi: (data: Record<string, unknown>) =>
    req<{ ok: true }>('/api/connect/verifikasi', { method: 'POST', body: JSON.stringify(data) }),
  connectRadius: (km: number) =>
    req<{ radiusKm: number }>('/api/connect/radius', { method: 'POST', body: JSON.stringify({ km }) }),
  connectTarikPersetujuan: () =>
    req<{ ok: boolean }>('/api/connect/tarik-persetujuan', { method: 'POST' }),
  connectDek: (batas = 50) =>
    req<{ kartu: {
      email: string; nama: string; umur: number; pekerjaan: string
      pendidikan: string; kota: string; jarakKm: number | null; kredit: number
    }[] }>(`/api/connect/dek?batas=${batas}`).then((r) => r.kartu),
  connectBlock: (email: string, buka = false) =>
    req<{ ok: true }>('/api/connect/blokir', { method: 'POST', body: JSON.stringify({ email, buka }) }),
  connectLapor: (email: string, alasan: string, catatan?: string) =>
    req<{ ok: true }>('/api/connect/lapor', { method: 'POST', body: JSON.stringify({ email, alasan, catatan }) }),
  connectTinjau: () => req<{ ajuan: any[]; laporan: any[] }>('/api/connect/tinjau'),
  connectPutusVerifikasi: (email: string, setuju: boolean, alasan?: string) =>
    req<{ ok: true }>('/api/connect/tinjau/verifikasi', { method: 'POST', body: JSON.stringify({ email, setuju, alasan }) }),
  connectPutusLaporan: (id: string, poin: number, catatan?: string) =>
    req<{ ok: true }>('/api/connect/tinjau/laporan', { method: 'POST', body: JSON.stringify({ id, poin, catatan }) }),
  connectCredit: (email: string, poin: number, alasan?: string, pulihkan = false) =>
    req<{ kredit: number; bahaya: boolean; dijadwalkanHapus: boolean }>(
      '/api/connect/tinjau/kredit', { method: 'POST', body: JSON.stringify({ email, poin, alasan, pulihkan }) }),

  // Hanya nama, peran dan gambar — server sengaja tidak mengembalikan email.
  cariOrang: (q: string) =>
    req<{ results: { id: string; name: string; role: Role; picture?: string }[] }>(
      `/api/users/search?q=${encodeURIComponent(q)}`).then((r) => r.results),
  createPost: (p: Partial<BackendPost>) =>
    req<{ post: BackendPost }>('/api/posts', { method: 'POST', body: JSON.stringify(p) }).then((r) => r.post),
  likePost: (id: string) => req<{ post: BackendPost }>(`/api/posts/${id}/like`, { method: 'POST' }).then((r) => r.post),
  reactPost: (id: string, emoji: string) =>
    req<{ post: BackendPost }>(`/api/posts/${id}/react`, { method: 'POST', body: JSON.stringify({ emoji }) }).then((r) => r.post),
  deletePost: (id: string) => req<{ ok: boolean }>(`/api/posts/${id}`, { method: 'DELETE' }),
  // Per-user health profile (manual / WHOOP / Apple Watch / other)
  getLabLog: () => req<{ log: Record<string, { id: string; tanggal: string; nilai: number; rujukanBawah?: number; rujukanAtas?: number }[]>; diperbaruiPada: string | null }>('/api/lab-log'),
  getKeadaanLongitudinal: () => req<{
    subjectId: string
    revision: string
    generatedAt: string
    lab: {
      diperbaruiPada: string | null
      truthClass: 'patient-recorded'
      source: 'lab-log'
      method: 'patient-transcribed-lab-report'
      log: Record<string, { id: string; tanggal: string; nilai: number; rujukanBawah?: number; rujukanAtas?: number }[]>
    }
    care: {
      truthClass: 'server-stored'
      source: 'care-plans'
      plans: { plan: import('./continuousCareOperatingSystem').ContinuousCarePlan; reports: import('./continuousCareOperatingSystem').DailyAnamnesisSubmissionInput[] }[]
      reviews: TinjauanLabKlien[]
    }
    clinical: {
      truthClass: 'server-stored'
      source: 'clinical'
      records: Record<string, EMRRecord>
      vitals: Record<string, VitalSign[]>
      encounters: Record<string, EMRRecord[]>
    } | null
    device: {
      truthClass: 'patient-recorded'
      source: 'health-profile'
      method: 'device-sync' | 'manual-or-import'
      updatedAt: string | null
      lastDeviceSyncAt: string | null
      deviceSyncSource: string | null
      current: Record<string, number>
      history: { date: string; metrics: Record<string, number> }[]
      selfVitals: { id: string; at: string; systolic: number; diastolic: number; heartRate: number; spo2: number; tempC: number }[]
      vo2maxLog: { id: string; at: string; value: number; method: string }[]
    }
    diary?: {
      truthClass: 'patient-recorded'
      source: 'health-profile'
      sleep: { id: string; date: string; hours: number; bedtimeConsistent: boolean }[]
      foods: { id: string; date: string; name: string; grams: number; kcal: number; protein: number; carbs: number; fat: number }[]
      wellness: { date: string; sleepHr?: number; waterMl?: number }[]
      training?: { id: string; date: string; rpe: number; type: string; note?: string }[]
      gps?: { id: string; name: string; sport: string; sportType: string; emoji?: string; distKm: number; durSec: number; avgSpeedKmh: number; kcal: number; at: string; avgHr?: number; maxHr?: number }[]
      removed?: { foods: string[]; sleep: string[]; training?: string[]; gps?: string[] }
    }
  }>('/api/keadaan-longitudinal'),
  putLabLog: (log: Record<string, { id: string; tanggal: string; nilai: number; rujukanBawah?: number; rujukanAtas?: number }[]>, diperbaruiPada: string) =>
    req<{ log: Record<string, { id: string; tanggal: string; nilai: number; rujukanBawah?: number; rujukanAtas?: number }[]>; diperbaruiPada: string }>('/api/lab-log', { method: 'PUT', body: JSON.stringify({ log, diperbaruiPada }) }),
  getLabFhir: () => req<FhirBundelLab>('/api/lab-log/fhir'),
  // Studi validasi klinis (lihat src/lib/validasiKlinis.ts). Identitas penilai ditetapkan server.
  validationStudies: () => req<{ studies: { protokol: import('./validasiKlinis').Protokol; jumlahKasus: number; sudahSaya: number }[] }>('/api/validation/studies'),
  validationCases: (id: string) => req<{ protokol: import('./validasiKlinis').Protokol; cases: (import('./validasiKlinis').KasusBeku & { sudahSaya: boolean })[] }>(`/api/validation/${encodeURIComponent(id)}/cases`),
  submitValidationAssessment: (id: string, body: unknown) => req<{ ok: true; urutan: number; sidik: string }>(`/api/validation/${encodeURIComponent(id)}/assessments`, { method: 'POST', body: JSON.stringify(body) }),
  reportValidationSafetyEvent: (body: unknown) => req<{ ok: true }>('/api/validation/safety-events', { method: 'POST', body: JSON.stringify(body) }),
  validationDisagreements: (id: string) => req<{ cases: { kasus: import('./validasiKlinis').KasusBeku; penilaian: { benar: boolean; bahaya: string; omisi: string[]; override: { dilakukan: boolean; alasan?: string }; klaimTakDidukung: number }[] }[] }>(`/api/validation/${encodeURIComponent(id)}/disagreements`),
  submitValidationAdjudication: (body: unknown) => req<{ ok: true }>('/api/validation/adjudications', { method: 'POST', body: JSON.stringify(body) }),
  submitValidationUsability: (id: string, body: unknown) => req<{ ok: true }>(`/api/validation/${encodeURIComponent(id)}/usability`, { method: 'POST', body: JSON.stringify(body) }),
  validationLedger: () => req<{ ledger: import('./validasiKlinis').Catatan[] }>('/api/validation/ledger'),
  getLabShares: () => req<{ shares: IzinLabKlien[]; audit: { waktu: string; aktor: string; aksi: string; izinId: string }[]; reviews: TinjauanLabKlien[] }>('/api/lab-log/shares'),
  shareLab: (dokterEmail: string, hari: number) => req<IzinLabKlien>('/api/lab-log/shares', { method: 'POST', body: JSON.stringify({ dokterEmail, hari }) }),
  revokeLabShare: (id: string) => req<IzinLabKlien>(`/api/lab-log/shares/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clinicianLabShares: () => req<{ shares: { id: string; berakhir: string; pasien: string }[] }>('/api/clinician/lab-shares'),
  clinicianLabFhir: (id: string) => req<{ pasien: string; dibuat: string; berakhir: string; reviews: TinjauanLabKlien[]; bundle: FhirBundelLab; verifiedVitals: (VitalSign & { dicatatOleh: { id: string; klinisi: true } })[] }>(`/api/clinician/lab-shares/${encodeURIComponent(id)}/fhir`),
  reviewLab: (izinId: string, tes: string, catatan: string, cekUlangSebelum: string) =>
    req<TinjauanLabKlien>(`/api/clinician/lab-shares/${encodeURIComponent(izinId)}/review`, { method: 'POST', body: JSON.stringify({ tes, catatan, cekUlangSebelum }) }),
  carePlans: () => req<{ plans: { plan: import('./continuousCareOperatingSystem').ContinuousCarePlan; dokterEmail: string; reports: import('./continuousCareOperatingSystem').DailyAnamnesisSubmissionInput[] }[] }>('/api/care/plans'),
  submitCareReport: (planId: string, scheduledFor: string, answers: { questionId: string; value: boolean | number | string }[], extra?: { clientId: string; authoredAt: string }) =>
    req<import('./continuousCareOperatingSystem').DailyAnamnesisSubmissionInput>('/api/care/reports', { method: 'POST', body: JSON.stringify({ planId, scheduledFor, answers, ...extra }) }),
  clinicianCare: (izinId: string) => req<{ plan: import('./continuousCareOperatingSystem').ContinuousCarePlan | null; unsignedPlan?: import('./continuousCareOperatingSystem').ContinuousCarePlan | null; reports: import('./continuousCareOperatingSystem').DailyAnamnesisSubmissionInput[] }>(`/api/clinician/lab-shares/${encodeURIComponent(izinId)}/care`),
  createCarePlan: (izinId: string, body: unknown) =>
    req<import('./continuousCareOperatingSystem').ContinuousCarePlan>(`/api/clinician/lab-shares/${encodeURIComponent(izinId)}/care-plan`, { method: 'POST', body: JSON.stringify(body) }),
  getHealthProfile: () => req<{ profile: Record<string, unknown> }>('/api/health-profile').then((r) => r.profile),
  saveHealthProfile: (profile: Record<string, unknown>) =>
    req<{ ok: boolean; profile: Record<string, unknown> }>('/api/health-profile', { method: 'PUT', body: JSON.stringify({ profile }) }).then((r) => r.profile),
  putSelfVitalsLog: (selfVitals: { id: string; at: string; systolic: number; diastolic: number; heartRate: number; spo2: number; tempC: number }[]) =>
    req<{ ok: boolean; selfVitals: typeof selfVitals }>('/api/health-series/self-vitals', { method: 'PUT', body: JSON.stringify({ selfVitals }) }),
  putVo2maxLog: (vo2maxLog: { id: string; at: string; value: number; method: string }[]) =>
    req<{ ok: boolean; vo2maxLog: typeof vo2maxLog }>('/api/health-series/vo2max', { method: 'PUT', body: JSON.stringify({ vo2maxLog }) }),
  putDiary: (body: {
    sleepLogs?: { id: string; date: string; hours: number; bedtimeConsistent: boolean }[]
    foods?: { id: string; date: string; name: string; grams: number; kcal: number; protein: number; carbs: number; fat: number }[]
    wellness?: { date: string; sleepHr?: number; waterMl?: number }[]
    removeFoodIds?: string[]
    removeSleepIds?: string[]
    removeTrainingIds?: string[]
    removeGpsIds?: string[]
    trainingLogs?: { id: string; date: string; rpe: number; type: string; note?: string }[]
    gpsActivities?: { id: string; name: string; sport: string; sportType: string; emoji?: string; distKm: number; durSec: number; avgSpeedKmh: number; kcal: number; at: string; avgHr?: number; maxHr?: number }[]
  }) => req<{ ok: boolean }>('/api/health-series/diary', { method: 'PUT', body: JSON.stringify(body) }),
  // Apple Health auto-sync via the "Health Auto Export" app's REST API automation.
  peekHealthWebhookToken: () => req<{ token: string | null; active?: boolean }>('/api/health-profile/webhook-token?create=0'),
  getHealthWebhookToken: () => req<{ token: string }>('/api/health-profile/webhook-token').then((r) => r.token),
  rotateHealthWebhookToken: () => req<{ token: string }>('/api/health-profile/webhook-token/rotate', { method: 'POST' }).then((r) => r.token),
  revokeHealthWebhookToken: () => req<{ ok: boolean; revoked: boolean; active: boolean }>('/api/health-profile/webhook-token', { method: 'DELETE' }),
  // Live sports scores (free sources — see server/src/sports.ts for coverage & gaps)
  cariPangan: (q: string, kode?: string) =>
    req<{ pangan: { kode?: string; nama: string; merek?: string; kkal100?: number; karbo100?: number; protein100?: number; lemak100?: number; serat100?: number; garam100?: number; sumber: string }[]; error?: string }>(
      `/api/pangan?q=${encodeURIComponent(q)}${kode ? `&kode=${encodeURIComponent(kode)}` : ''}`,
    ).then((r) => { if (r.error) throw new Error(r.error); return r.pangan }),
  simpanRingkasan: (ringkasan: Record<string, unknown>) =>
    req<{ ringkasan: Record<string, unknown> }>('/api/ringkasan', { method: 'PUT', body: JSON.stringify({ ringkasan }) }),
  lingkungan: (kota: string) =>
    req<{
      kota: string; aqi?: number; pm25?: number; pm10?: number; uv?: number; uvMaks?: number
      suhuC?: number; terasaC?: number; lembapPct?: number; terbit?: string; terbenam?: string
      sumber: string; error?: string
    }>(
      `/api/lingkungan?kota=${encodeURIComponent(kota)}`,
    ),
  getSportsLeagues: () => req<{ leagues: { id: string; label: string }[]; unavailable: { leagueId: string; label: string; unavailable: true; reason: string }[] }>('/api/sports/leagues'),
  getClinicalCalcAccess: () =>
    req<{ unlocked: boolean; free: boolean; limit: number; slotsLeft: number; pricePnc: number; priceIdr: number }>('/api/clinical-calculators/access'),
  getSubscriptions: () => req<SubscriptionStatus & { accountId: string }>('/api/subscriptions/me'),
  purchaseSubscription: (plan: 'plus' | 'pro', purchaseId: string, accountId: string) =>
    req<SubscriptionStatus & { ok: true; purchaseId: string; plan: 'plus' | 'pro'; expires: string }>('/api/subscriptions/purchase-pnc/v2', { method: 'POST', body: JSON.stringify({ plan, purchaseId, accountId }) }),
  getVisualConsultCatalog: () =>
    req<{ organs: VisualConsultOrgan[]; teachBack: VisualConsultPrompt[] }>('/api/visual-consult/catalog'),
  listVisualConsults: () => req<{ sessions: VisualConsultSession[] }>('/api/visual-consult/sessions'),
  createVisualConsult: (draft: VisualConsultDraftInput) =>
    req<{ ok: true; session: VisualConsultSession }>('/api/visual-consult/sessions', { method: 'POST', body: JSON.stringify(draft) }),
  approveVisualConsult: (id: string) =>
    req<{ ok: true; session: VisualConsultSession; sharePath: string }>(`/api/visual-consult/sessions/${encodeURIComponent(id)}/approve`, { method: 'POST' }),
  revokeVisualConsult: (id: string) =>
    req<{ ok: true; session: VisualConsultSession }>(`/api/visual-consult/sessions/${encodeURIComponent(id)}/revoke`, { method: 'POST' }),
  reviewVisualConsultResponse: (id: string, responseId: string, understood: boolean, note?: string) =>
    req<{ ok: true; response: VisualConsultResponse }>(
      `/api/visual-consult/sessions/${encodeURIComponent(id)}/responses/${encodeURIComponent(responseId)}/review`,
      { method: 'POST', body: JSON.stringify({ understood, ...(note ? { note } : {}) }) },
    ),
  getSharedVisualConsult: (token: string) =>
    req<VisualConsultPublicView>(`/api/visual-consult/shared/${encodeURIComponent(token)}`),
  submitVisualConsultTeachBack: (token: string, answers: { promptId: string; text: string }[]) =>
    req<{ ok: true }>(`/api/visual-consult/shared/${encodeURIComponent(token)}/teach-back`, { method: 'POST', body: JSON.stringify({ answers }) }),
  unlockClinicalCalcPnc: () =>
    req<{ ok: boolean; unlocked: boolean; balance: number }>('/api/clinical-calculators/unlock-pnc', { method: 'POST' }),
  getSportsScores: (league: string, dates?: string) =>
    req<{ leagueId: string; label: string; events: unknown[]; error?: string }>(
      `/api/sports/scores?league=${encodeURIComponent(league)}${dates ? `&dates=${encodeURIComponent(dates)}` : ''}`,
    ),
  getF1Info: () => req<{ next?: { raceName: string; circuit: string; location: string; date: string; time?: string }; lastRaceName?: string; lastPodium?: { position: string; driver: string; constructor: string }[]; error?: string }>('/api/sports/f1'),
  getMotoGpInfo: () => req<{ next?: { name: string; circuit: string; country: string; date: string }; lastRaceName?: string; lastRaceDate?: string; error?: string }>('/api/sports/motogp'),
  translateLanguages: () =>
    req<{ languages: TranslateLanguage[]; registers: { key: string; label: string }[] }>('/api/translate/languages'),
  translate: (text: string, from: string, to: string, register: string, terms: string[] = []) =>
    clinicalAi().then(() => req<TranslateResult>('/api/translate', {
      method: 'POST',
      body: JSON.stringify({ text, from, to, register, terms }),
    })),

  searchPubmed: (q: string) => req<{ articles: { pmid: string; title: string; authors: string; journal: string; year: string; url: string }[]; error?: string }>(`/api/evidence/pubmed?q=${encodeURIComponent(q)}`),
  searchTrials: (q: string, recruiting: boolean, country: string) => req<{ trials: { nctId: string; title: string; status: string; conditions: string; phase: string; locations: string; url: string }[]; error?: string }>(`/api/trials?q=${encodeURIComponent(q)}${recruiting ? '&recruiting=1' : ''}${country ? `&country=${encodeURIComponent(country)}` : ''}`),
  lookupDrug: (q: string) => req<{ drug: { brand: string; generic: string; purpose: string; usage: string; warnings: string; dosage: string; adverse: string; manufacturer: string } | null; error?: string }>(`/api/drugs/label?q=${encodeURIComponent(q)}`),
  lookupGene: (q: string) => req<{ gene: { symbol: string; name: string; summary: string; aliases: string[]; type: string; chromosome: string; location: string; entrezId: string; ensemblId: string } | null; error?: string }>(`/api/genes/info?q=${encodeURIComponent(q)}`),
  findRelatedDrugs: (q: string) => req<{ drugs: { name: string; tty: string }[]; error?: string }>(`/api/drugs/related?q=${encodeURIComponent(q)}`),
  getSportsFavorites: () => req<{ teams: string[] }>('/api/sports/favorites').then((r) => r.teams),
  saveSportsFavorites: (teams: string[]) => req<{ teams: string[] }>('/api/sports/favorites', { method: 'PUT', body: JSON.stringify({ teams }) }).then((r) => r.teams),
  patchPost: (id: string, patch: Record<string, unknown>) =>
    req<{ post: BackendPost }>(`/api/posts/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).then((r) => r.post),
  // Club Hub meets — real, server-persisted; join counts are actual RSVPs.
  meets: () => req<{ meets: BackendMeet[] }>('/api/meets').then((r) => r.meets),
  createMeet: (m: Partial<BackendMeet>) =>
    req<{ meet: BackendMeet }>('/api/meets', { method: 'POST', body: JSON.stringify(m) }).then((r) => r.meet),
  rsvpMeet: (id: string, status: 'joined' | 'maybe' | 'none') =>
    req<{ meet: BackendMeet }>(`/api/meets/${id}/rsvp`, { method: 'POST', body: JSON.stringify({ status }) }).then((r) => r.meet),
  deleteMeet: (id: string) => req<{ ok: boolean }>(`/api/meets/${id}`, { method: 'DELETE' }),
  // Club Hub clubs — real, server-persisted; member counts are actual joins.
  clubs: () => req<{ clubs: BackendClub[] }>('/api/clubs').then((r) => r.clubs),
  createClub: (c: Partial<BackendClub>) =>
    req<{ club: BackendClub }>('/api/clubs', { method: 'POST', body: JSON.stringify(c) }).then((r) => r.club),
  joinClub: (id: string) => req<{ club: BackendClub }>(`/api/clubs/${id}/join`, { method: 'POST' }).then((r) => r.club),
  deleteClub: (id: string) => req<{ ok: boolean }>(`/api/clubs/${id}`, { method: 'DELETE' }),
  // Second opinion — AI drafts privately for a doctor to review; patients only
  // ever receive the doctor's finalized text.
  submitSecondOpinion: (b: { currentDiagnosis: string; currentTreatment: string; symptoms: string; history: string }) =>
    req<{ request: BackendSecondOpinion }>('/api/second-opinion', { method: 'POST', body: JSON.stringify(b) }).then((r) => r.request),
  listSecondOpinions: () => req<{ requests: BackendSecondOpinion[] }>('/api/second-opinion').then((r) => r.requests),
  completeSecondOpinion: (id: string, finalOpinion: string) =>
    req<{ request: BackendSecondOpinion }>(`/api/second-opinion/${id}/complete`, { method: 'POST', body: JSON.stringify({ finalOpinion }) }).then((r) => r.request),
  // clinical persistence
  clinical: () => req<ClinicalData>('/api/clinical'),
  issueLinkCode: (patientId: string) =>
    req<{ code: string; expiresAt: string }>(`/api/clinical/patient/${encodeURIComponent(patientId)}/link-code`, { method: 'POST' }),
  linkStatus: (patientId: string) =>
    req<{ linked: boolean; linkedAt?: string }>(`/api/clinical/patient/${encodeURIComponent(patientId)}/link-status`),
  redeemLinkCode: (code: string) =>
    req<{ ok: boolean; patientId: string }>('/api/clinical/link', { method: 'POST', body: JSON.stringify({ code }) }),
  myLinks: () => req<{ links: { patientId: string; linkedAt: string }[] }>('/api/clinical/links'),
  unlink: (patientId: string) => req<{ ok: boolean }>(`/api/clinical/link/${encodeURIComponent(patientId)}`, { method: 'DELETE' }),
  closeEncounter: (patientId: string) =>
    req<{ ok: boolean; encounter: EMRRecord & { encounterId: string; closedAt: string; closedBy?: string }; record: EMRRecord }>('/api/clinical/encounter/close', { method: 'POST', body: JSON.stringify({ patientId }) }),
  encounters: (patientId: string) =>
    req<{ encounters: (EMRRecord & { encounterId: string; closedAt: string; closedBy?: string })[] }>(`/api/clinical/encounters/${encodeURIComponent(patientId)}`),
  saveRecordRemote: (patientId: string, record: EMRRecord) =>
    req<{ ok: boolean; record: EMRRecord }>('/api/clinical/record', { method: 'POST', body: JSON.stringify({ patientId, record }) }),
  recordEncounters: (patientId: string) =>
    req<{ records: EMRRecord[] }>(`/api/clinical/records/${encodeURIComponent(patientId)}`).then((r) => r.records),
  recordHistory: (patientId: string, recordId?: string) =>
    req<{ history: EMRRecord[] }>(
      `/api/clinical/record-history/${encodeURIComponent(patientId)}${recordId ? `?recordId=${encodeURIComponent(recordId)}` : ''}`,
    ).then((r) => r.history),
  saveEducationRemote: (patientId: string, sheet: EducationSheet) =>
    req<{ ok: boolean }>('/api/clinical/education', { method: 'POST', body: JSON.stringify({ patientId, sheet }) }),
  addVitalRemote: (patientId: string, vital: VitalSign) =>
    req<{ ok: boolean }>('/api/clinical/vital', { method: 'POST', body: JSON.stringify({ patientId, vital }) }),
  addSupportiveRemote: (patientId: string, result: SupportiveResult) =>
    req<{ ok: boolean }>('/api/clinical/supportive', { method: 'POST', body: JSON.stringify({ patientId, result }) }),
  addPatientRemote: (patient: Patient) =>
    req<{ ok: boolean }>('/api/clinical/patient', { method: 'POST', body: JSON.stringify({ patient }) }),
}

export interface ClinicalData {
  patients: Patient[]
  vitals: Record<string, VitalSign[]>
  supportive: Record<string, SupportiveResult[]>
  records: Record<string, EMRRecord>
  recordEncounters?: Record<string, EMRRecord[]>
  recordHistory?: Record<string, EMRRecord[]>
  education: Record<string, EducationSheet>
}

export interface LiveNewsItem {
  title: string
  link: string
  source: string
  pubDate: string
  region: 'domestic' | 'international'
}

export interface HrSample {
  /** Epoch milliseconds. */
  t: number
  bpm: number
  lo?: number
  hi?: number
  kind: 'heart_rate' | 'resting' | 'walking_avg' | 'workout'
}

export interface SleepNight {
  date: string
  start?: string
  end?: string
  totalH?: number
  deepH?: number
  remH?: number
  coreH?: number
  awakeH?: number
  inBedH?: number
  source?: string
}

export interface Notif {
  id: string
  title: string
  body: string
  url?: string
  at: string
  read: boolean
}

export interface Stats {
  totalUsers: number
  doctors: number
  patients: number
  posts: number
  orders: number
  paidOrders: number
  revenueIdr: number
  pushSubscribers: number
  signups7d: { day: string; count: number }[]
  revenue7d: { day: string; idr: number }[]
}

export interface UserDirectoryRow {
  id: string
  email: string
  name: string
  role: string
  createdAt: string
  walletBalance: number
  ordersCount: number
  paidOrdersCount: number
  totalPaidIdr: number
  subscriptions: {
    clinicalCalcUnlocked: boolean
    longevityActive: boolean
    longevityExpires: string | null
    chronicActive: boolean
    chronicLifetime: boolean
    chronicExpires: string | null
  }
}

export type FeedbackKind = 'Suggestion' | 'Problem/Bug' | 'Question' | 'Compliment' | 'Feature Request'
export interface FeedbackEntry {
  id: string
  userId: string
  userEmail: string
  userName: string
  kind: FeedbackKind
  text: string
  at: string
  read: boolean
}

export interface DoctorRow {
  id: string
  email: string
  name: string
  str: string | null
  strStatus: 'pending' | 'verified'
  createdAt: string
}

export interface AuditEntry {
  id: string
  at: string
  userId: string
  userEmail: string
  action: string
  target?: string
}

export interface InstitutionBilling {
  institutions: { id: string; name: string; invoices: { number: string; status: 'issued' | 'paid' | 'void'; totalIdr: number; seats: number; months: number; dueAt: string }[] }[]
  /** The owner's merchant QR; only sent while an invoice is waiting to be paid. */
  payment: { method: 'qris'; payload: string; merchantName: string } | null
}

export interface ManualTopup {
  id: string
  userId: string
  email: string
  name: string
  amountPnc: number
  amountIdr: number
  status: 'pending' | 'approved' | 'rejected'
  at: string
  decidedAt?: string
}

export interface WithdrawalRow {
  id: string
  userId: string
  userEmail: string
  amountPnc: number
  amountIdr: number
  bank: string
  accountNumber: string
  accountHolder: string
  status: 'reserved' | 'manual' | 'queued' | 'processed' | 'pending_reconciliation' | 'failed_refunded'
  referenceNo?: string
  detail?: string
  reason?: string
  reconciledBy?: string
  reconciledAt?: string
  createdAt: string
  updatedAt: string
}

export interface Application {
  id: string
  userId: string
  email: string
  name: string
  role: string
  str?: string
  gelar?: string
  keahlian?: string
  universitas?: string
  tahunLulus?: string
  spesialis?: string
  subspesialis?: string
  pdfName?: string
  aiVerdict?: string
  status: 'pending' | 'granted' | 'rejected'
  at: string
}

export interface BackendPost {
  id: string
  authorEmail: string
  authorName: string
  role: Role
  kind: 'image' | 'video'
  activity: string
  caption: string
  mediaColor: string
  durationSec?: number
  likes: number
  reactions?: Record<string, string[]>
  at: string
}

export interface BackendMeet {
  id: string
  title: string
  club: string
  tag: string
  venue: string
  address: string
  day: number
  time: string
  durH: number
  cap: number
  feeRp: number
  notes: string[]
  lat: number
  lng: number
  emoji: string
  hostEmail: string
  hostName: string
  participants: string[]
  maybes: string[]
  createdAt: string
}

export interface BackendClub {
  id: string
  name: string
  emoji: string
  sport: string
  level: string
  desc: string
  hostEmail: string
  hostName: string
  members: string[]
  createdAt: string
}

export interface BackendSecondOpinion {
  id: string
  patientEmail: string
  patientName: string
  currentDiagnosis: string
  currentTreatment: string
  symptoms: string
  history: string
  status: 'pending_doctor' | 'completed'
  aiDraft?: string // present only in the doctor's queue view, never sent to the patient
  doctorEmail?: string
  doctorName?: string
  finalOpinion?: string
  createdAt: string
  completedAt?: string
}

// WebSocket URL for real-time consultations.
export function wsUrl(): string {
  return API.replace(/^http/, 'ws') + '/ws'
}

// Load Google Identity Services and render a real Sign-In button.
let gisPromise: Promise<void> | null = null
function loadGis(): Promise<void> {
  if (gisPromise) return gisPromise
  gisPromise = new Promise((resolve, reject) => {
    if ((window as any).google?.accounts?.id) return resolve()
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      gisPromise = null
      s.remove()
      reject(new Error('gis_load_failed'))
    }
    document.head.appendChild(s)
  })
  return gisPromise
}

export async function renderGoogleButton(
  el: HTMLElement,
  clientId: string,
  onCredential: (credential: string) => void,
  options: { theme?: 'outline' | 'filled_black' | 'filled_blue' } = {},
) {
  await loadGis()
  const g = (window as any).google
  el.innerHTML = ''
  g.accounts.id.initialize({
    client_id: clientId,
    callback: (resp: { credential: string }) => onCredential(resp.credential),
  })
  const width = Math.max(240, Math.min(320, Math.floor(el.clientWidth || 300)))
  g.accounts.id.renderButton(el, {
    theme: options.theme ?? 'outline',
    size: 'large',
    width,
    text: 'signin_with',
  })
}
