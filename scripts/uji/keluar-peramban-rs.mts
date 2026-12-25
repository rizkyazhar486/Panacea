import { chk } from './check.mjs'
import { readFileSync } from 'node:fs'
// Mode RS: peramban hanya boleh terhubung ke asal aplikasi, API yang dikonfigurasi, dan masuk Google.
// Penegakannya oleh peramban diuji di scripts/qa/hospital-browser-storage-journey.mjs; di sini isi dan pemasangannya.
type Meta = { httpEquiv?: string; content?: string; parentNode: unknown; attr: Set<string>; setAttribute(n: string): void }
const pasangDokumen = (rusak = false) => {
  const isi: Meta[] = []
  const head = { append(m: Meta) { if (!rusak) { m.parentNode = head; isi.push(m) } } }
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    head,
    createElement: (): Meta => ({ parentNode: null, attr: new Set(), setAttribute(n) { this.attr.add(n) } }),
    querySelector: (s: string) => isi.find((m) => m.attr.has(s.slice(5, -1))) ?? null,
  } })
  return isi
}
const K = await import('../../src/lib/governance/penjagaKeluarRs.ts')
const D = await import('../../src/app/pasangKebijakanKeluarRs.ts')
const T = await import('../../src/lib/governance/transkripKlinisBrowser.ts')

const kebijakan = K.kebijakanKeluarRs('https://api.rs.internal:8443/dasar')
chk('API RS dan WebSocket-nya diizinkan', kebijakan.includes(' https://api.rs.internal:8443 ') && kebijakan.includes(' wss://api.rs.internal:8443 '))
chk('tanpa wildcard atau skema terbuka', !/\*|\shttps?:(\s|;|$)|\swss?:(\s|;|$)/.test(kebijakan))
for (const h of ['cloudinary.com', 'api.fda.gov', 'nominatim', 'open-meteo', 'onrender.com', 'panaceamed.id']) chk(`tidak mengizinkan ${h}`, !kebijakan.includes(h))
chk('API kosong: asal aplikasi saja, tanpa backend publik', K.kebijakanKeluarRs('') === "connect-src 'self' blob: data: https://accounts.google.com/gsi/; form-action 'self'")

const isi = pasangDokumen()
T.padaModeRumahSakit(() => D.pasangKebijakanKeluarRs())
T.catatProfilServer('public')
chk('publik: tidak ada kebijakan dipasang', isi.length === 0)
T.catatProfilServer('hospital')
T.catatProfilServer('hospital')
chk('RS: tepat satu kebijakan, di head', isi.length === 1 && isi[0]!.httpEquiv === 'Content-Security-Policy' && isi[0]!.content!.startsWith("connect-src 'self'"))
pasangDokumen(true)
let gagal = ''
try { D.pasangKebijakanKeluarRs('') } catch (e) { gagal = (e as Error).message }
chk('gagal tertutup bila tidak terpasang', gagal.includes('could not be installed'))
const masuk = readFileSync(new URL('../../src/app/pasangPenjagaRs.ts', import.meta.url), 'utf8')
chk('kedua entri aplikasi memasangnya sebelum modul lain', masuk.includes('padaModeRumahSakit(() => pasangKebijakanKeluarRs())') && ['main.tsx', 'app/nusantaraMain.tsx'].every((f) => /^import '\.\/(app\/)?pasangPenjagaRs'/m.test(readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8').split('\n').find((l) => l.startsWith('import')) ?? '')))
