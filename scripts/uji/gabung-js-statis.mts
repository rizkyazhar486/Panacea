// Uji penggabungan lapisan JS statis: positif, negatif, batas.
//
// Yang dijaga di sini adalah URUTAN EKSEKUSI. Lapisan-lapisan ini saling
// menumpuk kelas dan atribut pada dokumen; menukar dua di antaranya mengubah
// perilaku halaman tanpa satu pun galat. Karena itu tiap kasus memeriksa
// urutan dan posisi, bukan hanya "berhasil atau tidak".
import assert from 'node:assert/strict'
import { rencanakanGabungJs, sambungIsiJs } from '../vite/bundleStaticUiJs.mjs'

const skrip = (src: string) => `    <script defer src="${src}"></script>\n`

// ── Positif: lapisan berurutan digabung, urutannya dipertahankan ───────────
{
  const html =
    '<head>\n' +
    skrip('./ui-iterations/a-v1.js?v=1') +
    skrip('./ui-iterations/b-v2.js?v=2') +
    skrip('./ui-iterations/c-v3.js') +
    '</head>\n'
  const r = rencanakanGabungJs(html)
  assert.equal(r.gabung, true)
  assert.deepEqual(r.berkas, [
    'ui-iterations/a-v1.js',
    'ui-iterations/b-v2.js',
    'ui-iterations/c-v3.js',
  ], 'urutan eksekusi dipertahankan dan query cache-buster dibuang')
  assert.equal((r.html!.match(/<script\b/g) ?? []).length, 1, 'tersisa satu skrip')
  assert.ok(r.html!.includes('src="./{{NAMA}}"'))
  assert.ok(!r.html!.includes('a-v1.js'), 'lapisan asal tidak lagi dirujuk')
  assert.ok(!r.html!.includes('c-v3.js'))
}

// Skrip gabungan menempati POSISI skrip PERTAMA, bukan yang terakhir.
// Penandanya sengaja diletakkan DI ANTARA kedua lapisan: tanpa itu, posisi
// pertama dan posisi terakhir menghasilkan HTML yang sama.
{
  const html =
    '<head>\n' +
    skrip('./ui-iterations/a.js') +
    '    <meta name="penanda-tengah" />\n' +
    skrip('./ui-iterations/b.js') +
    '</head>\n'
  const r = rencanakanGabungJs(html)
  assert.equal(r.gabung, true)
  const iGabung = r.html!.indexOf('{{NAMA}}')
  const iPenanda = r.html!.indexOf('penanda-tengah')
  assert.ok(iGabung < iPenanda, 'skrip gabungan harus menempati posisi skrip pertama')
}

// ── Negatif: skrip LAIN menyelip, penggabungan dibatalkan ──────────────────
{
  const html =
    '<head>\n' +
    skrip('./ui-iterations/a.js') +
    skrip('./assets/index-abc.js') +
    skrip('./ui-iterations/b.js') +
    '</head>\n'
  const r = rencanakanGabungJs(html)
  assert.equal(r.gabung, false, 'tidak boleh memindahkan lapisan melewati skrip lain')
  assert.ok(r.alasan!.includes('menyelip'), r.alasan)
  assert.deepEqual(r.berkas, [])
}

// ── Batas: nol dan satu lapisan tidak digabung ─────────────────────────────
for (const [html, sebab] of [
  ['<head>\n' + skrip('./assets/index-abc.js') + '</head>\n', 'tidak ada lapisan'],
  ['<head>\n' + skrip('./ui-iterations/a.js') + '</head>\n', 'hanya satu lapisan'],
] as const) {
  const r = rencanakanGabungJs(html)
  assert.equal(r.gabung, false, sebab)
  assert.deepEqual(r.berkas, [])
}

// ── Sambungan: tiap lapisan ditutup titik koma dan ditandai asalnya ────────
{
  const isi = sambungIsiJs([
    { nama: 'ui-iterations/a.js', isi: '(() => { window.a = 1 })()' },
    { nama: 'ui-iterations/b.js', isi: '(() => { window.b = 2 })()' },
  ])
  assert.ok(isi.indexOf('/* ui-iterations/a.js */') < isi.indexOf('/* ui-iterations/b.js */'), 'urutan sambungan')
  // Tanpa titik koma, `(` di awal lapisan berikutnya terbaca sebagai pemanggilan.
  assert.match(isi, /window\.a = 1 \}\)\(\)\n;\n/)
  new Function(isi) // melempar bila sambungannya bukan JavaScript yang sah
}

console.log('gabung-js-statis: urutan, posisi, pembatalan dan penutup titik koma OK')
