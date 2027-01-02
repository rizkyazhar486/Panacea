// Minimal file-backed persistence (no native deps). For production swap for a
// real database (Postgres/SQLite). Suitable for the demo backend.
import { decidePurchase, entitlementsFrom, type PlanId } from './domains/payments/subscriptions.js'
import { ensureSettlementCollections, settleSubscriptionMongo } from './domains/payments/mongoTransactionSettlement.js'
import {
  ensureAiConsultCollections,
  finalizeAiConsultMongo,
  reserveAiConsultMongo,
  type AiConsultHoldRecord,
  type FinalizeAiConsultInput,
  type FinalizeAiConsultResult,
  type ReserveAiConsultInput,
  type ReserveAiConsultResult,
} from './domains/payments/aiConsultLedger.js'
import {
  ensureOrderSettlementCollections,
  failPaymentOrderMongo,
  settlePaymentOrderMongo,
  type OrderLike,
  type SettleOrderResult,
} from './domains/payments/orderSettlement.js'
import {
  ensureWithdrawalCollections,
  finalizeWithdrawalMongo,
  listWithdrawalsMongo,
  readBalanceMongo,
  reserveWithdrawalMongo,
  withdrawalFingerprint,
  type FinalizeWithdrawalInput,
  type FinalizeWithdrawalResult,
  type ReserveWithdrawalInput,
  type ReserveWithdrawalResult,
  type WithdrawalRecord,
  type WithdrawalStatus,
} from './domains/payments/walletWithdrawal.js'
import {
  decideApplicationMongo,
  decideManualTopupMongo,
  ensureDecisionCollections,
  subscribeCreatorMongo,
  unlockClinicalCalcMongo,
  type DecideApplicationOutcome,
  type DecideTopupOutcome,
  type SubscribeCreatorOutcome,
  type UnlockCalcOutcome,
} from './domains/payments/decisionSettlement.js'
import { isSignedCarePlan } from './domains/clinical-records/carePlan.js'
import type { VisualConsultSession } from './domains/visualConsult/visualConsult.js'
import type { InstitutionAccount } from './domains/payments/institutionBilling.js'
import type { PreConsultationIntake } from './domains/preConsultation/preConsultation.js'
import { readFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs'
import { hapusProfilConnect, isiConnect, muatConnect, pasangPenyimpan } from './connect.js'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import { diagnosaSinkron, type SyncDiagnosis, type SyncFinding, type WebhookDelivery } from './domains/push/syncDiagnosis.js'
export type { SyncDiagnosis, SyncFinding, WebhookDelivery }
import { KATALOG } from './domains/push/healthMetrics.js'
import { tulisAtomik, amankanBerkasRusak, catatBerhasil, catatGagal, BATAS_DOKUMEN_MONGO } from './simpanAman.js'
import { dokumenInti, muatIrisan, pasangIrisan, pastikanIndeksIrisan, simpanIrisan, VERSI_IRISAN, statistikTulisIrisan, semaiSidikTulis, semaiSidikInti, kanonLengkap } from './irisanPenyimpanan.js'
import { ambilEncounter, daftarEncounter, daftarRiwayatEncounter, simpanEncounter } from './domains/clinical-records/rekamEncounter.js'
import { tambahkanLangganan, type LanggananPush } from './domains/push/pushSubscription.js'
import { buatPemindah } from './domains/observability/pindahArsip.js'
import { kunciRantaiAudit, segelAudit, verifikasiRantaiAudit } from './domains/observability/rantaiAudit.js'
import { periksaPenyimpananKeluar } from './domains/observability/egressKeluar.js'
import { hapusDataAkun, hapusDataKesehatan, hitungDitahan, kumpulkanEkspor, perluIdentitas } from './modules/accountData/domain/petaData.js'
import { MASA_TUNGGU, yangJatuhTempo, type DaftarPermintaan, type JenisPermintaan } from './modules/accountData/domain/jadwal.js'
import { bukaTeks, galatKunci, kunciDataDiam, periksaKunciProfil, segelTeks, type KunciDiam } from './domains/security/enkripsiDiam.js'

// Batas kewajaran masukan teks pos (bukan aturan klinis): cukup longgar untuk teks nyata, cukup ketat agar satu akun tak menggembungkan berkas data.
export const MAKS_CAPTION_POS = 5000
export const MAKS_AKTIVITAS_POS = 100

const __dirname = dirname(fileURLToPath(import.meta.url))
// PANACEA_DATA_FILE memisahkan berkas data uji dari data dev lokal (uji tidak boleh menimpa data.json).
const DB_PATH = process.env.PANACEA_DATA_FILE || join(__dirname, '..', 'data.json')

export type Role = 'pasien' | 'dokter' | 'kontributor' | 'verifikator' | 'perawat' | 'lab' | 'admin' | 'owner'

export interface User {
  id: string
  email: string
  name: string
  role: Role
  picture?: string
  createdAt: string
  /** Rumah sakit tempat akun staf bekerja; hanya diatur pemilik. Kosong = praktik biasa tanpa rumah sakit. */
  rumahSakit?: string
}

export type TxType = 'deposit' | 'withdraw' | 'purchase' | 'payout'
export interface Tx {
  id: string
  userId: string
  type: TxType
  amountPnc: number // +in / -out
  note: string
  at: string
  ref?: string
}

export interface Order {
  id: string // order_id sent to Midtrans
  userId: string
  amountPnc: number
  amountIdr: number
  method: string
  status: 'pending' | 'paid' | 'failed'
  createdAt: string
  purpose?: string // 'topup' (default) | 'chronic_monthly' | 'chronic_lifetime'
}

export interface Feedback {
  id: string
  userId: string
  userEmail: string
  userName: string
  kind: 'Suggestion' | 'Problem/Bug' | 'Question' | 'Compliment' | 'Feature Request'
  text: string
  at: string
  read: boolean
}

export interface Post {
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
  reactions?: Record<string, string[]> // emoji -> emails who reacted (cross-user)
  exclusive?: boolean
  locked?: boolean
  archived?: boolean
  pinned?: boolean
  hideLikes?: boolean
  commentsOff?: boolean
  reuseOff?: boolean
  at: string
}

// Clinical data is stored as opaque JSON (shape owned by the frontend types).
export interface Clinical {
  patients: any[]
  vitals: Record<string, any[]>
  supportive: Record<string, any[]>
  records: Record<string, any>
  /** Full encounter history; records[patientId] remains the backward-compatible latest pointer. */
  recordEncounters?: Record<string, any[]>
  recordHistory?: Record<string, any[]>
  education: Record<string, any>
  /** Kunjungan tertutup per pasien (append-only). */
  encounters?: Record<string, any[]>
  /** Tautan pasien praktik -> akun pasien (disetujui pasien lewat kode). */
  tautan?: Record<string, import('./domains/clinical-records/aksesKlinis.js').TautanPasien>
  /** Kode tautan (hanya hash). Tidak pernah dikirim ke klien. */
  kodeTaut?: import('./domains/clinical-records/aksesKlinis.js').KodeTaut[]
  /** Hasil lab dan rujukan (modul labResults); bentuk dimiliki modul itu, jejak audit ada di dalam rekam. */
  hasilLab?: Record<string, import('./modules/labResults/service/labResultsService.js').HasilLabRekam>
  rujukanKlinis?: Record<string, import('./modules/labResults/service/labResultsService.js').RujukanRekam>
  /** Penugasan staf (perawat/lab) per pasien: patientId -> id akun staf. Tanpa penugasan, staf tidak melihat data pasien mana pun. */
  penugasanStaf?: Record<string, string[]>
  /** patientId -> rumah sakit pemilik rekamnya. Staf rumah sakit lain tidak pernah mendapat akses, termasuk darurat. */
  rumahSakitPasien?: Record<string, string>
  /** Kapan tim perawatan klinisi diisi awal dari jejak klinis (sekali saja; setelah itu hanya penugasan eksplisit). */
  timPerawatanDiisiPada?: string
  /** Akses darurat (break-glass) klinisi: append-only, terbatas waktu; lihat aksesKlinis.ts. */
  aksesDarurat?: import('./domains/clinical-records/aksesKlinis.js').AksesDarurat[]
}

export interface VisitMembership {
  id: string
  patientUserId: string
  clinicianUserId: string
  status: 'scheduled' | 'active' | 'ended'
  startsAt?: string
  endsAt?: string
  createdAt: string
  updatedAt: string
}

// No dummy/demo content — a clean clinical store.
function seedPatients(): any[] {
  return []
}

type SubscriptionReceipt = ReturnType<typeof entitlementsFrom> & {
  ok: true; purchaseId: string; plan: PlanId; expires: string; balance: number
}

interface DB {
  subscriptionReceipts?: Record<string, SubscriptionReceipt>
  aiConsultHolds?: Record<string, AiConsultHoldRecord>
  walletWithdrawals?: Record<string, WithdrawalRecord>
  users: User[]
  wallets: Record<string, number> // userId -> PNC balance
  txs: Tx[]
  orders: Order[]
  posts: Post[]
  clinical: Clinical
  settings: Record<string, any> // userId -> preference blob (no secrets)
  connect?: any // Connect: verifikasi, kredit kepercayaan, laporan, blokir
  pushSubs: Record<string, any[]> // userId -> Web Push subscriptions
  notifications: Record<string, Notif[]> // userId -> in-app notification inbox
  creatorSubs: { subscriberId: string; authorEmail: string; at: string; expires: string }[]
  manualTopups?: ManualTopup[] // bank-transfer top-up requests awaiting owner approval
  visualConsults?: VisualConsultSession[] // clinician-approved patient education sessions (no patient identity)
  institutions?: InstitutionAccount[] // institutional plans billed by manual invoice + bank transfer
  preConsultationIntakes?: PreConsultationIntake[] // stage-1 intakes a patient fills in before the visit (no patient identity)
  applications?: Application[] // professional onboarding applications (doctor/writer/verifier)
  healthProfiles?: Record<string, Record<string, any>> // email -> health data blob (manual/wearable)
  labShares?: { id: string; pasienEmail: string; dokterEmail: string; dibuat: string; berakhir: string; dicabut?: string }[]
  /** Buku besar studi validasi klinis — append-only, berantai SHA-256, TIDAK pernah dipangkas. */
  validasiLedger?: import('./domains/clinical-records/validasiLedger.js').CatatanLedger[]
  humanReviews?: import('./modules/humanReview/domain/review.js').HumanReviewEntry[]
  /** Token sesi yang dicabut saat logout: sha256(token) -> ISO kedaluwarsa token (dipangkas setelah lewat). */
  tokenDicabut?: Record<string, string>
  carePlans?: { izinId: string; pasienEmail: string; dokterEmail: string; dibuat: string; dicabut?: string; rencana: any }[]
  careReports?: { pasienEmail: string; laporan: any }[]
  labReviews?: { id: string; izinId: string; pasienEmail: string; dokterEmail: string; tes: string; ditinjau: string; catatan?: string; cekUlangSebelum?: string }[]
  labAudit?: { waktu: string; pasienEmail: string; aktor: string; aksi: 'izin-dibuat' | 'izin-dicabut' | 'dibaca-dokter' | 'ditinjau-dokter' | 'rencana-harian'; izinId: string }[]
  labLogs?: Record<string, { log: Record<string, { id: string; tanggal: string; nilai: number }[]>; diperbaruiPada: string }> // email -> riwayat lab pribadi
  healthWebhookTokens?: Record<string, string> // opaque token -> email, for Apple Health auto-export (Health Auto Export app)
  hrSeries?: Record<string, { t: number; bpm: number; lo?: number; hi?: number; kind: string }[]> // email -> heart-rate log
  sleepSeries?: Record<string, Record<string, any>[]> // email -> one entry per night, with stages
  sportsFavorites?: Record<string, string[]> // userId -> followed team keys, e.g. "epl:Arsenal"
  feedback?: Feedback[] // in-app "Pesan & Saran" — delivered to the owner only
  reminders?: Record<string, MedReminder[]> // userId -> medication reminders
  ringkasan?: Record<string, Record<string, any>> // userId -> ringkasan harian dari perangkat pemakainya
  meets?: Meet[] // Club Hub meets — real, user-created, server-persisted
  clubs?: Club[] // Club Hub clubs — real, user-created, server-persisted
  secondOpinions?: SecondOpinion[] // AI-drafted, doctor-reviewed second opinions
  deviceWorkouts?: Record<string, Record<string, any>[]> // email -> raw workout objects pushed by the exporter
  hrNotifications?: Record<string, Record<string, any>[]> // email -> raw high/low/irregular HR notifications
  webhookDeliveries?: Record<string, WebhookDelivery[]> // email -> what recent syncs actually contained
  facilityPrices?: FacilityPriceSubmission[] // crowd-sourced provider price board — real submissions, no fabricated numbers
  visitMemberships?: Record<string, VisitMembership> // canonical Visit OS patient/clinician authorization registry
  facilityLayouts?: Record<string, import('./domains/facility-architect/facilityStore.js').ServerFacilityLayoutRecord>
  orchestration?: Record<string, unknown> // persistent transactional orchestration runtime state
  spatialFindings?: Record<string, ServerSpatialFindingRecord[]> // persisted Body->EMR 3D volumetric spatial findings per patient
  /** Project Nusantara: perangkat klinik offline terdaftar dan hasil operasi sinkron (kunci idempoten = sha256). */
  /** Hapus akun dan penarikan persetujuan yang masih menunggu (modules/accountData). */
  penghapusanAkun?: DaftarPermintaan
  /** Bukti penghapusan. Identitas hanya ada bila rekam klinis atau keuangan akun itu masih wajib ditahan. */
  akunDihapus?: { userId: string; dimintaPada: string; dihapusPada: string; dihapus: Record<string, number>; ditahan: Record<string, number>; identitas?: { email: string; nama: string } }[]
  offlineSync?: {
    devices: Record<string, import('./modules/offlineSync/service/layananSinkron.js').Perangkat>
    opResults: Record<string, { digest: string; hasil: import('./modules/offlineSync/domain/sinkronOffline.js').HasilOperasi; at: string }>
  }
}

// A real patient/doctor-submitted price for a facility, optionally scoped to
// a diagnosis (ICD-10 code). This is the whole "real-time price" story: there
// is no external pricing API to connect to, so "real-time" here means every
// submission is visible to every user immediately — a shared, timestamped
// board, not a live feed from a hospital system.
export interface FacilityPriceSubmission {
  id: string
  facilityId: string // Hospital.id from the frontend's lib/hospitals.ts catalog
  diagnosisCode?: string
  diagnosisTitle?: string
  currency: string // e.g. 'IDR'
  low?: number
  high?: number
  confidence: 'estimated' | 'verified'
  source?: string
  submittedByEmail: string
  submittedByName: string
  at: string
}

// A single daily medication reminder. `nextFireAt` is a UTC ISO timestamp —
// computed client-side from the user's chosen local wall-clock time, so the
// server never needs to know the user's timezone; it just compares
// Date.now() against this instant and advances it by 24h after firing.
export interface MedReminder {
  id: string
  medName: string
  dose: string
  timeOfDay: string // "HH:MM", for display only — nextFireAt is authoritative
  nextFireAt: string
  active: boolean
  createdAt: string
}

// Professional onboarding application — submitted at sign-up by clinicians,
// writers & verifiers; reviewed by AI then granted/rejected by the owner.
export interface Application {
  id: string
  userId: string
  email: string
  name: string
  role: Role
  str?: string
  gelar?: string // academic title (writers)
  keahlian?: string // expertise
  universitas?: string
  tahunLulus?: string
  spesialis?: string // writers
  subspesialis?: string // verifiers
  pdfName?: string // uploaded credential file name
  aiVerdict?: string // AI-Agent review note
  status: 'pending' | 'granted' | 'rejected'
  at: string
  decidedAt?: string
}

// A real, user-created Club Hub meet — join counts are the actual number of
// distinct accounts in `participants`, never a preset/fake number.
export interface Meet {
  id: string
  title: string
  club: string
  tag: string
  venue: string
  address: string
  day: number // days from now (0 = today)
  time: string // "HH:MM"
  durH: number
  cap: number
  feeRp: number
  notes: string[]
  lat: number
  lng: number
  emoji: string
  hostEmail: string
  hostName: string
  participants: string[] // emails who RSVP'd "joined"
  maybes: string[] // emails who RSVP'd "maybe"
  createdAt: string
}

// A real, user-created Club Hub club — member counts are the actual number
// of distinct accounts in `members`, never a preset/fake number.
export interface Club {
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

// A patient-submitted request for a second medical opinion. AI drafts an
// analysis from the case summary immediately (aiDraft), but the patient
// never sees that draft directly — a real, licensed doctor must review,
// edit, and approve it (finalOpinion) before it's released. Human-in-the-
// loop: AI assists, a doctor decides, same as AI-EMR.
export interface SecondOpinion {
  id: string
  patientEmail: string
  patientName: string
  currentDiagnosis: string
  currentTreatment: string
  symptoms: string
  history: string
  status: 'pending_doctor' | 'completed'
  aiDraft: string
  doctorEmail?: string
  doctorName?: string
  finalOpinion?: string
  createdAt: string
  completedAt?: string
}

// Manual (bank-transfer) top-up request — user transfers, owner approves to credit.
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

// A handful of officially-hosted recurring sessions to seed a brand-new
// deployment so Club Hub isn't empty on day one. Unlike the old client-side
// mock data, the join count is real and starts at zero — these grow only as
// actual accounts RSVP, same as any user-created meet.
function seedMeets(): Meet[] {
  const host = { hostEmail: 'community@panaceamed.id', hostName: 'Panaceamed Community' }
  const now = new Date().toISOString()
  return [
    { id: 'seed-run', title: 'Weekend Long Run', club: 'Sunrise Run Club', tag: 'Social', venue: 'GBK Senayan Loop', address: 'Gelora Bung Karno, Jakarta Pusat', day: 0, time: '06:00', durH: 2, cap: 40, feeRp: 0, notes: ['Pace groups: 6:30, 7:30, 8:30 /km', 'Conversational pace welcome'], lat: -6.2185, lng: 106.8022, emoji: '🏃', participants: [], maybes: [], createdAt: now, ...host },
    { id: 'seed-padel', title: 'Americano Mixer', club: 'Padel Pulse', tag: 'Americano', venue: 'Padel Parc Simprug', address: 'Jl. Teuku Nyak Arief, Jakarta Selatan', day: 0, time: '07:30', durH: 2, cap: 12, feeRp: 85000, notes: ['Fee includes 2h court + balls', 'Bring your own racket (rental available)'], lat: -6.2242, lng: 106.783, emoji: '🎾', participants: [], maybes: [], createdAt: now, ...host },
    { id: 'seed-badminton', title: 'Doubles Rotation Night', club: 'Shuttle Squad', tag: 'Social', venue: 'GOR Bulungan', address: 'Jl. Bulungan No.1, Jakarta Selatan', day: 0, time: '16:00', durH: 3, cap: 16, feeRp: 45000, notes: ['Fee includes 3h court + shuttlecocks'], lat: -6.2436, lng: 106.7981, emoji: '🏸', participants: [], maybes: [], createdAt: now, ...host },
    { id: 'seed-walk', title: 'Walk & Talk: Heart Health', club: 'Walk With A Doctor', tag: 'Health walk', venue: 'Taman Menteng', address: 'Jl. HOS Cokroaminoto, Jakarta Pusat', day: 1, time: '06:30', durH: 1.5, cap: 25, feeRp: 0, notes: ['Q&A on blood pressure & cholesterol while walking'], lat: -6.1963, lng: 106.8296, emoji: '🩺', participants: [], maybes: [], createdAt: now, ...host },
    { id: 'seed-yoga', title: 'Sunrise Vinyasa', club: 'Morning Flow Yoga', tag: 'Class', venue: 'Taman Langsat', address: 'Jl. Barito, Kebayoran Baru', day: 1, time: '07:00', durH: 1, cap: 20, feeRp: 30000, notes: ['Mats provided for first-timers'], lat: -6.241, lng: 106.794, emoji: '🧘', participants: [], maybes: [], createdAt: now, ...host },
  ]
}

// Same idea for clubs: a handful of official starter clubs whose member
// count is real and starts at zero, growing only from actual joins.
function seedClubs(): Club[] {
  const host = { hostEmail: 'community@panaceamed.id', hostName: 'Panaceamed Community' }
  const now = new Date().toISOString()
  return [
    { id: 'sunrise-run', name: 'Sunrise Run Club', emoji: '🏃', sport: 'Running', level: 'All levels', desc: 'Easy-pace social runs every weekend morning — zone 2, no one left behind.', members: [], createdAt: now, ...host },
    { id: 'padel-pulse', name: 'Padel Pulse', emoji: '🎾', sport: 'Padel', level: 'Beginner-Intermediate', desc: 'Social padel mixers and Americano-format sessions.', members: [], createdAt: now, ...host },
    { id: 'shuttle-squad', name: 'Shuttle Squad', emoji: '🏸', sport: 'Badminton', level: 'All levels', desc: 'Doubles rotation nights, casual and competitive courts.', members: [], createdAt: now, ...host },
    { id: 'iron-circle', name: 'Iron Circle', emoji: '🏋️', sport: 'Strength', level: 'Intermediate', desc: 'Progressive-overload group lifting with form-check culture.', members: [], createdAt: now, ...host },
    { id: 'dokter-jalan', name: 'Walk With A Doctor', emoji: '🩺', sport: 'Health walk', level: 'All levels', desc: 'Clinician-led weekend walks — bring your questions, leave with 8,000 steps.', members: [], createdAt: now, ...host },
    { id: 'flow-yoga', name: 'Morning Flow Yoga', emoji: '🧘', sport: 'Yoga', level: 'All levels', desc: 'Sunrise vinyasa in the park; mats provided for first-timers.', members: [], createdAt: now, ...host },
  ]
}

let db: DB = {
  users: [],
  wallets: {},
  txs: [],
  orders: [],
  posts: [],
  clinical: { patients: seedPatients(), vitals: {}, supportive: {}, records: {}, education: {} },
  settings: {},
  pushSubs: {},
  notifications: {},
  creatorSubs: [],
  manualTopups: [],
  applications: [],
  meets: seedMeets(),
  clubs: seedClubs(),
}

// MongoDB persistence (optional). When MONGODB_URI is set, accounts, wallets,
// per-patient clinical records, and the lab/care slices each live in their own
// collections. The rest of the state remains one document. Without MONGODB_URI
// the process falls back to data.json, which still keeps a full copy.
let mongoCol: any = null
let mongoClient: any = null
let settlementCollectionsReady = false
let aiConsultCollectionsReady = false
let withdrawalCollectionsReady = false
let orderSettlementCollectionsReady = false
let saveTimer: ReturnType<typeof setTimeout> | null = null
let mongoSaveTail: Promise<void> = Promise.resolve()
let irisanAktif = false
let sidikIntiTertulis: string | null = null
// Hitungan tulis dokumen inti (dikirim vs dilewati karena sama). Bersama statistikTulisIrisan, inilah satu-satunya
// angka trafik ke MongoDB: driver Mongo tidak lewat fetch sehingga tidak tercatat di egress vendor.
const statistikTulisInti = { ditulis: 0, dilewati: 0, byteDitulis: 0 }
/** Statistik tulis MongoDB proses ini untuk blok egress /api/health: hanya hitungan dan byte (perkiraan JSON), tanpa isi. */
export function statistikTulisMongo() {
  return { irisan: { ...statistikTulisIrisan }, inti: { ...statistikTulisInti } }
}

// Kunci enkripsi saat disimpan (PANACEA_DATA_KEY), dibaca sekali. Kunci rusak = berhenti, bukan diam-diam menulis polos.
let kunciDiamCache: KunciDiam | null | undefined
function kunciDiam(): KunciDiam | null {
  if (kunciDiamCache === undefined) {
    try { kunciDiamCache = kunciDataDiam(process.env) } catch (e) { console.error(`[store] ${(e as Error).message}: refusing to start`); process.exit(1) }
  }
  return kunciDiamCache ?? null
}

function loadFile() {
  if (existsSync(DB_PATH)) {
    try {
      db = JSON.parse(bukaTeks(readFileSync(DB_PATH, 'utf-8'), kunciDiam(), 'data').teks)
      muatConnect(db.connect)
    } catch (e) {
      // Berkas terenkripsi tanpa kunci yang cocok: jangan pindahkan, jangan timpa dengan keadaan kosong.
      if (galatKunci(e)) { console.error(`[store] ${(e as Error).message}: refusing to start`); process.exit(1) }
      // Jangan biarkan simpan berikutnya menimpa berkas rusak dengan keadaan kosong.
      const ke = amankanBerkasRusak(DB_PATH)
      console.error(`[store] data file unreadable (${(e as Error).message}); moved to ${ke ?? '(move failed)'}; starting empty`)
    }
  }
}

// Simpan DIGABUNG per putaran event loop: satu handler sering memanggil save() beberapa
// kali, dan setiap panggilan dulu men-serialisasi SELURUH basis data secara sinkron.
// Microtask berjalan sebelum I/O berikutnya, jadi tulisan tetap selesai di tick yang sama.
let simpanTertunda = false
function save() {
  if (simpanTertunda) return
  simpanTertunda = true
  queueMicrotask(flushSimpan)
}
/** Cabut token sesi (logout). Hanya hash yang disimpan; entri dipangkas setelah token kedaluwarsa dengan sendirinya. */
export function cabutToken(hash: string, kedaluwarsaIso: string, sekarang: Date) {
  const d = (db.tokenDicabut ??= {})
  for (const [h, exp] of Object.entries(d)) if (Date.parse(exp) <= sekarang.getTime()) delete d[h]
  d[hash] = kedaluwarsaIso
  save()
}
export function tokenDicabut(hash: string): boolean { return !!db.tokenDicabut?.[hash] }

/** Tulis sekarang bila ada perubahan tertunda (dipakai saat shutdown dan oleh uji). */
export function flushSimpan() {
  if (!simpanTertunda) return
  simpanTertunda = false
  simpanSekarang()
}
export const statistikSimpan = { serialisasi: 0 }
process.once('beforeExit', flushSimpan)

function simpanSekarang() {
  statistikSimpan.serialisasi++
  // Keadaan Connect ikut disimpan bersama basis data utama. Tanpa ini, garam
  // sidik nomor telepon lahir baru setiap kali server hidup — dan pemeriksaan akun ganda
  // diam-diam berhenti bekerja karena sidik lama tidak akan pernah cocok lagi.
  try { db.connect = isiConnect() } catch { /* modul belum siap */ }
  // Local file (harmless; ephemeral on hosts like Render).
  const teks = JSON.stringify(db, null, 2)
  const kunci = kunciDiam()
  try {
    tulisAtomik(DB_PATH, kunci ? segelTeks(teks, kunci, 'data') : teks, kunci ? 0o600 : undefined)
    if (!mongoCol) catatBerhasil(Buffer.byteLength(teks))
  } catch (e) {
    if (!mongoCol) { catatGagal(e); console.error('[store] file save failed:', (e as Error).message) }
  }
  // Mongo (permanent), debounced to coalesce rapid writes.
  if (mongoCol) {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => { saveTimer = null; void antrikanSimpanMongo() }, 400)
  }
}

// Arsip append-only untuk catatan klinis/audit yang keluar dari dokumen utama
// karena batas ukuran. Batas itu ada untuk menjaga dokumen < 16 MB, bukan untuk
// MENGHAPUS data: yang tergeser dipindah ke sini, tidak dibuang.
let mongoDb: any = null
const ARSIP_DIR = process.env.PANACEA_ARCHIVE_DIR || join(dirname(DB_PATH), 'arsip')
const pemindahArsip = buatPemindah({
  daftar: (nama) => (db as any)[nama],
  tulis: (nama, baris) => {
    if (mongoDb) return mongoDb.collection(`arsip_${nama}`).insertMany(baris, { writeConcern: { w: 'majority' } })
    const k = kunciDiam()
    mkdirSync(ARSIP_DIR, { recursive: true })
    appendFileSync(join(ARSIP_DIR, `${nama}.jsonl`), baris.map((b) => { const t = JSON.stringify(b); return k ? segelTeks(t, k, 'arsip') : t }).join('\n') + '\n')
  },
  simpan: () => save(),
  gagal: (nama, e) => { catatGagal(e); console.error(`[store] archive ${nama} failed:`, (e as Error).message) },
})

/** Serialize snapshots: an older slice deletion must never follow a newer save. */
function antrikanSimpanMongo(): Promise<void> {
  mongoSaveTail = mongoSaveTail.then(simpanMongo).catch((e: unknown) => {
    // simpanMongo handles I/O failures; serialization/setup failures must also
    // remain observable without poisoning every subsequent queued save.
    catatGagal(e)
    console.error('[store] MongoDB save queue failed:', (e as Error).message)
  })
  return mongoSaveTail
}

async function simpanMongo(): Promise<void> {
  // Batas 16 MB diukur pada dokumen inti saja. Irisan lab/cek harian sudah
  // keluar ke koleksi sendiri; memasukkan mereka ke ukuran ini akan menolak
  // simpan justru ketika pemisahan itu sedang bekerja.
  const inti = dokumenInti(db as unknown as Record<string, unknown>)
  const teksInti = JSON.stringify(inti)
  const ukuran = Buffer.byteLength(teksInti)
  if (ukuran >= BATAS_DOKUMEN_MONGO) {
    catatGagal(new Error(`state ${ukuran} bytes exceeds the MongoDB 16 MB document limit`))
    console.error('[store] NOT SAVED to MongoDB: state exceeds 16 MB document limit')
    return
  }
  try {
    if (mongoDb) await simpanIrisan(mongoDb, db as unknown as Record<string, unknown>)
    // Dokumen inti yang sama persis dengan yang terakhir BERHASIL ditulis tidak dikirim ulang. Setiap simpan sebelumnya
    // mengirim seluruhnya; sidik direset saat gagal sehingga percobaan berikutnya selalu menulis.
    const sidikInti = createHash('sha256').update(teksInti).digest('hex')
    if (sidikInti !== sidikIntiTertulis) {
      sidikIntiTertulis = null
      await mongoCol.updateOne({ _id: 'state' }, { $set: { data: inti, at: new Date(), irisan: VERSI_IRISAN } }, { upsert: true })
      sidikIntiTertulis = sidikInti
      statistikTulisInti.ditulis++
      statistikTulisInti.byteDitulis += ukuran
    } else {
      statistikTulisInti.dilewati++
    }
    irisanAktif = true
    catatBerhasil(ukuran)
  } catch (e) {
    catatGagal(e)
    console.error('[store] MongoDB save failed:', (e as Error).message)
  }
}

/** Tulis segera simpan yang masih tertunda (dipanggil saat SIGTERM/deploy). */
export async function flushStore(): Promise<void> {
  flushSimpan()
  if (!mongoCol) return
  while (true) {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; antrikanSimpanMongo() }
    const pending = mongoSaveTail
    await pending
    // Include mutations queued while an active write was awaited.
    flushSimpan()
    if (!saveTimer && pending === mongoSaveTail) return
  }
}

