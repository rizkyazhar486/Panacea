/*
 * DATA KELUAR DARI PERAMBAN — MODE RUMAH SAKIT.
 *
 * Server RS menolak host luar secara bawaan (server/src/domains/observability/egressKeluar.ts), tetapi peramban bisa
 * menghubungi pihak ketiga LANGSUNG tanpa lewat server: unggah gambar ke Cloudinary, pencarian obat dan gen, peta, cuaca.
 * Kebijakan ini ditegakkan peramban sendiri (Content-Security-Policy), bukan dengan menambal fetch, jadi berlaku juga untuk
 * XHR, WebSocket, EventSource, sendBeacon dan pustaka pihak ketiga. Tujuan yang tersisa: asal aplikasi, API yang
 * dikonfigurasi, dan masuk dengan Google.
 *
 * Berkas ini hanya menyusun kebijakannya; pemasangannya di src/app/pasangKebijakanKeluarRs.ts.
 *
 * Batas: <meta> CSP hanya bisa memperketat, dan tidak mengatur <img>, <script>, tautan yang diklik, atau unduhan.
 * Pembatasan keluar di jaringan RS tetap diperlukan.
 */
export function kebijakanKeluarRs(api: string): string {
  const tujuan = ["'self'", 'blob:', 'data:']
  if (api) {
    const asal = new URL(api).origin
    tujuan.push(asal, asal.replace(/^http/, 'ws'))
  }
  tujuan.push('https://accounts.google.com/gsi/')
  return `connect-src ${tujuan.join(' ')}; form-action 'self'`
}
