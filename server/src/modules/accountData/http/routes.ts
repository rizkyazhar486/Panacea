// Hak pemilik atas datanya sendiri (E4): salinan data, hapus akun, dan penarikan persetujuan data kesehatan mandiri.
// Semua rute memakai sesi saja; tidak ada id akun di jalur atau isi permintaan, jadi tidak ada data orang lain yang dapat diminta.
import type { Express, Request, RequestHandler } from 'express'
import type { User } from '../../../store.js'
import { jatuhTempo, MASA_TUNGGU, type JenisPermintaan, type Permintaan } from '../domain/jadwal.js'

export interface DepDataAkun {
  requireAuth: RequestHandler
  limiter: RequestHandler
  currentUser: (req: Request) => User | undefined
  isOwner: (u: User) => boolean
  profilInstitusi: () => boolean
  permintaan: (userId: string) => Partial<Record<JenisPermintaan, Permintaan>>
  catat: (u: User, jenis: JenisPermintaan, now: Date) => unknown
  batalkan: (u: User, jenis: JenisPermintaan) => boolean
  ditahan: (u: User) => Record<string, number>
  ekspor: (u: User) => Record<string, unknown>
  /** Rekam klinis dan data Connect milik pemanggil, sudah disaring seperti pada layar pasien. */
  eksporTambahan: (u: User) => Record<string, unknown>
  catatAudit: (u: User, aksi: string) => void
  kabari: (u: User, judul: string, isi: string) => void
  now: () => Date
}

/** Jalur yang MENAMBAH data kesehatan mandiri. Membaca, mengunduh, dan menghapus tetap boleh setelah persetujuan ditarik. */
export function menambahDataKesehatan(method: string, path: string, createToken = true): boolean {
  const p = path.replace(/\/+$/, '').toLowerCase()
  if (method === 'GET' || method === 'HEAD') return createToken && p === '/api/health-profile/webhook-token'
  if (method !== 'PUT' && method !== 'POST' && method !== 'PATCH') return false
  return /^\/api\/(health-profile|health-series|lab-log|ringkasan)(\/|$)/.test(p)
}

export function pasangRuteDataAkun(app: Express, d: DepDataAkun): void {
  // Dipasang sebelum rute data kesehatan: satu tempat, sehingga rute baru di bawah awalan yang sama ikut terjaga.
  app.use((req, res, next) => {
    if (!menambahDataKesehatan(req.method, req.path, req.query.create !== '0')) return next()
    const u = d.currentUser(req)
    if (u && d.permintaan(u.id).kesehatan) { res.status(403).json({ error: 'health_consent_withdrawn' }); return }
    next()
  })

  const akun = (req: Request) => (req as Request & { user: User }).user
  const status = (u: User) => {
    const p = d.permintaan(u.id)
    const satu = (x?: Permintaan) => x ? { dimintaPada: x.dimintaPada, jatuhTempo: jatuhTempo(x), ...(x.dijalankanPada ? { dijalankanPada: x.dijalankanPada } : {}) } : null
    return { penghapusanAktif: MASA_TUNGGU.active, masaTungguHari: MASA_TUNGGU.waitDays, hapusAkun: satu(p.akun), persetujuanKesehatanDitarik: satu(p.kesehatan), ditahan: d.ditahan(u) }
  }
  const halangan = (u: User) => d.isOwner(u) ? 'owner_account' : d.profilInstitusi() && u.role !== 'pasien' ? 'account_managed_by_institution' : null

  app.get('/api/account/data', d.requireAuth, (req, res) => {
    const u = akun(req)
    res.json({ ...status(u), tidakDapatDihapusSendiri: halangan(u) })
  })

  app.get('/api/account/export', d.limiter, d.requireAuth, (req, res) => {
    const u = akun(req)
    d.catatAudit(u, 'account.exported')
    res.setHeader('Cache-Control', 'private, no-store')
    res.json({
      format: 'panaceamed-account-export', versi: 1, dibuatPada: d.now().toISOString(),
      ...d.ekspor(u), ...d.eksporTambahan(u),
      tidakDisertakan: [
        'Token sesi dan token kiriman perangkat (rahasia, bukan data).',
        'Draf dokter yang belum disahkan.',
        'Hasil lab dan rujukan dari modul klinis: buka layarnya, karena aksesnya diatur per rekam.',
        'Data pasien lain yang Anda tangani sebagai tenaga kesehatan.',
        'Paket dan tagihan institusi: lihat di halaman Billing.',
        'Jejak audit keamanan.',
      ],
    })
  })

  app.post('/api/account/deletion', d.limiter, d.requireAuth, (req, res) => {
    const u = akun(req)
    const alasan = halangan(u)
    if (alasan) { res.status(409).json({ error: alasan }); return }
    if ((req.body as { konfirmasi?: unknown })?.konfirmasi !== 'HAPUS') { res.status(400).json({ error: 'confirmation_required' }); return }
    const baru = !d.permintaan(u.id).akun
    d.catat(u, 'akun', d.now())
    if (baru) d.kabari(u, 'Permintaan hapus akun dicatat', MASA_TUNGGU.active
      ? `Data non-klinis dihapus setelah ${MASA_TUNGGU.waitDays} hari. Anda dapat membatalkannya di Pengaturan sebelum itu.`
      : 'Belum ada yang dihapus. Penghapusan dijalankan setelah kebijakannya disahkan. Anda dapat membatalkannya di Pengaturan.')
    res.status(baru ? 202 : 200).json(status(u))
  })
  app.delete('/api/account/deletion', d.requireAuth, (req, res) => {
    const u = akun(req)
    if (!d.batalkan(u, 'akun')) { res.status(404).json({ error: 'no_pending_deletion' }); return }
    res.json(status(u))
  })

  app.post('/api/account/health-consent/withdraw', d.limiter, d.requireAuth, (req, res) => {
    const u = akun(req)
    const baru = !d.permintaan(u.id).kesehatan
    d.catat(u, 'kesehatan', d.now())
    res.status(baru ? 202 : 200).json(status(u))
  })
  app.post('/api/account/health-consent/restore', d.limiter, d.requireAuth, (req, res) => {
    const u = akun(req)
    if (!d.batalkan(u, 'kesehatan')) { res.status(404).json({ error: 'consent_not_withdrawn' }); return }
    res.json(status(u))
  })
}
