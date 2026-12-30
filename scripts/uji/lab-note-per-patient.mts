// Catatan komunikasi hasil lab harus milik SATU baris. Sebelumnya satu state dipakai semua baris: catatan pasien A
// muncul di baris pasien B dan ikut TERKIRIM sebagai catatan B. Tes ini menjalankan komponen halaman yang asli
// (state dan handler sungguhan) dengan React mini di bawah, tanpa DOM; hanya API dan komponen tetangga yang ditiru.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'esbuild'

type El = { type: unknown; props: Record<string, unknown> }
type Sent = { id: string; body: { to: string; expectedStatus: string; communication?: { channel: string; note: string } } }
interface Uji { records: unknown[]; sent: Sent[]; fail: boolean }

// Setiap komponen memegang state-nya sendiri menurut posisi dan key-nya, seperti React; yang tidak lagi dirender kehilangan state-nya.
const REACT = `
const simpanan = new Map()
let slots = [], i = 0, pending = [], hidup = new Set()
const same = (a, b) => a && b && a.length === b.length && a.every((x, n) => Object.is(x, b[n]))
export const useState = (init) => { const n = i++, s = slots; if (!(n in s)) s[n] = typeof init === 'function' ? init() : init
  return [s[n], (v) => { s[n] = typeof v === 'function' ? v(s[n]) : v }] }
export const useRef = (v) => { const n = i++; return (slots[n] ??= { current: v }) }
export const useMemo = (f, d) => { const n = i++; if (!same(slots[n]?.d, d)) slots[n] = { d, v: f() }; return slots[n].v }
export const useCallback = (f, d) => useMemo(() => f, d)
export const useEffect = (f, d) => { const n = i++; if (!same(slots[n]?.d, d)) { slots[n] = { d }; pending.push(f) } }
export const Fragment = 'fragment'
export const jsx = (type, props, key) => ({ type, props, key })
export const jsxs = jsx
const uraikan = (n, jalur) => {
  if (Array.isArray(n)) return n.map((x, k) => uraikan(x, jalur + '/' + (x?.key ?? k)))
  if (!n || typeof n !== 'object' || !('props' in n)) return n
  if (typeof n.type !== 'function') return { ...n, props: { ...n.props, children: uraikan(n.props.children, jalur + '/' + n.type) } }
  const id = jalur + '/' + n.type.name
  hidup.add(id); if (!simpanan.has(id)) simpanan.set(id, [])
  slots = simpanan.get(id); i = 0
  return uraikan(n.type(n.props), id)
}
export const render = (C) => { hidup = new Set(); const tree = uraikan(jsx(C, {}), ''); for (const id of simpanan.keys()) if (!hidup.has(id)) simpanan.delete(id)
  const run = pending; pending = []; run.forEach((f) => f()); return tree }
`
const TIRUAN: Record<string, string> = {
  'react-router-dom': `export const Link = 'link'`,
  '../../components/Prosa': `export const Prosa = 'prosa'`,
  '../../components/clinical/StaffIntakeForm': `export const StaffIntakeForm = 'intake'`,
  '../../components/clinical/OwnerStaffPanel': `export const OwnerStaffPanel = 'owner'`,
  '../../domains/clinical-monitoring': `export const MonitoringPanel = 'monitoring'`,
  '../../domains/clinical-safety': `export const StaffConcernPanel = 'concern'`,
  '../../domains/referrals': `export const ReferralPanel = 'referral'`,
  '../../shared/adaptive': `export const AdaptiveTabs = 'tabs', SearchableSelect = 'select', useAdaptive = () => ({ isDesktop: false })`,
  '../../lib/store': `export const useStore = () => ({ account: { role: 'dokter', isOwner: false } })`,
  '../../lib/api': `export const backendEnabled = true
    export class GalatApi extends Error {}
    export const api = {
      labResultsList: async () => ({ results: structuredClone(globalThis.__uji.records) }),
      labResultAdvance: async (id, body) => { globalThis.__uji.sent.push({ id, body }); if (globalThis.__uji.fail) throw new GalatApi('stale-status')
        for (const r of globalThis.__uji.records) if (r.id === id) r.status = body.to },
    }`,
}
const tiruan: Plugin = {
  name: 'tiruan',
  setup(b) {
    b.onResolve({ filter: /^react(\/jsx-runtime)?$/ }, () => ({ path: 'react', namespace: 'tiruan' }))
    b.onResolve({ filter: /.*/ }, (a) => (a.path in TIRUAN && a.importer.endsWith('LabResultReview.tsx') ? { path: a.path, namespace: 'tiruan' } : undefined))
    b.onLoad({ filter: /.*/, namespace: 'tiruan' }, (a) => ({ contents: a.path === 'react' ? REACT : TIRUAN[a.path], loader: 'js' }))
  },
}
const out = await build({
  absWorkingDir: fileURLToPath(new URL('../../', import.meta.url)),
  stdin: { contents: `export { LabResultReview } from './src/pages/clinical/LabResultReview'; export { render } from 'react'`, resolveDir: fileURLToPath(new URL('../../', import.meta.url)), loader: 'ts' },
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: { '.css': 'empty' }, plugins: [tiruan], logLevel: 'silent',
})
const { LabResultReview, render } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].contents).toString('base64')}`) as { LabResultReview: unknown; render: (c: unknown) => unknown }

const rekam = (id: string, patientId: string) => ({
  id, patientId, status: 'reviewed', trail: [], item: { name: 'Kalium', value: 4.1, unit: 'mmol/L', collectedAt: '2026-10-01T00:00:00Z' },
  provenance: { source: 'lab-intake', recordedBy: 'u', recordedAt: '2026-10-01T02:00:00Z' },
})
const uji: Uji = { records: [rekam('lr-a', 'pasien-a'), rekam('lr-b', 'pasien-b')], sent: [], fail: false }
;(globalThis as unknown as { __uji: Uji }).__uji = uji
;(globalThis as unknown as { window: unknown }).window = { setTimeout: () => 0, clearTimeout: () => {} }

const semua = (n: unknown): El[] => Array.isArray(n) ? n.flatMap(semua) : n && typeof n === 'object' && 'props' in n ? [n as El, ...semua((n as El).props.children)] : []
const teks = (n: unknown): string => Array.isArray(n) ? n.map(teks).join('') : typeof n === 'string' || typeof n === 'number' ? String(n) : n && typeof n === 'object' && 'props' in n ? teks((n as El).props.children) : ''
const tunggu = () => new Promise((r) => setTimeout(r, 0))
const baris = (pasien: string) => {
  const li = semua(render(LabResultReview)).find((e) => e.type === 'li' && teks(e).includes(pasien))
  assert.ok(li, `baris ${pasien} tampil`)
  const isi = semua(li); const cari = (t: string) => isi.find((e) => e.type === t)
  return { catatan: cari('input')?.props, saluran: cari('select')?.props, tombol: isi.find((e) => e.type === 'button' && teks(e).includes('Record communication'))?.props }
}
const ubah = (p: Record<string, unknown> | undefined, value: string) => { assert.ok(p); (p.onChange as (e: unknown) => void)({ target: { value } }) }
const tekan = async (p: Record<string, unknown> | undefined) => { assert.ok(p); (p.onClick as () => void)(); await tunggu(); await tunggu() }

render(LabResultReview); await tunggu()
assert.equal(baris('pasien-a').tombol?.disabled, true, 'tanpa catatan, tombol nonaktif')

// Menulis di baris A tidak boleh mengubah baris B.
ubah(baris('pasien-a').catatan, 'Catatan milik pasien A')
ubah(baris('pasien-a').saluran, 'phone')
assert.equal(baris('pasien-a').catatan?.value, 'Catatan milik pasien A')
assert.equal(baris('pasien-a').tombol?.disabled, false)
assert.equal(baris('pasien-b').catatan?.value, '', 'catatan A tidak boleh muncul di baris B')
assert.equal(baris('pasien-b').saluran?.value, '', 'saluran A tidak boleh terbawa ke baris B')
assert.equal(baris('pasien-b').tombol?.disabled, true, 'baris B belum punya catatan, jadi belum bisa dikirim')

// Kalaupun handler B terpanggil, tidak ada catatan pasien A yang terkirim.
await tekan(baris('pasien-b').tombol)
assert.deepEqual(uji.sent, [], 'tidak ada yang terkirim untuk pasien B')

// Masing-masing baris mengirim catatannya sendiri; draf baris lain tetap utuh.
ubah(baris('pasien-b').catatan, 'Catatan milik pasien B')
assert.equal(baris('pasien-b').tombol?.disabled, true, 'cara menghubungi tidak diandaikan: harus dipilih dulu')
ubah(baris('pasien-b').saluran, 'in-person')
await tekan(baris('pasien-b').tombol)
assert.deepEqual(uji.sent, [{ id: 'lr-b', body: { to: 'communicated', expectedStatus: 'reviewed', communication: { channel: 'in-person', note: 'Catatan milik pasien B' } } }])
assert.equal(baris('pasien-a').catatan?.value, 'Catatan milik pasien A', 'menyimpan B tidak menghapus draf A')

// Gagal simpan: draf tidak hilang. Berhasil: draf dibersihkan.
uji.fail = true
await tekan(baris('pasien-a').tombol)
assert.equal(baris('pasien-a').catatan?.value, 'Catatan milik pasien A', 'gagal simpan tidak menghapus draf')
uji.fail = false
await tekan(baris('pasien-a').tombol)
assert.deepEqual(uji.sent[2], { id: 'lr-a', body: { to: 'communicated', expectedStatus: 'reviewed', communication: { channel: 'phone', note: 'Catatan milik pasien A' } } })
console.log('lab-note-per-patient OK')
