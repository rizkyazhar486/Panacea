// Permintaan hapus akun dan penarikan persetujuan data kesehatan mandiri (E4). Murni: waktu disuntik.
// Angka masa tunggu disetujui pemilik dan dicatat di governance/RETENTION_POLICY.json. Server berjalan dari
// folder `server/`, jadi salinannya ada di sini; uji/dataAkun.uji.ts gagal bila keduanya berbeda.
import { DAY_MS, planRetention, type AccountDeletionRule, type RetentionPolicy } from '../../retention/domain/retentionPolicy.js'

export const MASA_TUNGGU: AccountDeletionRule = {
  // Bawaannya data disimpan tanpa batas waktu. Ini hanya berlaku bagi orang yang meminta hapus sendiri dan tidak membatalkannya.
  active: true,
  waitDays: 30, approvedBy: 'owner', approvedAt: '2027-01-02',
  decisionRef: 'Keputusan pemilik 2027-01-02: data disimpan tanpa batas waktu kecuali pasien memilih lain; pilihan hapus dijalankan 30 hari setelah diminta; rekam medis, keuangan, dan jejak audit tetap disimpan. Tinjauan penasihat hukum menyusul.',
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

/** Kabar setelah penghapusan selesai. Tanpa nama, angka, atau isi data. */
export function kabarDataDihapus(jenis: JenisPermintaan): { judul: string; isi: string } {
  const tetap = 'Rekam medis, catatan keuangan, dan jejak audit tetap disimpan.'
  return jenis === 'akun'
    ? { judul: 'Akun Anda sudah dihapus', isi: `Akun dan data non-klinis Anda sudah dihapus sesuai permintaan. ${tetap}` }
    : { judul: 'Data kesehatan mandiri sudah dihapus', isi: `Data kesehatan yang Anda catat sendiri sudah dihapus sesuai permintaan. Akun Anda tetap aktif. ${tetap}` }
}
