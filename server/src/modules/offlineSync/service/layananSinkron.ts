// Use-case sinkronisasi offline: menerapkan batch operasi dari satu perangkat terdaftar.
// Tanpa HTTP, tanpa SQL. Penyimpanan, akses pasien dan aturan simpan rekam disuntikkan.
import {
  BATAS_OPERASI_PER_BATCH, ambilBidangSoap, dasarSinkronDari, kunciIdempoten, putuskanUpsert, validasiOperasi,
  type HasilOperasi, type OperasiSinkron,
} from '../domain/sinkronOffline.js'

export interface Perangkat {
  id: string
  userId: string
  label: string
  enrolledAt: string
  revokedAt?: string
  revokedById?: string
  lastSyncAt?: string
}

export interface Penulis { id: string; nama: string; klinisi: boolean }

export interface RepoSinkron {
  ambilRekam(patientId: string, recordId: string): Record<string, any> | undefined
  simpanRekam(patientId: string, rekam: Record<string, any>, arsip?: Record<string, any>): void
  pasienAda(patientId: string): boolean
  tambahPasien(pasien: Record<string, any>): void
  ambilHasil(kunci: string): { digest: string; hasil: HasilOperasi } | undefined
  simpanHasil(kunci: string, isi: { digest: string; hasil: HasilOperasi; at: string }): void
  ambilPerangkat(id: string): Perangkat | undefined
  simpanPerangkat(p: Perangkat): void
}

export interface AturanRekam {
  /** Sama dengan rute /api/clinical/record: non-klinisi tidak boleh mengubah pemeriksaan fisik. */
  pemeriksaanTetapSama(lama: unknown, baru: unknown): boolean
  terapkanSimpanRekam(lama: any, baru: any, penulis: Penulis, kini: Date): { rekam: any; arsip?: any }
}

export interface KonteksSinkron {
  repo: RepoSinkron
  aturan: AturanRekam
  /** Opsional untuk pemanggil non-HTTP; rute selalu mengisinya (lihat drafUntukPasien.ts). */
  rekamUntukPembaca?(patientId: string, rekam: Record<string, any>): Record<string, any>
  pulihkanYangDitahan?(patientId: string, lama: Record<string, any> | undefined, rekam: Record<string, any>): Record<string, any>
  bolehPasien(patientId: string): boolean
  /**
   * Sama dengan POST /api/clinical/patient: klinisi boleh membuat pasien praktik BARU (id belum ada, bukan id
   * cadangan/diri) dan otomatis masuk tim perawatannya. Pasien yang sudah ada tidak bisa "diklaim" lewat sinkron.
   */
  bolehBuatPasienBaru(patientId: string): boolean
  masukkanPembuatKeTim(patientId: string): void
  audit(aksi: string, target?: string): void
  kini: Date
}

export type GalatBatch = 'device_unknown' | 'device_revoked' | 'invalid_batch' | 'batch_too_large'

/** Peran yang boleh mendaftarkan perangkat klinik offline. Pasien memakai aplikasi daring biasa. */
export const PERAN_PERANGKAT_KLINIK = new Set(['dokter', 'perawat'])

export function periksaPerangkat(repo: RepoSinkron, userId: string, deviceId: string): { ok: true; perangkat: Perangkat } | { ok: false; error: 'device_unknown' | 'device_revoked' } {
  const p = typeof deviceId === 'string' && deviceId ? repo.ambilPerangkat(deviceId) : undefined
  if (!p || p.userId !== userId) return { ok: false, error: 'device_unknown' }
  if (p.revokedAt) return { ok: false, error: 'device_revoked' }
  return { ok: true, perangkat: p }
}

