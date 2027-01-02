// Permintaan hapus akun dan penarikan persetujuan data kesehatan mandiri (E4). Murni: waktu disuntik.
// Angka masa tunggu disetujui pemilik pada 2026-12-22 dan dicatat di governance/RETENTION_POLICY.json. Server berjalan dari
// folder `server/`, jadi salinannya ada di sini; uji/dataAkun.uji.ts gagal bila keduanya berbeda.
import { DAY_MS, planRetention, type AccountDeletionRule, type RetentionPolicy } from '../../retention/domain/retentionPolicy.js'

export const MASA_TUNGGU: AccountDeletionRule = {
  // Mati sampai kebijakan E4 disahkan (EXT-E4-A). Permintaan tetap dicatat; menyalakannya berarti mengubah berkas kebijakan juga.
  active: false,
  waitDays: 30, approvedBy: 'owner', approvedAt: '2026-12-22',
  decisionRef: 'Jawaban pemilik 2026-12-22 (E4 setuju): 30 hari setelah akun dihapus atau persetujuan ditarik; rekam klinis menunggu penasihat hukum',
}

export type JenisPermintaan = 'akun' | 'kesehatan'
export interface Permintaan { dimintaPada: string; email: string; /** Hanya 'kesehatan': data sudah dihapus, tetapi persetujuan tetap ditarik. */ dijalankanPada?: string }
/** userId -> permintaan yang masih berlaku. */
export type DaftarPermintaan = Record<string, Partial<Record<JenisPermintaan, Permintaan>>>

const KEBIJAKAN: RetentionPolicy = {
  schemaVersion: 1, status: 'approved', approvedBy: MASA_TUNGGU.approvedBy, approvedAt: MASA_TUNGGU.approvedAt, decisionRef: MASA_TUNGGU.decisionRef,
  rules: { akun: { maxAgeDays: MASA_TUNGGU.waitDays }, kesehatan: { maxAgeDays: MASA_TUNGGU.waitDays } }, audit: { maxAgeDays: null },
}

export const jatuhTempo = (p: Permintaan) => new Date(Date.parse(p.dimintaPada) + MASA_TUNGGU.waitDays * DAY_MS).toISOString()

/** Permintaan yang masa tunggunya sudah lewat. Tanggal yang rusak tidak pernah dianggap lewat; akun didahulukan dari kesehatan. */
export function yangJatuhTempo(daftar: DaftarPermintaan, now: Date): { userId: string; jenis: JenisPermintaan }[] {
  const baris = (jenis: JenisPermintaan) => Object.entries(daftar)
    .filter(([, p]) => p[jenis] && !p[jenis]!.dijalankanPada)
    .map(([id, p]) => ({ id, createdAt: p[jenis]!.dimintaPada }))
  const r = planRetention({ policy: KEBIJAKAN, data: { akun: baris('akun'), kesehatan: baris('kesehatan') }, audit: [], now })
  if (!r.ok) throw new Error(`retention policy rejected: ${r.errors.join(',')}`)
  const akun = new Set(r.plan.deletions.filter((d) => d.collection === 'akun').map((d) => d.recordId))
  return r.plan.deletions
    .filter((d) => d.collection === 'akun' || !akun.has(d.recordId))
    .map((d) => ({ userId: d.recordId, jenis: d.collection as JenisPermintaan }))
}
