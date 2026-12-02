// Uji prefetch rute: positif, negatif, batas, dan kontrak anti-melenceng.
//
// Aturan yang ditegakkan di sini mengikuti CLAUDE.md §3.1: tiap aturan
// penolakan punya kasus penerima yang hanya berbeda pada kondisi itu, dan tiap
// penolakan dibuktikan TIDAK menimbulkan efek samping -- bukan sekadar "tidak
// melempar galat".
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import {
  pathDariHref,
  buatPrefetcher,
  hematDataAktif,
  pasangPrefetchTautan,
  prefetchSaatSenggang,
} from '../../src/lib/prefetchRute.ts'
import { PETA_PREFETCH_RUTE } from '../../src/lib/petaPrefetchRute.gen.ts'
import { ekstrakPeta, render } from '../bangun/gen-peta-prefetch.mjs'

const AKAR = resolve(process.cwd())

// ── pathDariHref ───────────────────────────────────────────────────────────
// Positif: bentuk href yang benar-benar dipakai HashRouter.
assert.equal(pathDariHref('#/emr'), '/emr')
assert.equal(pathDariHref('/#/emr'), '/emr')
assert.equal(pathDariHref('http://localhost:5173/#/emr'), '/emr')
assert.equal(pathDariHref('https://panaceamed.id/#/clinical-hub?tab=lab'), '/clinical-hub')

// Negatif: tiap bentuk ditolak dengan null, bukan ditebak.
assert.equal(pathDariHref('/emr'), null, 'path tanpa pagar bukan rute di HashRouter')
assert.equal(pathDariHref('https://example.com/emr'), null, 'tautan luar tidak pernah jadi rute')
assert.equal(pathDariHref('#bagian'), null, 'jangkar dalam halaman bukan rute')
assert.equal(pathDariHref('mailto:a@b.c'), null)
assert.equal(pathDariHref(null), null)
assert.equal(pathDariHref(undefined), null)
assert.equal(pathDariHref(123), null)
assert.equal(pathDariHref({}), null)
assert.equal(pathDariHref(''), null)

// Batas: akar, pagar kosong, garis miring di ujung.
assert.equal(pathDariHref('#/'), '/')
assert.equal(pathDariHref('#'), null, 'pagar tanpa path bukan rute')
assert.equal(pathDariHref('#/emr/'), '/emr', 'garis miring di ujung dinormalkan')
assert.equal(pathDariHref('#/emr?a=1#b'), '/emr')

// ── prefetchPath: positif + pemuat dipanggil tepat sekali ──────────────────
const buatPeta = (jejak: string[]) => ({
  '/emr': () => { jejak.push('/emr'); return Promise.resolve({}) },
  '/chatbot': () => { jejak.push('/chatbot'); return Promise.resolve({}) },
})

{
  const jejak: string[] = []
  const p = buatPrefetcher({ peta: buatPeta(jejak) })
  assert.equal(p.prefetchPath('/emr'), 'dimuat')
  assert.deepEqual(jejak, ['/emr'], 'pemuat dipanggil tepat sekali')
  assert.deepEqual(p.sudahDimuat(), ['/emr'])
}

// Berpasangan: hanya kondisi "sudah pernah" yang berbeda.
{
  const jejak: string[] = []
  const p = buatPrefetcher({ peta: buatPeta(jejak) })
  assert.equal(p.prefetchPath('/emr'), 'dimuat')
  assert.equal(p.prefetchPath('/emr'), 'duplikat', 'panggilan kedua ditolak')
  assert.deepEqual(jejak, ['/emr'], 'duplikat TIDAK memanggil pemuat lagi')
}

// ── Negatif: tiap penolakan + bukti tanpa efek samping ─────────────────────
{
  const jejak: string[] = []
  const p = buatPrefetcher({ peta: buatPeta(jejak) })
  assert.equal(p.prefetchPath('/rute-yang-tidak-ada'), 'tak-dikenal')
  assert.equal(p.prefetchPath('emr'), 'tak-valid', 'path harus diawali garis miring')
  assert.equal(p.prefetchPath(''), 'tak-valid')
  assert.equal(p.prefetchPath(null), 'tak-valid')
  assert.equal(p.prefetchPath(undefined), 'tak-valid')
  assert.equal(p.prefetchPath(42), 'tak-valid')
  assert.equal(p.prefetchPath({}), 'tak-valid')
  // Path yang menyerupai properti bawaan Object tetap ditolak.
  assert.equal(p.prefetchPath('/hasOwnProperty'), 'tak-dikenal')
  assert.equal(p.prefetchPath('/constructor'), 'tak-dikenal')
  assert.equal(p.prefetchPath('/__proto__'), 'tak-dikenal')
  assert.deepEqual(jejak, [], 'tidak satu pun penolakan memanggil pemuat')
  assert.deepEqual(p.sudahDimuat(), [], 'penolakan tidak mencatat apa pun')
}