function terapkanSatu(k: KonteksSinkron, penulis: Penulis, op: OperasiSinkron): HasilOperasi {
  if (op.kind === 'patient.register') {
    if (k.repo.pasienAda(op.patient.id)) {
      if (!k.bolehPasien(op.patient.id)) return { opId: op.opId, status: 'rejected', error: 'forbidden' }
      return { opId: op.opId, status: 'unchanged', recordId: op.patient.id }
    }
    const buatBaru = k.bolehBuatPasienBaru(op.patient.id)
    if (!buatBaru && !k.bolehPasien(op.patient.id)) return { opId: op.opId, status: 'rejected', error: 'forbidden' }
    k.repo.tambahPasien(structuredClone(op.patient))
    if (buatBaru) { k.masukkanPembuatKeTim(op.patient.id); k.audit('care_team.self_assign_on_create', op.patient.id) }
    k.audit('offline_sync.patient_registered', op.patient.id)
    return { opId: op.opId, status: 'applied', patientId: op.patient.id, created: true }
  }
  if (!k.bolehPasien(op.patientId)) return { opId: op.opId, status: 'rejected', error: 'forbidden' }
  const lama = k.repo.ambilRekam(op.patientId, op.record.id)
  // Dasar sinkron memuat isi SOAP lengkap, jadi ia juga harus dari salinan yang boleh dilihat pembaca.
  const dasar = (rekam: any) => dasarSinkronDari((k.rekamUntukPembaca ? k.rekamUntukPembaca(op.patientId, rekam) : rekam) as { id: string })
  const kiriman = k.pulihkanYangDitahan ? { ...op, record: k.pulihkanYangDitahan(op.patientId, lama, op.record) as typeof op.record } : op
  const keputusan = putuskanUpsert(kiriman, lama)
  if (keputusan.aksi === 'tanpa-perubahan') {
    return { opId: op.opId, status: 'unchanged', recordId: op.record.id, ...(lama ? { syncBase: dasar(lama) } : {}) }
  }
  if (keputusan.aksi === 'konflik') {
    k.audit(`offline_sync.conflict:${keputusan.alasan}`, op.patientId)
    return {
      opId: op.opId, status: 'conflict', recordId: op.record.id, reason: keputusan.alasan, fields: keputusan.bidang,
      server: keputusan.server && lama && k.rekamUntukPembaca ? ambilBidangSoap(k.rekamUntukPembaca(op.patientId, lama)) : keputusan.server,
      ...(lama ? { serverBase: dasar(lama) } : {}),
    }
  }
  if (!penulis.klinisi && !k.aturan.pemeriksaanTetapSama(lama?.physicalExam, keputusan.rekam.physicalExam)) {
    k.audit('emr.examination_write_refused', op.patientId)
    return { opId: op.opId, status: 'rejected', error: 'clinician_required_for_examination' }
  }
  const hasil = k.aturan.terapkanSimpanRekam(lama, keputusan.rekam, penulis, k.kini)
  k.repo.simpanRekam(op.patientId, hasil.rekam, hasil.arsip)
  if (hasil.arsip) k.audit(hasil.arsip.signedAt ? 'emr.signed_version_archived' : 'emr.draft_version_archived', op.patientId)
  k.audit('offline_sync.emr_save', op.patientId)
  return {
    opId: op.opId, status: 'applied', recordId: hasil.rekam.id, fieldsChanged: keputusan.bidangDiubah, created: keputusan.dibuatBaru,
    syncBase: dasar(hasil.rekam),
  }
}

/** Galat sementara tidak disimpan: izin yang diberikan kemudian harus bisa mengubah hasil pemutaran ulang. */
function bolehDisimpan(h: HasilOperasi): boolean {
  return !(h.status === 'rejected' && (h.error === 'forbidden' || h.error === 'clinician_required_for_examination'))
}

/**
 * Terapkan batch. Setiap operasi berdiri sendiri: satu yang ditolak tidak membatalkan yang lain,
 * dan operasi yang sudah pernah diterapkan diputar ulang dari hasil tersimpan (idempoten).
 */
export function terapkanBatch(
  k: KonteksSinkron,
  penulis: Penulis,
  deviceId: string,
  rawOps: unknown,
): { ok: true; results: (HasilOperasi & { replayed?: boolean })[] } | { ok: false; error: GalatBatch } {
  const cek = periksaPerangkat(k.repo, penulis.id, deviceId)
  if (!cek.ok) return { ok: false, error: cek.error }
  if (!Array.isArray(rawOps)) return { ok: false, error: 'invalid_batch' }
  if (rawOps.length > BATAS_OPERASI_PER_BATCH) return { ok: false, error: 'batch_too_large' }
  const results: (HasilOperasi & { replayed?: boolean })[] = []
  for (const raw of rawOps) {
    const v = validasiOperasi(raw)
    if (!v.ok) { results.push({ opId: v.opId ?? '', status: 'rejected', error: v.error }); continue }
    const kunci = kunciIdempoten(penulis.id, deviceId, v.op.opId)
    const tersimpan = k.repo.ambilHasil(kunci)
    if (tersimpan) {
      // opId yang sama dengan isi berbeda adalah bug/pemalsuan klien: tolak, jangan putar ulang hasil lama.
      if (tersimpan.digest !== v.op.recordDigest) results.push({ opId: v.op.opId, status: 'rejected', error: 'op_id_reused' })
      else results.push({ ...tersimpan.hasil, replayed: true })
      continue
    }
    const hasil = terapkanSatu(k, penulis, v.op)
    if (bolehDisimpan(hasil)) k.repo.simpanHasil(kunci, { digest: v.op.recordDigest, hasil, at: k.kini.toISOString() })
    results.push(hasil)
  }
  k.repo.simpanPerangkat({ ...cek.perangkat, lastSyncAt: k.kini.toISOString() })
  return { ok: true, results }
}
