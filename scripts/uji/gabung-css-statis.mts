// Uji penggabungan lapisan CSS statis: positif, negatif, batas.
//
// Yang dijaga di sini adalah KASKADE. Menggabungkan berkas CSS berarti
// menentukan ulang urutan menang-kalah antar-aturan; salah urut satu lapisan
// dan tampilannya berubah tanpa ada yang menyadarinya. Karena itu tiap kasus
// di bawah memeriksa urutan, bukan hanya "berhasil atau tidak".
import assert from 'node:assert/strict'
import { rencanakanGabung, sambungIsi } from '../vite/bundleStaticUiCss.mjs'

const link = (href: string) => `    <link rel="stylesheet" href="${href}" />\n`

// ── Positif: lapisan berurutan digabung, urutannya dipertahankan ───────────
{
  const html =
    '<head>\n' +
    link('./ui-iterations/a-v1.css?v=1') +
    link('./ui-iterations/b-v2.css?v=2') +
    link('./ui-iterations/c-v3.css') +
    '</head>\n'
  const r = rencanakanGabung(html)
  assert.equal(r.gabung, true)
  assert.deepEqual(r.berkas, [
    'ui-iterations/a-v1.css',
    'ui-iterations/b-v2.css',
    'ui-iterations/c-v3.css',
  ], 'urutan kaskade dipertahankan dan query cache-buster dibuang')
  assert.equal((r.html!.match(/rel="stylesheet"/g) ?? []).length, 1, 'tersisa satu tautan')
  assert.ok(r.html!.includes('href="./{{NAMA}}"'))
  assert.ok(!r.html!.includes('a-v1.css'), 'lapisan asal tidak lagi dirujuk')
  assert.ok(!r.html!.includes('c-v3.css'))
}

// Tautan gabungan menempati POSISI tautan PERTAMA, bukan yang terakhir.
//
// Penandanya sengaja diletakkan DI ANTARA kedua lapisan: tanpa itu, menaruh
// tautan gabungan di posisi pertama dan di posisi terakhir menghasilkan HTML
// yang sama, dan ujinya tidak membuktikan apa pun.
{
  const html =
    '<head>\n' +
    '    <title>x</title>\n' +
    link('./ui-iterations/a.css') +
    '    <meta name="penanda-tengah" />\n' +
    link('./ui-iterations/b.css') +
    '    <script src="./nanti.js"></script>\n' +
    '</head>\n'
  const r = rencanakanGabung(html)
  assert.equal(r.gabung, true)
  const iTitle = r.html!.indexOf('<title>')
  const iLink = r.html!.indexOf('{{NAMA}}')
  const iTengah = r.html!.indexOf('penanda-tengah')
  const iScript = r.html!.indexOf('nanti.js')
  assert.ok(iTitle < iLink, 'tautan gabungan tidak boleh naik melewati isi sebelumnya')
  assert.ok(iLink < iTengah, 'tautan gabungan harus di posisi lapisan PERTAMA, bukan yang terakhir')
  assert.ok(iTengah < iScript, 'isi di antara lapisan tetap pada tempatnya')
}

// Stylesheet lain SETELAH blok lapisan tidak menghalangi penggabungan,
// dan tetap berada sesudahnya.
{
  const html =
    '<head>\n' +
    link('./ui-iterations/a.css') +
    link('./ui-iterations/b.css') +
    link('https://fonts.googleapis.com/css2?family=Inter') +
    '</head>\n'
  const r = rencanakanGabung(html)
  assert.equal(r.gabung, true)
  assert.deepEqual(r.berkas, ['ui-iterations/a.css', 'ui-iterations/b.css'])
  assert.ok(r.html!.includes('fonts.googleapis.com'), 'stylesheet luar tidak ikut dibuang')
  assert.ok(r.html!.indexOf('{{NAMA}}') < r.html!.indexOf('fonts.googleapis.com'))
}

// ── Negatif: fail-closed, dan TIDAK menghasilkan html ──────────────────────
// Aturan inti: stylesheet lain yang MENYELIP membatalkan penggabungan.
{
  const html =
    '<head>\n' +
    link('./ui-iterations/a.css') +
    link('./assets/lain.css') +
    link('./ui-iterations/b.css') +
    '</head>\n'
  const r = rencanakanGabung(html)
  assert.equal(r.gabung, false, 'kaskade akan berubah: harus dibatalkan')
  assert.match(r.alasan ?? '', /menyelip/)
  assert.deepEqual(r.berkas, [])
  assert.equal(r.html, undefined, 'pembatalan tidak boleh menghasilkan html')
}

