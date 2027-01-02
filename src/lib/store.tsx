import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { parseWithdrawAmount, checkTokenAmount } from '../domains/wallet/index.ts'
import { bindPersonalHealthAccount } from '../shared/kernel/personalHealthStorageScope.ts'
import { listRememberedAccounts, resolveAutoResumeAccount, resolveLegacySessionAccount, rememberAccountProfile } from '../domains/identity/bootVitals.ts'
import { isPersonalKey, switchVaultOwner, VAULT_FULL_EVENT } from '../domains/identity/accountVault.ts'
import { normalisasiDaftarPasien } from './normalisasiPasien'
import { hariIni } from './tanggal'
import { afterFailedDelete, afterFailedShare, afterFailedUpdate, afterShare, afterUpdate } from '../domains/social'
import { api, backendEnabled, kirimDalamSesi, setAuthToken, type BackendPost } from './api'
import { bacaAntrean, kirimAtauAntre, kurasAntrean, PERISTIWA_SINKRON, type JenisOperasi, type OperasiKlinis, type TerimaBalasan } from './antreanKlinis'
import { buildPersistedSnapshot } from './state/storePersistScope'
import { akhiriSesiRs, penandaSesiRs, penyimpanSesiIni } from './governance/penjagaPenyimpananRs'
import { catatProfilServer, modeRumahSakit, snapshotTanpaTranskripBaru, stateSaatDimuat, stateSaatGantiPasien, stateSaatSesiBerakhir } from './governance/transkripKlinisBrowser'
import { createListenerSet } from './state/storeSnapshotScope'
import type {
  AppState,
  Patient,
  VitalSign,
  SupportiveResult,
  ChatMessage,
  EMRRecord,
  EducationSheet,
  Material,
  Contributor,
  WalletTx,
  Subscription,
  SubscriptionPlan,
  AIReview,
  VerifierReview,
  Account,
  Role,
  SocialPost,
  Story,
  CheckIn,
  MoodEntry,
  SupportMessage,
  Challenge,
  Circle,
  GratitudeNote,
  SportCommunity,
  SelfVital,
  SleepLog,
  Vo2MaxEntry,
  HealthGoal,
  GpsActivity,
  TrainingLog,
  LifeEvent,
  Quest,
  FoodEntry,
  WellnessDay,
  ConsultSession,
  EmailMsg,
  Order,
  PharmacyProduct,
  ProfileEdit,
  TxType,
} from './types'
import { DEFAULT_PRODUCTS } from './pharmacy'

const STORAGE_KEY = 'panaceamed.state.v3'

// The platform owner. Only this account may switch modes (owner/pasien/dokter)
// and manage which emails are allowed to sign in as Admin.
export const OWNER_EMAIL = 'rizkyazhar486@gmail.com'

export const TOKEN_TO_IDR = 1000 // 1 PNC = Rp1.000 (simulasi)
export const PLATFORM_FEE = 0.2 // (legacy) 20% — retained for compatibility
// Marketplace: every content/material sale is charged a FLAT 5 PNC platform fee
// per article (the rest is the author's royalty).
export const MARKETPLACE_FEE_PNC = 5

