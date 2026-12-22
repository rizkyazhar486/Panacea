// Penyimpanan kerja klinik offline di atas brankas terenkripsi: pasien, kunjungan, antrean sinkron, status perangkat.
// Semua tulisan lokal berhasil tanpa jaringan; sinkron adalah langkah terpisah (syncRunner.ts).
import type { LocalPatient, OfflineEncounter, OutboxQueue, SoapDraft, SyncBase } from '../model/types.ts'
import { validateSoapDraft, type ValidationIssue } from '../model/validation.ts'
import { emptyQueue, enqueue, opIdFor } from '../engine/outbox.ts'
import { recordFromSyncBase, recordToDraft } from '../engine/soapToRecord.ts'
import { VaultError, type EncryptedVault } from './encryptedVault.ts'

const C = { patients: 'patients', encounters: 'encounters', meta: 'meta' } as const

export interface DeviceState { deviceId: string; label: string; enrolledAt: string; revokedAt?: string; lastSyncAt?: string }

export interface Workspace {
  patients: LocalPatient[]
  encounters: OfflineEncounter[]
  queue: OutboxQueue
  device: DeviceState | null
  /** Rekam lokal yang gagal didekripsi/diverifikasi dan dipindah ke karantina. */
  corrupt: string[]
}

/** Isian formulir yang belum disimpan petugas; terenkripsi, supaya bertahan saat layar terkunci atau halaman dimuat ulang. */
export interface WorkingDraft { patientId: string; encounterId?: string; draft: SoapDraft; vitalText: Record<string, string>; updatedAt: string }

/** Id lokal tanpa Math.random tersembunyi: pembangkit disuntikkan (crypto.randomUUID di peramban). */
export type IdGen = () => string

type SaveResult = { ok: true; encounter: OfflineEncounter } | { ok: false; issues: ValidationIssue[] }
type ConflictChoice = 'take-server' | 'keep-mine' | 'save-as-new'
type ResolveResult = { ok: true; encounter: OfflineEncounter } | { ok: false; error: 'not_in_conflict' | 'server_version_unavailable' | 'record_locked' }

export class OfflineCareRepository {
  private tail: Promise<unknown> = Promise.resolve()
  constructor(readonly vault: EncryptedVault, private readonly newId: IdGen) {}