// Call once at boot before serving requests.
export async function initStore() {
  // Connect menyunting keadaannya sendiri di memori dan tidak boleh mengimpor
  // modul ini (store sudah mengimpor Connect, jadi arah sebaliknya melingkar).
  // Fungsi simpan dititipkan ke sana supaya setiap perubahan di Connect —
  // pengajuan verifikasi, radius, blokir, laporan, penghapusan terjadwal —
  // benar-benar sampai ke penyimpanan, bukan hanya yang kebetulan juga
  // menulis catatan audit.
  pasangPenyimpan(save)
  // Profil rumah sakit wajib mengenkripsi berkas data; kunci rusak menghentikan proses di kunciDiam().
  try { periksaKunciProfil(process.env) } catch (e) { console.error(`[store] ${(e as Error).message}: refusing to start`); process.exit(1) }
  kunciDiam()
  const uri = process.env.MONGODB_URI
  if (!uri) {
    loadFile()
    console.log('[store] file mode (set MONGODB_URI for permanent storage)')
    return
  }
  // Profil rumah sakit: basis data di luar loopback/daftar izin = data pasien keluar. Gagal tertutup sebelum koneksi.
  // Tanpa URI di log; proses berhenti alih-alih berjalan tanpa penyimpanan.
  try { periksaPenyimpananKeluar(process.env, uri) } catch (e) { console.error(`[store] ${(e as Error).message}: refusing to start`); process.exit(1) }
  try {
    // Indirect specifier keeps tsc happy even before `npm install` adds the dep.
    const mongo: any = await import('mongodb' as string)
    const client = new mongo.MongoClient(uri)
    await client.connect()
    mongoClient = client
    settlementCollectionsReady = false
    aiConsultCollectionsReady = false
    withdrawalCollectionsReady = false
    orderSettlementCollectionsReady = false
    const dbName = process.env.MONGODB_DB || 'panaceamed'
    mongoDb = client.db(dbName)
    mongoCol = mongoDb.collection('app')
    await pastikanIndeksIrisan(mongoDb)
    const doc = await mongoCol.findOne({ _id: 'state' })
    // Jejak dokumen inti SEBELUM dipasang: `db` memakai objek yang sama sehingga pasangIrisan akan mengubahnya.
    const jejakIntiTersimpan = doc?.data && doc.irisan === VERSI_IRISAN ? kanonLengkap(doc.data) : null
    if (doc?.data) { db = doc.data as DB; muatConnect(db.connect) }
    const irisan = await muatIrisan(mongoDb)
    if (irisan) {
      pasangIrisan(db as unknown as Record<string, unknown>, irisan.data)
      // Restart tidak perlu mengirim ulang isi Mongo yang terbukti sudah sama: semai sidik dari bacaan ini (lihat semaiSidikTulis).
      const semai = semaiSidikTulis(mongoDb, db as unknown as Record<string, unknown>, irisan.lengkap)
      const intiMuat = dokumenInti(db as unknown as Record<string, unknown>)
      sidikIntiTertulis = semaiSidikInti(jejakIntiTersimpan, intiMuat, irisan.lengkap)
      if (semai.dokumen) console.log(`[store] write fingerprints seeded from boot read: ${semai.dokumen} documents in ${semai.koleksi} collections`)
      // Connect memegang garam sidik. Muat modulnya SETELAH pasang, kalau
      // tidak garam acak yang lahir bersama proses menimpa garam tersimpan
      // pada simpan berikutnya.
      if (irisan.data.connect) muatConnect(irisan.data.connect as unknown as Parameters<typeof muatConnect>[0])
      irisanAktif = irisan.lengkap
    }
    if (!irisanAktif) await antrikanSimpanMongo()
    console.log(irisanAktif
      ? '[store] MongoDB connected — every stored collection is outside the core document'
      : '[store] MongoDB connected — full split did not commit; core document still holds the remainder')
  } catch (e) {
    mongoCol = null
    mongoDb = null
    mongoClient = null
    settlementCollectionsReady = false
    aiConsultCollectionsReady = false
    withdrawalCollectionsReady = false
    orderSettlementCollectionsReady = false
    irisanAktif = false
    loadFile()
    console.error('[store] MongoDB failed, using file mode:', (e as Error).message)
  }
}

/**
 * Bentuk penyimpanan yang SEDANG dipakai — 'mongo' atau 'berkas'.
 *
 * MENGAPA INI HARUS DAPAT DILIHAT DARI LUAR. Tanpa MONGODB_URI, seluruh
 * keadaan hanya hidup di data.json, dan cakram Render bersifat sementara:
 * setiap deploy ulang atau restart menghapusnya. Yang dialami pemakainya
 * bukan "penyimpanan sementara" melainkan AKUNNYA HILANG — ia tidak dapat
 * masuk lagi dengan surel yang sama, dan catatan yang sudah tersinkron lenyap.
 * Selama ini keadaan itu hanya tertulis di catatan log server, yang tidak
 * pernah dilihat siapa pun. Sekarang ia ikut dalam /api/health supaya
 * aplikasinya dapat mengatakannya dengan jujur.
 */
export function modePenyimpanan(): 'mongo' | 'berkas' {
  return mongoCol ? 'mongo' : 'berkas'
}

/** `tuntas-v1` bila seluruh keadaan tersimpan, termasuk jejak audit, sudah keluar dari dokumen tunggal. */
export function modeIrisan(): typeof VERSI_IRISAN | 'menyatu' {
  return irisanAktif ? VERSI_IRISAN : 'menyatu'
}

export function uid(): string {
  return randomBytes(12).toString('hex')
}

export function upsertUser(email: string, name: string, role: Role, picture?: string): User {
  let u = db.users.find((x) => x.email === email)
  if (!u) {
    u = { id: uid(), email, name, role, picture, createdAt: new Date().toISOString() }
    db.users.push(u)
    db.wallets[u.id] = 25 // welcome bonus PNC
    db.txs.unshift({ id: uid(), userId: u.id, type: 'deposit', amountPnc: 25, note: 'Bonus pendaftaran', at: u.createdAt })
  } else {
    u.name = name
    u.role = role
    if (picture) u.picture = picture
  }
  save()
  return u
}

export function getUser(id: string): User | undefined {
  return db.users.find((u) => u.id === id)
}
export function userExistsByEmail(email: string): boolean {
  return db.users.some((u) => u.email === email)
}
export function getUserByEmail(email: string): User | undefined {
  return db.users.find((u) => u.email.toLowerCase() === email.toLowerCase())
}

// Resolve a registered patient-user from a self-patient id.
// Primary form is "self-u-<stable server user id>". The historical
// "self-<sanitized email>" form remains read-compatible for old records only.
// Returns undefined for doctor-created patients (no linked account).
/**
 * Cari orang untuk kotak pencarian.
 *
 * SENGAJA TIDAK MENGEMBALIKAN EMAIL. Pencarian orang di aplikasi sosial mudah
 * berubah menjadi alat pemanenan alamat surel: cukup menelusuri "a", "b", "c"
 * dan seluruh daftar pengguna ikut terbawa. Yang keluar hanya nama, peran, dan
 * gambar profil — cukup untuk mengenali orang, tidak cukup untuk menghubunginya
 * di luar aplikasi.
 *
 * Pencocokan hanya pada NAMA. Membiarkan pencocokan lewat email berarti orang
 * yang menebak alamat surel seseorang bisa memastikan apakah alamat itu
 * terdaftar di sini — dan ini aplikasi kesehatan, jadi keanggotaan itu sendiri
 * sudah merupakan informasi pribadi.
 */
export function cariOrang(q: string, batas = 8): { id: string; name: string; role: Role; picture?: string }[] {
  const t = q.trim().toLowerCase()
  if (t.length < 2) return []
  const hasil: { id: string; name: string; role: Role; picture?: string }[] = []
  for (const u of db.users) {
    if (!u.name?.toLowerCase().includes(t)) continue
    hasil.push({ id: u.id, name: u.name, role: u.role, picture: u.picture })
    if (hasil.length >= batas) break
  }
  return hasil
}

export function findUserBySelfPatientId(patientId: string): User | undefined {
  if (!patientId?.startsWith('self-')) return undefined
  if (patientId.startsWith('self-u-')) {
    const userId = patientId.slice('self-u-'.length)
    return userId ? db.users.find((u) => u.id === userId) : undefined
  }
  const suffix = patientId.slice(5).toLowerCase()
  return db.users.find((u) => u.email.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) === suffix)
}