// ── Sinkron tulisan klinis (lihat antreanKlinis.ts) ─────────────────────────
// Tidak ada lagi `.catch(() => {})`: gangguan jaringan, sesi, atau server diantre dan dikirim ulang
// oleh akun penulisnya; penolakan server dicatat dan ditampilkan (StatusSinkronKlinis).
export const kirimOperasiKlinis = (op: OperasiKlinis): Promise<unknown> => {
  switch (op.jenis) {
    case 'patient': return api.addPatientRemote(op.payload as Patient)
    case 'vital': return api.addVitalRemote(op.patientId, op.payload as VitalSign)
    case 'supportive': return api.addSupportiveRemote(op.patientId, op.payload as SupportiveResult)
    case 'record': return api.saveRecordRemote(op.patientId, op.payload as EMRRecord)
    case 'education': return api.saveEducationRemote(op.patientId, op.payload as EducationSheet)
  }
}
export const kabarSinkron = () => { try { window.dispatchEvent(new Event(PERISTIWA_SINKRON)) } catch { /* SSR/uji */ } }
function sinkronKlinis(jenis: JenisOperasi, patientId: string, payload: unknown, akun: string | undefined, terima?: TerimaBalasan) {
  if (!backendEnabled) return
  const op: OperasiKlinis = { opId: `${jenis}-${patientId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, jenis, patientId, payload, dibuat: new Date().toISOString(), akun }
  // Diikat saat tulisan dibuat atau antrean dikuras, bukan saat gilirannya tiba: di antaranya dokter lain bisa sudah masuk.
  void kirimAtauAntre(penyimpanSesiIni(localStorage), op, kirimDalamSesi(akun, kirimOperasiKlinis), terimaSesiIni(terima)).then(kabarSinkron)
}
// Mode RS: balasan yang tiba setelah pengguna berganti tidak masuk ke state pengguna baru.
export function terimaSesiIni(terima?: TerimaBalasan): TerimaBalasan | undefined {
  const sesi = penandaSesiRs()
  return terima && ((op, hasil) => { if (sesi === penandaSesiRs()) terima(op, hasil) })
}
export function kurasSinkronKlinis(akun: string | undefined, terima?: TerimaBalasan): Promise<unknown> {
  if (!backendEnabled || !akun) return Promise.resolve()
  return kurasAntrean(penyimpanSesiIni(localStorage), kirimDalamSesi(akun, kirimOperasiKlinis), terimaSesiIni(terima), akun).then(kabarSinkron)
}
/** Rekam canonical dari balasan simpan; undefined bila balasan bukan rekam pasien operasi itu. */
export function rekamBalasan(op: OperasiKlinis, hasil: unknown): EMRRecord | undefined {
  const record = op.jenis === 'record' ? (hasil as { record?: EMRRecord } | null | undefined)?.record : undefined
  if (!record || record.patientId !== op.patientId) return undefined
  return record
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10)
}

function ingatDihapus(ada: unknown, ids: readonly string[]): string[] {
  const daftar = Array.isArray(ada) ? ada.filter((id): id is string => typeof id === 'string' && id.length > 0) : []
  const keluar = [...daftar]
  for (const id of ids) if (id && !keluar.includes(id)) keluar.push(id)
  return keluar.slice(-400)
}

function unggahHapusDiary(body: { removeFoodIds?: string[]; removeSleepIds?: string[]; removeTrainingIds?: string[]; removeGpsIds?: string[]; sleepLogs?: SleepLog[] }) {
  if (!backendEnabled) return
  api.putDiary(body).then(() => window.dispatchEvent(new Event(PERISTIWA_SINKRON))).catch(() => { /* retry when the account diary is read again */ })
}

// #9: convert a backend post into the richer local SocialPost shape.
function backendPostToSocial(p: BackendPost): SocialPost {
  return {
    id: p.id,
    authorEmail: p.authorEmail,
    authorName: p.authorName,
    role: p.role,
    kind: p.kind,
    activity: p.activity,
    caption: p.caption,
    mediaColor: p.mediaColor,
    durationSec: p.durationSec,
    photos: [],
    likes: p.likes,
    reactions: p.reactions,
    comments: 0,
    commentList: [],
    reposts: 0,
    at: p.at,
  }
}

// Union two reaction maps (emoji -> emails), de-duplicating emails per emoji.
function unionReactions(a?: Record<string, string[]>, b?: Record<string, string[]>): Record<string, string[]> | undefined {
  if (!a) return b
  if (!b) return a
  const out: Record<string, string[]> = {}
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    out[key] = [...new Set([...(a[key] ?? []), ...(b[key] ?? [])])]
  }
  return out
}

// #9: merge server posts with any local-only (offline) posts, newest first.
// For posts that exist on the server, keep the server's authoritative content
// (likes count, caption) BUT preserve the viewer's local-only interaction state
// (reactions, like/repost/bookmark flags, comment thread) and any local media —
// otherwise a poll refresh would wipe an emote/comment the user just added.
function mergePosts(server: SocialPost[], local: SocialPost[]): SocialPost[] {
  const localById = new Map(local.map((p) => [p.id, p]))
  const merged = server.map((sp) => {
    const lp = localById.get(sp.id)
    if (!lp) return sp
    return {
      ...sp,
      // Union server (cross-user) reactions with the viewer's optimistic local
      // reactions so an emote shows instantly AND others' emotes appear.
      reactions: unionReactions(sp.reactions, lp.reactions),
      likedByMe: lp.likedByMe ?? sp.likedByMe,
      repostedByMe: lp.repostedByMe ?? sp.repostedByMe,
      bookmarkedByMe: lp.bookmarkedByMe ?? sp.bookmarkedByMe,
      commentList: lp.commentList?.length ? lp.commentList : sp.commentList,
      comments: Math.max(sp.comments ?? 0, lp.comments ?? 0),
      likes: Math.max(sp.likes ?? 0, lp.likes ?? 0),
      // server's simple post model doesn't echo media back — keep local media.
      photos: lp.photos?.length ? lp.photos : sp.photos,
      videoUrl: lp.videoUrl ?? sp.videoUrl,
      videoSec: lp.videoSec ?? sp.videoSec,
      audio: lp.audio ?? sp.audio,
      syncProblem: lp.syncProblem,
      caption: sp.caption || lp.caption,
    }
  })
  const serverIds = new Set(server.map((p) => p.id))
  const localOnly = local.filter((p) => !serverIds.has(p.id))
  return [...localOnly, ...merged].sort((a, b) => (a.at < b.at ? 1 : -1))
}

// Placeholder identities used only as safe fallbacks when no real data exists
// yet (e.g. a doctor before adding any patient). These are NOT seeded content.
const PLACEHOLDER_PATIENT: Patient = {
  id: 'none', name: 'No patient yet', sex: 'L', dob: '1990-01-01', mrn: '—',
  heightCm: 0, weightKg: 0, allergies: [], chronicConditions: [], riskFlags: [], avatarColor: '#94a3b8',
}
const PLACEHOLDER_CONTRIBUTOR: Contributor = {
  id: 'me', name: 'Saya', role: 'Dokter', specialty: '', verified: false, canVerify: false,
}

// Legacy self id is retained only to migrate browser state created before the
// server user id was propagated to Account. New longitudinal identity never
// derives from email, so changing an email cannot create a second patient.
function legacySelfPatientId(email: string): string {
  return 'self-' + email.replace(/[^a-z0-9]/gi, '').slice(0, 16)
}

// Server-backed auth supplies a stable user id. Local/offline fallback must
// supply an equally stable, explicitly namespaced identity before personal
// health caches are allowed to read or write. Use the full normalized email
// (not the legacy truncated patient key) so two local accounts cannot alias.
function normalizeLocalHealthIdentity(account: Account): Account {
  const email = account.email?.trim().toLowerCase() ?? ''
  const serverId = account.id?.trim()
  const id = serverId || (email ? `local:${encodeURIComponent(email)}` : '')
  if (!id) return account
  const existingPatientId = account.patientId?.trim()
  const patientId = existingPatientId || `self-u-${id}`
  if (id === account.id && patientId === account.patientId) return account
  return { ...account, id, patientId }
}

function pindahkanKunciPasien<T>(map: Record<string, T>, dari: string, ke: string): Record<string, T> {
  if (dari === ke || !(dari in map) || ke in map) return map
  const berikut = { ...map, [ke]: map[dari] }
  delete berikut[dari]
  return berikut
}

// Build a patient record from a patient account's registration details.
function patientFromAccount(account: Account): Patient {
  const year = new Date().getFullYear() - (account.age ?? 30)
  const stable = account.id?.trim()
  return {
    id: stable ? `self-u-${stable}` : legacySelfPatientId(account.email),
    name: account.name,
    sex: account.sex ?? 'L',
    // Prefer the real date of birth from the datepicker; fall back to age estimate.
    dob: account.dob || `${year}-01-01`,
    mrn: 'PMD-' + account.email.replace(/[^0-9]/g, '').slice(0, 6).padStart(6, '0'),
    // Registration does not ask for height or weight, so they are UNKNOWN (0), never a guess. A guessed 60 kg used to
    // reach the BMI card ("22.0 Normal" for everyone), FHIR exports, sepsis fluid volumes and the vitals history as
    // if measured; every reader already treats a non-positive value as missing.
    heightCm: 0,
    weightKg: 0,
    allergies: [],
    chronicConditions: [],
    riskFlags: [],
    avatarColor: '#00BF63',
  }
}

// A clean, empty application state — no dummy/demo content.
function seed(): AppState {
  return {
    patients: [],
    activePatientId: 'none',
    vitals: {},
    supportive: {},
    chats: {},
    records: {},
    education: {},
    materials: [],
    ownedMaterialIds: [],
    contributors: [],
    wallet: { balance: 0, transactions: [] },
    subscription: { plan: 'none' } as Subscription,
    currentUserId: 'me',
    account: null,
    adminEmails: [OWNER_EMAIL],
    authorSubPrices: {},
    authorSubs: {},
    posts: [],
    stories: [],
    follows: [],
    presence: {},
    checkIns: [],
    moods: [],
    supportMessages: [],
    challenges: [],
    circles: [],
    gratitudes: [],
    communities: [],
    selfVitals: [],
    sleepLogs: [],
    eduBookmarks: [],
    quizScore: { correct: 0, total: 0 },
    vo2maxLog: [],
    goals: [],
    gpsActivities: [],
    trainingLogs: [],
    lifeEvents: {},
    quests: {},
    foods: [],
    diaryHiddenFoodIds: [],
    diaryHiddenSleepIds: [],
    diaryHiddenTrainingIds: [],
    diaryHiddenGpsIds: [],
    wellness: {},
    consults: [],
    orders: [],
    products: DEFAULT_PRODUCTS,
    profiles: {},
    emails: [],
    settings: {
      apiKey: '',
      model: 'claude-sonnet-5-5',
      doctorName: '',
      notifVitals: true,
      notifEmail: true,
      notifSms: false,
      notifAiInsights: true,
      notifBroadcasts: false,
      notifTransactions: true,
      twoFactor: false,
      biometricLock: false,
    },
  }
}

// --- Remembered session: keep the user logged in for 7 days, then auto-logout.
const SESSION_KEY = 'panaceamed.session.v1'
const SESSION_TTL = 7 * 86400000 // 7 hari

function saveSession(account: Account) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify({ account, loginAt: Date.now() })) } catch { /* ignore */ }
}
function clearSession() {
  try { localStorage.removeItem(SESSION_KEY) } catch { /* ignore */ }
}
// Returns the remembered account if the session is still within 7 days, or
// automatically adopts the active user session when the user is already onboarded
// or has saved health/wearable profiles without forcing an unwanted re-login.
function loadSession(): Account | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (raw) {
      const { account, loginAt } = JSON.parse(raw) as { account: Account; loginAt: number }
      if (account && typeof loginAt === 'number' && Date.now() - loginAt <= SESSION_TTL) {
        const normalized = normalizeLocalHealthIdentity(account)
        if (normalized !== account) {
          try { localStorage.setItem(SESSION_KEY, JSON.stringify({ account: normalized, loginAt })) } catch { /* ignore */ }
        }
        return normalized
      }
    }
    // Session lapsed: recover the identity this browser already knows (pmd_profile) so old local data is kept.
    // Fail closed: no stored email, or an explicit logout, means the login screen; the owner is never a default.
    const resumed = resolveLegacySessionAccount(OWNER_EMAIL)
    if (resumed) {
      saveSession(resumed)
      return resumed
    }
    return null
  } catch { return null }
}

/**
 * Pindahkan data pribadi peramban ke pemiliknya sebelum akun lain memakainya. false = tidak muat; akun baru tidak boleh
 * masuk, karena ia akan membaca data pemilik lama. Mode RS tidak menyimpan data pribadi di peramban, jadi dilewati.
 */
function pindahPemilikData(account: Account | null, dikenal: readonly string[] = []): boolean {
  if (typeof localStorage === 'undefined' || modeRumahSakit()) return true
  try {
    if (switchVaultOwner(localStorage, account ? account.email || account.id || '' : '', dikenal)) {
      const sementara = Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i))
      for (const k of sementara) if (k && isPersonalKey(k)) sessionStorage.removeItem(k)
    }
    return true
  } catch {
    return false
  }
}

/** False when storage is unreadable too: there is then nothing newer to protect from a first write. */
function hasStoredState(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null
  } catch {
    return false
  }
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    // Mode RS: transkrip klinis tersimpan tidak dibaca (lihat governance/transkripKlinisBrowser).
    const base = raw ? stateSaatDimuat({ ...seed(), ...JSON.parse(raw) }) : seed()
    // Restore a remembered login (<=7 days) OR auto-resume onboarded personal vault without forcing re-login.
    let account = loadSession()
    if (!account) {
      const resumed = resolveAutoResumeAccount({
        ownerEmail: OWNER_EMAIL,
        profiles: base.profiles,
        patients: base.patients,
      })
      if (resumed) {
        account = normalizeLocalHealthIdentity(resumed)
        saveSession(account)
      }
    }
    if (!pindahPemilikData(account, listRememberedAccounts().map((r) => r.email))) account = null
    const patients = Array.isArray(base.patients) ? base.patients : []
    let activePatientId = base.activePatientId
    if ((!activePatientId || activePatientId === 'none') && patients.length > 0) {
      const owned = account?.patientId ? patients.find((p: Patient) => p.id === account.patientId) : undefined
      activePatientId = owned?.id ?? patients[0].id
    }
    return { ...base, account, activePatientId }
  } catch {
    /* ignore */
  }
  return seed()
}

interface Store {
  state: AppState
  activePatient: Patient
  currentUser: Contributor
  account: Account | null
  setActivePatient: (id: string) => void
  addPatient: (p: Patient) => void
  addVital: (patientId: string, vital: VitalSign) => void
  addSupportive: (patientId: string, r: SupportiveResult) => void
  setChat: (patientId: string, messages: ChatMessage[]) => void
  saveRecord: (record: EMRRecord) => void
  /** Terapkan rekam kanonik yang SUDAH disimpan server (tanpa sinkron ulang). */
  terapkanRekamServer: (record: EMRRecord) => void
  saveEducation: (patientId: string, sheet: EducationSheet) => void
  updateSettings: (partial: Partial<AppState['settings']>) => void
  resetDemo: () => void
  // marketplace + billing
  setCurrentUser: (id: string) => void
  depositTokens: (amount: number, note: string) => void
  buyMaterial: (materialId: string) => { ok: boolean; reason?: string }
  uploadMaterial: (m: Material) => void
  setMaterialAIReview: (id: string, review: AIReview) => void
  setMaterialVerifierReview: (id: string, review: VerifierReview) => void
  subscribe: (plan: SubscriptionPlan, seats?: number) => void
  setAuthorSubPrice: (authorEmail: string, priceTokens: number) => void
  subscribeAuthor: (authorEmail: string) => { ok: boolean; reason?: string }
  // auth
  login: (account: Account) => void
  logout: () => void
  syncWalletBalance: (balance: number) => void // mirror the server PNC balance
  verifyStr: () => void // mark the current doctor's STR as verified
  setMode: (role: Role) => void // owner-only: switch acting role
  addAdminEmail: (email: string) => void
  removeAdminEmail: (email: string) => void
  // social + nutrition + consult + email + withdraw
  addPost: (p: SocialPost) => void
  updatePost: (id: string, partial: Partial<SocialPost>) => void
  deletePost: (id: string) => void
  toggleLike: (id: string) => void
  toggleRepost: (id: string) => void
  toggleBookmark: (id: string) => void
  toggleFollow: (email: string) => void
  addStory: (s: Story) => void
  addStoryComment: (storyId: string, text: string, authorName: string) => void
  addStoryReaction: (storyId: string, emoji: string) => void
  deleteStory: (id: string) => void
  toggleReaction: (postId: string, emoji: string) => void
  // Komunitas Sehat — interpersonal-relationship health features
  heartbeat: () => void // updates own presence timestamp (online indicator)
  setBuddy: (name: string) => void // item 1: pair a Health Buddy
  checkInToday: () => void // item 1: daily accountability check-in
  addMood: (mood: MoodEntry['mood'], note?: string) => void // item 4
  sendSupport: (toName: string, text: string) => void // items 4 & 6
  startChallenge: (title: string, unit: string, goal: number, days: number) => void // item 5
  bumpChallenge: (challengeId: string, amount: number) => void // item 5
  createCircle: (name: string, memberNames: string[]) => void // item 9
  addGratitude: (toName: string, text: string) => void // item 10
  createCommunity: (name: string, sportTag: string) => void // item 10: discover/start sport-interest groups
  joinCommunity: (id: string, memberName: string) => void // item 10
  // Pusat Kesehatan Realtime — edukasi, news, fungsionalitas, kalkulasi, monitoring
  addSelfVital: (v: Omit<SelfVital, 'id' | 'at'>) => void
  addSleepLog: (hours: number, bedtimeConsistent: boolean) => void
  /**
   * Catat tidur untuk TANGGAL TERTENTU, bukan hanya hari ini.
   *
   * addSleepLog selalu menulis ke hari ini, dan itu membuat satu hal mustahil:
   * mengisi catatan kemarin. Orang lupa mencatat, lalu teringat besok paginya —
   * dan bila satu-satunya cara mencatat adalah "hari ini", ia akan menuliskan
   * tidur semalam ke tanggal yang keliru. Data yang salah tanggal lebih buruk
   * daripada data yang hilang, karena ia ikut dihitung model.
   */
  setSleepLog: (date: string, hours: number, bedtimeConsistent: boolean) => void
  toggleEduBookmark: (articleId: string) => void
  answerQuiz: (correct: boolean) => void
  logVo2Max: (value: number, method: string) => void
  addGoal: (g: Omit<HealthGoal, 'id'>) => void
  removeGoal: (id: string) => void
  addGpsActivity: (a: Omit<GpsActivity, 'id'>) => void // auto from GPS, never manual
  addTrainingLog: (rpe: number, type: string, note?: string) => void // RPE journal
  removeTrainingLog: (id: string) => void
  removeGpsActivity: (id: string) => void
  setActiveProgram: (program: string) => void
  addLifeEvent: (patientId: string, e: Omit<LifeEvent, 'id'>) => void
  removeLifeEvent: (patientId: string, id: string) => void
  addQuest: (patientId: string, q: Omit<Quest, 'id' | 'createdAt' | 'status' | 'progressCurrent'>) => void
  updateQuestProgress: (patientId: string, id: string, progressCurrent: number) => void
  setQuestStatus: (patientId: string, id: string, status: Quest['status']) => void
  removeQuest: (patientId: string, id: string) => void
  /** Buy Plus or Pro from the server PNC wallet. The server is the only writer of the expiry. */
  buySubscription: (plan: 'plus' | 'pro') => Promise<{ ok: boolean; reason?: string }>
  addFood: (f: FoodEntry) => void
  /**
   * Menghapus satu entri makanan.
   *
   * Sebelumnya tidak ada sama sekali: makanan bisa dicatat tetapi tidak pernah
   * bisa dibatalkan. Satu ketukan yang tidak sengaja pada daftar bahan pangan
   * masuk ke catatan hari itu dan tinggal di sana selamanya, ikut menghitung
   * kalori dan makro sepanjang hari.
   */
  removeFood: (id: string) => void
  /** Drop rows the account has already tombstoned, without sending another delete. */
  lupakanCatatanDihapus: (foodIds: string[], sleepIds: string[], trainingIds?: string[], gpsIds?: string[]) => void
  logWellness: (date: string, patch: Partial<Omit<WellnessDay, 'date'>>) => void
  addOrder: (o: Order) => void
  addProduct: (p: PharmacyProduct) => void
  updateProduct: (id: string, partial: Partial<PharmacyProduct>) => void
  removeProduct: (id: string) => void
  updateProfile: (email: string, partial: ProfileEdit) => void
  bookConsult: (c: ConsultSession) => void
  sendEmail: (e: EmailMsg) => void
  withdrawTokens: (amount: number, bank: string) => { ok: boolean; reason?: string }
  spendPnc: (amount: number, note: string) => { ok: boolean; reason?: string }
}

const Ctx = createContext<Store | null>(null)

// ── Selective subscription (opt-in, back-compat) ────────────────────────────
// `useStore()` reads the whole `Store` via plain Context, so every consumer
// re-renders on every `setState` anywhere in the app — by design, unchanged
// for the ~90 existing call sites. Splitting that into one Context per domain
// would mean migrating every one of those files in lockstep (forbidden by the
// "strangler, not big-bang" migration rule in CLAUDE.md §2.4). Instead,
// `useStoreSelector` lets a page opt in to re-rendering only when the slice it
// actually reads changes, backed by React's built-in `useSyncExternalStore` —
// no new dependency, no change required to any existing `useStore()` caller.
// Note: the selector should return a referentially-stable value (a field, or a
// `useCallback`-memoized derivation) — a selector that allocates a new
// array/object every call defeats the point and re-renders on every update.
interface StoreSnapshot {
  getSnapshot: () => AppState
  subscribe: (listener: () => void) => () => void
}
const SnapshotCtx = createContext<StoreSnapshot | null>(null)

export function useStoreSelector<T>(selector: (state: AppState) => T): T {
  const snap = useContext(SnapshotCtx)
  if (!snap) throw new Error('useStoreSelector must be used within StoreProvider')
  return useSyncExternalStore(snap.subscribe, () => selector(snap.getSnapshot()))
}

export function StoreProvider({ children, visibilityDocument }: { children: ReactNode; visibilityDocument?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> }) {
  const [state, setState] = useState<AppState>(load)
  const stateRef = useRef(state)
  const listenerSetRef = useRef(createListenerSet())
  // Runs after every commit where `state` changed; mirrors it into the ref +
  // wakes selector subscribers. A render-phase assignment would be simpler but
  // isn't safe under concurrent rendering, so this stays in an effect.
  useEffect(() => {
    stateRef.current = state
    listenerSetRef.current.notify()
  }, [state])
  const snapshot = useMemo<StoreSnapshot>(
    () => ({
      getSnapshot: () => stateRef.current,
      subscribe: (listener) => listenerSetRef.current.subscribe(listener),
    }),
    [],
  )

  useLayoutEffect(() => {
    bindPersonalHealthAccount(state.account)
    return () => bindPersonalHealthAccount(null)
  }, [state.account])

  useEffect(() => {
    const acc = state.account
    if (!acc) return
    rememberAccountProfile(acc)
    const patient = state.patients.find((p) => p.id === state.activePatientId) ?? null
    const patientVitals = patient ? state.vitals[patient.id] : undefined
    const sleepLogs = state.sleepLogs
    let cancelled = false
    void import('../domains/identity/localRecovery.ts')
      .then(({ recoverSameUserVitalsIntoScope }) => {
        if (cancelled) return
        recoverSameUserVitalsIntoScope(acc, { patient, patientVitals, sleepLogs })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.account?.id, state.account?.patientId])

  // Rekam yang dikembalikan server adalah canonical: identitas penandatangan,
  // waktu tanda tangan, dan verifikasi fisik dicap server, bukan dipercaya dari klien.
  const terimaBalasanKlinis: TerimaBalasan = (op, hasil) => {
    const record = rekamBalasan(op, hasil)
    if (record) setState((st) => ({ ...st, records: { ...st.records, [op.patientId]: record } }))
  }

  // Kirim ulang tulisan klinis milik akun ini saat aplikasi dimuat, akun masuk, kembali online, dan tiap menit selama
  // masih ada yang tertunda. Jika antrean memuat rekam, balasan canonical server langsung mengganti state lokal.
  useEffect(() => {
    const akun = state.account?.id
    void kurasSinkronKlinis(akun, terimaBalasanKlinis)
    const on = () => void kurasSinkronKlinis(akun, terimaBalasanKlinis)
    window.addEventListener('online', on)
    const ulang = window.setInterval(() => { if (bacaAntrean(localStorage).some((op) => op.akun === akun)) on() }, 60_000)
    return () => { window.removeEventListener('online', on); window.clearInterval(ulang) }
  }, [state.account?.id])

  // Profil deployment dari server (pertahanan berlapis untuk VITE_PANACEA_DEPLOYMENT_PROFILE):
  // bila server melapor 'hospital', transkrip klinis berhenti disimpan di peramban ini.
  useEffect(() => {
    if (!backendEnabled) return
    api.health().then((h) => catatProfilServer(h.deploymentProfile)).catch(() => {})
  }, [])

  // Mode RS: tulisan yang belum sampai server hanya ada di memori tab ini, jadi menutup tab diperingatkan dulu.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const ingatkan = (e: BeforeUnloadEvent) => {
      if (modeRumahSakit() && bacaAntrean(localStorage).length > 0) e.preventDefault()
    }
    window.addEventListener('beforeunload', ingatkan)
    return () => window.removeEventListener('beforeunload', ingatkan)
  }, [])

  // Persist everything EXCEPT the session account, so each visit starts at the
  // public landing and the role can be chosen freely (fixes role being "stuck").
  // Heavy media (uploaded photo/video data URLs) is stripped up front rather than
  // only on quota-exceeded retry: it's server-backed when a backend is configured
  // (re-pulled by the posts poll below) and was never safe to treat as the local
  // source of truth for that data — see AUDIT_STATUS_REVAMP_UI.md.
  // Flush ONLY when in-memory state has actually changed since the last write so
  // hiding or reloading a tab never overwrites newer data saved by another tab.
  // With nothing stored yet (first visit) the starting state still has to be written once.
  const [stateStoredAtLoad] = useState(() => (hasStoredState() ? state : null))
  const lastPersistedStateRef = useRef(stateStoredAtLoad)
  useEffect(() => {
    const flush = () => {
      if (stateRef.current === lastPersistedStateRef.current) return
      const { account: _account, ...rest } = stateRef.current
      const persist = buildPersistedSnapshot(snapshotTanpaTranskripBaru(rest))
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(persist))
        lastPersistedStateRef.current = stateRef.current
      } catch {
        /* quota exceeded even without media — give up persisting this update */
      }
    }
    const t = state !== lastPersistedStateRef.current ? setTimeout(flush, 400) : null
    const onHidden = () => {
      if (!visibilityDocument || visibilityDocument.visibilityState === 'hidden') flush()
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', flush)
      window.addEventListener('beforeunload', flush)
    }
    visibilityDocument?.addEventListener('visibilitychange', onHidden)
    return () => {
      if (t !== null) clearTimeout(t)
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', flush)
        window.removeEventListener('beforeunload', flush)
      }
      visibilityDocument?.removeEventListener('visibilitychange', onHidden)
    }
  }, [state, visibilityDocument])

  // Auto-login DISABLED by request: the app always starts at the landing/login,
  // even if a backend session cookie exists. Users sign in explicitly each visit.
  const bootedRef = useRef(false)
  useEffect(() => {
    bootedRef.current = true
    // Intentionally no api.me() restore — no auto-login.
  }, [])

  // When a backend is configured, hydrate clinical data from the server on login.
  const hydratedFor = useRef<string>('')
  useEffect(() => {
    const email = state.account?.email
    // Mode RS membuang data klinis saat keluar, jadi masuk lagi harus mengambilnya ulang.
    if (!email && modeRumahSakit()) hydratedFor.current = ''
    if (!backendEnabled || !email || hydratedFor.current === email) return
    hydratedFor.current = email
    const sesi = penandaSesiRs() // mode RS: jawaban untuk pengguna yang sudah keluar diabaikan
    api
      .clinical()
      .then((data) =>
        setState((st) => (sesi !== penandaSesiRs() ? st : {
          ...st,
          patients: normalisasiDaftarPasien(data.patients).length ? normalisasiDaftarPasien(data.patients) : st.patients,
          vitals: { ...st.vitals, ...(data.vitals ?? {}) },
          supportive: { ...st.supportive, ...(data.supportive ?? {}) },
          records: { ...st.records, ...(data.records ?? {}) },
          education: { ...st.education, ...(data.education ?? {}) },
        })),
      )
      .catch(() => {
        hydratedFor.current = '' // allow retry on next change
      })
    // Pull synced preferences (notifications, security toggles, model, doctor
    // name, STR verification). The server never stores the API key, so the
    // local key is kept. STR status is restored onto the account so a verified
    // doctor stays verified across devices/reloads (autologin-safe).
    api
      .getSettings()
      .then((remote) => {
        if (sesi === penandaSesiRs() && remote && Object.keys(remote).length) {
          setState((st) => {
            const next = { ...st, settings: { ...st.settings, ...remote } }
            if (remote.strStatus && st.account?.role === 'dokter') {
              next.account = { ...st.account, strStatus: remote.strStatus as Account['strStatus'] }
            }
            // Chronic-care subscription is activated server-side after payment;
            // restore it so access persists across devices/reloads.
            if (remote.chronicLifetime) next.chronicLifetime = true
            if (remote.chronicSubExpires) next.chronicSubExpires = remote.chronicSubExpires as string
            // Server is the only writer of plan expiries: a locally-set Plus date from an older build is not honoured.
            next.longevitySubExpires = (remote.longevitySubExpires as string | undefined) || undefined
            return next
          })
        }
      })
      .catch(() => {})
    // The server wallet is the source of truth for PNC — mirror it locally so
    // the header balance stays accurate (e.g. after server-side AI charges).
    api
      .wallet()
      .then((w) => setState((st) => ({ ...st, wallet: { ...st.wallet, balance: w.balance } })))
      .catch(() => {})
  }, [state.account?.email])

  // #9: multi-user social feed — pull posts from the server on login and poll so
  // posts/likes from other users appear near-realtime. Local-only (offline) posts
  // are preserved via mergePosts. No-op when no backend is configured.
  // Every pull calls setState on the whole AppState, which this provider hands
  // to every useStore() consumer app-wide — so this timer keeps re-rendering the
  // entire app every 15s even on a backgrounded tab. Paused while hidden and
  // resumed immediately on return, matching the existing visibilitychange
  // convention already used elsewhere in the app (see useJam.ts, SmartNotificationOrchestrator.tsx).
  useEffect(() => {
    if (!backendEnabled || !state.account?.email) return
    let alive = true
    let timer: ReturnType<typeof setInterval> | undefined
    const pull = () =>
      api
        .posts()
        .then((server) => {
          if (!alive) return
          const mapped = server.map(backendPostToSocial)
          setState((st) => ({ ...st, posts: mergePosts(mapped, st.posts) }))
        })
        .catch(() => {})
    const start = () => {
      if (timer !== undefined) return
      timer = setInterval(pull, 15_000)
    }
    const stop = () => {
      if (timer === undefined) return
      clearInterval(timer)
      timer = undefined
    }
    const onVisibility = () => {
      if (visibilityDocument?.visibilityState === 'visible') {
        pull()
        start()
      } else {
        stop()
      }
    }
    pull()
    if (!visibilityDocument || visibilityDocument.visibilityState === 'visible') start()
    visibilityDocument?.addEventListener('visibilitychange', onVisibility)
    return () => {
      alive = false
      stop()
      visibilityDocument?.removeEventListener('visibilitychange', onVisibility)
    }
  }, [state.account?.email, visibilityDocument])

  const store = useMemo<Store>(() => {
    const activePatient =
      state.patients.find((p) => p.id === state.activePatientId) ?? state.patients[0] ?? PLACEHOLDER_PATIENT
    const currentUser =
      state.contributors.find((c) => c.id === state.currentUserId) ?? state.contributors[0] ?? PLACEHOLDER_CONTRIBUTOR
    return {
      state,
      activePatient,
      currentUser,
      account: state.account,
      setActivePatient: (id) => setState((st) => stateSaatGantiPasien(st, id)),
      addPatient: (p) => {
        sinkronKlinis('patient', p.id, p, state.account?.id)
        setState((st) => stateSaatGantiPasien({
          ...st,
          patients: [...st.patients, p],
          vitals: { ...st.vitals, [p.id]: [] },
          supportive: { ...st.supportive, [p.id]: [] },
          chats: { ...st.chats, [p.id]: [] },
        }, p.id))
      },
      addVital: (patientId, vital) => {
        sinkronKlinis('vital', patientId, vital, state.account?.id)
        setState((st) => ({
          ...st,
          vitals: { ...st.vitals, [patientId]: [...(st.vitals[patientId] ?? []), vital] },
        }))
      },
      addSupportive: (patientId, r) => {
        sinkronKlinis('supportive', patientId, r, state.account?.id)
        setState((st) => ({
          ...st,
          supportive: {
            ...st.supportive,
            [patientId]: [...(st.supportive[patientId] ?? []), r],
          },
        }))
      },
      setChat: (patientId, messages) =>
        setState((st) => ({ ...st, chats: { ...st.chats, [patientId]: messages } })),
      saveRecord: (record) => {
        sinkronKlinis('record', record.patientId, record, state.account?.id, terimaBalasanKlinis)
        setState((st) => ({ ...st, records: { ...st.records, [record.patientId]: record } }))
      },
      terapkanRekamServer: (record) =>
        setState((st) => ({ ...st, records: { ...st.records, [record.patientId]: record } })),
      saveEducation: (patientId, sheet) => {
        sinkronKlinis('education', patientId, sheet, state.account?.id)
        setState((st) => ({ ...st, education: { ...st.education, [patientId]: sheet } }))
      },
      updateSettings: (partial) => {
        // Sync prefs to the backend (cross-device), but never the API key.
        if (backendEnabled) {
          const { apiKey: _k, ...sync } = partial
          if (Object.keys(sync).length) api.saveSettings(sync).catch(() => {})
        }
        setState((st) => ({ ...st, settings: { ...st.settings, ...partial } }))
      },
      resetDemo: () => {
        localStorage.removeItem(STORAGE_KEY)
        setState(seed())
      },
      setCurrentUser: (id) => setState((st) => ({ ...st, currentUserId: id })),
      depositTokens: (amount, note) =>
        setState((st) => ({
          ...st,
          wallet: {
            balance: st.wallet.balance + amount,
            transactions: [
              { id: uid(), type: 'deposit', amount, note, at: new Date().toISOString() },
              ...st.wallet.transactions,
            ],
          },
        })),
      buyMaterial: (materialId) => {
        const m = state.materials.find((x) => x.id === materialId)
        if (!m) return { ok: false, reason: 'Material not found.' }
        if (state.ownedMaterialIds.includes(materialId)) return { ok: false, reason: 'Already owned.' }
        if (state.wallet.balance < m.priceTokens)
          return { ok: false, reason: 'Not enough tokens. Please top up.' }
        setState((st) => {
          const now = new Date().toISOString()
          // Flat 5 PNC platform fee per article; author keeps the remainder.
          const fee = Math.min(MARKETPLACE_FEE_PNC, m.priceTokens)
          const payout = m.priceTokens - fee
          return {
            ...st,
            ownedMaterialIds: [...st.ownedMaterialIds, materialId],
            materials: st.materials.map((x) =>
              x.id === materialId ? { ...x, downloads: x.downloads + 1 } : x,
            ),
            wallet: {
              balance: st.wallet.balance - m.priceTokens,
              transactions: [
                { id: uid(), type: 'purchase', amount: -m.priceTokens, note: `Beli: ${m.title}`, at: now },
                {
                  id: uid(),
                  type: 'payout',
                  amount: payout,
                  note: `Author royalty for ${m.authorName} (${m.title}) — after the ${fee} PNC platform fee`,
                  at: now,
                },
                ...st.wallet.transactions,
              ],
            },
          }
        })
        return { ok: true }
      },
      uploadMaterial: (m) => setState((st) => ({ ...st, materials: [m, ...st.materials] })),
      setMaterialAIReview: (id, review) =>
        setState((st) => ({
          ...st,
          materials: st.materials.map((x) =>
            x.id === id
              ? {
                  ...x,
                  aiReview: review,
                  status: review.verdict === 'approved' ? 'pending-verifier' : 'rejected',
                }
              : x,
          ),
        })),
      setMaterialVerifierReview: (id, review) =>
        setState((st) => ({
          ...st,
          materials: st.materials.map((x) =>
            x.id === id
              ? { ...x, verifierReview: review, status: review.approved ? 'verified' : 'rejected' }
              : x,
          ),
        })),
      login: (account) => {
        if (!pindahPemilikData(account)) {
          setAuthToken(null)
          window.dispatchEvent(new Event(VAULT_FULL_EVENT))
          return
        }
        try { localStorage.removeItem('panacea.explicit_logout.v1') } catch { /* ignore */ }
        if (modeRumahSakit() && state.account?.email !== account.email) akhiriSesiRs()
        return setState((stSebelum) => {
          // Mode RS: sesi baru dimulai tanpa percakapan sementara sesi sebelumnya.
          const st = stSebelum.account?.email === account.email ? stateSaatSesiBerakhir(stSebelum) : stateSaatSesiBerakhir(stSebelum, seed)
          const identifiedAccount = normalizeLocalHealthIdentity(account)
          // A patient gets their OWN record, built from registration details
          // (no dummy data). Existing self-patient records retain all previously
          // entered demographics, vitals and clinical state across re-logins.
          if (identifiedAccount.role === 'pasien') {
            const self = patientFromAccount(identifiedAccount)
            const legacyId = legacySelfPatientId(identifiedAccount.email)
            const stableAda = st.patients.some((p) => p.id === self.id)
            const legacyAda = legacyId !== self.id && st.patients.some((p) => p.id === legacyId)
            const patients = stableAda
              ? st.patients
              : legacyAda
                ? st.patients.map((p) => (p.id === legacyId ? { ...self, ...p, id: self.id } : p))
                : [...st.patients, self]
            const acc = { ...identifiedAccount, patientId: self.id }
            saveSession(acc) // remember login for 7 days
            return {
              ...st,
              account: acc,
              patients,
              // Re-key only when the stable destination does not already exist.
              // This preserves both copies on an unexpected conflict instead of
              // silently overwriting longitudinal clinical state.
              vitals: pindahkanKunciPasien(st.vitals, legacyId, self.id),
              supportive: pindahkanKunciPasien(st.supportive, legacyId, self.id),
              chats: pindahkanKunciPasien(st.chats, legacyId, self.id),
              records: pindahkanKunciPasien(st.records, legacyId, self.id),
              education: pindahkanKunciPasien(st.education, legacyId, self.id),
              lifeEvents: pindahkanKunciPasien(st.lifeEvents, legacyId, self.id),
              quests: pindahkanKunciPasien(st.quests, legacyId, self.id),
              activePatientId: self.id,
            }
          }
          const activePatientId =
            (!st.activePatientId || st.activePatientId === 'none') && st.patients.length > 0
              ? (identifiedAccount.patientId && st.patients.some((p) => p.id === identifiedAccount.patientId)
                  ? identifiedAccount.patientId
                  : st.patients[0].id)
              : st.activePatientId
          saveSession(identifiedAccount) // remember login for 7 days
          return { ...st, account: identifiedAccount, activePatientId }
        })
      },
      logout: () => {
        clearSession()
        // Bila tidak muat, tetap keluar: catatan pemilik tidak berubah, jadi akun lain yang masuk akan ditahan.
        pindahPemilikData(null)
        if (modeRumahSakit()) akhiriSesiRs()
        try { localStorage.setItem('panacea.explicit_logout.v1', '1') } catch { /* ignore */ }
        return setState((st) => stateSaatSesiBerakhir({ ...st, account: null }, seed))
      },
      syncWalletBalance: (balance) =>
        setState((st) => (st.wallet.balance === balance ? st : { ...st, wallet: { ...st.wallet, balance } })),
      verifyStr: () => {
        // STR verification is strictly server-owned (SERVER_OWNED_SETTING_KEYS).
        // Never attempt a client-side settings write or mutate strStatus locally
        // when the backend is active.
        if (backendEnabled) return
        setState((st) => {
          if (!st.account) return st
          const nextAcc: Account = { ...st.account, strStatus: 'verified' }
          saveSession(nextAcc)
          return { ...st, account: nextAcc }
        })
      },
      setMode: (role) =>
        setState((st) => {
          if (!st.account) return st
          // Allow mode switching for platform owner or during local development
          if (!st.account.isOwner && backendEnabled) return st
          const nextAccount = normalizeLocalHealthIdentity({ ...st.account, role })
          let patients = st.patients
          let activePatientId = st.activePatientId
          if (role === 'pasien') {
            const ownPatient = patients.find((p) => p.id === nextAccount.patientId)
            if (ownPatient) {
              activePatientId = ownPatient.id
            } else if (patients.length === 0) {
              const self = patientFromAccount(nextAccount)
              const patched = { ...self, id: nextAccount.patientId ?? self.id }
              patients = [patched]
              activePatientId = patched.id
            } else {
              activePatientId = patients[0].id
            }
          }
          saveSession(nextAccount)
          return {
            ...st,
            account: nextAccount,
            patients,
            activePatientId,
          }
        }),
      addAdminEmail: (email) =>
        setState((st) => {
          const e = email.trim().toLowerCase()
          if (!e || st.adminEmails.includes(e)) return st
          return { ...st, adminEmails: [...st.adminEmails, e] }
        }),
      removeAdminEmail: (email) =>
        setState((st) => ({
          ...st,
          adminEmails: st.adminEmails.filter((e) => e !== email || e === OWNER_EMAIL),
        })),
      addPost: (p) => {
        // Sharing a post again after it failed replaces the local copy instead of adding a second one.
        setState((st) => ({ ...st, posts: [{ ...p, syncProblem: undefined }, ...st.posts.filter((x) => x.id !== p.id)] }))
        // #9: best-effort push to the server so other users see the post.
        if (backendEnabled) {
          api
            .createPost({
              authorEmail: p.authorEmail,
              authorName: p.authorName,
              role: p.role,
              kind: p.kind === 'text' ? 'image' : p.kind,
              activity: p.activity,
              caption: p.caption,
              mediaColor: p.mediaColor,
              durationSec: p.durationSec,
            })
            .then((server) =>
              // Swap the local temp id for the server id so likes target the right row.
              setState((st) => ({ ...st, posts: afterShare(st.posts, p.id, server.id) })),
            )
            .catch(() => setState((st) => ({ ...st, posts: afterFailedShare(st.posts, p.id) })))
        }
      },
      updatePost: (id, partial) => {
        setState((st) => ({ ...st, posts: st.posts.map((p) => (p.id === id ? { ...p, ...partial } : p)) }))
        // Sync owner-editable fields (caption/activity/flags) to the server.
        if (backendEnabled) {
          api.patchPost(id, partial as Record<string, unknown>)
            .then(() => setState((st) => ({ ...st, posts: afterUpdate(st.posts, id) })))
            .catch((e: unknown) => setState((st) => ({ ...st, posts: afterFailedUpdate(st.posts, id, e) })))
        }
      },
      deletePost: (id) => {
        const removed = state.posts.find((p) => p.id === id)
        setState((st) => ({ ...st, posts: st.posts.filter((p) => p.id !== id) }))
        if (backendEnabled) {
          api.deletePost(id).catch((e: unknown) => setState((st) =>
            st.account?.email === state.account?.email ? { ...st, posts: afterFailedDelete(st.posts, removed, e) } : st))
        }
      },
      toggleLike: (id) => {
        setState((st) => ({
          ...st,
          posts: st.posts.map((p) =>
            p.id === id
              ? { ...p, likedByMe: !p.likedByMe, likes: p.likes + (p.likedByMe ? -1 : 1) }
              : p,
          ),
        }))
        if (backendEnabled) api.likePost(id).catch(() => {}) // #9: sync like to server
      },
      toggleRepost: (id) =>
        setState((st) => ({
          ...st,
          posts: st.posts.map((p) =>
            p.id === id
              ? { ...p, repostedByMe: !p.repostedByMe, reposts: (p.reposts ?? 0) + (p.repostedByMe ? -1 : 1) }
              : p,
          ),
        })),
      toggleBookmark: (id) =>
        setState((st) => ({
          ...st,
          posts: st.posts.map((p) => (p.id === id ? { ...p, bookmarkedByMe: !p.bookmarkedByMe } : p)),
        })),
      buySubscription: async (plan) => {
        // No backend (static demo): there is no wallet to charge, so nothing is granted.
        if (!backendEnabled) return { ok: false, reason: 'Subscriptions need a signed-in account on panaceamed.id.' }
        try {
          const owner = stateRef.current.account?.id
          if (!owner) return { ok: false, reason: 'Sign in again to confirm your account.' }
          const { purchaseIntent } = await import('../domains/payments/subscriptionIntent')
          const r = await purchaseIntent(owner, plan, id => api.purchaseSubscription(plan, id, owner), async () => {
            const latest = await api.getSubscriptions()
            if (latest.accountId !== owner) throw new Error('subscription_account_changed')
            return latest
          })
          setState((st) => st.account?.id !== owner ? st : ({
            ...st,
            longevitySubExpires: r.plus.expires ?? st.longevitySubExpires,
            chronicSubExpires: r.pro.expires ?? st.chronicSubExpires,
            chronicLifetime: r.pro.lifetime || st.chronicLifetime,
            wallet: { ...st.wallet, balance: r.balance },
          }))
          return { ok: true }
        } catch (e) {
          const msg = String((e as Error).message)
          if (/insufficient_balance/i.test(msg)) return { ok: false, reason: 'Your PNC balance is not enough. Top up by bank transfer in Billing first.' }
          if (msg === 'atomic_subscription_storage_required') return { ok: false, reason: 'Subscription purchases are temporarily unavailable.' }
          if (msg === 'purchase_pending') return { ok: false, reason: 'Resolve your previous subscription purchase before changing plans.' }
          if (/pro_already_covers_plus/i.test(msg)) return { ok: false, reason: 'Your Pro access already includes Plus. No charge was made.' }
          if (/lifetime_already_covers_pro/i.test(msg)) return { ok: false, reason: 'Your lifetime account already includes Pro.' }
          return { ok: false, reason: 'Payment status unknown. Check your balance and subscription before retrying.' }
        }
      },
      toggleFollow: (email) =>
        setState((st) => ({
          ...st,
          follows: st.follows.includes(email)
            ? st.follows.filter((e) => e !== email)
            : [...st.follows, email],
        })),
      addStory: (s) => setState((st) => ({ ...st, stories: [s, ...st.stories] })),
      addStoryComment: (storyId, text, authorName) =>
        setState((st) => ({
          ...st,
          stories: st.stories.map((s) =>
            s.id === storyId
              ? { ...s, comments: [...(s.comments ?? []), { id: uid(), authorName, text, at: new Date().toISOString() }] }
              : s,
          ),
        })),
      addStoryReaction: (storyId, emoji) =>
        setState((st) => ({
          ...st,
          stories: st.stories.map((s) =>
            s.id === storyId
              ? { ...s, reactions: { ...(s.reactions ?? {}), [emoji]: (s.reactions?.[emoji] ?? 0) + 1 } }
              : s,
          ),
        })),
      deleteStory: (id) => setState((st) => ({ ...st, stories: st.stories.filter((s) => s.id !== id) })),
      toggleReaction: (postId, emoji) => {
        setState((st) => {
          const email = st.account?.email ?? ''
          return {
            ...st,
            posts: st.posts.map((p) => {
              if (p.id !== postId) return p
              const had = p.reactions?.[emoji] ?? []
              const mine = had.includes(email)
              const nextList = mine ? had.filter((e) => e !== email) : [...had, email]
              return { ...p, reactions: { ...(p.reactions ?? {}), [emoji]: nextList } }
            }),
          }
        })
        // Sync to server so the emote is visible to other users (cross-user).
        if (backendEnabled) api.reactPost(postId, emoji).catch(() => {})
      },
      // ── Komunitas Sehat — interpersonal-relationship health features ──────
      heartbeat: () =>
        setState((st) => {
          const email = st.account?.email
          if (!email) return st
          return { ...st, presence: { ...st.presence, [email]: new Date().toISOString() } }
        }),
      setBuddy: (name) => setState((st) => (st.account ? { ...st, buddyName: name.trim() || undefined } : st)),
      checkInToday: () =>
        setState((st) => {
          const email = st.account?.email
          if (!email) return st
          const today = hariIni()
          if (st.checkIns.some((c) => c.email === email && c.date === today)) return st
          return { ...st, checkIns: [...st.checkIns, { email, date: today }] }
        }),
      addMood: (mood, note) =>
        setState((st) => {
          const acc = st.account
          if (!acc) return st
          const entry: MoodEntry = { id: uid(), email: acc.email, name: acc.name, mood, note: note?.trim() || undefined, at: new Date().toISOString() }
          return { ...st, moods: [entry, ...st.moods] }
        }),
      sendSupport: (toName, text) =>
        setState((st) => {
          const acc = st.account
          if (!acc || !text.trim()) return st
          const msg: SupportMessage = { id: uid(), fromEmail: acc.email, fromName: acc.name, toName: toName.trim() || 'Teman', text: text.trim(), at: new Date().toISOString() }
          return { ...st, supportMessages: [msg, ...st.supportMessages] }
        }),
      startChallenge: (title, unit, goal, days) =>
        setState((st) => {
          const acc = st.account
          if (!acc || !title.trim()) return st
          const c: Challenge = {
            id: uid(), title: title.trim(), unit: unit.trim() || 'poin', goal: Math.max(1, goal),
            endsAt: new Date(Date.now() + days * 86400000).toISOString(),
            participants: [{ email: acc.email, name: acc.name, progress: 0 }],
          }
          return { ...st, challenges: [c, ...st.challenges] }
        }),
      bumpChallenge: (challengeId, amount) =>
        setState((st) => {
          const acc = st.account
          if (!acc) return st
          return {
            ...st,
            challenges: st.challenges.map((c) => {
              if (c.id !== challengeId) return c
              const has = c.participants.some((p) => p.email === acc.email)
              const participants = has
                ? c.participants.map((p) => (p.email === acc.email ? { ...p, progress: p.progress + amount } : p))
                : [...c.participants, { email: acc.email, name: acc.name, progress: amount }]
              return { ...c, participants }
            }),
          }
        }),
      createCircle: (name, memberNames) =>
        setState((st) => (name.trim() ? { ...st, circles: [{ id: uid(), name: name.trim(), memberNames: memberNames.filter((m) => m.trim()) }, ...st.circles] } : st)),
      addGratitude: (toName, text) =>
        setState((st) => {
          const acc = st.account
          if (!acc || !text.trim() || !toName.trim()) return st
          const note: GratitudeNote = { id: uid(), fromName: acc.name, toName: toName.trim(), text: text.trim(), at: new Date().toISOString() }
          return { ...st, gratitudes: [note, ...st.gratitudes] }
        }),
      createCommunity: (name, sportTag) =>
        setState((st) => {
          const acc = st.account
          if (!acc || !name.trim() || !sportTag.trim()) return st
          const community: SportCommunity = {
            id: uid(),
            name: name.trim(),
            sportTag: sportTag.trim(),
            memberNames: [acc.name],
            createdBy: acc.email,
            createdAt: new Date().toISOString(),
          }
          return { ...st, communities: [community, ...st.communities] }
        }),
      joinCommunity: (id, memberName) =>
        setState((st) => ({
          ...st,
          communities: st.communities.map((c) =>
            c.id === id && memberName.trim() && !c.memberNames.includes(memberName.trim())
              ? { ...c, memberNames: [...c.memberNames, memberName.trim()] }
              : c
          ),
        })),
      addSelfVital: (v) =>
        setState((st) => {
          const next = [{ id: uid(), at: new Date().toISOString(), ...v }, ...st.selfVitals].slice(0, 50)
          if (backendEnabled && st.account) {
            api.putSelfVitalsLog(next).then(() => window.dispatchEvent(new Event(PERISTIWA_SINKRON))).catch(() => { /* offline */ })
          }
          return { ...st, selfVitals: next }
        }),
      addSleepLog: (hours, bedtimeConsistent) =>
        setState((st) => {
          const date = hariIni()
          const lama = st.sleepLogs.filter((s) => s.date === date).map((s) => s.id)
          const row = { id: uid(), date, hours, bedtimeConsistent }
          if (st.account) unggahHapusDiary({ ...(lama.length ? { removeSleepIds: lama } : {}), sleepLogs: [row] })
          return {
            ...st,
            sleepLogs: [row, ...st.sleepLogs.filter((s) => s.date !== date)].slice(0, 60),
            diaryHiddenSleepIds: ingatDihapus(st.diaryHiddenSleepIds, lama),
          }
        }),
      setSleepLog: (date, hours, bedtimeConsistent) =>
        setState((st) => {
          if (!date || !Number.isFinite(hours) || hours <= 0 || hours > 24) return st
          const lama = st.sleepLogs.filter((s) => s.date === date).map((s) => s.id)
          const row = { id: uid(), date, hours, bedtimeConsistent }
          if (st.account) unggahHapusDiary({ ...(lama.length ? { removeSleepIds: lama } : {}), sleepLogs: [row] })
          return {
            ...st,
            sleepLogs: [row, ...st.sleepLogs.filter((s) => s.date !== date)]
              .sort((a, b) => (a.date < b.date ? 1 : -1))
              .slice(0, 60),
            diaryHiddenSleepIds: ingatDihapus(st.diaryHiddenSleepIds, lama),
          }
        }),
      toggleEduBookmark: (articleId) =>
        setState((st) => ({
          ...st,
          eduBookmarks: st.eduBookmarks.includes(articleId)
            ? st.eduBookmarks.filter((id) => id !== articleId)
            : [...st.eduBookmarks, articleId],
        })),
      answerQuiz: (correct) =>
        setState((st) => ({ ...st, quizScore: { correct: st.quizScore.correct + (correct ? 1 : 0), total: st.quizScore.total + 1 } })),
      logVo2Max: (value, method) =>
        setState((st) => {
          if (!(value > 0)) return st
          const next = [{ id: uid(), at: new Date().toISOString(), value: Math.round(value * 10) / 10, method }, ...st.vo2maxLog].slice(0, 50)
          if (backendEnabled && st.account) {
            api.putVo2maxLog(next).then(() => window.dispatchEvent(new Event(PERISTIWA_SINKRON))).catch(() => { /* offline */ })
          }
          return { ...st, vo2maxLog: next }
        }),
      addGoal: (g) =>
        setState((st) => (g.label.trim() && g.target > 0 ? { ...st, goals: [{ id: uid(), ...g }, ...st.goals] } : st)),
      removeGoal: (id) => setState((st) => ({ ...st, goals: st.goals.filter((g) => g.id !== id) })),
      addGpsActivity: (a) =>
        setState((st) => ({ ...st, gpsActivities: [{ id: uid(), ...a }, ...st.gpsActivities].slice(0, 200) })),
      addTrainingLog: (rpe, type, note) =>
        setState((st) => ({
          ...st,
          trainingLogs: [{ id: uid(), date: hariIni(), rpe: Math.max(1, Math.min(10, Math.round(rpe))), type: type.trim() || 'Latihan', note: note?.trim() || undefined }, ...st.trainingLogs].slice(0, 365),
        })),
      removeTrainingLog: (id) => setState((st) => {
        if (!id) return st
        if (st.account) unggahHapusDiary({ removeTrainingIds: [id] })
        return { ...st, trainingLogs: st.trainingLogs.filter((row) => row.id !== id), diaryHiddenTrainingIds: ingatDihapus(st.diaryHiddenTrainingIds, [id]) }
      }),
      removeGpsActivity: (id) => setState((st) => {
        if (!id) return st
        if (st.account) unggahHapusDiary({ removeGpsIds: [id] })
        return { ...st, gpsActivities: st.gpsActivities.filter((row) => row.id !== id), diaryHiddenGpsIds: ingatDihapus(st.diaryHiddenGpsIds, [id]) }
      }),
      setActiveProgram: (program) => setState((st) => ({ ...st, activeProgram: program })),
      addLifeEvent: (patientId, e) =>
        setState((st) => ({
          ...st,
          lifeEvents: { ...st.lifeEvents, [patientId]: [{ id: uid(), ...e }, ...(st.lifeEvents[patientId] ?? [])] },
        })),
      removeLifeEvent: (patientId, id) =>
        setState((st) => ({
          ...st,
          lifeEvents: { ...st.lifeEvents, [patientId]: (st.lifeEvents[patientId] ?? []).filter((e) => e.id !== id) },
        })),
      addQuest: (patientId, q) =>
        setState((st) => ({
          ...st,
          quests: {
            ...st.quests,
            [patientId]: [
              { id: uid(), createdAt: new Date().toISOString(), status: 'active', progressCurrent: 0, ...q },
              ...(st.quests[patientId] ?? []),
            ],
          },
        })),
      updateQuestProgress: (patientId, id, progressCurrent) =>
        setState((st) => ({
          ...st,
          quests: {
            ...st.quests,
            [patientId]: (st.quests[patientId] ?? []).map((q) => {
              if (q.id !== id) return q
              const clamped = Math.max(0, Math.min(progressCurrent, q.progressTarget))
              const done = clamped >= q.progressTarget
              return {
                ...q,
                progressCurrent: clamped,
                status: done ? 'done' : q.status === 'done' ? 'active' : q.status,
                completedAt: done ? q.completedAt ?? new Date().toISOString() : undefined,
              }
            }),
          },
        })),
      setQuestStatus: (patientId, id, status) =>
        setState((st) => ({
          ...st,
          quests: {
            ...st.quests,
            [patientId]: (st.quests[patientId] ?? []).map((q) =>
              q.id === id ? { ...q, status, completedAt: status === 'done' ? q.completedAt ?? new Date().toISOString() : undefined } : q,
            ),
          },
        })),
      removeQuest: (patientId, id) =>
        setState((st) => ({
          ...st,
          quests: { ...st.quests, [patientId]: (st.quests[patientId] ?? []).filter((q) => q.id !== id) },
        })),
      addFood: (f) => setState((st) => ({ ...st, foods: [f, ...st.foods] })),
      removeFood: (id) => setState((st) => {
        if (!id) return st
        if (st.account) unggahHapusDiary({ removeFoodIds: [id] })
        return { ...st, foods: st.foods.filter((f) => f.id !== id), diaryHiddenFoodIds: ingatDihapus(st.diaryHiddenFoodIds, [id]) }
      }),
      lupakanCatatanDihapus: (foodIds, sleepIds, trainingIds = [], gpsIds = []) => setState((st) => {
        const foodsH = new Set(foodIds)
        const sleepH = new Set(sleepIds)
        const trainingH = new Set(trainingIds)
        const gpsH = new Set(gpsIds)
        const foods = st.foods.filter((f) => !foodsH.has(f.id))
        const sleepLogs = st.sleepLogs.filter((s) => !sleepH.has(s.id))
        const trainingLogs = st.trainingLogs.filter((row) => !trainingH.has(row.id))
        const gpsActivities = st.gpsActivities.filter((row) => !gpsH.has(row.id))
        if (foods.length === st.foods.length && sleepLogs.length === st.sleepLogs.length && trainingLogs.length === st.trainingLogs.length && gpsActivities.length === st.gpsActivities.length) return st
        return {
          ...st,
          foods,
          sleepLogs,
          trainingLogs,
          gpsActivities,
          diaryHiddenFoodIds: ingatDihapus(st.diaryHiddenFoodIds, foodIds),
          diaryHiddenSleepIds: ingatDihapus(st.diaryHiddenSleepIds, sleepIds),
          diaryHiddenTrainingIds: ingatDihapus(st.diaryHiddenTrainingIds, trainingIds),
          diaryHiddenGpsIds: ingatDihapus(st.diaryHiddenGpsIds, gpsIds),
        }
      }),
      logWellness: (date, patch) =>
        setState((st) => ({
          ...st,
          wellness: {
            ...st.wellness,
            [date]: { ...(st.wellness?.[date] ?? {}), ...patch, date },
          },
        })),
      addOrder: (o) => setState((st) => ({ ...st, orders: [o, ...st.orders] })),
      addProduct: (p) => setState((st) => ({ ...st, products: [p, ...st.products] })),
      updateProduct: (id, partial) =>
        setState((st) => ({ ...st, products: st.products.map((p) => (p.id === id ? { ...p, ...partial } : p)) })),
      removeProduct: (id) => setState((st) => ({ ...st, products: st.products.filter((p) => p.id !== id) })),
      updateProfile: (email, partial) => {
        // The header, greetings and records read account.name, so a rename must reach it (and the remembered
        // session) or the profile page and the rest of the app disagree about who the user is.
        const renamed = typeof partial.name === 'string' ? partial.name.trim() : ''
        const current = stateRef.current.account
        if (renamed && current && current.email === email && current.name !== renamed) saveSession({ ...current, name: renamed })
        setState((st) => ({
          ...st,
          profiles: { ...st.profiles, [email]: { ...st.profiles[email], ...partial } },
          account: renamed && st.account && st.account.email === email ? { ...st.account, name: renamed } : st.account,
        }))
      },
      bookConsult: (c) =>
        setState((st) => ({
          ...st,
          consults: [c, ...st.consults],
          wallet: {
            balance: st.wallet.balance,
            transactions: [
              {
                id: uid(),
                type: 'consult' as TxType,
                amount: 0,
                note: `Konsultasi ${c.doctorName} — Rp${c.feeIdr.toLocaleString('en-GB')} (dibayar)`,
                at: c.at,
              },
              ...st.wallet.transactions,
            ],
          },
        })),
      sendEmail: (e) => setState((st) => ({ ...st, emails: [e, ...st.emails] })),
      withdrawTokens: (amount, bank) => {
        if (backendEnabled) return { ok: false, reason: 'Use the server wallet to request a bank payout.' }
        const parsed = parseWithdrawAmount(amount)
        if (!parsed.ok) return { ok: false, reason: parsed.reason }
        if (state.wallet.balance < amount) return { ok: false, reason: 'Not enough balance.' }
        setState((st) => ({
          ...st,
          wallet: {
            balance: st.wallet.balance - amount,
            transactions: [
              {
                id: uid(),
                type: 'withdraw' as TxType,
                amount: -amount,
                note: `Demo debit: ${amount} PNC (${bank}); no bank payout requested`,
                at: new Date().toISOString(),
              },
              ...st.wallet.transactions,
            ],
          },
        }))
        return { ok: true }
      },
      spendPnc: (amount, note) => {
        if (amount === 0) return { ok: true }
        const amountCheck = checkTokenAmount(amount)
        if (!amountCheck.ok) return { ok: false, reason: 'invalid_amount' }
        if (state.wallet.balance < amount) return { ok: false, reason: 'insufficient_balance' }
        setState((st) => ({
          ...st,
          wallet: {
            balance: st.wallet.balance - amount,
            transactions: [
              { id: uid(), type: 'purchase' as TxType, amount: -amount, note, at: new Date().toISOString() },
              ...st.wallet.transactions,
            ],
          },
        }))
        return { ok: true }
      },
      subscribe: (plan, seats) =>
        setState((st) => {
          const price = plan === 'individu' ? 20 : plan === 'rumah-sakit' ? 200 : 0
          const txs: WalletTx[] =
            price > 0
              ? [
                  {
                    id: uid(),
                    type: 'subscription',
                    amount: -price,
                    note: `Langganan ${plan === 'individu' ? 'Individu' : 'Rumah Sakit'} / bulan`,
                    at: new Date().toISOString(),
                  },
                ]
              : []
          return {
            ...st,
            subscription: { plan, since: new Date().toISOString(), seats },
            wallet:
              price > 0 && st.wallet.balance >= price
                ? { balance: st.wallet.balance - price, transactions: [...txs, ...st.wallet.transactions] }
                : st.wallet,
          }
        }),
      setAuthorSubPrice: (authorEmail, priceTokens) =>
        setState((st) => ({ ...st, authorSubPrices: { ...st.authorSubPrices, [authorEmail]: Math.max(0, Math.round(priceTokens)) } })),
      subscribeAuthor: (authorEmail) => {
        const price = state.authorSubPrices[authorEmail] ?? 0
        if (state.wallet.balance < price) return { ok: false, reason: 'Not enough PNC. Please top up in Billing.' }
        const now = new Date()
        const expires = new Date(now.getTime() + 30 * 86400000).toISOString()
        setState((st) => ({
          ...st,
          authorSubs: { ...st.authorSubs, [authorEmail]: expires },
          orders: [
            { id: uid(), category: 'Langganan' as const, title: `Subscription to author ${authorEmail}`, detail: 'Access to all of the author’s materials for 30 days', amountIdr: price * TOKEN_TO_IDR, status: 'Selesai' as const, at: now.toISOString() },
            ...st.orders,
          ],
          wallet: {
            balance: st.wallet.balance - price,
            transactions: [
              { id: uid(), type: 'subscription' as TxType, amount: -price, note: `Subscription to author ${authorEmail} (30 days)`, at: now.toISOString() },
              ...st.wallet.transactions,
            ],
          },
        }))
        return { ok: true }
      },
    }
  }, [state])

  return (
    <SnapshotCtx.Provider value={snapshot}>
      <Ctx.Provider value={store}>{children}</Ctx.Provider>
    </SnapshotCtx.Provider>
  )
}

export function useStore(): Store {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}

export function useOptionalStore(): Store | null {
  return useContext(Ctx)
}