// Nilai bukan-fungsi di dalam peta ditolak, bukan dipanggil.
// Ini aturan yang benar-benar menyaring: pasangannya di bawah hanya berbeda
// pada jenis nilainya, dan yang satu diterima sementara yang lain ditolak.
{
  const jejak: string[] = []
  const p = buatPrefetcher({
    peta: {
      '/teks': 'bukan fungsi' as unknown as () => Promise<unknown>,
      '/nol': null as unknown as () => Promise<unknown>,
      '/angka': 7 as unknown as () => Promise<unknown>,
      '/fungsi': () => { jejak.push('/fungsi'); return Promise.resolve({}) },
    },
  })
  assert.equal(p.prefetchPath('/teks'), 'tak-dikenal')
  assert.equal(p.prefetchPath('/nol'), 'tak-dikenal')
  assert.equal(p.prefetchPath('/angka'), 'tak-dikenal')
  assert.deepEqual(jejak, [], 'nilai bukan-fungsi tidak pernah dipanggil')
  assert.deepEqual(p.sudahDimuat(), [], 'nilai bukan-fungsi tidak dicatat sebagai dimuat')
  assert.equal(p.prefetchPath('/fungsi'), 'dimuat', 'hanya jenis nilainya yang berbeda')
  assert.deepEqual(jejak, ['/fungsi'])
}

// Hemat data: penerimaan dan penolakan hanya berbeda pada bendera itu.
{
  const jejak: string[] = []
  const hemat = buatPrefetcher({ peta: buatPeta(jejak), hematData: true })
  assert.equal(hemat.prefetchPath('/emr'), 'hemat-data')
  assert.deepEqual(jejak, [], 'hemat data tidak mengunduh apa pun')

  const jejak2: string[] = []
  const biasa = buatPrefetcher({ peta: buatPeta(jejak2), hematData: false })
  assert.equal(biasa.prefetchPath('/emr'), 'dimuat')
  assert.deepEqual(jejak2, ['/emr'])
}

assert.equal(hematDataAktif({ connection: { saveData: true } }), true)
assert.equal(hematDataAktif({ connection: { saveData: false } }), false)
assert.equal(hematDataAktif({ connection: {} }), false)
assert.equal(hematDataAktif({}), false)
assert.equal(hematDataAktif(null), false)
assert.equal(hematDataAktif(undefined), false)

// Pemuat yang gagal tidak boleh menjatuhkan navigasi.
{
  const p = buatPrefetcher({ peta: { '/a': () => { throw new Error('gagal sinkron') } } })
  assert.equal(p.prefetchPath('/a'), 'dimuat', 'pemuat yang melempar tetap tercatat, tidak menjatuhkan pemanggil')
}
{
  const p = buatPrefetcher({ peta: { '/a': () => Promise.reject(new Error('gagal jaringan')) } })
  assert.equal(p.prefetchPath('/a'), 'dimuat')
}

// ── prefetchHref ───────────────────────────────────────────────────────────
{
  const jejak: string[] = []
  const p = buatPrefetcher({ peta: buatPeta(jejak) })
  assert.equal(p.prefetchHref('#/emr'), 'dimuat')
  assert.equal(p.prefetchHref('/emr'), 'tak-valid', 'tautan dokumen bukan rute')
  assert.equal(p.prefetchHref('https://example.com'), 'tak-valid')
  assert.equal(p.prefetchHref('#/tidak-ada'), 'tak-dikenal')
  assert.deepEqual(jejak, ['/emr'])
}

// ── pasangPrefetchTautan: delegasi dokumen ─────────────────────────────────
{
  const terpasang: Record<string, ((e: unknown) => void)[]> = {}
  const dokumenPalsu = {
    addEventListener(nama: string, fn: (e: unknown) => void) {
      ;(terpasang[nama] ??= []).push(fn)
    },
    removeEventListener(nama: string, fn: (e: unknown) => void) {
      terpasang[nama] = (terpasang[nama] ?? []).filter((f) => f !== fn)
    },
  }
  const jejak: string[] = []
  const p = buatPrefetcher({ peta: buatPeta(jejak) })
  const lepas = pasangPrefetchTautan({ dokumen: dokumenPalsu as unknown as Document, prefetcher: p })

  assert.deepEqual(Object.keys(terpasang).sort(), ['focusin', 'pointerover', 'touchstart'])

  const tautan = { getAttribute: (n: string) => (n === 'href' ? '#/emr' : null) }
  const sasaran = { closest: (sel: string) => (sel === 'a[href]' ? tautan : null) }
  terpasang.pointerover[0]({ target: sasaran })
  assert.deepEqual(jejak, ['/emr'], 'pointer masuk tautan rute memicu prefetch')

  // Negatif: target di luar tautan, dan target tanpa closest, tidak memicu apa pun.
  terpasang.pointerover[0]({ target: { closest: () => null } })
  terpasang.pointerover[0]({ target: null })
  terpasang.pointerover[0]({})
  terpasang.pointerover[0]({ target: { nodeType: 3 } })
  assert.deepEqual(jejak, ['/emr'], 'tidak ada unduhan tambahan dari target bukan-tautan')

  lepas()
  assert.deepEqual(terpasang.pointerover, [], 'pendengar dilepas saat dibongkar')
  assert.deepEqual(terpasang.focusin, [])
  assert.deepEqual(terpasang.touchstart, [])
}