const VISIT_STATUS_RANK: Record<VisitMembership['status'], number> = {
  scheduled: 0,
  active: 1,
  ended: 2,
}

function visitIso(value: string | undefined, field: string): string | undefined {
  if (value === undefined) return undefined
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) throw new Error(`${field} must be a valid timestamp`)
  return new Date(parsed).toISOString()
}

function visitText(value: string, field: string): string {
  const normalized = value.trim()
  if (!normalized) throw new Error(`${field} must not be blank`)
  if (normalized.length > 160) throw new Error(`${field} is too long`)
  return normalized
}

export function saveVisitMembership(input: Omit<VisitMembership, 'createdAt' | 'updatedAt'> & {
  createdAt?: string
  updatedAt?: string
}): VisitMembership {
  if (!db.visitMemberships) db.visitMemberships = {}

  const id = visitText(input.id, 'visit.id')
  const patientUserId = visitText(input.patientUserId, 'visit.patientUserId')
  const clinicianUserId = visitText(input.clinicianUserId, 'visit.clinicianUserId')
  if (patientUserId === clinicianUserId) throw new Error('visit patient and clinician must be different users')

  const patient = getUser(patientUserId)
  const clinician = getUser(clinicianUserId)
  if (!patient || patient.role !== 'pasien') throw new Error('visit patient must be a registered patient user')
  if (!clinician || clinician.role !== 'dokter') throw new Error('visit clinician must be a registered doctor user')

  const startsAt = visitIso(input.startsAt, 'visit.startsAt')
  const endsAt = visitIso(input.endsAt, 'visit.endsAt')
  if (startsAt && endsAt && Date.parse(endsAt) < Date.parse(startsAt)) {
    throw new Error('visit.endsAt must not precede visit.startsAt')
  }

  const existing = db.visitMemberships[id]
  if (existing) {
    if (existing.patientUserId !== patientUserId || existing.clinicianUserId !== clinicianUserId) {
      throw new Error('visit participants are immutable after creation')
    }
    if (VISIT_STATUS_RANK[input.status] < VISIT_STATUS_RANK[existing.status]) {
      throw new Error('visit lifecycle cannot move backward')
    }
  }

  const createdAt = existing?.createdAt ?? visitIso(input.createdAt, 'visit.createdAt') ?? new Date().toISOString()
  const updatedAt = visitIso(input.updatedAt, 'visit.updatedAt') ?? new Date().toISOString()
  if (Date.parse(updatedAt) < Date.parse(createdAt)) throw new Error('visit.updatedAt must not precede visit.createdAt')

  const record: VisitMembership = {
    id,
    patientUserId,
    clinicianUserId,
    status: input.status,
    startsAt,
    endsAt,
    createdAt,
    updatedAt,
  }
  db.visitMemberships[id] = record
  save()
  return { ...record }
}

export function getVisitMembership(visitId: string): VisitMembership | undefined {
  const id = visitId.trim()
  const record = db.visitMemberships?.[id]
  return record ? { ...record } : undefined
}

export function listVisitMembershipsForUser(userId: string): VisitMembership[] {
  const id = userId.trim()
  if (!id) return []
  return Object.values(db.visitMemberships ?? {})
    .filter((visit) => visit.patientUserId === id || visit.clinicianUserId === id)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map((visit) => ({ ...visit }))
}

export function balance(userId: string): number {
  return db.wallets[userId] ?? 0
}

export function txsFor(userId: string): Tx[] {
  return db.txs.filter((t) => t.userId === userId).slice(0, 100)
}

// Only the isolated, single-writer file fixture has a synchronous commit point.
// The normal Mongo queue spans collections and cannot acknowledge this operation.
// Never fall back from Mongo or production to a local wallet.
export function settleSubscription(user: User, plan: unknown, purchaseId: unknown, rate: number) {
  if (typeof purchaseId !== 'string' || !/^[A-Za-z0-9_-]{16,96}$/.test(purchaseId)) {
    return { status: 400, body: { error: 'invalid_purchase_id' } }
  }
  if (mongoCol || process.env.MONGODB_URI || process.env.NODE_ENV !== 'development' ||
      process.env.PNC_SUBSCRIPTION_MODE !== 'isolated-file' || !process.env.PANACEA_DATA_FILE) {
    return { status: 503, body: { error: 'atomic_subscription_storage_required' } }
  }
  const key = JSON.stringify([user.id, purchaseId])
  const receipt = db.subscriptionReceipts?.[key]
  if (receipt) return receipt.plan === plan
    ? { status: 200, body: receipt }
    : { status: 409, body: { error: 'purchase_id_conflict' } }

  const now = new Date()
  const decision = decidePurchase({ plan, balancePnc: balance(user.id), tokenToIdr: rate, settings: getSettings(user.id), now })
  if (!decision.ok) {
    const { ok: _ok, status, ...body } = decision
    return { status, body }
  }
  // No await or external callbacks between reading the balance and committing.
  // Stage only the collections touched by the canonical mutators. A queued
  // microtask can only observe the committed snapshot or the restored original.
  const previous = db
  const pending = simpanTertunda
  const { pricePnc, newExpiry, plan: selected } = decision
  try {
    db = { ...previous, wallets: { ...previous.wallets }, txs: [...previous.txs],
      settings: { ...previous.settings }, subscriptionReceipts: { ...previous.subscriptionReceipts } }
    ;(db as any).audit = [...((previous as any).audit ?? [])]
    saveSettings(user.id, { [selected.settingKey]: newExpiry })
    credit(user.id, -pricePnc, 'purchase', `Langganan ${selected.name} ${selected.days} hari (${pricePnc} PNC)`, purchaseId)
    // Archive rotation is external I/O. Defer it to the next normal audit.
    appendAudit(user, 'subscription.purchase', `${selected.id} · ${pricePnc} PNC · ${newExpiry} · ${purchaseId}`, false)
    const body: SubscriptionReceipt = { ok: true, plan: selected.id, purchaseId, expires: newExpiry,
      ...entitlementsFrom(getSettings(user.id), now), balance: balance(user.id) }
    db.subscriptionReceipts![key] = body
    db.connect = isiConnect()
    const json = JSON.stringify(db, null, 2)
    const k = kunciDiam()
    tulisAtomik(DB_PATH, k ? segelTeks(json, k, 'data') : json, 0o600)
    simpanTertunda = false
    return { status: 200, body }
  } catch {
    db = previous
    simpanTertunda = pending
    return { status: 503, body: { error: 'subscription_commit_failed' } }
  }
}

/**
 * Single-writer MongoDB ACID subscription bridge.
 *
 * Keeps real-money PNC sales strictly paused (`503`) unless
 * `PNC_MONGO_SALES_ENABLED === '1'` AND a MongoDB client is connected.
 * When enabled, serializes directly onto `mongoSaveTail` so:
 *   1. any pending debounced snapshot flushes to MongoDB BEFORE the tx opens,
 *   2. no `simpanIrisan` write runs concurrently with the ACID transaction, and
 *   3. only a freshly committed tx mirrors into in-memory `db` (replays never
 *      overwrite newer balances or duplicate ledger rows).
 * Multi-instance deployments require moving wallet/settings reads to MongoDB
 * before enabling this flag.
 */
export async function settleSubscriptionDurable(
  user: User,
  plan: unknown,
  purchaseId: unknown,
  rate: number,
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (process.env.PNC_MONGO_SALES_ENABLED !== '1' || !mongoClient || !mongoDb) {
    const out = settleSubscription(user, plan, purchaseId, rate)
    return { status: out.status, body: out.body as unknown as Record<string, unknown> }
  }
  const run = async (): Promise<{ status: number; body: Record<string, unknown> }> => {
    flushSimpan()
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    await simpanMongo()
    if (!settlementCollectionsReady) {
      await ensureSettlementCollections(mongoDb)
      settlementCollectionsReady = true
    }
    const res = await settleSubscriptionMongo({
      client: mongoClient,
      db: mongoDb,
      user: { id: user.id, email: user.email },
      plan,
      purchaseId,
      tokenToIdr: rate,
      enabled: true,
    })
    if (res.status === 200 && res.committed) {
      const { balance: nextBal, settingKey, expires, tx, audit } = res.committed
      db.wallets[user.id] = nextBal
      if (!db.settings) db.settings = {}
      db.settings[user.id] = { ...(db.settings[user.id] ?? {}), [settingKey]: expires }
      if (!db.txs.some((t) => t.id === tx.id)) db.txs.unshift(tx)
      if (!Array.isArray((db as any).audit)) (db as any).audit = []
      if (!(db as any).audit.some((a: { id?: string }) => a.id === audit.id)) (db as any).audit.unshift(audit)
    }
    return { status: res.status, body: res.body as unknown as Record<string, unknown> }
  }
  const resultPromise = mongoSaveTail.then(run)
  mongoSaveTail = resultPromise.then(() => undefined, (e: unknown) => {
    catatGagal(e)
    console.error('[store] MongoDB settlement queue failed:', (e as Error).message)
  })
  return resultPromise
}

function withdrawalMongoRequiredButMissing(): boolean {
  return (!mongoClient || !mongoDb) && (Boolean(process.env.MONGODB_URI) || process.env.NODE_ENV === 'production')
}

function persistFileSnapshotOrRollback(previous: DB, pending: boolean): boolean {
  try {
    db.connect = isiConnect()
    const json = JSON.stringify(db, null, 2)
    const k = kunciDiam()
    tulisAtomik(DB_PATH, k ? segelTeks(json, k, 'data') : json, 0o600)
    simpanTertunda = false
    return true
  } catch {
    db = previous
    simpanTertunda = pending
    return false
  }
}

export async function getWalletBalanceDurable(userId: string): Promise<number> {
  if (mongoClient && mongoDb) {
    return readBalanceMongo(mongoDb, userId)
  }
  return balance(userId)
}

export async function reserveWalletWithdrawalDurable(input: ReserveWithdrawalInput): Promise<ReserveWithdrawalResult> {
  if (withdrawalMongoRequiredButMissing()) {
    return { kind: 'error', status: 503, error: 'withdrawal_storage_unavailable' }
  }
  if (!mongoClient || !mongoDb) {
    const now = input.now ?? new Date()
    const at = now.toISOString()
    const fingerprint = withdrawalFingerprint(input)
    const all = db.walletWithdrawals ?? {}
    if (input.idempotencyKey) {
      const existing = Object.values(all).find(
        (w) => w.userId === input.user.id && w.idempotencyKey === input.idempotencyKey,
      )
      if (existing) {
        if (existing.fingerprint !== fingerprint) {
          return { kind: 'error', status: 409, error: 'idempotency_key_conflict', withdrawalId: existing.id, withdrawalStatus: existing.status }
        }
        if (existing.status === 'reserved') {
          return { kind: 'error', status: 409, error: 'withdrawal_in_progress', withdrawalId: existing.id, withdrawalStatus: existing.status }
        }
        return { kind: 'replay', record: { ...existing }, balance: balance(input.user.id) }
      }
    }
    const curBal = balance(input.user.id)
    if (curBal < input.amountPnc) {
      return { kind: 'error', status: 400, error: 'insufficient_funds', balance: curBal }
    }
    const previous = db
    const pending = simpanTertunda
    const withdrawalId = `wd-${uid()}`
    const record: WithdrawalRecord = {
      id: withdrawalId,
      userId: input.user.id,
      userEmail: input.user.email,
      amountPnc: input.amountPnc,
      amountIdr: input.amountIdr,
      bank: input.bank,
      accountNumber: input.accountNumber,
      accountHolder: input.accountHolder,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      fingerprint,
      status: 'reserved',
      createdAt: at,
      updatedAt: at,
    }
    const tx = {
      id: uid(),
      userId: input.user.id,
      type: 'withdraw' as const,
      amountPnc: -input.amountPnc,
      note: `Tarik Rp${input.amountIdr.toLocaleString('id-ID')} ke ${input.bank} ${input.accountNumber} a.n. ${input.accountHolder} (reservasi)`,
      at,
      ref: withdrawalId,
    }
    db = {
      ...previous,
      wallets: { ...previous.wallets, [input.user.id]: curBal - input.amountPnc },
      txs: [tx, ...previous.txs],
      walletWithdrawals: { ...all, [withdrawalId]: record },
    }
    if (!persistFileSnapshotOrRollback(previous, pending)) {
      return { kind: 'error', status: 503, error: 'withdrawal_commit_failed' }
    }
    return { kind: 'reserved', record: { ...record }, balance: balance(input.user.id), tx }
  }

  const run = async (): Promise<ReserveWithdrawalResult> => {
    flushSimpan()
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    await simpanMongo()
    if (!withdrawalCollectionsReady) {
      await ensureWithdrawalCollections(mongoDb)
      withdrawalCollectionsReady = true
    }
    const res = await reserveWithdrawalMongo(mongoClient, mongoDb, input)
    if (res.kind === 'reserved') {
      db.wallets[input.user.id] = res.balance
      if (!db.txs.some((t) => t.id === res.tx.id)) db.txs.unshift(res.tx)
      db.walletWithdrawals = { ...(db.walletWithdrawals ?? {}), [res.record.id]: res.record }
    }
    return res
  }
  const resultPromise = mongoSaveTail.then(run)
  mongoSaveTail = resultPromise.then(() => undefined, (e: unknown) => {
    catatGagal(e)
    console.error('[store] MongoDB withdrawal reserve failed:', (e as Error).message)
  })
  return resultPromise
}

export async function finalizeWalletWithdrawalDurable(input: FinalizeWithdrawalInput): Promise<FinalizeWithdrawalResult> {
  if (withdrawalMongoRequiredButMissing()) {
    return { kind: 'error', status: 503, error: 'withdrawal_storage_unavailable' }
  }
  if (!mongoClient || !mongoDb) {
    const allowedFrom: WithdrawalStatus[] = input.allowedFrom ?? ['reserved']
    const all = db.walletWithdrawals ?? {}
    const existing = Object.prototype.hasOwnProperty.call(all, input.withdrawalId) ? all[input.withdrawalId] : undefined
    if (!existing) return { kind: 'not_found' }
    if (!allowedFrom.includes(existing.status)) {
      return { kind: 'conflict', record: { ...existing }, balance: balance(existing.userId) }
    }
    const now = input.now ?? new Date()
    const at = now.toISOString()
    const previous = db
    const pending = simpanTertunda
    const updated: WithdrawalRecord = {
      ...existing,
      status: input.targetStatus,
      ...(input.referenceNo !== undefined ? { referenceNo: input.referenceNo } : {}),
      ...(input.detail !== undefined ? { detail: input.detail } : {}),
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
      ...(input.reconciledBy !== undefined ? { reconciledBy: input.reconciledBy, reconciledAt: at } : {}),
      updatedAt: at,
    }
    let nextWallets = previous.wallets
    let nextTxs = previous.txs
    let refundTx: { id: string; userId: string; type: 'deposit'; amountPnc: number; note: string; at: string; ref: string } | undefined
    if (input.targetStatus === 'failed_refunded') {
      const refundRef = `${input.withdrawalId}:refund`
      if (previous.txs.some((t) => t.ref === refundRef)) {
        return { kind: 'conflict', record: { ...existing }, balance: balance(existing.userId) }
      }
      refundTx = {
        id: uid(),
        userId: existing.userId,
        type: 'deposit',
        amountPnc: existing.amountPnc,
        note: `Pengembalian reservasi penarikan Rp${existing.amountIdr.toLocaleString('id-ID')} (${input.reason || 'dibatalkan'})`,
        at,
        ref: refundRef,
      }
      nextWallets = { ...previous.wallets, [existing.userId]: (previous.wallets[existing.userId] ?? 0) + existing.amountPnc }
      nextTxs = [refundTx, ...previous.txs]
    }
    db = {
      ...previous,
      wallets: nextWallets,
      txs: nextTxs,
      walletWithdrawals: { ...all, [existing.id]: updated },
    }
    ;(db as any).audit = [...((previous as any).audit ?? [])]
    appendAudit(
      { id: input.actor.id, email: input.actor.email, name: input.actor.email, role: 'pasien', createdAt: at },
      input.auditAction,
      input.auditTarget,
      false,
    )
    if (!persistFileSnapshotOrRollback(previous, pending)) {
      return { kind: 'error', status: 503, error: 'withdrawal_finalize_failed' }
    }
    return { kind: 'ok', record: { ...updated }, balance: balance(existing.userId), refundTx }
  }

  const run = async (): Promise<FinalizeWithdrawalResult> => {
    flushSimpan()
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    await simpanMongo()
    if (!withdrawalCollectionsReady) {
      await ensureWithdrawalCollections(mongoDb)
      withdrawalCollectionsReady = true
    }
    const res = await finalizeWithdrawalMongo(mongoClient, mongoDb, input)
    if (res.kind === 'ok') {
      db.wallets[res.record.userId] = res.balance
      if (res.refundTx && !db.txs.some((t) => t.id === res.refundTx!.id)) db.txs.unshift(res.refundTx)
      if (res.audit) {
        if (!Array.isArray((db as any).audit)) (db as any).audit = []
        if (!(db as any).audit.some((a: { id?: string }) => a.id === res.audit!.id)) (db as any).audit.unshift(res.audit)
      }
      db.walletWithdrawals = { ...(db.walletWithdrawals ?? {}), [res.record.id]: res.record }
    }
    return res
  }
  const resultPromise = mongoSaveTail.then(run)
  mongoSaveTail = resultPromise.then(() => undefined, (e: unknown) => {
    catatGagal(e)
    console.error('[store] MongoDB withdrawal finalize failed:', (e as Error).message)
  })
  return resultPromise
}

export async function listWalletWithdrawalsDurable(statusFilter?: string): Promise<WithdrawalRecord[] | null> {
  if (withdrawalMongoRequiredButMissing()) return null
  if (mongoClient && mongoDb) {
    if (!withdrawalCollectionsReady) {
      await ensureWithdrawalCollections(mongoDb)
      withdrawalCollectionsReady = true
    }
    return listWithdrawalsMongo(mongoDb, statusFilter)
  }
  return Object.values(db.walletWithdrawals ?? {})
    .filter((w) => !statusFilter || w.status === statusFilter)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100)
}

