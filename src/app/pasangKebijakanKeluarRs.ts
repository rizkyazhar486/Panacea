// Memasang kebijakan data keluar mode RS (lihat src/lib/governance/penjagaKeluarRs.ts) pada dokumen ini.
import { resolveApiOrigin } from '../domains/identity/apiOrigin.ts'
import { kebijakanKeluarRs } from '../lib/governance/penjagaKeluarRs.ts'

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