// ── prefetchSaatSenggang: batas ditegakkan ─────────────────────────────────
{
  const jejak: string[] = []
  const peta: Record<string, () => Promise<unknown>> = {}
  const urut: string[] = []
  for (let i = 0; i < 10; i += 1) {
    const path = `/r${i}`
    urut.push(path)
    peta[path] = () => { jejak.push(path); return Promise.resolve({}) }
  }
  const p = buatPrefetcher({ peta })
  prefetchSaatSenggang(p, urut, 6, (cb) => cb())
  assert.equal(jejak.length, 6, 'tepat sejumlah batas, bukan semuanya')
  assert.deepEqual(jejak, ['/r0', '/r1', '/r2', '/r3', '/r4', '/r5'], 'urutan pemakaian dihormati')
}
{
  const jejak: string[] = []
  const p = buatPrefetcher({ peta: buatPeta(jejak) })
  prefetchSaatSenggang(p, ['/emr'], 0, (cb) => cb())
  assert.deepEqual(jejak, [], 'batas 0 tidak mengunduh apa pun')
  prefetchSaatSenggang(p, [], 6, (cb) => cb())
  assert.deepEqual(jejak, [], 'daftar kosong tidak mengunduh apa pun')
}
{
  // Batas lebih besar dari daftar: berhenti di akhir daftar, tidak melempar.
  const jejak: string[] = []
  const p = buatPrefetcher({ peta: buatPeta(jejak) })
  prefetchSaatSenggang(p, ['/emr', '/chatbot'], 99, (cb) => cb())
  assert.deepEqual(jejak, ['/emr', '/chatbot'])
}
{
  // Path tak dikenal tidak menghabiskan jatah batas.
  const jejak: string[] = []
  const p = buatPrefetcher({ peta: buatPeta(jejak) })
  prefetchSaatSenggang(p, ['/x', '/y', '/emr'], 1, (cb) => cb())
  assert.deepEqual(jejak, ['/emr'], 'jatah hanya terpakai oleh yang benar-benar diunduh')
}

// ── Kontrak: peta yang dihasilkan tidak boleh melenceng dari main.tsx ──────
{
  const sumber = readFileSync(join(AKAR, 'src', 'main.tsx'), 'utf8')
  const { peta } = ekstrakPeta(sumber)
  const diharapkan = render(peta)
  const sekarang = readFileSync(join(AKAR, 'src', 'lib', 'petaPrefetchRute.gen.ts'), 'utf8')
  assert.equal(
    sekarang,
    diharapkan,
    'petaPrefetchRute.gen.ts usang -- jalankan: node scripts/bangun/gen-peta-prefetch.mjs',
  )
  assert.ok(peta.size > 100, `peta rute mencurigakan kecil: ${peta.size}`)
}

// Tiap kunci adalah path rute, dan tiap modul yang dirujuk benar-benar ada.
{
  const kunci = Object.keys(PETA_PREFETCH_RUTE)
  assert.ok(kunci.length > 100, `peta rute mencurigakan kecil: ${kunci.length}`)
  for (const k of kunci) assert.ok(k.startsWith('/'), `kunci bukan path rute: ${k}`)
  assert.equal(new Set(kunci).size, kunci.length, 'tidak boleh ada kunci ganda')

  const isi = readFileSync(join(AKAR, 'src', 'lib', 'petaPrefetchRute.gen.ts'), 'utf8')
  const ext = ['.ts', '.tsx', '/index.ts', '/index.tsx']
  let diperiksa = 0
  for (const m of isi.matchAll(/import\("([^"]+)"\)/g)) {
    const spesifier = m[1]
    const dasar = resolve(join(AKAR, 'src', 'lib'), spesifier)
    assert.ok(
      ext.some((e) => existsSync(dasar + e)) || existsSync(dasar),
      `modul yang dirujuk peta prefetch tidak ada: ${spesifier}`,
    )
    diperiksa += 1
  }
  assert.equal(diperiksa, kunci.length, 'tiap kunci harus punya satu import yang terperiksa')
}

console.log(`prefetch rute lulus: ${Object.keys(PETA_PREFETCH_RUTE).length} rute terpeta, penolakan fail-closed, batas senggang ditegakkan`)