export async function reserveAiConsultDurable(input: ReserveAiConsultInput): Promise<ReserveAiConsultResult> {
  if ((!mongoClient || !mongoDb) && (Boolean(process.env.MONGODB_URI) || process.env.NODE_ENV === 'production')) {
    return { kind: 'error', status: 503, error: 'ai_consult_storage_unavailable' }
  }
  if (!mongoClient || !mongoDb) {
    const now = input.now ?? new Date()
    const at = now.toISOString()
    const all = db.aiConsultHolds ?? {}
    if (input.idempotencyKey) {
      const existing = Object.values(all).find(
        (h) => h.userId === input.userId && h.idempotencyKey === input.idempotencyKey,
      )
      if (existing) {
        if (existing.fingerprint !== input.fingerprint) {
          return { kind: 'error', status: 409, error: 'idempotency_key_conflict', consultId: existing.id }
        }
        if (existing.status === 'reserved') {
          return { kind: 'error', status: 409, error: 'consult_in_progress', consultId: existing.id }
        }
        if (existing.status === 'refunded') {
          return { kind: 'error', status: 409, error: 'consult_already_refunded', consultId: existing.id, balance: balance(input.userId) }
        }
        return { kind: 'replay', record: { ...existing }, balance: balance(input.userId) }
      }
    }
    const curBal = balance(input.userId)
    if (input.pricePnc > 0 && curBal < input.pricePnc) {
      return { kind: 'error', status: 402, error: 'insufficient_balance', balance: curBal }
    }
    const previous = db
    const pending = simpanTertunda
    const consultId = `aic-${uid()}`
    const record: AiConsultHoldRecord = {
      id: consultId,
      userId: input.userId,
      pricePnc: input.pricePnc,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      fingerprint: input.fingerprint,
      status: 'reserved',
      createdAt: at,
      updatedAt: at,
    }
    const tx = input.pricePnc > 0 ? {
      id: uid(),
      userId: input.userId,
      type: 'purchase' as const,
      amountPnc: -input.pricePnc,
      note: 'Konsultasi AI Mendalam (reservasi)',
      at,
      ref: consultId,
    } : undefined
    db = {
      ...previous,
      wallets: tx ? { ...previous.wallets, [input.userId]: curBal - input.pricePnc } : previous.wallets,
      txs: tx ? [tx, ...previous.txs] : previous.txs,
      aiConsultHolds: { ...all, [consultId]: record },
    }
    try {
      db.connect = isiConnect()
      const json = JSON.stringify(db, null, 2)
      const k = kunciDiam()
      tulisAtomik(DB_PATH, k ? segelTeks(json, k, 'data') : json, 0o600)
      simpanTertunda = false
      return { kind: 'reserved', record: { ...record }, balance: balance(input.userId), tx }
    } catch {
      db = previous
      simpanTertunda = pending
      return { kind: 'error', status: 503, error: 'ai_consult_commit_failed' }
    }
  }

  const run = async (): Promise<ReserveAiConsultResult> => {
    flushSimpan()
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    await simpanMongo()
    if (!aiConsultCollectionsReady) {
      await ensureAiConsultCollections(mongoDb)
      aiConsultCollectionsReady = true
    }
    const res = await reserveAiConsultMongo(mongoClient, mongoDb, input)
    if (res.kind === 'reserved') {
      db.wallets[input.userId] = res.balance
      if (res.tx && !db.txs.some((t) => t.id === res.tx!.id)) db.txs.unshift(res.tx)
      db.aiConsultHolds = { ...(db.aiConsultHolds ?? {}), [res.record.id]: res.record }
    }
    return res
  }
  const resultPromise = mongoSaveTail.then(run)
  mongoSaveTail = resultPromise.then(() => undefined, (e: unknown) => {
    catatGagal(e)
    console.error('[store] MongoDB aiConsult reserve failed:', (e as Error).message)
  })
  return resultPromise
}

export async function finalizeAiConsultDurable(input: FinalizeAiConsultInput): Promise<FinalizeAiConsultResult> {
  if ((!mongoClient || !mongoDb) && (Boolean(process.env.MONGODB_URI) || process.env.NODE_ENV === 'production')) {
    return { kind: 'error', status: 503, error: 'ai_consult_storage_unavailable' }
  }
  if (!mongoClient || !mongoDb) {
    const all = db.aiConsultHolds ?? {}
    const existing = Object.prototype.hasOwnProperty.call(all, input.consultId) ? all[input.consultId] : undefined
    if (!existing) return { kind: 'not_found' }
    if (existing.status !== 'reserved') {
      return { kind: 'conflict', record: { ...existing }, balance: balance(existing.userId) }
    }
    const now = input.now ?? new Date()
    const at = now.toISOString()
    const previous = db
    const pending = simpanTertunda
    const updated: AiConsultHoldRecord = {
      ...existing,
      status: input.targetStatus,
      ...(input.targetStatus === 'settled' && typeof input.resultText === 'string'
        ? { resultText: input.resultText.slice(0, 65_536) }
        : {}),
      ...(input.reason ? { reason: input.reason } : {}),
      updatedAt: at,
    }
    let nextWallets = previous.wallets
    let nextTxs = previous.txs
    let refundTx: { id: string; userId: string; type: 'deposit'; amountPnc: number; note: string; at: string; ref: string } | undefined
    if (input.targetStatus === 'refunded' && existing.pricePnc > 0) {
      const refundRef = `${input.consultId}:refund`
      if (previous.txs.some((t) => t.ref === refundRef)) {
        return { kind: 'conflict', record: { ...existing }, balance: balance(existing.userId) }
      }
      refundTx = {
        id: uid(),
        userId: existing.userId,
        type: 'deposit',
        amountPnc: existing.pricePnc,
        note: `Pengembalian reservasi Konsultasi AI (${input.reason || 'gagal'})`,
        at,
        ref: refundRef,
      }
      nextWallets = { ...previous.wallets, [existing.userId]: (previous.wallets[existing.userId] ?? 0) + existing.pricePnc }
      nextTxs = [refundTx, ...previous.txs]
    }
    db = {
      ...previous,
      wallets: nextWallets,
      txs: nextTxs,
      aiConsultHolds: { ...all, [existing.id]: updated },
    }
    try {
      db.connect = isiConnect()
      const json = JSON.stringify(db, null, 2)
      const k = kunciDiam()
      tulisAtomik(DB_PATH, k ? segelTeks(json, k, 'data') : json, 0o600)
      simpanTertunda = false
      return { kind: 'ok', record: { ...updated }, balance: balance(existing.userId), refundTx }
    } catch {
      db = previous
      simpanTertunda = pending
      return { kind: 'error', status: 503, error: 'ai_consult_finalize_failed' }
    }
  }

  const run = async (): Promise<FinalizeAiConsultResult> => {
    flushSimpan()
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    await simpanMongo()
    if (!aiConsultCollectionsReady) {
      await ensureAiConsultCollections(mongoDb)
      aiConsultCollectionsReady = true
    }
    const res = await finalizeAiConsultMongo(mongoClient, mongoDb, input)
    if (res.kind === 'ok') {
      db.wallets[res.record.userId] = res.balance
      if (res.refundTx && !db.txs.some((t) => t.id === res.refundTx!.id)) db.txs.unshift(res.refundTx)
      db.aiConsultHolds = { ...(db.aiConsultHolds ?? {}), [res.record.id]: res.record }
    }
    return res
  }
  const resultPromise = mongoSaveTail.then(run)
  mongoSaveTail = resultPromise.then(() => undefined, (e: unknown) => {
    catatGagal(e)
    console.error('[store] MongoDB aiConsult finalize failed:', (e as Error).message)
  })
  return resultPromise
}

let decisionCollectionsReady = false

function mongoRequiredWithoutConnection(): boolean {
  return (!mongoClient || !mongoDb) && Boolean(process.env.MONGODB_URI || process.env.NODE_ENV === 'production')
}

async function runOnMongoSaveTail<T>(fn: (client: NonNullable<typeof mongoClient>, db: NonNullable<typeof mongoDb>) => Promise<T>): Promise<T> {
  const client = mongoClient!
  const database = mongoDb!
  const run = async (): Promise<T> => {
    flushSimpan()
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    await simpanMongo()
    if (!decisionCollectionsReady) {
      await ensureDecisionCollections(database)
      decisionCollectionsReady = true
    }
    return fn(client, database)
  }
  const resultPromise = mongoSaveTail.then(run)
  mongoSaveTail = resultPromise.then(() => undefined, (e: unknown) => {
    catatGagal(e)
    console.error('[store] MongoDB decision queue failed:', (e as Error).message)
  })
  return resultPromise
}

export async function decideManualTopupDurable(
  actor: Pick<User, 'id' | 'email'>,
  topupId: string,
  approve: boolean,
): Promise<DecideTopupOutcome> {
  if (mongoClient && mongoDb) {
    return runOnMongoSaveTail(async (client, database) => {
      const res = await decideManualTopupMongo({ client, db: database, actor: { id: actor.id, email: actor.email }, topupId, approve })
      if (res.kind === 'ok') {
        const req = res.request as unknown as ManualTopup
        const idx = (db.manualTopups ?? []).findIndex((x) => x.id === req.id)
        if (idx >= 0) db.manualTopups![idx] = req
        db.wallets[req.userId] = res.balance
        if (res.tx && !db.txs.some((t) => t.id === res.tx!.id)) db.txs.unshift(res.tx)
        if (!Array.isArray((db as any).audit)) (db as any).audit = []
        if (!(db as any).audit.some((a: { id?: string }) => a.id === res.audit.id)) (db as any).audit.unshift(res.audit)
      }
      return res
    })
  }
  if (mongoRequiredWithoutConnection()) return { kind: 'storage_unavailable' }
  const t = setManualTopupStatus(topupId, approve ? 'approved' : 'rejected')
  if (!t) return { kind: 'not_found_or_decided' }
  if (approve) {
    credit(t.userId, t.amountPnc, 'deposit', `Top-up manual disetujui (Rp${t.amountIdr.toLocaleString('id-ID')})`, `topup:${t.id}`)
  }
  const audit = {
    id: uid(),
    userId: actor.id,
    userEmail: actor.email,
    action: approve ? 'wallet.topup_approve' : 'wallet.topup_reject',
    target: `${t.amountPnc} PNC · ${t.email} · ${t.id}`,
    at: new Date().toISOString(),
  }
  addAudit(actor as User, audit.action, audit.target)
  return { kind: 'ok', request: t as unknown as Record<string, unknown>, balance: balance(t.userId), audit }
}

export async function unlockClinicalCalcDurable(
  user: Pick<User, 'id' | 'email'>,
  pricePnc: number,
): Promise<UnlockCalcOutcome> {
  if (mongoClient && mongoDb) {
    return runOnMongoSaveTail(async (client, database) => {
      const res = await unlockClinicalCalcMongo({ client, db: database, user: { id: user.id, email: user.email }, pricePnc })
      if (res.kind === 'ok') {
        db.wallets[user.id] = res.balance
        if (!db.settings) db.settings = {}
        db.settings[user.id] = { ...(db.settings[user.id] ?? {}), clinicalCalcUnlocked: true }
        if (res.tx && !db.txs.some((t) => t.id === res.tx!.id)) db.txs.unshift(res.tx)
        if (res.audit) {
          if (!Array.isArray((db as any).audit)) (db as any).audit = []
          if (!(db as any).audit.some((a: { id?: string }) => a.id === res.audit!.id)) (db as any).audit.unshift(res.audit)
        }
      }
      return res
    })
  }
  if (mongoRequiredWithoutConnection()) return { kind: 'storage_unavailable' }
  if (getSettings(user.id).clinicalCalcUnlocked) {
    return { kind: 'ok', unlocked: true, balance: balance(user.id), replayed: true }
  }
  if (balance(user.id) < pricePnc) {
    return { kind: 'insufficient_balance', price: pricePnc, balance: balance(user.id) }
  }
  credit(user.id, -pricePnc, 'purchase', `Buka akses Kalkulator Klinis (${pricePnc} PNC)`, `calc-unlock:${user.id}`)
  saveSettings(user.id, { clinicalCalcUnlocked: true })
  addAudit(user as User, 'clinical_calc.unlock_pnc', `${pricePnc} PNC`)
  return { kind: 'ok', unlocked: true, balance: balance(user.id), replayed: false }
}

export async function subscribeCreatorDurable(
  subscriber: Pick<User, 'id' | 'email'>,
  authorEmail: string,
  authorUser: User | undefined,
  ownerUser: User | undefined,
  pricePnc: number,
  adminCutPnc: number,
): Promise<SubscribeCreatorOutcome> {
  const cleanAuthor = authorEmail.toLowerCase()
  if (mongoClient && mongoDb) {
    return runOnMongoSaveTail(async (client, database) => {
      const res = await subscribeCreatorMongo({
        client,
        db: database,
        subscriber: { id: subscriber.id, email: subscriber.email },
        authorEmail: cleanAuthor,
        authorUserId: authorUser?.id ?? null,
        ownerUserId: ownerUser?.id ?? null,
        pricePnc,
        adminCutPnc,
      })
      if (res.kind === 'ok') {
        db.wallets[subscriber.id] = res.balance
        if (authorUser && res.authorBalance !== undefined) db.wallets[authorUser.id] = res.authorBalance
        if (ownerUser && res.ownerBalance !== undefined) db.wallets[ownerUser.id] = res.ownerBalance
        for (const tx of res.txs) {
          if (!db.txs.some((t) => t.id === tx.id)) db.txs.unshift(tx)
        }
        if (!db.creatorSubs) db.creatorSubs = []
        db.creatorSubs = db.creatorSubs.filter((s) => !(s.subscriberId === subscriber.id && s.authorEmail === cleanAuthor))
        db.creatorSubs.push({ subscriberId: subscriber.id, authorEmail: cleanAuthor, at: res.audit.at, expires: res.expires })
        if (!Array.isArray((db as any).audit)) (db as any).audit = []
        if (!(db as any).audit.some((a: { id?: string }) => a.id === res.audit.id)) (db as any).audit.unshift(res.audit)
      }
      return res
    })
  }
  if (mongoRequiredWithoutConnection()) return { kind: 'storage_unavailable' }
  const adminCut = Math.max(0, Math.min(adminCutPnc, pricePnc))
  const authorCut = pricePnc - adminCut
  if (!authorUser) return { kind: 'author_not_found' }
  const active = (db.creatorSubs ?? []).find((s) => s.subscriberId === subscriber.id && s.authorEmail === cleanAuthor)
  if (active && Date.parse(active.expires) > Date.now()) return { kind: 'already_subscribed', expires: active.expires }
  if (balance(subscriber.id) < pricePnc) {
    return { kind: 'insufficient_balance', price: pricePnc, balance: balance(subscriber.id) }
  }
  credit(subscriber.id, -pricePnc, 'purchase', `Langganan kreator @${cleanAuthor}`)
  if (authorCut > 0) credit(authorUser.id, authorCut, 'payout', `Royalti langganan dari ${subscriber.email}`)
  if (ownerUser && adminCut > 0) credit(ownerUser.id, adminCut, 'deposit', `Komisi platform langganan @${cleanAuthor}`)
  const expires = addCreatorSub(subscriber.id, cleanAuthor)
  const audit = {
    id: uid(),
    userId: subscriber.id,
    userEmail: subscriber.email,
    action: 'creator.subscribe',
    target: `${cleanAuthor} · ${pricePnc} PNC`,
    at: new Date().toISOString(),
  }
  addAudit(subscriber as User, audit.action, audit.target)
  return { kind: 'ok', balance: balance(subscriber.id), expires, authorCut, adminCut, txs: [], audit }
}

export async function decideApplicationDurable(
  actor: Pick<User, 'id' | 'email'>,
  applicationId: string,
  grant: boolean,
): Promise<DecideApplicationOutcome> {
  if (mongoClient && mongoDb) {
    return runOnMongoSaveTail(async (client, database) => {
      const res = await decideApplicationMongo({ client, db: database, actor: { id: actor.id, email: actor.email }, applicationId, grant })
      if (res.kind === 'ok') {
        const app = res.application as unknown as Application
        const idx = (db.applications ?? []).findIndex((x) => x.id === app.id)
        if (idx >= 0) db.applications![idx] = app
        if (res.strVerifiedUserId) {
          if (!db.settings) db.settings = {}
          db.settings[res.strVerifiedUserId] = { ...(db.settings[res.strVerifiedUserId] ?? {}), strStatus: 'verified' }
        }
        if (!Array.isArray((db as any).audit)) (db as any).audit = []
        if (!(db as any).audit.some((a: { id?: string }) => a.id === res.audit.id)) (db as any).audit.unshift(res.audit)
      }
      return res
    })
  }
  if (mongoRequiredWithoutConnection()) return { kind: 'storage_unavailable' }
  const existing = getApplication(applicationId)
  if (!existing) return { kind: 'not_found' }
  if (existing.status !== 'pending') return { kind: 'already_decided' }
  const a = setApplicationStatus(existing.id, grant ? 'granted' : 'rejected')
  if (!a) return { kind: 'already_decided' }
  const audit = {
    id: uid(),
    userId: actor.id,
    userEmail: actor.email,
    action: grant ? 'application.grant' : 'application.reject',
    target: `${a.role} · ${a.email} · ${a.id}`,
    at: new Date().toISOString(),
  }
  addAudit(actor as User, audit.action, audit.target)
  return { kind: 'ok', application: a as unknown as Record<string, unknown>, strVerifiedUserId: grant ? a.userId : undefined, audit }
}

export function credit(userId: string, amountPnc: number, type: TxType, note: string, ref?: string) {
  db.wallets[userId] = (db.wallets[userId] ?? 0) + amountPnc
  db.txs.unshift({ id: uid(), userId, type, amountPnc, note, at: new Date().toISOString(), ref })
  save()
}

// Newest first, optionally narrowed to one diagnosis. Capped at 50 — this is
// a comparison aid, not an archive.
export function listFacilityPrices(facilityId: string, diagnosisCode?: string): FacilityPriceSubmission[] {
  const all = db.facilityPrices ?? []
  return all
    .filter((p) => p.facilityId === facilityId && (!diagnosisCode || p.diagnosisCode === diagnosisCode))
    .slice(0, 50)
}
export function addFacilityPrice(p: FacilityPriceSubmission) {
  if (!db.facilityPrices) db.facilityPrices = []
  db.facilityPrices.unshift(p)
  save()
}

export function listFacilityLayouts() {
  return Object.values(db.facilityLayouts ?? {})
}
export function getFacilityLayout(facilityId: string) {
  const map = db.facilityLayouts
  if (!map || !Object.prototype.hasOwnProperty.call(map, facilityId)) return undefined
  return map[facilityId]
}
export function saveFacilityLayout(record: import('./domains/facility-architect/facilityStore.js').ServerFacilityLayoutRecord) {
  if (!db.facilityLayouts) db.facilityLayouts = {}
  db.facilityLayouts[record.facilityId] = record
  save()
  return record
}

export function listPosts(): Post[] {
  if (!db.posts) db.posts = []
  return db.posts.slice(0, 100)
}
export function addPost(p: Post) {
  if (!db.posts) db.posts = []
  db.posts.unshift(p)
  save()
}
export function likePost(id: string): Post | undefined {
  const p = db.posts?.find((x) => x.id === id)
  if (p) {
    p.likes += 1
    save()
  }
  return p
}
// Remove a post (owner-only — caller enforces ownership). Returns true if removed.
export function deletePost(id: string, email: string): boolean {
  const p = db.posts?.find((x) => x.id === id)
  if (!p || p.authorEmail !== email) return false
  db.posts = (db.posts ?? []).filter((x) => x.id !== id)
  save()
  return true
}
// Patch owner-editable fields on a post (caption, activity, flags). Owner-only.
export function updatePost(id: string, email: string, patch: Partial<Post>): Post | undefined {
  const p = db.posts?.find((x) => x.id === id)
  if (!p || p.authorEmail !== email) return undefined
  if (typeof patch.caption === 'string') p.caption = patch.caption.slice(0, MAKS_CAPTION_POS)
  if (typeof patch.activity === 'string') p.activity = patch.activity.slice(0, MAKS_AKTIVITAS_POS)
  const flags = patch as Record<string, unknown>
  const target = p as unknown as Record<string, unknown>
  for (const k of ['exclusive', 'locked', 'archived', 'pinned', 'hideLikes', 'commentsOff', 'reuseOff']) {
    if (typeof flags[k] === 'boolean') target[k] = flags[k]
  }
  save()
  return p
}
// --- Club Hub meets (real, user-created; join counts are actual RSVPs) ---
export function listMeets(): Meet[] {
  if (!db.meets) db.meets = []
  // Drop meets more than a day in the past so the list doesn't grow forever.
  db.meets = db.meets.filter((m) => m.day >= -1)
  return db.meets
}
export function addMeet(m: Meet) {
  if (!db.meets) db.meets = []
  db.meets.unshift(m)
  save()
}
export function rsvpMeet(id: string, email: string, status: 'joined' | 'maybe' | 'none'): { meet?: Meet; full?: boolean } {
  const m = db.meets?.find((x) => x.id === id)
  if (!m) return {}
  const wasJoined = m.participants.includes(email)
  if (status === 'joined' && !wasJoined && m.participants.length >= m.cap) return { meet: m, full: true }
  m.participants = m.participants.filter((e) => e !== email)
  m.maybes = m.maybes.filter((e) => e !== email)
  if (status === 'joined') m.participants.push(email)
  else if (status === 'maybe') m.maybes.push(email)
  save()
  return { meet: m }
}
// Remove a meet (host-only). Returns true if removed.
export function deleteMeet(id: string, email: string): boolean {
  const m = db.meets?.find((x) => x.id === id)
  if (!m || m.hostEmail !== email) return false
  db.meets = (db.meets ?? []).filter((x) => x.id !== id)
  save()
  return true
}

