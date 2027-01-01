// Runtime diagnostics deliberately send only fixed categories, not arbitrary strings.
import { errorCategory, routeCategory } from '../shared/kernel/ringkasGalat.ts'
export interface LaporanGalat { jenis: 'error' | 'rejection' | 'boundary'; pesan: string; berkas: string; baris: number; rute: string; fitur: string; versi: string }
export const MAKS_LAPORAN_PER_SESI = 5
const releaseVersion = (v: string) => /^\d{1,3}(?:\.\d{1,3}){1,2}$/.test(v) ? v : ''


export function buatPelapor(kirim: (l: LaporanGalat) => void, rute: () => string, versi = '') {
  const terkirim = new Set<string>()
  return (jenis: LaporanGalat['jenis'], pesan: unknown, _berkas = '', baris = 0, _fitur = '') => {
    let route: unknown = '/other'
    try { route = rute() } catch { /* never cascade a telemetry failure */ }
    const l: LaporanGalat = { jenis, pesan: errorCategory(pesan), berkas: '', baris: Number.isInteger(baris) && baris >= 0 && baris < 1e7 ? baris : 0, rute: routeCategory(route), fitur: '', versi: releaseVersion(versi) }
    const tanda = `${l.jenis}|${l.pesan}|${l.berkas}|${l.baris}|${l.rute}|${l.fitur}|${l.versi}`
    if (terkirim.has(tanda) || terkirim.size >= MAKS_LAPORAN_PER_SESI) return false
    terkirim.add(tanda)
    try { kirim(l) } catch { /* telemetri tidak boleh melempar */ }
    return true
  }
}

let lapor: ReturnType<typeof buatPelapor> | null = null
export function laporGalat(jenis: LaporanGalat['jenis'], pesan: unknown, fitur = '') { lapor?.(jenis, pesan, '', 0, fitur) }

export function pasangPelaporGalat(apiBase: string, versi: string) {
  if (lapor || typeof window === 'undefined') return
  const url = `${apiBase}/api/client-errors`
  lapor = buatPelapor((l) => {
    const badan = JSON.stringify(l)
    void fetch(url, { method: 'POST', body: badan, headers: { 'content-type': 'application/json' }, keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => {})
  }, () => location.hash.replace(/^#/, '') || '/', versi)
  window.addEventListener('error', (e) => lapor?.('error', e.error ?? e.message, e.filename, e.lineno))
  window.addEventListener('unhandledrejection', (e) => lapor?.('rejection', e.reason))
}
