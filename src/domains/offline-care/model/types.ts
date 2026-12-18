// Project Nusantara — model kunjungan offline. Tipe murni, tanpa I/O.
// Rekam offline SELALU draf: tanda tangan dan verifikasi pemeriksaan hanya dicap server
// saat klinisi daring (server/src/domains/clinical-records/rekamKlinis.ts).

/** Tanda vital terstruktur yang dicatat di lapangan. Semua opsional; kosong = tidak diukur, bukan nol. */
export interface VitalSigns {
  systolicMmHg?: number
  diastolicMmHg?: number
  heartRateBpm?: number
  respiratoryRatePerMin?: number
  temperatureC?: number
  spo2Percent?: number
  weightKg?: number
  heightCm?: number
}

export interface SoapProblem { id: string; title: string; basis: string }
export type SoapPlanCategory = 'Suportif' | 'Definitif' | 'Edukasi' | 'Follow-up' | 'Monitoring'
export interface SoapPlanItem { id: string; category: SoapPlanCategory; text: string }

export interface SoapDraft {
  subjective: { chiefComplaint: string; history: string; pastHistory: string; medications: string; allergies: string }
  objective: { vitals: VitalSigns; vitalsNote: string; general: string; systems: string }
  assessment: { problems: SoapProblem[] }
  plan: { items: SoapPlanItem[] }
}

export type Sex = 'L' | 'P'

/** Pasien yang tersedia di perangkat: diunduh saat daring, atau didaftarkan offline. */
export interface LocalPatient {
  id: string
  name: string
  sex?: Sex
  /** ISO tanggal lahir bila diketahui. Tahun perkiraan disimpan terpisah agar tidak dipalsukan jadi tanggal. */
  dob?: string
  birthYearEstimate?: number
  village?: string
  registeredOffline: boolean
  createdAt: string
}

/** Dasar sinkron dari server: hash kolom SOAP pada saat rekam terakhir diketahui sama dengan server. */
export interface SyncBase { recordId: string; hash: string; fields: Record<string, string> }

export type EncounterStatus = 'draft' | 'queued' | 'synced' | 'conflict' | 'rejected'

export interface EncounterConflict {
  reason: string
  fields: string[]
  /** Nilai server per kolom (JSON kanonik) saat konflik dilaporkan, untuk ditampilkan berdampingan. */
  server: Record<string, string> | null
  serverBase: SyncBase | null
  detectedAt: string
}

export interface OfflineEncounter {
  /** Sama dengan id rekam EMR di server. */
  id: string
  patientId: string
  draft: SoapDraft
  /** Naik setiap simpan lokal. opId = deviceId:id:revision. */
  revision: number
  createdAt: string
  updatedAt: string
  syncBase: SyncBase | null
  status: EncounterStatus
  conflict?: EncounterConflict
  lastError?: string
  /** Sudah diterima server di revisi ini (idempoten). */
  syncedRevision?: number
}

export type OutboxKind = 'encounter.upsert' | 'patient.register'
export type OutboxState = 'pending' | 'inflight' | 'done' | 'conflict' | 'rejected'

export interface OutboxEntry {
  opId: string
  kind: OutboxKind
  entityId: string
  revision: number
  state: OutboxState
  attempts: number
  nextAttemptAt: string
  /** Isi operasi dibekukan saat pertama dikirim, agar pengiriman ulang identik (idempoten). */
  payload?: Record<string, unknown>
  leaseUntil?: string
  lastError?: string
  completedAt?: string
}

export interface OutboxQueue {
  entries: OutboxEntry[]
  /** Ukuran batch adaptif: mengecil saat bandwidth buruk, membesar lagi saat lancar. */
  batchSize: number
}

/** Hasil per operasi dari server (lihat server/src/modules/offlineSync/domain/sinkronOffline.ts). */
export type ServerOpResult =
  | { opId: string; status: 'applied' | 'unchanged'; recordId?: string; syncBase?: SyncBase; replayed?: boolean }
  | { opId: string; status: 'conflict'; recordId: string; reason: string; fields: string[]; server: Record<string, string> | null; serverBase?: SyncBase; replayed?: boolean }
  | { opId: string; status: 'rejected'; error: string; replayed?: boolean }