// --- Club Hub clubs (real, user-created; member counts are actual joins) ---
export function listClubs(): Club[] {
  if (!db.clubs) db.clubs = []
  return db.clubs
}
export function addClub(c: Club) {
  if (!db.clubs) db.clubs = []
  db.clubs.unshift(c)
  save()
}
export function toggleClubMember(id: string, email: string): Club | undefined {
  const c = db.clubs?.find((x) => x.id === id)
  if (!c) return undefined
  c.members = c.members.includes(email) ? c.members.filter((e) => e !== email) : [...c.members, email]
  save()
  return c
}
// Remove a club (host-only). Returns true if removed.
export function deleteClub(id: string, email: string): boolean {
  const c = db.clubs?.find((x) => x.id === id)
  if (!c || c.hostEmail !== email) return false
  db.clubs = (db.clubs ?? []).filter((x) => x.id !== id)
  save()
  return true
}

// --- Second opinions (AI drafts, a real doctor reviews & finalizes) ---
export function addSecondOpinion(s: SecondOpinion) {
  if (!db.secondOpinions) db.secondOpinions = []
  db.secondOpinions.unshift(s)
  save()
}
// A patient sees only their own requests.
export function listSecondOpinionsForPatient(email: string): SecondOpinion[] {
  return (db.secondOpinions ?? []).filter((s) => s.patientEmail === email)
}
// A doctor sees the pending queue (never another doctor's already-completed
// notes are hidden from other doctors' queues, but a doctor CAN see the case
// details of anything still pending so any available doctor can pick it up).
export function listPendingSecondOpinions(): SecondOpinion[] {
  return (db.secondOpinions ?? []).filter((s) => s.status === 'pending_doctor')
}
export function completeSecondOpinion(id: string, doctor: { email: string; name: string }, finalOpinion: string): SecondOpinion | undefined {
  const s = db.secondOpinions?.find((x) => x.id === id)
  if (!s || s.status !== 'pending_doctor') return undefined
  s.status = 'completed'
  s.doctorEmail = doctor.email
  s.doctorName = doctor.name
  s.finalOpinion = finalOpinion
  s.completedAt = new Date().toISOString()
  save()
  return s
}

// Toggle a viewer's reaction emoji on a post (cross-user, visible to everyone).
export function reactPost(id: string, emoji: string, email: string): Post | undefined {
  const p = db.posts?.find((x) => x.id === id)
  if (!p) return undefined
  if (!p.reactions) p.reactions = {}
  const list = p.reactions[emoji] ?? []
  p.reactions[emoji] = list.includes(email) ? list.filter((e) => e !== email) : [...list, email]
  if (p.reactions[emoji].length === 0) delete p.reactions[emoji]
  save()
  return p
}

function ensureClinical() {
  if (!db.clinical) db.clinical = { patients: seedPatients(), vitals: {}, supportive: {}, records: {}, education: {} }
  return db.clinical
}
export function getClinical(): Clinical {
  return ensureClinical()
}
export function getRecord(patientId: string, recordId?: string) {
  return ambilEncounter(ensureClinical(), patientId, recordId)
}
export function getRecords(patientId: string): any[] {
  return daftarEncounter(ensureClinical(), patientId)
}
export function saveRecord(patientId: string, record: any, arsip?: any) {
  const c = ensureClinical()
  simpanEncounter(c, patientId, record, arsip)
  save()
}
// Kunjungan tertutup: append-only, tidak dipangkas, tidak dapat diubah via API.
export function closeEncounter(patientId: string, kunjungan: any, rekamBaru: any) {
  const c = ensureClinical() as any
  c.encounters ??= {}
  const daftar = (c.encounters[patientId] ??= [])
  if (!daftar.some((k: any) => k.encounterId === kunjungan.encounterId)) daftar.push(kunjungan)
  c.records[patientId] = rekamBaru
  save()
}
export function simpanKodeTaut(k: import('./domains/clinical-records/aksesKlinis.js').KodeTaut) {
  const c = ensureClinical(); (c.kodeTaut ??= []).push(k); save()
}
export function getKodeTaut() { return ensureClinical().kodeTaut ?? [] }
export function getTautan() { return ensureClinical().tautan ?? {} }
export function simpanTautan(t: import('./domains/clinical-records/aksesKlinis.js').TautanPasien, kodeHash: string) {
  const c = ensureClinical()
  ;(c.tautan ??= {})[t.patientId] = t
  const k = (c.kodeTaut ?? []).find((x) => x.hash === kodeHash); if (k) { k.dipakaiPada = t.ditautkanPada; k.dipakaiOleh = t.userId }
  save()
}
export function hapusTautan(patientId: string) { const c = ensureClinical(); if (c.tautan) delete c.tautan[patientId]; save() }

// --- Staf perawat/lab (F1): peran hanya diberikan pemilik; akses data hanya lewat penugasan eksplisit per pasien ---
export const STAFF_ROLES: readonly Role[] = ['perawat', 'lab']
export function pasienDitugaskan(userId: string): string[] {
  const p = ensureClinical().penugasanStaf ?? {}
  return Object.keys(p).filter((pid) => dalamTimPerawatan(pid, userId)).sort()
}
export function daftarStaf(): User[] { return db.users.filter((x) => STAFF_ROLES.includes(x.role)) }
export function daftarDokter(): User[] { return db.users.filter((x) => x.role === 'dokter') }
/** Peran yang boleh masuk tim perawatan pasien lewat penugasan pemilik: klinisi (dokter) dan staf perawat/lab. */
export const CARE_TEAM_ROLES: readonly Role[] = ['dokter', ...STAFF_ROLES]
export function riwayatAksesDarurat() { return ensureClinical().aksesDarurat ?? [] }
export function simpanAksesDarurat(a: import('./domains/clinical-records/aksesKlinis.js').AksesDarurat) { (ensureClinical().aksesDarurat ??= []).push(a); save() }
export function dalamTimPerawatan(patientId: string, userId: string): boolean {
  const p = ensureClinical().penugasanStaf ?? {}
  return Object.prototype.hasOwnProperty.call(p, patientId) && Boolean(p[patientId]?.includes(userId))
    && rumahSakitPasien(patientId) === rumahSakitStaf(userId)
}

// --- Batas antar rumah sakit (SEC-AC-05): label melekat pada akun dan pasien di server, tidak pernah dari permintaan ---
export const rumahSakitStaf = (userId: string): string | undefined => db.users.find((x) => x.id === userId)?.rumahSakit
export function rumahSakitPasien(patientId: string): string | undefined {
  const p = ensureClinical().rumahSakitPasien ?? {}
  return Object.prototype.hasOwnProperty.call(p, patientId) ? p[patientId] : undefined
}
/** Pasien milik rumah sakit lain: penugasan dan akses darurat sama-sama ditolak. */
export function pasienRumahSakitLain(patientId: string, userId: string): boolean {
  const rs = rumahSakitPasien(patientId)
  return rs !== undefined && rs !== rumahSakitStaf(userId)
}
export const rumahSakitTerdaftar = (rs: string): boolean =>
  db.users.some((x) => x.rumahSakit === rs) || Object.values(ensureClinical().rumahSakitPasien ?? {}).includes(rs)
/** Nama rumah sakit menjadi satu bentuk kunci, agar "RS Sehat" dan "rs sehat" tidak menjadi dua rumah sakit. */
export const kunciRumahSakit = (nama: string): string => nama.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const timMentah = (patientId: string): string[] => ensureClinical().penugasanStaf?.[patientId] ?? []
/** Beri label pasien tanpa rumah sakit bila seluruh timnya bekerja di rumah sakit yang sama. */
function labeliPasien(patientId: string) {
  if (rumahSakitPasien(patientId) !== undefined) return
  const rs = new Set(timMentah(patientId).map(rumahSakitStaf)); const satu = rs.size === 1 ? [...rs][0] : undefined
  if (satu) (ensureClinical().rumahSakitPasien ??= {})[patientId] = satu
}
/** Pindah rumah sakit memutus akses ke pasien rumah sakit lama; label pasien lama tidak ikut pindah. */
export function setRumahSakitStaf(userId: string, rs: string | null): boolean {
  const u = db.users.find((x) => x.id === userId); if (!u || !CARE_TEAM_ROLES.includes(u.role)) return false
  if (rs) u.rumahSakit = rs; else delete u.rumahSakit
  for (const pid of Object.keys(ensureClinical().penugasanStaf ?? {})) if (timMentah(pid).includes(userId)) labeliPasien(pid)
  save(); return true
}
/**
 * Sekali saja: klinisi yang terbukti merawat pasien lama dimasukkan ke tim perawatannya
 * (lihat timDariJejakKlinis). Penanda disimpan agar pencabutan oleh pemilik tidak dikembalikan saat restart.
 */
export function isiAwalTimPerawatan(kini: Date, timDariJejak: (c: Clinical, adalahKlinisi: (id: string) => boolean) => Record<string, string[]>): number {
  const c = ensureClinical()
  if (c.timPerawatanDiisiPada) return 0
  const adalahKlinisi = (id: string) => db.users.some((x) => x.id === id && x.role === 'dokter')
  let ditambah = 0
  for (const [pid, ids] of Object.entries(timDariJejak(c, adalahKlinisi))) for (const id of ids) if (tugaskanStaf(pid, id)) ditambah++
  c.timPerawatanDiisiPada = kini.toISOString()
  save()
  return ditambah
}
export function tugaskanStaf(patientId: string, userId: string): boolean {
  if (patientId in Object.prototype) return false // id warisan objek (__proto__, constructor, ...) bukan id pasien
  // Rumah sakit lain, atau rekan satu tim dari rumah sakit berbeda: ditolak, bukan dicampur.
  if (pasienRumahSakitLain(patientId, userId) || timMentah(patientId).some((x) => rumahSakitStaf(x) !== rumahSakitStaf(userId))) return false
  const c = ensureClinical(); const list = ((c.penugasanStaf ??= {})[patientId] ??= [])
  if (list.includes(userId)) return false
  list.push(userId); labeliPasien(patientId); save(); return true
}
export function cabutStaf(patientId: string, userId: string): boolean {
  const c = ensureClinical(); const list = c.penugasanStaf?.[patientId]; if (!list || !list.includes(userId)) return false
  const sisa = list.filter((x) => x !== userId); if (sisa.length) c.penugasanStaf![patientId] = sisa; else delete c.penugasanStaf![patientId]
  save(); return true
}
/** Ubah peran staf. Hanya pasien <-> perawat/lab; peran profesional, admin dan owner tidak disentuh. Mencabut peran juga mencabut semua penugasan. */
export function setStaffRole(userId: string, role: 'perawat' | 'lab' | 'pasien'): { ok: true; user: User } | { ok: false; reason: 'not-found' | 'not-eligible' } {
  const u = db.users.find((x) => x.id === userId); if (!u) return { ok: false, reason: 'not-found' }
  if (u.role !== 'pasien' && !STAFF_ROLES.includes(u.role)) return { ok: false, reason: 'not-eligible' }
  u.role = role
  if (role === 'pasien') { delete u.rumahSakit; const c = ensureClinical(); for (const pid of Object.keys(c.penugasanStaf ?? {})) cabutStaf(pid, userId) }
  save(); return { ok: true, user: u }
}
/** Port penyimpanan modul labResults: tulis lewat save() sehingga ikut berkas/Mongo yang sama. */
export function repoHasilLab() {
  return {
    get: (id: string) => ensureClinical().hasilLab?.[id],
    put: (rec: import('./modules/labResults/service/labResultsService.js').HasilLabRekam) => { (ensureClinical().hasilLab ??= {})[rec.id] = rec; save() },
    all: () => Object.values(ensureClinical().hasilLab ?? {}),
  }
}
export function repoRujukan() {
  return {
    get: (id: string) => ensureClinical().rujukanKlinis?.[id],
    put: (rec: import('./modules/labResults/service/labResultsService.js').RujukanRekam) => { (ensureClinical().rujukanKlinis ??= {})[rec.id] = rec; save() },
    all: () => Object.values(ensureClinical().rujukanKlinis ?? {}),
  }
}
export function getEncounters(patientId: string): any[] { return ((ensureClinical() as any).encounters ?? {})[patientId] ?? [] }
export function getRecordHistory(patientId: string, recordId?: string): any[] {
  return daftarRiwayatEncounter(ensureClinical(), patientId, recordId)
}
export function saveEducation(patientId: string, sheet: any) {
  ensureClinical().education[patientId] = sheet
  save()
}
// Tambah idempoten berdasarkan id butir: kiriman ulang dari antrean sinkron klien
// (respons pertama hilang di jalan) tidak menggandakan data klinis.
export function addVital(patientId: string, vital: any) {
  const c = ensureClinical()
  const ada = c.vitals[patientId] ?? []
  if (vital?.id && ada.some((v) => v?.id === vital.id)) return
  c.vitals[patientId] = [...ada, vital]
  save()
}
export function addSupportive(patientId: string, r: any) {
  const c = ensureClinical()
  const ada = c.supportive[patientId] ?? []
  if (r?.id && ada.some((v) => v?.id === r.id)) return
  c.supportive[patientId] = [...ada, r]
  save()
}
export function addPatient(p: any) {
  const c = ensureClinical()
  if (p?.id && c.patients.some((x) => x?.id === p.id)) return
  c.patients.push(p)
  save()
}

// ── Audit log (Permenkes 24/2022) — record every access/change to clinical
// data: who, what action, which patient, and when. Append-only, capped.
export interface AuditEntry {
  id: string
  at: string
  userId: string
  userEmail: string
  action: string
  target?: string
  /** Rantai segel (rantaiAudit.ts): segel butir sebelumnya, segel butir ini, id kunci. */
  prev?: string
  h?: string
  k?: string
}
// Dihitung saat pertama dipakai (setelah .env dimuat), bukan saat modul diimpor.
let kunciRantaiCache: ReturnType<typeof kunciRantaiAudit> | undefined
const kunciRantai = () => (kunciRantaiCache === undefined ? (kunciRantaiCache = kunciRantaiAudit(process.env)) : kunciRantaiCache)
export function addAudit(user: User, action: string, target?: string) {
  appendAudit(user, action, target, true)
}
function appendAudit(user: User, action: string, target: string | undefined, rotate: boolean) {
  if (!(db as any).audit) (db as any).audit = []
  const audit: AuditEntry[] = (db as any).audit
  const butir: AuditEntry = { id: uid(), at: new Date().toISOString(), userId: user.id, userEmail: user.email, action, target }
  const k = kunciRantai()
  audit.unshift(k ? { ...butir, ...segelAudit(butir, audit[0]?.h, k) } : butir)
  // Retain the bounded hot set; archive overflow with the existing clinical-audit sink.
  // Retention/deletion periods remain a separate owner-governed policy decision.
  // Entries leave the hot set only once the archive write is acknowledged (pindahArsip.ts).
  if (rotate && audit.length > 5000) pemindahArsip.pindahkan('audit', audit.slice(5000))
  save()
}
/** Verifikasi rantai seluruh jejak audit yang masih di set panas; hanya hitungan dan indeks, tanpa isi. */
export function verifikasiJejakAudit() { return verifikasiRantaiAudit((db as any).audit ?? [], kunciRantai()) }
export function getAudit(limit = 200): AuditEntry[] {
  return ((db as any).audit ?? []).slice(0, limit)
}

// Per-user preference sync (notifications, security toggles, model, doctor
// name). Never holds secrets — the Anthropic API key stays in the browser.
export function getSettings(userId: string): Record<string, any> {
  if (!db.settings) db.settings = {}
  return db.settings[userId] ?? {}
}
/**
 * Settings keys the SERVER owns. A client must never be able to write these.
 *
 * The settings blob does double duty: it holds ordinary user preferences AND
 * entitlements granted by payment or by an admin. Because `PUT /api/settings`
 * accepted whatever it was given, any logged-in user could grant themselves
 * paid features and verified-professional status with a single request —
 * confirmed by reproducing it against a running server before this fix.
 *
 * A denylist rather than an allowlist because the preference surface is large
 * and still growing, so an allowlist would silently drop legitimate settings.
 * ANY new entitlement or server-controlled flag must be registered here.
 */
export const SERVER_OWNED_SETTING_KEYS: readonly string[] = [
  'clinicalCalcUnlocked',   // paid one-time unlock
  'chronicLifetime',        // paid lifetime subscription
  'chronicSubExpires',      // paid subscription expiry
  'longevitySubExpires',    // paid subscription expiry
  'strStatus',              // professional verification — gates AI-EMR
  'hrZoneLastAlertAt',      // alert cooldown; client-writable = spam bypass
  'sleepLastFiredOn',       // once-a-day guard; client-writable = repeat sends
  'latihanLastFiredOn',     // penjaga sekali sehari untuk pengingat latihan
  'cekHarianLastFiredOn',   // penjaga sekali sehari untuk pengingat cek harian
  'salatLastFired',         // penjaga per salat per hari; client-writable = kirim ulang
  'notifTerakhir',          // penjaga jeda antar-aturan; client-writable = banjir
  'notifHitung',            // pemakaian kuota harian; client-writable = lewat kuota
]

/** Strips server-owned keys from a client-supplied settings patch. */
export function stripServerOwnedSettings(prefs: Record<string, any>): {
  safe: Record<string, any>
  rejected: string[]
} {
  const safe: Record<string, any> = {}
  const rejected: string[] = []
  for (const [k, v] of Object.entries(prefs ?? {})) {
    if (SERVER_OWNED_SETTING_KEYS.includes(k)) rejected.push(k)
    else safe[k] = v
  }
  return { safe, rejected }
}

export function saveSettings(userId: string, prefs: Record<string, any>) {
  if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) throw new Error('invalid settings payload')
  if (!db.settings) db.settings = {}
  const merged = { ...db.settings[userId], ...prefs }
  // Settings ride the same JSON file as everything else; without a cap one
  // account can bloat the whole store.
  if (JSON.stringify(merged).length > 256 * 1024) throw new Error('settings too large')
  db.settings[userId] = merged
  save()
}

// Per-user health profile — an opaque JSON blob owned by the frontend
// (demographics + wearable snapshot from manual/WHOOP/Apple Watch/etc.).
// Keyed by user email so it follows the account across devices.
export function getLabLog(email: string) {
  return db.labLogs?.[email]
}
export function putLabLog(email: string, isi: { log: Record<string, { id: string; tanggal: string; nilai: number }[]>; diperbaruiPada: string }) {
  if (!db.labLogs) db.labLogs = {}
  db.labLogs[email] = isi
  save()
}