// Berpasangan: html yang sama persis TANPA penyelip justru digabung.
{
  const html =
    '<head>\n' +
    link('./ui-iterations/a.css') +
    link('./ui-iterations/b.css') +
    '</head>\n'
  const r = rencanakanGabung(html)
  assert.equal(r.gabung, true, 'hanya penyelip itu yang membedakan')
}

// Batas: nol dan satu lapisan tidak digabung.
{
  const r = rencanakanGabung('<head>\n</head>\n')
  assert.equal(r.gabung, false)
  assert.match(r.alasan ?? '', /tidak ada lapisan/)
  assert.deepEqual(r.berkas, [])
}
{
  const r = rencanakanGabung('<head>\n' + link('./ui-iterations/a.css') + '</head>\n')
  assert.equal(r.gabung, false, 'satu lapisan: tidak ada perjalanan jaringan yang dihemat')
  assert.match(r.alasan ?? '', /hanya satu lapisan/)
  assert.equal(r.html, undefined)
}
// Batas: tepat dua lapisan adalah jumlah terkecil yang digabung.
{
  const r = rencanakanGabung('<head>\n' + link('./ui-iterations/a.css') + link('./ui-iterations/b.css') + '</head>\n')
  assert.equal(r.gabung, true)
  assert.equal(r.berkas.length, 2)
}

// Negatif: tautan non-stylesheet dan non-CSS tidak pernah ikut terseret.
{
  const html =
    '<head>\n' +
    '    <link rel="modulepreload" href="./ui-iterations/x.js" />\n' +
    '    <link rel="icon" href="./ui-iterations/ikon.png" />\n' +
    link('./ui-iterations/a.css') +
    link('./ui-iterations/b.css') +
    '</head>\n'
  const r = rencanakanGabung(html)
  assert.equal(r.gabung, true)
  assert.deepEqual(r.berkas, ['ui-iterations/a.css', 'ui-iterations/b.css'])
  assert.ok(r.html!.includes('modulepreload'), 'modulepreload tidak disentuh')
  assert.ok(r.html!.includes('rel="icon"'), 'ikon tidak disentuh')
}

// Stylesheet di luar ui-iterations tidak pernah jadi kandidat.
{
  const html = '<head>\n' + link('./assets/a.css') + link('./assets/b.css') + '</head>\n'
  const r = rencanakanGabung(html)
  assert.equal(r.gabung, false)
  assert.match(r.alasan ?? '', /tidak ada lapisan/)
}

// ── sambungIsi: urutan dan penanda asal ────────────────────────────────────
{
  const hasil = sambungIsi([
    { nama: 'ui-iterations/a.css', isi: '  .a{color:red}  ' },
    { nama: 'ui-iterations/b.css', isi: '.b{color:blue}' },
  ])
  assert.ok(hasil.indexOf('.a{color:red}') < hasil.indexOf('.b{color:blue}'), 'urutan isi dipertahankan')
  assert.ok(hasil.includes('/* ui-iterations/a.css */'), 'asal tiap lapisan tercatat')
  assert.ok(hasil.includes('/* ui-iterations/b.css */'))
}
{
  assert.equal(sambungIsi([]), '', 'tidak ada lapisan: tidak ada keluaran')
}

// ── Kontrak: index.html repo ini memang memenuhi syarat gabung ─────────────
{
  const { readFileSync } = await import('node:fs')
  const html = readFileSync('index.html', 'utf8')
  const r = rencanakanGabung(html)
  assert.equal(r.gabung, true, `index.html tidak memenuhi syarat gabung: ${r.alasan}`)
  assert.ok(r.berkas.length >= 10, `lapisan mencurigakan sedikit: ${r.berkas.length}`)
  for (const b of r.berkas) {
    assert.ok(b.startsWith('ui-iterations/'), `berkas di luar ui-iterations ikut terseret: ${b}`)
  }
}

console.log('gabung CSS statis lulus: kaskade dipertahankan, penyelip membatalkan, batas 0/1/2 lapisan benar')
