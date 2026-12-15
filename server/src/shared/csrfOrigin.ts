// Penjaga CSRF untuk sesi berbasis cookie.
//
// Cookie sesi `pmd_session` memakai SameSite=None di produksi (frontend dan API beda origin), jadi peramban
// IKUT mengirimnya pada permintaan lintas situs. CORS tidak menghentikan "simple request" (POST tanpa badan,
// form, text/plain): server tetap menjalankan aksinya, hanya responsnya yang tidak bisa dibaca penyerang.
// Aplikasi resmi selalu mengirim Authorization: Bearer, sehingga aturan di bawah tidak menyentuhnya.
//
// Aturan (hanya untuk metode yang mengubah keadaan, dan hanya bila otentikasi datang dari cookie):
//   - ada header Origin -> harus termasuk daftar origin yang diizinkan;
//   - tanpa Origin tetapi Sec-Fetch-Site = cross-site/same-site -> ditolak;
//   - tanpa keduanya (klien non-peramban, mis. curl dengan cookie curian) -> lolos: itu bukan CSRF.
import type { Request, Response, NextFunction } from 'express'

const METODE_AMAN = new Set(['GET', 'HEAD', 'OPTIONS'])

export interface PermintaanCsrf {
  method: string
  authorization?: string
  adaCookieSesi: boolean
  origin?: string
  secFetchSite?: string
}

export type PutusanCsrf = { ok: true } | { ok: false; alasan: 'origin_not_allowed' | 'cross_site_without_origin' }

export function putuskanCsrf(p: PermintaanCsrf, originDiizinkan: readonly string[]): PutusanCsrf {
  if (METODE_AMAN.has(p.method.toUpperCase())) return { ok: true }
  if (/^Bearer\s+\S/.test(p.authorization ?? '')) return { ok: true }
  if (!p.adaCookieSesi) return { ok: true }
  const origin = (p.origin ?? '').trim()
  if (origin) return originDiizinkan.includes(origin) ? { ok: true } : { ok: false, alasan: 'origin_not_allowed' }
  const situs = (p.secFetchSite ?? '').trim().toLowerCase()
  if (situs === 'cross-site' || situs === 'same-site') return { ok: false, alasan: 'cross_site_without_origin' }
  return { ok: true }
}

export function penjagaCsrf(originDiizinkan: readonly string[], namaCookie: string, catat?: (req: Request, alasan: string) => void) {
  return (req: Request, res: Response, next: NextFunction) => {
    const putusan = putuskanCsrf({
      method: req.method,
      authorization: req.headers.authorization,
      adaCookieSesi: typeof req.cookies?.[namaCookie] === 'string' && req.cookies[namaCookie].length > 0,
      origin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
      secFetchSite: typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : undefined,
    }, originDiizinkan)
    if (putusan.ok) return next()
    catat?.(req, putusan.alasan)
    res.status(403).json({ error: 'csrf_refused', reason: putusan.alasan })
  }
}
