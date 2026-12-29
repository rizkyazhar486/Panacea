// Rute HTTP sinkronisasi offline (Project Nusantara). Validasi input + auth + pemetaan galat; aturan ada di service/domain.
import type { Express, Request, RequestHandler, Response } from 'express'
import { dasarSinkronDari } from '../domain/sinkronOffline.js'
import { PERAN_PERANGKAT_KLINIK, terapkanBatch, type AturanRekam, type Perangkat, type RepoSinkron } from '../service/layananSinkron.js'

export interface PenggunaSinkron { id: string; name: string; role: string }

export interface DepRuteSinkron {
  requireAuth: RequestHandler
  repo: RepoSinkron
  aturan: AturanRekam
  daftarPerangkat(userId?: string): Perangkat[]
  daftarRekam(patientId: string): Record<string, any>[]
  /** Draf belum bertanda tangan ditahan dari pembaca pasien, dan tidak bisa terhapus oleh salinannya. */
  rekamUntukPembaca(u: PenggunaSinkron, patientId: string, rekam: Record<string, any>): Record<string, any>
  pulihkanYangDitahan(u: PenggunaSinkron, patientId: string, lama: Record<string, any> | undefined, rekam: Record<string, any>): Record<string, any>
  bolehPasien(u: PenggunaSinkron, patientId: string): boolean
  /** Klinisi pembuat pasien praktik baru (aturan sama dengan POST /api/clinical/patient). */
  bolehBuatPasienBaru(u: PenggunaSinkron, patientId: string): boolean
  masukkanKeTim(patientId: string, userId: string): void
  isOwner(u: PenggunaSinkron): boolean
  audit(u: PenggunaSinkron, aksi: string, target?: string): void
  now(): Date
  newId(prefix: string): string
}

const STATUS: Record<string, number> = { device_unknown: 403, device_revoked: 403, invalid_batch: 400, batch_too_large: 413 }

export function pasangRuteSinkronOffline(app: Express, d: DepRuteSinkron): void {
  const pengguna = (req: Request) => (req as Request & { user: PenggunaSinkron }).user
  const body = (req: Request) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}) as Record<string, any>

  // Daftarkan perangkat klinik. Perangkat terdaftar bisa dicabut dari jarak jauh;
  // perangkat yang dicabut ditolak saat tersambung lagi dan klien menghapus brankas lokalnya.
  app.post('/api/offline-sync/devices', d.requireAuth, (req: Request, res: Response) => {
    const u = pengguna(req)
    if (!PERAN_PERANGKAT_KLINIK.has(u.role)) { d.audit(u, 'offline_sync.device_enroll_refused'); return res.status(403).json({ error: 'clinical_role_required' }) }
    const labelMentah = typeof body(req).label === 'string' ? body(req).label.trim() : ''
    if (!labelMentah || labelMentah.length > 80) return res.status(400).json({ error: 'invalid_label' })
    const aktif = d.daftarPerangkat(u.id).filter((p) => !p.revokedAt)
    if (aktif.length >= 10) return res.status(409).json({ error: 'device_limit_reached' })
    const perangkat: Perangkat = { id: d.newId('dev'), userId: u.id, label: labelMentah, enrolledAt: d.now().toISOString() }
    d.repo.simpanPerangkat(perangkat)
    d.audit(u, 'offline_sync.device_enrolled', perangkat.id)
    return res.status(201).json({ device: perangkat })
  })

  app.get('/api/offline-sync/devices', d.requireAuth, (req: Request, res: Response) => {
    const u = pengguna(req)
    return res.json({ devices: d.daftarPerangkat(u.id) })
  })

  // Status satu perangkat: klien memanggil ini saat tersambung untuk tahu apakah harus menghapus data lokal.
  app.get('/api/offline-sync/devices/:id/status', d.requireAuth, (req: Request, res: Response) => {
    const u = pengguna(req)
    const p = d.repo.ambilPerangkat(String(req.params.id))
    if (!p) return res.status(404).json({ error: 'device_unknown' })
    // Perangkat milik akun lain: dibedakan dari "dicabut" supaya klien tidak menghapus brankas
    // milik akun pertama hanya karena akun lain sedang masuk di peramban yang sama.
    if (p.userId !== u.id) return res.status(403).json({ error: 'device_other_account' })
    return res.json({ revoked: Boolean(p.revokedAt), revokedAt: p.revokedAt ?? null })
  })

  app.post('/api/offline-sync/devices/:id/revoke', d.requireAuth, (req: Request, res: Response) => {
    const u = pengguna(req)
    const p = d.repo.ambilPerangkat(String(req.params.id))
    if (!p) return res.status(404).json({ error: 'device_unknown' })
    if (p.userId !== u.id && !d.isOwner(u)) { d.audit(u, 'offline_sync.device_revoke_refused', p.id); return res.status(403).json({ error: 'forbidden' }) }
    if (!p.revokedAt) {
      d.repo.simpanPerangkat({ ...p, revokedAt: d.now().toISOString(), revokedById: u.id })
      d.audit(u, 'offline_sync.device_revoked', p.id)
    }
    return res.json({ ok: true, device: d.repo.ambilPerangkat(p.id) })
  })

  // Unduh rekam pasien untuk dipakai offline, beserta dasar sinkron (hash kolom SOAP) per rekam.
  app.get('/api/offline-sync/snapshot/:patientId', d.requireAuth, (req: Request, res: Response) => {
    const u = pengguna(req)
    const patientId = String(req.params.patientId)
    if (!d.bolehPasien(u, patientId)) return res.status(403).json({ error: 'no access to this patient record' })
    d.audit(u, 'offline_sync.snapshot', patientId)
    const records = d.daftarRekam(patientId).slice(0, 20).map((r) => d.rekamUntukPembaca(u, patientId, r))
    return res.json({ patientId, records: records.map((r) => ({ record: r, syncBase: dasarSinkronDari(r as { id: string }) })) })
  })

  app.post('/api/offline-sync/batch', d.requireAuth, (req: Request, res: Response) => {
    const u = pengguna(req)
    const b = body(req)
    const deviceId = typeof b.deviceId === 'string' ? b.deviceId : ''
    const r = terapkanBatch({
      repo: d.repo,
      aturan: d.aturan,
      rekamUntukPembaca: (pid, rekam) => d.rekamUntukPembaca(u, pid, rekam),
      pulihkanYangDitahan: (pid, lama, rekam) => d.pulihkanYangDitahan(u, pid, lama, rekam),
      bolehPasien: (pid) => d.bolehPasien(u, pid),
      bolehBuatPasienBaru: (pid) => d.bolehBuatPasienBaru(u, pid),
      masukkanPembuatKeTim: (pid) => d.masukkanKeTim(pid, u.id),
      audit: (aksi, target) => d.audit(u, aksi, target),
      kini: d.now(),
    }, { id: u.id, nama: u.name, klinisi: u.role === 'dokter' }, deviceId, b.ops)
    if (!r.ok) {
      d.audit(u, `offline_sync.batch_refused:${r.error}`, deviceId || undefined)
      return res.status(STATUS[r.error] ?? 400).json({ error: r.error })
    }
    return res.json({ results: r.results })
  })
}