// ── Hak pemilik atas datanya: salinan, penarikan persetujuan, penghapusan (E4) ──
export const permintaanData = (userId: string) => structuredClone(db.penghapusanAkun?.[userId] ?? {})
export const izinKesehatanDitarik = (userId: string) => !!db.penghapusanAkun?.[userId]?.kesehatan
/** Permintaan yang sudah ada tidak digeser: meminta ulang tidak memperpanjang masa tunggu. */
export function catatPermintaanData(u: User, jenis: JenisPermintaan, now: Date) {
  const p = ((db.penghapusanAkun ??= {})[u.id] ??= {})
  if (!p[jenis]) {
    p[jenis] = { dimintaPada: now.toISOString(), email: u.email }
    if (jenis === 'kesehatan') {
      // Pemrosesan berhenti saat itu juga: kiriman perangkat dan akses dokter ke riwayat lab pribadi dicabut.
      revokeHealthWebhookToken(u.email)
      for (const i of listLabShares().filter((x) => x.pasienEmail === u.email && !x.dicabut)) {
        revokeLabShare(i.id, u.email, now.toISOString())
        addLabAudit({ waktu: now.toISOString(), pasienEmail: u.email, aktor: u.email, aksi: 'izin-dicabut', izinId: i.id })
      }
    }
    addAudit(u, jenis === 'akun' ? 'account.deletion_requested' : 'consent.health_withdrawn')
  }
  return permintaanData(u.id)
}
export function batalkanPermintaanData(u: User, jenis: JenisPermintaan): boolean {
  const p = db.penghapusanAkun?.[u.id]
  if (!p?.[jenis]) return false
  delete p[jenis]
  if (!Object.keys(p).length) delete db.penghapusanAkun![u.id]
  addAudit(u, jenis === 'akun' ? 'account.deletion_cancelled' : 'consent.health_restored')
  return true
}
export const dataDitahan = (u: User) => hitungDitahan(db, u)
export const eksporDataAkun = (u: User) => kumpulkanEkspor(db, u)
/** Jalankan yang masa tunggunya lewat. Jejak ditulis sebelum data dihapus; aman diulang bila proses mati di tengah jalan. */
export function jalankanPenghapusanData(now: Date, aktif = MASA_TUNGGU.active): { userId: string; email: string; jenis: JenisPermintaan; dihapus: Record<string, number> }[] {
  const hasil: ReturnType<typeof jalankanPenghapusanData> = []
  if (!aktif) return hasil
  for (const { userId, jenis } of yangJatuhTempo(db.penghapusanAkun ?? {}, now)) {
    const minta = db.penghapusanAkun![userId][jenis]!
    const akun = getUser(userId)
    const milik = { id: userId, email: akun?.email ?? minta.email }
    const lain = getUserByEmail(milik.email)
    const milikSurel = !lain || lain.id === userId
    if (jenis === 'kesehatan') {
      if (akun) addAudit(akun, 'consent.health_data_deleted')
      const dihapus = milikSurel ? hapusDataKesehatan(db, milik) : {}
      minta.dijalankanPada = now.toISOString()
      hasil.push({ userId, email: milik.email, jenis, dihapus })
    } else {
      if (akun) addAudit(akun, 'account.deleted')
      const ditahan = hitungDitahan(db, milik)
      // Klinisi yang menandatangani rekam tetap harus dapat dikenali selama rekam itu ditahan.
      const simpanIdentitas = perluIdentitas(ditahan) || (!!akun && akun.role !== 'pasien')
      const dihapus = hapusDataAkun(db, milik, milikSurel)
      if (milikSurel && hapusProfilConnect(milik.email)) dihapus.connect = 1
      ;(db.akunDihapus ??= []).push({ userId, dimintaPada: minta.dimintaPada, dihapusPada: now.toISOString(), dihapus, ditahan,
        ...(simpanIdentitas ? { identitas: { email: milik.email, nama: akun?.name ?? '' } } : {}) })
      delete db.penghapusanAkun![userId]
      hasil.push({ userId, email: milik.email, jenis, dihapus })
    }
  }
  if (hasil.length) save()
  return hasil
}

type IzinLabDb = NonNullable<typeof db.labShares>[number]
type AuditLabDb = NonNullable<typeof db.labAudit>[number]
export function listLabShares(): IzinLabDb[] { return db.labShares ?? [] }
export function addLabShare(i: IzinLabDb) { (db.labShares ??= []).push(i); save() }
export function revokeLabShare(id: string, pasienEmail: string, waktu: string): IzinLabDb | undefined {
  const i = db.labShares?.find((x) => x.id === id && x.pasienEmail === pasienEmail && !x.dicabut)
  if (i) { i.dicabut = waktu; save() }
  return i
}
// Jejak audit hanya bertambah; dibatasi 5.000 butir terbaru agar tidak tumbuh tanpa batas.
export function addLabAudit(a: AuditLabDb) { const l = (db.labAudit ??= []); l.push(a); if (l.length > 5000) pemindahArsip.pindahkan('labAudit', l.slice(0, l.length - 5000)); save() }
type TinjauanLabDb = NonNullable<typeof db.labReviews>[number]
export function addLabReview(t: TinjauanLabDb) { const l = (db.labReviews ??= []); l.push(t); if (l.length > 20000) pemindahArsip.pindahkan('labReviews', l.slice(0, l.length - 20000)); save() }
export function listLabReviews(pasienEmail: string): TinjauanLabDb[] { return (db.labReviews ?? []).filter((t) => t.pasienEmail === pasienEmail).slice(-200).reverse() }
export function listCarePlans() { return db.carePlans ?? [] }
export function listSignedCarePlans() { return listCarePlans().filter(p => isSignedCarePlan(p?.rencana)) }
export function bacaLedgerValidasi() { return db.validasiLedger ?? [] }
// Review manusia opsional (T-HR-02): hanya menambah; id unik; catatan lama tidak pernah diubah atau dihapus.
export function bacaReviewManusia(): readonly import('./modules/humanReview/domain/review.js').HumanReviewEntry[] { return structuredClone(db.humanReviews ?? []) }
export function tambahReviewManusia(e: import('./modules/humanReview/domain/review.js').HumanReviewEntry) {
  const l = (db.humanReviews ??= [])
  if (l.some((x) => x.id === e.id)) throw new Error('duplicate review id')
  l.push(structuredClone(e)); save()
}
/** Hanya menambah; catatan lama tidak pernah diubah atau dihapus. */
export function tambahLedgerValidasi(c: import('./domains/clinical-records/validasiLedger.js').CatatanLedger) {
  const l = (db.validasiLedger ??= [])
  if (c.urutan !== l.length || (l.length && c.sidikSebelum !== l[l.length - 1].sidik)) throw new Error('ledger append out of order')
  l.push(c); save()
}
export function addCarePlan(p: NonNullable<typeof db.carePlans>[number]) {
  // Satu rencana aktif per pasien–dokter: rencana baru menggantikan yang lama.
  for (const lama of db.carePlans ?? []) if (lama.pasienEmail === p.pasienEmail && lama.dokterEmail === p.dokterEmail && !lama.dicabut) lama.dicabut = p.dibuat
  ;(db.carePlans ??= []).push(p); save()
}
export function addCareReport(pasienEmail: string, laporan: any) { const l = (db.careReports ??= []); l.push({ pasienEmail, laporan }); if (l.length > 50000) pemindahArsip.pindahkan('careReports', l.slice(0, l.length - 50000)); save() }
export function listCareReports(pasienEmail: string, planId: string) { return (db.careReports ?? []).filter((r) => r.pasienEmail === pasienEmail && r.laporan.planId === planId).map((r) => r.laporan).slice(-60) }
export function listLabAudit(pasienEmail: string): AuditLabDb[] { return (db.labAudit ?? []).filter((a) => a.pasienEmail === pasienEmail).slice(-100).reverse() }

export function getHealthProfile(email: string): Record<string, any> {
  if (!db.healthProfiles) db.healthProfiles = {}
  return db.healthProfiles[email] ?? {}
}
export function saveHealthProfile(email: string, data: Record<string, any>): Record<string, any> {
  // Reject anything that isn't a plain object so a bad payload can't corrupt the
  // stored shape via the spread; cap size so repeated saves can't grow unbounded.
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid health profile payload')
  if (JSON.stringify(data).length > 64 * 1024) throw new Error('health profile payload too large')
  if (!db.healthProfiles) db.healthProfiles = {}
  const merged = { ...db.healthProfiles[email], ...data, updatedAt: new Date().toISOString() }
  // The per-call cap alone is not enough: each save merges, so a loop of small
  // payloads carrying fresh keys grows the stored object without limit.
  if (JSON.stringify(merged).length > 1024 * 1024) throw new Error('health profile too large')
  db.healthProfiles[email] = merged
  save()
  return db.healthProfiles[email]
}

// Called after a device webhook import so the data isn't just "latest values" —
// it's automatically folded into the same per-day trend history the manual form
// keeps, and stamped with a device-sync time. This makes device-pushed metrics
// appear and accumulate on the website with no manual "Save" step.
// Dulu hanya delapan kunci yang masuk riwayat tren, sehingga sembilan puluh
// metrik lain tidak punya grafik sama sekali meski datanya tiba tiap hari.
// Sekarang seluruh katalog ikut, ditambah sleepH yang tidak berasal dari
// katalog karena bentuk sampelnya berbeda.
const TRACKED_TREND_KEYS: readonly string[] = [...KATALOG.map((d) => d.kunci), 'sleepH']
export function recordDeviceHealthSync(
  email: string,
  mapped: Record<string, any>,
  source: string,
  /** Date the samples were MEASURED (phone-local). Falls back to arrival date. */
  measuredOn?: string | null,
): Record<string, any> {
  if (!db.healthProfiles) db.healthProfiles = {}
  const prev = db.healthProfiles[email] ?? {}
  const now = new Date().toISOString()
  // Stamping by arrival date is wrong whenever the exporter is set to anything
  // other than "Today": yesterday's numbers would be filed under today, so the
  // trend never gains a genuinely new point and shows the wrong day's value.
  const today = (measuredOn && /^\d{4}-\d{2}-\d{2}$/.test(measuredOn)) ? measuredOn : now.slice(0, 10)

  // Merge today's snapshot into the trend history (one row per day; later syncs
  // in the same day refresh that day's values rather than duplicating).
  const snap: Record<string, any> = { date: today }
  for (const k of TRACKED_TREND_KEYS) if (typeof mapped[k] === 'number') snap[k] = mapped[k]
  const history: Record<string, any>[] = Array.isArray(prev.history) ? prev.history : []
  const merged = [...history.filter((s) => s?.date !== today), { ...history.find((s) => s?.date === today), ...snap }].slice(-90)

  db.healthProfiles[email] = {
    ...prev, ...mapped,
    history: merged,
    lastDeviceSyncAt: now,
    deviceSyncSource: source,
    updatedAt: now,
  }
  save()
  return db.healthProfiles[email]
}

// ── Time series ─────────────────────────────────────────────────────────────
//
// The profile blob above holds only the newest value of each metric. These two
// keep the SAMPLES, which is what a log and a sleep breakdown need.
//
// Both are capped and deduplicated by timestamp, because Health Auto Export
// resends an overlapping window on every run — an automation firing every five
// minutes over a rolling day would otherwise store the same readings dozens of
// times over.

const MAX_HR_SAMPLES = 20000 // ≈ several days of workout-density data per user
const MAX_SLEEP_NIGHTS = 400

export function appendHrSamples(
  email: string,
  samples: { t: number; bpm: number; lo?: number; hi?: number; kind: string }[],
): number {
  if (!samples.length) return 0
  if (!db.hrSeries) db.hrSeries = {}
  const prev = db.hrSeries[email] ?? []
  const seen = new Map<string, (typeof prev)[number]>()
  // Key on timestamp+kind: a resting reading and a workout reading can share a
  // second and both are meaningful, but the same one resent is not.
  for (const s of prev) seen.set(`${s.t}|${s.kind}`, s)
  let baru = 0
  for (const s of samples) {
    const k = `${s.t}|${s.kind}`
    if (!seen.has(k)) baru++
    seen.set(k, s)
  }
  const next = [...seen.values()].sort((a, b) => a.t - b.t).slice(-MAX_HR_SAMPLES)
  db.hrSeries[email] = next
  save()
  return baru
}

export function getHrSamples(email: string, sinceMs?: number): { t: number; bpm: number; lo?: number; hi?: number; kind: string }[] {
  const all = db.hrSeries?.[email] ?? []
  return sinceMs ? all.filter((s) => s.t >= sinceMs) : all
}

export function appendSleepSessions(email: string, sessions: Record<string, any>[]): number {
  if (!sessions.length) return 0
  if (!db.sleepSeries) db.sleepSeries = {}
  const prev = db.sleepSeries[email] ?? []
  const byDate = new Map<string, Record<string, any>>()
  for (const s of prev) if (s?.date) byDate.set(s.date, s)
  let baru = 0
  for (const s of sessions) {
    if (!s?.date) continue
    const prevNight = byDate.get(s.date)
    if (!prevNight) { baru++; byDate.set(s.date, s); continue }
    // A date can legitimately carry two sessions — a nap and the night. Blindly
    // spreading the later one over the earlier would let a 1-hour nap replace a
    // 7-hour night, so the LONGER session is treated as that night's sleep.
    // Keeping only the longer also makes a re-export idempotent.
    const prevLen = Number(prevNight.totalH ?? 0)
    const nextLen = Number(s.totalH ?? 0)
    byDate.set(s.date, nextLen >= prevLen ? { ...prevNight, ...s } : prevNight)
  }
  const next = [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-MAX_SLEEP_NIGHTS)
  db.sleepSeries[email] = next
  save()
  return baru
}

export function getSleepSessions(email: string): Record<string, any>[] {
  return db.sleepSeries?.[email] ?? []
}

export function clearHealthSeries(email: string) {
  if (db.hrSeries) delete db.hrSeries[email]
  if (db.sleepSeries) delete db.sleepSeries[email]
  save()
}

// Opaque per-user webhook token — lets an automation on the user's phone (e.g.
// the "Health Auto Export" app reading Apple HealthKit) push data to
// POST /api/health-webhook/:token without a session login. The token itself is
// the credential, so it's random, revocable, and never guessable from the email.
export function peekHealthWebhookToken(email: string): string | null {
  if (!db.healthWebhookTokens) return null
  const existing = Object.entries(db.healthWebhookTokens).find(([, e]) => e === email)
  return existing ? existing[0] : null
}
export function getHealthWebhookToken(email: string): string {
  if (!db.healthWebhookTokens) db.healthWebhookTokens = {}
  const existing = Object.entries(db.healthWebhookTokens).find(([, e]) => e === email)
  if (existing) return existing[0]
  return rotateHealthWebhookToken(email)
}
export function rotateHealthWebhookToken(email: string): string {
  if (!db.healthWebhookTokens) db.healthWebhookTokens = {}
  for (const [t, e] of Object.entries(db.healthWebhookTokens)) if (e === email) delete db.healthWebhookTokens[t]
  const token = randomBytes(24).toString('hex')
  db.healthWebhookTokens[token] = email
  save()
  return token
}
export function revokeHealthWebhookToken(email: string): boolean {
  if (!db.healthWebhookTokens) return false
  let removed = false
  for (const [t, e] of Object.entries(db.healthWebhookTokens)) {
    if (e === email) {
      delete db.healthWebhookTokens[t]
      removed = true
    }
  }
  if (removed) save()
  return removed
}
export function emailForWebhookToken(token: string): string | undefined {
  // The token comes straight from the URL of an unauthenticated route. Only an entry this server issued may match:
  // an inherited property (constructor, __proto__, toString, ...) is truthy but is not a credential.
  const tabel = db.healthWebhookTokens
  if (!tabel || typeof token !== 'string' || !Object.prototype.hasOwnProperty.call(tabel, token)) return undefined
  const email = tabel[token]
  return typeof email === 'string' ? email : undefined
}

// Favorite sports teams a user follows, for score-change push notifications.
// Team key format: "<leagueId>:<team display name>", e.g. "epl:Arsenal".
export function getSportsFavorites(userId: string): string[] {
  return db.sportsFavorites?.[userId] ?? []
}
export function setSportsFavorites(userId: string, teams: string[]): string[] {
  if (!db.sportsFavorites) db.sportsFavorites = {}
  const clean = Array.from(new Set(teams.filter((t) => typeof t === 'string' && t.length < 100))).slice(0, 50)
  db.sportsFavorites[userId] = clean
  save()
  return clean
}
/**
 * Ringkasan harian yang dikirim aplikasi di perangkat pemakainya.
 *
 * MENGAPA PERLU. Sebagian data hidup HANYA di perangkat — catatan makan, hasil
 * lab yang diketik sendiri, jam kopi terakhir, jendela puasa. Server tidak
 * pernah melihatnya, dan itu memang disengaja. Tetapi notifikasi dikirim
 * server, sehingga aturan seperti "protein baru 40 g pada pukul lima sore"
 * mustahil tanpa satu ringkasan kecil yang dititipkan ke sini.
 *
 * YANG DIKIRIM SENGAJA SESEDIKIT MUNGKIN: hanya angka yang benar-benar dipakai
 * aturan, tanpa satu pun nama makanan, nama obat, atau catatan harian. Isinya
 * dipangkas di sini juga, bukan hanya dipercayakan ke pengirimnya.
 */
const RINGKASAN_DIIZINKAN = [
  'tanggal', 'kkal', 'proteinG', 'beratKg', 'puasaMulai', 'kopiTerakhir',
  'labTerakhir', 'tenaga', 'catatanHariIni', 'jamTidurTarget',
  'airMl', 'cahayaHariIni', 'suplemenBelum', 'hariSejakPanas',
  'skriningLewat', 'umurGenggam', 'hariSejakBeban',
  'amslerHariLalu', 'amslerBerubah', 'fokusMenitHariIni', 'jetlagJam', 'jetlagHariLagi',
  'selamJamLalu', 'selamSyaratJam',
] as const

export function getRingkasan(userId: string): Record<string, any> {
  return db.ringkasan?.[userId] ?? {}
}

export function saveRingkasan(userId: string, isi: Record<string, any>): Record<string, any> {
  if (!db.ringkasan) db.ringkasan = {}
  const bersih: Record<string, any> = {}
  for (const k of RINGKASAN_DIIZINKAN) {
    const v = (isi as Record<string, unknown>)[k]
    if (typeof v === 'number' && Number.isFinite(v)) bersih[k] = v
    else if (typeof v === 'string' && v.length <= 40) bersih[k] = v
    else if (typeof v === 'boolean') bersih[k] = v
    else if (k === 'labTerakhir' && v && typeof v === 'object') {
      // Peta jenis lab -> tanggal. Hanya tanggal, tidak ada nilainya: yang
      // dibutuhkan aturan cuma UMUR pemeriksaannya.
      const peta: Record<string, string> = {}
      let n = 0
      for (const [jenis, tgl] of Object.entries(v as Record<string, unknown>)) {
        if (n++ >= 40) break
        if (typeof jenis === 'string' && jenis.length <= 24 && typeof tgl === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(tgl)) {
          peta[jenis] = tgl
        }
      }
      bersih[k] = peta
    }
  }
  bersih.diperbaruiPada = new Date().toISOString()
  db.ringkasan[userId] = bersih
  save()
  return bersih
}

export function allSportsFavorites(): Record<string, string[]> {
  return db.sportsFavorites ?? {}
}

// Doctors awaiting / holding STR verification — joins the user record with the
// STR number & status kept in their settings blob.
export interface DoctorRow {
  id: string
  email: string
  name: string
  role: Role
  str: string | null
  strStatus: 'pending' | 'verified'
  createdAt: string
}
// STR / practice-certificate holders awaiting verification: doctors plus the
// licence-gated content roles (contributor & verifier).
const STR_ROLES: Role[] = ['dokter', 'kontributor', 'verifikator']
export function listDoctors(): DoctorRow[] {
  const s = db.settings || {}
  return db.users
    .filter((u) => STR_ROLES.includes(u.role))
    .map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      str: (s[u.id]?.str as string) ?? null,
      strStatus: (s[u.id]?.strStatus as 'pending' | 'verified') ?? 'pending',
      createdAt: u.createdAt,
    }))
}

