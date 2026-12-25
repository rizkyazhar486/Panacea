/*
 * DATA KELUAR DARI PERAMBAN — MODE RUMAH SAKIT.
 *
 * Server RS menolak host luar secara bawaan (server/src/domains/observability/egressKeluar.ts), tetapi peramban bisa
 * menghubungi pihak ketiga LANGSUNG tanpa lewat server: unggah gambar ke Cloudinary, pencarian obat dan gen, peta, cuaca.
 * Kebijakan ini ditegakkan peramban sendiri (Content-Security-Policy), bukan dengan menambal fetch, jadi berlaku juga untuk
 * XHR, WebSocket, EventSource, sendBeacon dan pustaka pihak ketiga. Tujuan yang tersisa: asal aplikasi, API yang
 * dikonfigurasi, dan masuk dengan Google.
 *
 * Batas: <meta> CSP hanya bisa memperketat, dan tidak mengatur <img>, <script>, tautan yang diklik, atau unduhan.
 * Pembatasan keluar di jaringan RS tetap diperlukan.
 */
import { resolveApiOrigin } from '../../domains/identity/apiOrigin.ts'

export function kebijakanKeluarRs(api: string): string {
  const tujuan = ["'self'", 'blob:', 'data:']
  if (api) {
    const asal = new URL(api).origin
    tujuan.push(asal, asal.replace(/^http/, 'ws'))
  }
  tujuan.push('https://accounts.google.com/gsi/')
  return `connect-src ${tujuan.join(' ')}; form-action 'self'`
}

const PENANDA = 'data-panacea-keluar-rs'

/** Idempoten. Gagal tertutup: bila tidak bisa dipasang, aplikasi RS tidak dimulai. */
export function pasangKebijakanKeluarRs(
  api = resolveApiOrigin(import.meta.env?.VITE_API_URL as string | undefined, typeof location === 'undefined' ? '' : location.hostname),
): void {
  if (typeof document === 'undefined' || document.querySelector(`meta[${PENANDA}]`)) return
  const meta = document.createElement('meta')
  meta.httpEquiv = 'Content-Security-Policy'
  meta.content = kebijakanKeluarRs(api)
  meta.setAttribute(PENANDA, '')
  document.head?.append(meta)
  if (!document.head || meta.parentNode !== document.head) throw new Error('hospital browser egress policy could not be installed')
}
