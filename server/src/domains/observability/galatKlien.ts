// Runtime diagnostics accept only bounded technical categories; no free text.
export interface GalatKlien { jenis: 'error' | 'rejection' | 'boundary'; pesan: string; berkas: string; baris: number; rute: string; fitur: string; versi: string }

const SAFE_ROUTES = new Set(['/', '/home', '/for-you', '/body', '/clinical', '/emr', '/owner', '/chatbot', '/harian', '/health-data'])
// The real superpage URLs use these static aliases; the remainder of the path
// is never included, preserving a useful diagnosis category without identifiers.
const ROUTE_ALIASES = new Map([['/body-exposure', '/body'], ['/clinical-hub', '/clinical'], ['/social', '/for-you'], ['/community', '/for-you'], ['/feed', '/for-you']])
const SAFE_ERRORS = new Set(['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'Error', 'Unknown'])
export function bersihkanGalatKlien(masuk: unknown): GalatKlien | null {
  if (!masuk || typeof masuk !== 'object') return null
  const m = masuk as Record<string, unknown>
  const jenis = m.jenis === 'error' || m.jenis === 'rejection' || m.jenis === 'boundary' ? m.jenis : null
  if (!jenis) return null
  const baris = Number.isInteger(m.baris) && (m.baris as number) >= 0 && (m.baris as number) < 1e7 ? (m.baris as number) : 0
  const route = typeof m.rute === 'string' ? '/' + (m.rute.replace(/^\/?/, '').split(/[/?#]/)[0] ?? '') : '/other'
  return {
    jenis, pesan: typeof m.pesan === 'string' && SAFE_ERRORS.has(m.pesan) ? m.pesan : 'Unknown',
    berkas: '', baris, rute: ROUTE_ALIASES.get(route) ?? (SAFE_ROUTES.has(route) ? route : '/other'), fitur: '',
    versi: typeof m.versi === 'string' && /^\d{1,3}(?:\.\d{1,3}){1,2}$/.test(m.versi) ? m.versi : '',
  }

}

const terakhir: Array<GalatKlien & { at: string; jumlah: number }> = []
let total = 0
export function catatGalatKlien(g: GalatKlien, catat: (b: string) => void = (b) => console.log(b)) {
  const safe = bersihkanGalatKlien(g)
  if (!safe) return
  g = safe
  total++
  const tanda = `${g.jenis}|${g.pesan}|${g.berkas}|${g.baris}|${g.rute}|${g.fitur}|${g.versi}`
  const ada = terakhir.find((x) => `${x.jenis}|${x.pesan}|${x.berkas}|${x.baris}|${x.rute}|${x.fitur}|${x.versi}` === tanda)
  if (ada) { ada.jumlah++; return }
  terakhir.push({ ...g, at: new Date().toISOString(), jumlah: 1 }); if (terakhir.length > 100) terakhir.shift()
  catat(JSON.stringify({ t: new Date().toISOString(), log: 'galat_klien', ...g }))
}
export function ringkasanGalatKlien() { return { total, unik: terakhir.length } }
export function daftarGalatKlien() { return terakhir.slice().reverse() }
export function aturUlangGalatKlien() { terakhir.length = 0; total = 0 }