  /**
   * Baca-ubah-tulis berjalan satu per satu. Tanpa ini, putaran sinkron yang menunggu jawaban server menimpa
   * antrean dengan salinan lama, dan simpanan petugas selama menunggu tidak pernah terkirim.
   */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.tail.then(fn)
    this.tail = run.catch(() => {})
    return run
  }

  async load(): Promise<Workspace> {
    const patients = await this.vault.list<LocalPatient>(C.patients)
    const encounters = await this.vault.list<OfflineEncounter>(C.encounters)
    let queue: OutboxQueue = emptyQueue()
    let device: DeviceState | null = null
    const corrupt = [...patients.corrupt.map((id) => `patients/${id}`), ...encounters.corrupt.map((id) => `encounters/${id}`)]
    try { queue = (await this.vault.get<OutboxQueue>(C.meta, 'outbox')) ?? emptyQueue() } catch { corrupt.push('meta/outbox') }
    try { device = (await this.vault.get<DeviceState>(C.meta, 'device')) ?? null } catch { corrupt.push('meta/device') }
    return {
      patients: patients.items.sort((a, b) => a.name.localeCompare(b.name)),
      encounters: encounters.items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      queue, device, corrupt,
    }
  }

  /** Terapkan perubahan murni pada antrean TERBARU; mengembalikan antrean hasilnya. */
  updateQueue(fn: (q: OutboxQueue) => OutboxQueue): Promise<OutboxQueue> { return this.exclusive(() => this.mutateQueue(fn)) }
  private async mutateQueue(fn: (q: OutboxQueue) => OutboxQueue): Promise<OutboxQueue> {
    let q = emptyQueue()
    // Antrean rusak diperlakukan sama seperti di load(): mulai kosong, rekamnya sendiri tetap ada.
    try { q = (await this.vault.get<OutboxQueue>(C.meta, 'outbox')) ?? q } catch (e) { if (!(e instanceof VaultError) || e.code !== 'corrupt_record') throw e }
    const next = fn(q)
    await this.vault.put(C.meta, 'outbox', next)
    return next
  }
  /** Ubah kunjungan dari isi TERBARU-nya, bukan dari salinan yang dibaca sebelum menunggu jaringan. */
  updateEncounter(id: string, fn: (e: OfflineEncounter) => OfflineEncounter): Promise<void> {
    return this.exclusive(async () => {
      const e = await this.getEncounter(id).catch(() => undefined)
      if (e) await this.putEncounter(fn(e))
    })
  }
  getWorkingDraft(): Promise<WorkingDraft | undefined> { return this.exclusive(() => this.vault.get<WorkingDraft>(C.meta, 'working-draft').catch(() => undefined)) }
  setWorkingDraft(w: WorkingDraft | null): Promise<void> {
    return this.exclusive(() => (w ? this.vault.put(C.meta, 'working-draft', w) : this.vault.delete(C.meta, 'working-draft')))
  }
  async saveDevice(d: DeviceState): Promise<void> { await this.vault.put(C.meta, 'device', d) }
  async getEncounter(id: string): Promise<OfflineEncounter | undefined> { return this.vault.get<OfflineEncounter>(C.encounters, id) }
  async putEncounter(e: OfflineEncounter): Promise<void> { await this.vault.put(C.encounters, e.id, e) }
  async getPatient(id: string): Promise<LocalPatient | undefined> { return this.vault.get<LocalPatient>(C.patients, id) }

  private async queueOp(kind: 'encounter.upsert' | 'patient.register', entityId: string, revision: number, now: string): Promise<void> {
    const device = await this.vault.get<DeviceState>(C.meta, 'device')
    // Sebelum perangkat terdaftar, opId memakai penanda lokal; ia diganti saat pendaftaran (lihat bindDevice).
    const deviceId = device?.deviceId ?? 'unenrolled'
    await this.mutateQueue((q) => enqueue(q, { opId: opIdFor(deviceId, kind, entityId, revision), kind, entityId, revision }, now))
  }

  /** Daftarkan pasien baru di lapangan. Nama wajib; tanggal lahir tidak ditebak bila tidak diketahui. */
  async registerPatient(input: { name: string; sex?: 'L' | 'P'; dob?: string; birthYearEstimate?: number; village?: string }, now: string): Promise<LocalPatient | { error: 'name_required' | 'invalid_dob' | 'invalid_birth_year' }> {
    const name = input.name.trim()
    if (!name || name.length > 200) return { error: 'name_required' }
    if (input.dob && (!/^\d{4}-\d{2}-\d{2}$/.test(input.dob) || Number.isNaN(Date.parse(input.dob)) || input.dob > now.slice(0, 10))) return { error: 'invalid_dob' }
    const tahunKini = Number(now.slice(0, 4))
    if (input.birthYearEstimate !== undefined && (!Number.isInteger(input.birthYearEstimate) || input.birthYearEstimate < tahunKini - 130 || input.birthYearEstimate > tahunKini)) return { error: 'invalid_birth_year' }
    const p: LocalPatient = {
      id: `pt-off-${this.newId()}`, name, registeredOffline: true, createdAt: now,
      ...(input.sex ? { sex: input.sex } : {}), ...(input.dob ? { dob: input.dob } : {}),
      ...(input.birthYearEstimate !== undefined && !input.dob ? { birthYearEstimate: input.birthYearEstimate } : {}),
      ...(input.village?.trim() ? { village: input.village.trim().slice(0, 120) } : {}),
    }
    await this.exclusive(async () => {
      await this.vault.put(C.patients, p.id, p)
      await this.queueOp('patient.register', p.id, 1, now)
    })
    return p
  }

  /** Simpan pasien + rekam yang diunduh saat daring, beserta dasar sinkronnya. */
  importSnapshot(patient: LocalPatient, records: { record: Record<string, any>; syncBase: SyncBase }[], now: string): Promise<void> {
    return this.exclusive(() => this.importSnapshotNow(patient, records, now))
  }
  private async importSnapshotNow(patient: LocalPatient, records: { record: Record<string, any>; syncBase: SyncBase }[], now: string): Promise<void> {
    await this.vault.put(C.patients, patient.id, patient)
    for (const { record, syncBase } of records) {
      const lokal = await this.getEncounter(record.id).catch(() => undefined)
      // Jangan timpa suntingan lokal yang belum terkirim dengan salinan server.
      if (lokal && lokal.status !== 'synced') continue
      await this.putEncounter({
        id: record.id, patientId: patient.id, draft: recordToDraft(record), revision: lokal?.revision ?? 0,
        createdAt: typeof record.createdAt === 'string' ? record.createdAt : now, updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : now,
        syncBase, status: 'synced', syncedRevision: lokal?.revision ?? 0,
      })
    }
  }

  /** Simpan draf SOAP. Gagal validasi = tidak ada yang ditulis. */
  saveEncounter(input: { id?: string; patientId: string; draft: SoapDraft }, now: string): Promise<SaveResult> {
    return this.exclusive(() => this.saveEncounterNow(input, now))
  }
  private async saveEncounterNow(input: { id?: string; patientId: string; draft: SoapDraft }, now: string): Promise<SaveResult> {
    const issues = validateSoapDraft(input.draft)
    if (!(await this.getPatient(input.patientId))) issues.push({ field: 'patientId', code: 'required' })
    if (issues.length) return { ok: false, issues }
    const lama = input.id ? await this.getEncounter(input.id) : undefined
    const e: OfflineEncounter = {
      id: lama?.id ?? `emr-off-${this.newId()}`,
      patientId: input.patientId,
      draft: structuredClone(input.draft),
      revision: (lama?.revision ?? 0) + 1,
      createdAt: lama?.createdAt ?? now,
      updatedAt: now,
      syncBase: lama?.syncBase ?? null,
      status: 'queued',
      ...(lama?.syncedRevision !== undefined ? { syncedRevision: lama.syncedRevision } : {}),
    }
    await this.putEncounter(e)
    await this.queueOp('encounter.upsert', e.id, e.revision, now)
    return { ok: true, encounter: e }
  }

  /**
   * Selesaikan konflik oleh manusia.
   * - 'take-server': pakai versi server, buang suntingan lokal untuk kunjungan ini.
   * - 'keep-mine': pertahankan suntingan lokal di atas versi server terbaru (hanya bila belum bertanda tangan).
   * - 'save-as-new': rekam server terkunci (bertanda tangan); salin draf lokal sebagai kunjungan baru.
   */
  resolveConflict(id: string, choice: ConflictChoice, now: string): Promise<ResolveResult> {
    return this.exclusive(() => this.resolveConflictNow(id, choice, now))
  }
  private async resolveConflictNow(id: string, choice: ConflictChoice, now: string): Promise<ResolveResult> {
    const e = await this.getEncounter(id)
    if (!e || e.status !== 'conflict' || !e.conflict) return { ok: false, error: 'not_in_conflict' }
    const base = e.conflict.serverBase
    const tutupKonflik = async () => {
      await this.mutateQueue((q) => ({ ...q, entries: q.entries.map((x) => (x.entityId === id && x.state === 'conflict' ? { ...x, state: 'done', completedAt: now } : x)) }))
    }
    if (choice === 'save-as-new') {
      const r = await this.saveEncounterNow({ patientId: e.patientId, draft: e.draft }, now)
      if (!r.ok) return { ok: false, error: 'not_in_conflict' }
      await this.putEncounter({ ...e, status: 'synced', conflict: undefined, draft: base ? recordToDraft(recordFromSyncBase(base)) : e.draft, syncBase: base ?? e.syncBase, updatedAt: now })
      await tutupKonflik()
      return r
    }
    if (!base) return { ok: false, error: 'server_version_unavailable' }
    if (choice === 'take-server') {
      const next: OfflineEncounter = { ...e, draft: recordToDraft(recordFromSyncBase(base)), syncBase: base, status: 'synced', conflict: undefined, syncedRevision: e.revision, updatedAt: now }
      await this.putEncounter(next)
      await tutupKonflik()
      return { ok: true, encounter: next }
    }
    if (e.conflict.reason === 'signed_record_locked') return { ok: false, error: 'record_locked' }
    const next: OfflineEncounter = { ...e, syncBase: base, revision: e.revision + 1, status: 'queued', conflict: undefined, updatedAt: now }
    await this.putEncounter(next)
    await this.queueOp('encounter.upsert', e.id, next.revision, now)
    return { ok: true, encounter: next }
  }

  /** Setelah perangkat terdaftar daring: opId lokal yang belum pernah dikirim diberi id perangkat sebenarnya. */
  bindDevice(d: DeviceState): Promise<void> {
    return this.exclusive(async () => {
      await this.saveDevice(d)
      await this.mutateQueue((q) => ({
        ...q,
        entries: q.entries.map((e) => (e.payload || !e.opId.startsWith('unenrolled:') ? e : { ...e, opId: `${d.deviceId}${e.opId.slice('unenrolled'.length)}` })),
      }))
    })
  }
}