// Web Push subscriptions per user (dedup by endpoint).
export function addPushSub(userId: string, sub: LanggananPush) {
  if (!db.pushSubs) db.pushSubs = {}
  db.pushSubs[userId] = tambahkanLangganan(db.pushSubs[userId] ?? [], sub)
  save()
}
export function listPushSubs(userId: string): any[] {
  return (db.pushSubs?.[userId] ?? [])
}
export function allPushUserIds(): string[] {
  return Object.keys(db.pushSubs ?? {})
}

// Medication reminders — a scheduler loop (see index.ts) scans these every
// minute and pushes a notification when nextFireAt has passed.
export function listReminders(userId: string): MedReminder[] {
  return db.reminders?.[userId] ?? []
}
export function addReminder(userId: string, r: Omit<MedReminder, 'id' | 'createdAt'>): MedReminder {
  if (!db.reminders) db.reminders = {}
  const rem: MedReminder = { ...r, id: uid(), createdAt: new Date().toISOString() }
  db.reminders[userId] = [...(db.reminders[userId] ?? []), rem]
  save()
  return rem
}
export function updateReminder(userId: string, id: string, patch: Partial<MedReminder>): MedReminder | null {
  if (!db.reminders?.[userId]) return null
  const list = db.reminders[userId]
  const i = list.findIndex((r) => r.id === id)
  if (i === -1) return null
  list[i] = { ...list[i], ...patch }
  save()
  return list[i]
}
export function removeReminder(userId: string, id: string) {
  if (!db.reminders?.[userId]) return
  db.reminders[userId] = db.reminders[userId].filter((r) => r.id !== id)
  save()
}
// All (userId, reminder) pairs across every user — used by the scheduler.
/** Users the per-minute alert loops need to scan. Kept here so the loop never
 *  reaches into `db` directly. */
export function allUsersForAlerts(): { id: string; email: string }[] {
  // Persetujuan data kesehatan yang ditarik menghentikan pemrosesannya, bukan hanya penerimaannya.
  return db.users.filter((u) => !izinKesehatanDitarik(u.id)).map((u) => ({ id: u.id, email: u.email }))
}

export function allReminders(): { userId: string; reminder: MedReminder }[] {
  const out: { userId: string; reminder: MedReminder }[] = []
  for (const [userId, list] of Object.entries(db.reminders ?? {})) {
    for (const reminder of list) out.push({ userId, reminder })
  }
  return out
}

// In-app notification inbox (persists alongside push so notifications aren't
// ephemeral). Capped per user.
export interface Notif {
  id: string
  title: string
  body: string
  url?: string
  at: string
  read: boolean
}
export function addNotification(userId: string, n: { title: string; body: string; url?: string }) {
  if (!db.notifications) db.notifications = {}
  const list = db.notifications[userId] ?? []
  list.unshift({ id: uid(), title: n.title, body: n.body, url: n.url, at: new Date().toISOString(), read: false })
  if (list.length > 50) list.length = 50
  db.notifications[userId] = list
  save()
}
export function listNotifications(userId: string): Notif[] {
  return db.notifications?.[userId] ?? []
}
export function markNotificationsRead(userId: string) {
  const list = db.notifications?.[userId]
  if (!list) return
  list.forEach((n) => (n.read = true))
  save()
}
export function removePushSub(userId: string, endpoint: string) {
  if (!db.pushSubs?.[userId]) return
  db.pushSubs[userId] = db.pushSubs[userId].filter((s) => s.endpoint !== endpoint)
  save()
}

// Aggregate platform stats for the Owner dashboard (computed live from the DB).
// In-app "Pesan & Saran" — delivered to the owner's website inbox only (no
// WhatsApp/email side-channel on the server side; the frontend still offers
// those as user-initiated alternatives).
export function addFeedback(f: Feedback) {
  if (!db.feedback) db.feedback = []
  db.feedback.unshift(f)
  db.feedback = db.feedback.slice(0, 500)
  save()
}
export function listFeedback(): Feedback[] {
  return db.feedback ?? []
}
export function markFeedbackRead(id: string) {
  const f = (db.feedback ?? []).find((x) => x.id === id)
  if (f) { f.read = true; save() }
}

export function getStats() {
  const users = db.users
  const orders = db.orders ?? []
  const paid = orders.filter((o) => o.status === 'paid')
  const revenueIdr = paid.reduce((a, o) => a + o.amountIdr, 0)

  // Last-7-days series for signups & revenue.
  const days: string[] = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    days.push(d.toISOString().slice(0, 10))
  }
  const signups7d = days.map((day) => ({
    day,
    count: users.filter((u) => u.createdAt.slice(0, 10) === day).length,
  }))
  const revenue7d = days.map((day) => ({
    day,
    idr: paid.filter((o) => o.createdAt.slice(0, 10) === day).reduce((a, o) => a + o.amountIdr, 0),
  }))

  return {
    totalUsers: users.length,
    doctors: users.filter((u) => u.role === 'dokter').length,
    patients: users.filter((u) => u.role === 'pasien').length,
    posts: (db.posts ?? []).length,
    orders: orders.length,
    paidOrders: paid.length,
    revenueIdr,
    pushSubscribers: Object.keys(db.pushSubs ?? {}).length,
    signups7d,
    revenue7d,
  }
}

// Owner-only directory: every registered account with its transaction and
// subscription status, for "who signed up / paid / subscribed" visibility.
// Sourced from real server-side state only (db.users/db.orders/db.settings)
// — client-local-only demo data (e.g. Marketplace's simulated order list)
// is intentionally not represented here, since the owner can't see it either.
export function userDirectory() {
  const orders = db.orders ?? []
  const now = Date.now()
  return [...db.users]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((u) => {
      const userOrders = orders.filter((o) => o.userId === u.id)
      const paidOrders = userOrders.filter((o) => o.status === 'paid')
      const settings = getSettings(u.id)
      const chronicActive = !!settings.chronicLifetime || (!!settings.chronicSubExpires && new Date(settings.chronicSubExpires).getTime() > now)
      const longevityActive = !!settings.longevitySubExpires && new Date(settings.longevitySubExpires).getTime() > now
      return {
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        createdAt: u.createdAt,
        walletBalance: balance(u.id),
        ordersCount: userOrders.length,
        paidOrdersCount: paidOrders.length,
        totalPaidIdr: paidOrders.reduce((a, o) => a + o.amountIdr, 0),
        subscriptions: {
          clinicalCalcUnlocked: !!settings.clinicalCalcUnlocked,
          longevityActive,
          longevityExpires: settings.longevitySubExpires ?? null,
          chronicActive,
          chronicLifetime: !!settings.chronicLifetime,
          chronicExpires: settings.chronicSubExpires ?? null,
        },
      }
    })
}

// Creator subscriptions — who has an active paid subscription to which author.
export function addCreatorSub(subscriberId: string, authorEmail: string, days = 30) {
  if (!db.creatorSubs) db.creatorSubs = []
  const expires = new Date(Date.now() + days * 86400_000).toISOString()
  db.creatorSubs = db.creatorSubs.filter((s) => !(s.subscriberId === subscriberId && s.authorEmail === authorEmail))
  db.creatorSubs.push({ subscriberId, authorEmail: authorEmail.toLowerCase(), at: new Date().toISOString(), expires })
  save()
  return expires
}
export function activeCreatorSubs(subscriberId: string): string[] {
  const now = Date.now()
  return (db.creatorSubs ?? [])
    .filter((s) => s.subscriberId === subscriberId && new Date(s.expires).getTime() > now)
    .map((s) => s.authorEmail)
}

// ── Visual Consultation sessions ────────────────────────────────────────────
// No patient identity is stored; the share token is the only key a patient holds.
export function addVisualConsult(row: VisualConsultSession): VisualConsultSession {
  if (!db.visualConsults) db.visualConsults = []
  db.visualConsults.unshift(row)
  save()
  return row
}
export function getVisualConsult(id: string): VisualConsultSession | undefined {
  return db.visualConsults?.find((s) => s.id === id)
}
export function getVisualConsultByToken(token: string): VisualConsultSession | undefined {
  if (!token) return undefined
  return db.visualConsults?.find((s) => !!s.shareToken && s.shareToken === token)
}
export function listVisualConsultsFor(clinicianId: string): VisualConsultSession[] {
  return (db.visualConsults ?? []).filter((s) => s.clinicianId === clinicianId).slice(0, 200)
}
export function putVisualConsult(row: VisualConsultSession): void {
  const i = (db.visualConsults ?? []).findIndex((s) => s.id === row.id)
  if (i < 0) throw new Error('visual consult not found')
  db.visualConsults![i] = row
  save()
}

// ── Institutional plans (manual invoice + bank transfer) ────────────────────
export function addInstitution(row: InstitutionAccount): InstitutionAccount {
  if (!db.institutions) db.institutions = []
  db.institutions.unshift(row)
  save()
  return row
}
export function getInstitution(id: string): InstitutionAccount | undefined {
  return db.institutions?.find((a) => a.id === id)
}
export function listInstitutions(): InstitutionAccount[] {
  return (db.institutions ?? []).slice(0, 500)
}
export function listInstitutionsForAdmin(userId: string): InstitutionAccount[] {
  return (db.institutions ?? []).filter((a) => a.adminUserId === userId)
}
/** Accounts with a member list that includes this email (any status). */
export function listInstitutionsWithMember(email: string): InstitutionAccount[] {
  const e = email.trim().toLowerCase()
  return (db.institutions ?? []).filter((a) => a.members.includes(e))
}
export function allInvoiceNumbers(): string[] {
  return (db.institutions ?? []).flatMap((a) => a.invoices.map((i) => i.number))
}
export function putInstitution(row: InstitutionAccount): void {
  const i = (db.institutions ?? []).findIndex((a) => a.id === row.id)
  if (i < 0) throw new Error('institution not found')
  db.institutions![i] = row
  save()
}

// ── Pre-consultation intakes (stage 1) ──────────────────────────────────────
// No patient identity is stored; the share token is the only key a patient holds.
export function addPreConsultationIntake(row: PreConsultationIntake): PreConsultationIntake {
  if (!db.preConsultationIntakes) db.preConsultationIntakes = []
  db.preConsultationIntakes.unshift(row)
  save()
  return row
}
export function getPreConsultationIntake(id: string): PreConsultationIntake | undefined {
  return db.preConsultationIntakes?.find((i) => i.id === id)
}
export function getPreConsultationIntakeByToken(token: string): PreConsultationIntake | undefined {
  if (!token) return undefined
  return db.preConsultationIntakes?.find((i) => !!i.shareToken && i.shareToken === token)
}
export function listPreConsultationIntakesFor(clinicianId: string): PreConsultationIntake[] {
  return (db.preConsultationIntakes ?? []).filter((i) => i.clinicianId === clinicianId).slice(0, 200)
}
export function putPreConsultationIntake(row: PreConsultationIntake): void {
  const i = (db.preConsultationIntakes ?? []).findIndex((x) => x.id === row.id)
  if (i < 0) throw new Error('pre-consultation intake not found')
  db.preConsultationIntakes![i] = row
  save()
}

// ── Manual bank-transfer top-ups ────────────────────────────────────────────
export function addManualTopup(t: Omit<ManualTopup, 'id' | 'status' | 'at'>): ManualTopup {
  if (!db.manualTopups) db.manualTopups = []
  const row: ManualTopup = { id: uid(), status: 'pending', at: new Date().toISOString(), ...t }
  db.manualTopups.unshift(row)
  save()
  return row
}
export function listManualTopups(status?: ManualTopup['status']): ManualTopup[] {
  const all = db.manualTopups ?? []
  return (status ? all.filter((t) => t.status === status) : all).slice(0, 200)
}
export function getManualTopup(id: string): ManualTopup | undefined {
  return db.manualTopups?.find((t) => t.id === id)
}
export function setManualTopupStatus(id: string, status: 'approved' | 'rejected'): ManualTopup | undefined {
  const t = getManualTopup(id)
  if (!t || t.status !== 'pending') return undefined
  t.status = status
  t.decidedAt = new Date().toISOString()
  save()
  return t
}

// ── Professional onboarding applications ────────────────────────────────────
export function addApplication(a: Omit<Application, 'id' | 'status' | 'at'>): Application {
  if (!db.applications) db.applications = []
  // Replace any prior pending application from the same user+role.
  db.applications = db.applications.filter((x) => !(x.userId === a.userId && x.role === a.role && x.status === 'pending'))
  const row: Application = { id: uid(), status: 'pending', at: new Date().toISOString(), ...a }
  db.applications.unshift(row)
  save()
  return row
}
export function listApplications(status?: Application['status']): Application[] {
  const all = db.applications ?? []
  return (status ? all.filter((a) => a.status === status) : all).slice(0, 200)
}
export function getApplication(id: string): Application | undefined {
  return db.applications?.find((a) => a.id === id)
}
export function setApplicationVerdict(id: string, aiVerdict: string) {
  const a = getApplication(id)
  if (a) { a.aiVerdict = aiVerdict; save() }
}
export function setApplicationStatus(id: string, status: 'granted' | 'rejected'): Application | undefined {
  const a = getApplication(id)
  if (!a || a.status !== 'pending') return undefined
  a.status = status
  a.decidedAt = new Date().toISOString()
  // Granting marks the user's STR verified so role-gated modules unlock.
  if (status === 'granted') saveSettings(a.userId, { strStatus: 'verified' })
  save()
  return a
}

// ── Early-adopter promo: first N registered emails get a platform-wide discount.
export const EARLY_ADOPTER_LIMIT = 25
export const EARLY_ADOPTER_DISCOUNT = 0.75 // 75% off
function earlyAdopterIds(): string[] {
  return [...db.users].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, EARLY_ADOPTER_LIMIT).map((u) => u.id)
}
export function isEarlyAdopter(userId: string): boolean {
  return earlyAdopterIds().includes(userId)
}
export function earlyAdopterInfo() {
  const used = Math.min(db.users.length, EARLY_ADOPTER_LIMIT)
  return { limit: EARLY_ADOPTER_LIMIT, used, slotsLeft: Math.max(0, EARLY_ADOPTER_LIMIT - db.users.length), discountPct: Math.round(EARLY_ADOPTER_DISCOUNT * 100) }
}

// ── Clinical Calculators paywall: the first N registered accounts (by
// signup order, platform-wide) get free access forever; everyone after
// pays a one-time unlock via PNC balance or a direct IDR charge.
export const CLINICAL_CALC_FREE_LIMIT = 50
export const CLINICAL_CALC_PRICE_PNC = 500
export const CLINICAL_CALC_PRICE_IDR = 500000
function clinicalCalcFreeIds(): string[] {
  return [...db.users].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, CLINICAL_CALC_FREE_LIMIT).map((u) => u.id)
}
export function isClinicalCalcFree(userId: string): boolean {
  return clinicalCalcFreeIds().includes(userId)
}
export function clinicalCalcInfo() {
  return {
    limit: CLINICAL_CALC_FREE_LIMIT,
    slotsLeft: Math.max(0, CLINICAL_CALC_FREE_LIMIT - db.users.length),
    pricePnc: CLINICAL_CALC_PRICE_PNC,
    priceIdr: CLINICAL_CALC_PRICE_IDR,
  }
}

export function createOrder(o: Order) {
  db.orders.unshift(o)
  save()
}
export function getOrder(id: string): Order | undefined {
  return db.orders.find((o) => o.id === id)
}
export function setOrderStatus(id: string, status: Order['status']) {
  const o = getOrder(id)
  if (!o) return
  if (o.status === 'paid' && status !== 'paid') return
  o.status = status
  save()
}

export async function getOrderDurable(id: string): Promise<Order | undefined> {
  if (mongoClient && mongoDb) {
    const doc = await mongoDb.collection('pesanan').findOne({ _id: id })
    if (doc) {
      return {
        id: String(doc.id ?? doc._id),
        userId: String(doc.userId),
        amountPnc: Number(doc.amountPnc),
        amountIdr: Number(doc.amountIdr),
        method: String(doc.method),
        status: doc.status as Order['status'],
        createdAt: String(doc.createdAt),
        ...(typeof doc.purpose === 'string' ? { purpose: doc.purpose } : {}),
      }
    }
  }
  return getOrder(id)
}

export async function settlePaymentOrderDurable(orderId: string, now = new Date()): Promise<SettleOrderResult> {
  if ((!mongoClient || !mongoDb) && (Boolean(process.env.MONGODB_URI) || process.env.NODE_ENV === 'production')) {
    return { kind: 'error', status: 503, error: 'payment_storage_unavailable' }
  }
  if (!mongoClient || !mongoDb) {
    const order = getOrder(orderId)
    if (!order) return { kind: 'not_found' }
    if (order.status === 'paid') return { kind: 'already_paid', order: { ...order } }
    const at = now.toISOString()
    const previous = db
    const pending = simpanTertunda
    const paidOrder: OrderLike = { ...order, status: 'paid', paidAt: at }
    let nextWallets = previous.wallets
    let nextTxs = previous.txs
    let nextSettings = previous.settings
    let tx: { id: string; userId: string; type: 'deposit'; amountPnc: number; note: string; at: string; ref: string } | undefined
    let settingPatch: Record<string, unknown> | undefined
    let nextBal: number | undefined

    if (order.purpose === 'clinical_calc_unlock') {
      settingPatch = { clinicalCalcUnlocked: true }
      nextSettings = { ...previous.settings, [order.userId]: { ...(previous.settings[order.userId] ?? {}), ...settingPatch } }
    } else if (order.purpose === 'chronic_lifetime') {
      settingPatch = { chronicLifetime: true }
      nextSettings = { ...previous.settings, [order.userId]: { ...(previous.settings[order.userId] ?? {}), ...settingPatch } }
    } else if (order.purpose === 'chronic_monthly') {
      const cur = previous.settings[order.userId]?.chronicSubExpires
      const ms = cur ? Math.max(Date.parse(String(cur)), now.getTime()) : now.getTime()
      settingPatch = { chronicSubExpires: new Date((Number.isFinite(ms) ? ms : now.getTime()) + 30 * 86_400_000).toISOString() }
      nextSettings = { ...previous.settings, [order.userId]: { ...(previous.settings[order.userId] ?? {}), ...settingPatch } }
    } else {
      if (previous.txs.some((t) => t.ref === order.id)) {
        return { kind: 'already_paid', order: paidOrder }
      }
      nextBal = (previous.wallets[order.userId] ?? 0) + order.amountPnc
      tx = {
        id: uid(),
        userId: order.userId,
        type: 'deposit',
        amountPnc: order.amountPnc,
        note: `Top-up ${order.amountPnc} PNC via ${order.method}`,
        at,
        ref: order.id,
      }
      nextWallets = { ...previous.wallets, [order.userId]: nextBal }
      nextTxs = [tx, ...previous.txs]
    }

    db = {
      ...previous,
      orders: previous.orders.map((o) => (o.id === orderId ? { ...o, status: 'paid' as const } : o)),
      wallets: nextWallets,
      txs: nextTxs,
      settings: nextSettings,
    }
    try {
      db.connect = isiConnect()
      const json = JSON.stringify(db, null, 2)
      const k = kunciDiam()
      tulisAtomik(DB_PATH, k ? segelTeks(json, k, 'data') : json, 0o600)
      simpanTertunda = false
      return { kind: 'settled', order: paidOrder, balance: nextBal, tx, settingPatch }
    } catch {
      db = previous
      simpanTertunda = pending
      return { kind: 'error', status: 503, error: 'order_settlement_failed' }
    }
  }

  const run = async (): Promise<SettleOrderResult> => {
    flushSimpan()
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    await simpanMongo()
    if (!orderSettlementCollectionsReady) {
      await ensureOrderSettlementCollections(mongoDb)
      orderSettlementCollectionsReady = true
    }
    const res = await settlePaymentOrderMongo(mongoClient, mongoDb, orderId, now)
    if (res.kind === 'settled') {
      const idx = db.orders.findIndex((o) => o.id === orderId)
      if (idx >= 0) db.orders[idx] = { ...db.orders[idx]!, status: 'paid' }
      if (typeof res.balance === 'number') db.wallets[res.order.userId] = res.balance
      if (res.tx && !db.txs.some((t) => t.id === res.tx!.id)) db.txs.unshift(res.tx)
      if (res.settingPatch) {
        db.settings = { ...db.settings, [res.order.userId]: { ...(db.settings[res.order.userId] ?? {}), ...res.settingPatch } }
      }
    }
    return res
  }
  const resultPromise = mongoSaveTail.then(run)
  mongoSaveTail = resultPromise.then(() => undefined, (e: unknown) => {
    catatGagal(e)
    console.error('[store] MongoDB order settlement failed:', (e as Error).message)
  })
  return resultPromise
}

export async function failPaymentOrderDurable(orderId: string): Promise<'failed' | 'already_paid' | 'not_found' | 'error'> {
  if ((!mongoClient || !mongoDb) && (Boolean(process.env.MONGODB_URI) || process.env.NODE_ENV === 'production')) {
    return 'error'
  }
  if (!mongoClient || !mongoDb) {
    const o = getOrder(orderId)
    if (!o) return 'not_found'
    if (o.status === 'paid') return 'already_paid'
    setOrderStatus(orderId, 'failed')
    return 'failed'
  }
  const run = async () => {
    flushSimpan()
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    await simpanMongo()
    if (!orderSettlementCollectionsReady) {
      await ensureOrderSettlementCollections(mongoDb)
      orderSettlementCollectionsReady = true
    }
    const status = await failPaymentOrderMongo(mongoClient, mongoDb, orderId)
    if (status === 'failed') {
      const o = getOrder(orderId)
      if (o && o.status !== 'paid') o.status = 'failed'
    }
    return status
  }
  const resultPromise = mongoSaveTail.then(run)
  mongoSaveTail = resultPromise.then(() => undefined, (e: unknown) => {
    catatGagal(e)
    console.error('[store] MongoDB order fail transition failed:', (e as Error).message)
  })
  return resultPromise
}

// ── Webhook delivery log ─────────────────────────────────────────────────────
//
// A short history of what each incoming payload actually CONTAINED. Without it
// the only answer to "my run isn't showing up" is to read the exporter's config
// file by hand — the app can see every delivery and should be able to say which
// setting is wrong on its own.
//
// Stores counts and metric NAMES only, never values.

const MAX_DELIVERIES = 25

export function recordWebhookDelivery(email: string, d: WebhookDelivery): void {
  if (!db.webhookDeliveries) db.webhookDeliveries = {}
  const prev = db.webhookDeliveries[email] ?? []
  db.webhookDeliveries[email] = [...prev, d].slice(-MAX_DELIVERIES)
  save()
}

export function getWebhookDeliveries(email: string): WebhookDelivery[] {
  return db.webhookDeliveries?.[email] ?? []
}

export function isDuplicateWebhookPayload(email: string, payloadSha256: string): boolean {
  if (!payloadSha256) return false
  const prev = db.webhookDeliveries?.[email] ?? []
  return prev.some((d) => !d.rejected && d.payloadSha256 === payloadSha256)
}

/**
 * Turn the delivery log into named, actionable findings using the user's local timezone.
 * Delegates to pure syncDiagnosis.ts so boundary & timezone rules remain deterministically tested.
 */
export function diagnoseSync(email: string, nowMs = Date.now(), tzMenit = 0): SyncDiagnosis {
  return diagnosaSinkron(getWebhookDeliveries(email), nowMs, tzMenit, {
    activeLink: Boolean(peekHealthWebhookToken(email)),
  })
}

// ── Workouts pushed by the device ───────────────────────────────────────────
//
// Until now an incoming payload's `data.workouts` was mined for heart-rate
// samples and then thrown away, so "Riwayat Latihan" — which reads only from
// the browser's localStorage — could never show a run that arrived by webhook.
// Someone with a perfectly configured Workouts automation still saw nothing.
//
// The raw export objects are kept (trimmed) rather than a normalised shape, so
// the frontend can run the exact same parser it uses for manual uploads instead
// of a second implementation that would drift from it.

const MAX_WORKOUTS = 300
/** Route arrays are large, unused by any current screen, and privacy-sensitive. */
const ROUTE_KEYS = ['route', 'routeData', 'routes', 'locations', 'gpx']
/** Enough for a very long session at one point per second. */
const MAX_SERIES_POINTS = 20000

function trimWorkout(w: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {}
  for (const [k, v] of Object.entries(w ?? {})) {
    if (ROUTE_KEYS.includes(k)) continue
    out[k] = Array.isArray(v) && v.length > MAX_SERIES_POINTS ? v.slice(-MAX_SERIES_POINTS) : v
  }
  return out
}

/** Start time is the natural identity: one session cannot begin twice. */
function workoutKey(w: Record<string, any>): string {
  return `${String(w?.start ?? w?.startDate ?? '')}|${String(w?.name ?? '')}`
}

export function appendWorkouts(email: string, workouts: Record<string, any>[]): number {
  if (!Array.isArray(workouts) || !workouts.length) return 0
  if (!db.deviceWorkouts) db.deviceWorkouts = {}
  const prev = db.deviceWorkouts[email] ?? []

  const byKey = new Map<string, Record<string, any>>()
  for (const w of prev) byKey.set(workoutKey(w), w)

  let baru = 0
  for (const raw of workouts) {
    if (!raw || typeof raw !== 'object') continue
    // Without a start time a session has no identity, so it can neither be
    // deduplicated nor ordered — every resend would pile up another copy.
    // Match the leading date only. Date.parse cannot read the exporter's own
    // "2026-08-02 17:20:00 +0700" format, so using it here would reject every
    // real session.
    const start = String(raw?.start ?? raw?.startDate ?? '').trim()
    if (!/^\d{4}-\d{2}-\d{2}/.test(start)) continue
    const key = workoutKey(raw)
    // A rolling export resends the same session repeatedly; the later copy is
    // the more complete one, so it replaces rather than duplicates.
    if (!byKey.has(key)) baru++
    byKey.set(key, trimWorkout(raw))
  }

  const merged = [...byKey.values()].sort(
    (a, b) => Date.parse(String(a?.start ?? 0)) - Date.parse(String(b?.start ?? 0)),
  ).slice(-MAX_WORKOUTS)

  db.deviceWorkouts[email] = merged
  save()
  return baru
}

export function getWorkouts(email: string): Record<string, any>[] {
  return db.deviceWorkouts?.[email] ?? []
}

// ── Heart-rate notifications pushed by the device ───────────────────────────
//
// The "Heart Rate Notifications" data type had NO server handling at all: the
// payload was accepted, logged as containing no matching metrics, and dropped.
// These were only ever parsed client-side from a manual upload.
//
// Same approach as workouts: keep the exporter's own shape so the frontend can
// run parseHrNotifications() rather than a second implementation.

const MAX_HR_NOTIFS = 200

function notifKey(n: Record<string, any>): string {
  return `${String(n?.start ?? '')}|${String(n?.heartNotification ?? '')}`
}

export function appendHrNotifications(email: string, notifs: Record<string, any>[]): number {
  if (!Array.isArray(notifs) || !notifs.length) return 0
  if (!db.hrNotifications) db.hrNotifications = {}
  const prev = db.hrNotifications[email] ?? []

  const byKey = new Map<string, Record<string, any>>()
  for (const n of prev) byKey.set(notifKey(n), n)

  let baru = 0
  for (const raw of notifs) {
    if (!raw || typeof raw !== 'object') continue
    const start = String(raw?.start ?? '').trim()
    if (!/^\d{4}-\d{2}-\d{2}/.test(start)) continue
    const key = notifKey(raw)
    if (!byKey.has(key)) baru++
    byKey.set(key, trimWorkout(raw)) // same trimming: no routes, capped series
  }

  db.hrNotifications[email] = [...byKey.values()]
    .sort((a, b) => Date.parse(String(a?.start ?? 0)) - Date.parse(String(b?.start ?? 0)))
    .slice(-MAX_HR_NOTIFS)
  save()
  return baru
}

export function getHrNotifications(email: string): Record<string, any>[] {
  return db.hrNotifications?.[email] ?? []
}

export function getOrchestrationSnapshot(): Record<string, unknown> | undefined {
  return db.orchestration
}

export function saveOrchestrationSnapshot(snapshot: Record<string, unknown>): void {
  db.orchestration = snapshot
  save()
}

export interface ServerSpatialPoseIris {
  dasar: 'aksial' | 'koronal' | 'sagital'
  sudut: [number, number, number]
  geserMm: [number, number, number]
}

export interface ServerSpatialSlab {
  mode: 'tunggal' | 'mip' | 'minip' | 'rata'
  tebalMm: number
}

export interface ServerSpatialMeasurementRecord {
  id: string
  kind: 'linear' | 'orthogonal_diameter' | 'angle' | 'polyline' | 'polygon_area' | 'segmented_volume' | 'structure_distance'
  label: string
  controlPointsMm: [number, number, number][]
  value: number
  unit: 'mm' | 'deg' | 'mm2' | 'cm3'
  secondaryValues?: Record<string, unknown>
  precisionDigits: number
  calibrationStatus: 'calibrated_mm' | 'uncalibrated'
  coordinateFrame: 'dicom_lps' | 'voxel_local'
  processingMethod: string
  sourceVolumeKey: string | null
  pose: ServerSpatialPoseIris | null
  slab: ServerSpatialSlab | null
  authorId?: string | null
  authorName?: string | null
  createdAt: string
  revision: number
  clinicallyReviewed: false
}

export interface ServerSpatialAnnotationRecord {
  id: string
  label: string
  note: string
  patientCoordMm: [number, number, number]
  voxelCoord: [number, number, number]
  coordinateFrame: 'dicom_lps' | 'voxel_local'
  authorId?: string | null
  authorName?: string | null
  createdAt: string
  clinicallyReviewed: false
}

export interface ServerSpatialRevisionEntry {
  version: number
  updatedAt: string
  authorUserId: string
  authorName: string
  authorRole: string
  summary: string
}

export interface ServerSpatialFindingReview {
  reviewedAt: string
  reviewerUserId: string
  reviewerName: string
  reviewerEmail: string
  verdict: 'verified' | 'amended' | 'rejected'
  clinicianNote: string
  clinicalValidationPhase?: 'C6_DEFERRED'
}

export interface ServerSpatialFindingRecord {
  id: string
  patientId: string
  version?: number
  idempotencyKey?: string | null
  encounterId?: string | null
  studyUid?: string | null
  frameOfReferenceUid?: string | null
  volumeKey?: string | null
  anatomicalEntity?: string | null
  poseIris?: ServerSpatialPoseIris | null
  slab?: ServerSpatialSlab | null
  waktuIdx?: number
  createdAt: string
  updatedAt?: string
  createdByUserId: string
  createdByRole: string
  origin: 'body-spatial-volume-engine'
  clinicallyReviewed: false
  requiresClinicianVerification: true
  modality: string
  seriesUid: string | null
  volumeSha256Prefix: string | null
  coordinateFrame: 'dicom_lps' | 'voxel_local'
  voxelCoord: [number, number, number]
  patientCoordMm: [number, number, number]
  slicePlaneSummary: string
  labelNama: string
  voxelCount: number
  volumeCm3: number | null
  crossSectionalAreaMm2: number | null
  surfaceAreaMm2: number | null
  meanIntensity: number
  measurements?: ServerSpatialMeasurementRecord[]
  annotations?: ServerSpatialAnnotationRecord[]
  revisionHistory?: ServerSpatialRevisionEntry[]
  review?: ServerSpatialFindingReview
}

const MAX_SPATIAL_FINDINGS_PER_PATIENT = 50
const MAX_SPATIAL_REVISIONS = 25

function normalizeSpatialRecord(r: ServerSpatialFindingRecord): ServerSpatialFindingRecord {
  return {
    ...r,
    version: typeof r.version === 'number' && Number.isInteger(r.version) && r.version > 0 ? r.version : 1,
    clinicallyReviewed: false,
    requiresClinicianVerification: true,
    measurements: Array.isArray(r.measurements) ? r.measurements : [],
    annotations: Array.isArray(r.annotations) ? r.annotations : [],
    revisionHistory: Array.isArray(r.revisionHistory) ? r.revisionHistory : [],
  }
}

export function listSpatialFindings(patientId: string): ServerSpatialFindingRecord[] {
  if (!patientId || patientId in Object.prototype) return []
  const map = db.spatialFindings
  if (!map || !Object.prototype.hasOwnProperty.call(map, patientId)) return []
  return (map[patientId] ?? []).map(normalizeSpatialRecord)
}

export function findSpatialFindingByIdempotencyKey(
  patientId: string,
  idempotencyKey: string,
): ServerSpatialFindingRecord | null {
  if (!patientId || !idempotencyKey || patientId in Object.prototype || !db.spatialFindings) return null
  if (!Object.prototype.hasOwnProperty.call(db.spatialFindings, patientId)) return null
  const hit = (db.spatialFindings[patientId] ?? []).find((x) => x.idempotencyKey === idempotencyKey)
  return hit ? normalizeSpatialRecord(hit) : null
}

export function addSpatialFinding(record: ServerSpatialFindingRecord): ServerSpatialFindingRecord {
  if (!record.patientId || record.patientId in Object.prototype) {
    throw new Error('invalid_patient_id')
  }
  if (!db.spatialFindings) db.spatialFindings = {}
  const prev = Object.prototype.hasOwnProperty.call(db.spatialFindings, record.patientId)
    ? (db.spatialFindings[record.patientId] ?? [])
    : []
  const stored = normalizeSpatialRecord(record)
  // Batas dipenuhi dengan membuang temuan TERLAMA dari penulis yang sama, bukan milik orang lain: kiriman pasien tidak
  // boleh menghapus temuan klinisi yang bahkan tidak terlihat olehnya.
  const daftar = [stored, ...prev]
  if (daftar.length > MAX_SPATIAL_FINDINGS_PER_PATIENT) {
    const terlama = daftar.map((f) => f.createdByUserId).lastIndexOf(stored.createdByUserId)
    if (terlama > 0) daftar.splice(terlama, 1)
  }
  db.spatialFindings[record.patientId] = daftar
  save()
  return stored
}

export function findSpatialFindingById(id: string): ServerSpatialFindingRecord | null {
  if (!id || !db.spatialFindings) return null
  for (const [pid, list] of Object.entries(db.spatialFindings)) {
    if (pid in Object.prototype || !Array.isArray(list)) continue
    const hit = list.find((item) => item.id === id)
    if (hit) return normalizeSpatialRecord(hit)
  }
  return null
}

export function updateSpatialFinding(
  id: string,
  expectedVersion: number | null,
  applyPatch: (current: ServerSpatialFindingRecord) => Partial<ServerSpatialFindingRecord>,
  revisionEntry: Omit<ServerSpatialRevisionEntry, 'version'>,
):
  | { ok: true; finding: ServerSpatialFindingRecord }
  | { ok: false; reason: 'not_found' }
  | { ok: false; reason: 'version_conflict'; current: ServerSpatialFindingRecord } {
  if (!id || !db.spatialFindings) return { ok: false, reason: 'not_found' }
  for (const [pid, list] of Object.entries(db.spatialFindings)) {
    if (pid in Object.prototype || !Array.isArray(list)) continue
    const idx = list.findIndex((item) => item.id === id)
    if (idx === -1) continue
    const current = normalizeSpatialRecord(list[idx]!)
    const currentVersion = current.version ?? 1
    if (expectedVersion !== null && expectedVersion !== currentVersion) {
      return { ok: false, reason: 'version_conflict', current }
    }
    const nextVersion = currentVersion + 1
    const updated: ServerSpatialFindingRecord = normalizeSpatialRecord({
      ...current,
      ...applyPatch(current),
      id: current.id,
      patientId: current.patientId,
      createdAt: current.createdAt,
      createdByUserId: current.createdByUserId,
      createdByRole: current.createdByRole,
      origin: 'body-spatial-volume-engine',
      clinicallyReviewed: false,
      requiresClinicianVerification: true,
      version: nextVersion,
      updatedAt: revisionEntry.updatedAt,
      revisionHistory: [...(current.revisionHistory ?? []), { ...revisionEntry, version: nextVersion }].slice(-MAX_SPATIAL_REVISIONS),
    })
    const next = [...list]
    next[idx] = updated
    db.spatialFindings[pid] = next
    save()
    return { ok: true, finding: updated }
  }
  return { ok: false, reason: 'not_found' }
}

export function reviewSpatialFinding(
  id: string,
  review: ServerSpatialFindingReview,
): ServerSpatialFindingRecord | null {
  if (!id || !db.spatialFindings) return null
  for (const [pid, list] of Object.entries(db.spatialFindings)) {
    if (pid in Object.prototype || !Array.isArray(list)) continue
    const idx = list.findIndex((item) => item.id === id)
    if (idx === -1) continue
    const current = normalizeSpatialRecord(list[idx]!)
    // Owner Phase Policy: record clinician provenance without promoting clinicallyReviewed while C6 validation is deferred.
    const updated: ServerSpatialFindingRecord = normalizeSpatialRecord({
      ...current,
      clinicallyReviewed: false,
      review: { ...review, clinicalValidationPhase: 'C6_DEFERRED' },
    })
    const next = [...list]
    next[idx] = updated
    db.spatialFindings[pid] = next
    save()
    return updated
  }
  return null
}

// --- Project Nusantara: sinkronisasi offline (modules/offlineSync) ---
// Hasil operasi disimpan agar unggahan ulang setelah koneksi putus tidak menggandakan tulisan.
// Batas 20.000 hasil; yang tertua dipangkas lebih dulu. Perangkat tidak pernah dihapus, hanya dicabut.
const MAKS_HASIL_SINKRON = 20_000
function simpananSinkron() {
  return (db.offlineSync ??= { devices: {}, opResults: {} })
}
export function ambilPerangkatOffline(id: string) {
  const d = simpananSinkron().devices
  return Object.prototype.hasOwnProperty.call(d, id) ? d[id] : undefined
}
export function simpanPerangkatOffline(p: import('./modules/offlineSync/service/layananSinkron.js').Perangkat) {
  simpananSinkron().devices[p.id] = p
  save()
}
export function daftarPerangkatOffline(userId?: string) {
  return Object.values(simpananSinkron().devices).filter((p) => !userId || p.userId === userId).sort((a, b) => a.enrolledAt.localeCompare(b.enrolledAt))
}
export function ambilHasilSinkron(kunci: string) {
  const r = simpananSinkron().opResults
  return Object.prototype.hasOwnProperty.call(r, kunci) ? r[kunci] : undefined
}
export function simpanHasilSinkron(kunci: string, isi: { digest: string; hasil: import('./modules/offlineSync/domain/sinkronOffline.js').HasilOperasi; at: string }) {
  const r = simpananSinkron().opResults
  r[kunci] = isi
  const kunciSemua = Object.keys(r)
  if (kunciSemua.length > MAKS_HASIL_SINKRON) {
    for (const k of kunciSemua.sort((a, b) => r[a]!.at.localeCompare(r[b]!.at)).slice(0, kunciSemua.length - MAKS_HASIL_SINKRON)) delete r[k]
  }
  save()
}
