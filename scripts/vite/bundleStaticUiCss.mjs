import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Menggabungkan lapisan CSS statis `ui-iterations/*.css` menjadi SATU berkas
 * ter-hash pada hasil build, dan menulis ulang `dist/index.html` agar hanya
 * merujuk berkas itu.
 *
 * KENAPA HANYA SAAT BUILD. Tiga belas <link> terpisah di <head> adalah tiga
 * belas permintaan yang memblokir render: peramban tidak menggambar apa pun
 * sampai yang terakhir tiba, dan di jaringan lambat biayanya didominasi
 * jumlah perjalanan, bukan jumlah byte. Di pengembangan, lapisan terpisah
 * justru yang membuatnya bisa dibaca dan disunting satu per satu -- jadi
 * berkas sumber di `public/ui-iterations/` tidak disentuh sama sekali dan
 * server dev tetap memuat ketiga belasnya apa adanya. Penggabungan hanya
 * terjadi pada artefak di `dist/`.
 *
 * URUTAN KASKADE DIPERTAHANKAN PERSIS: berkas disambung menurut urutan
 * kemunculan <link>-nya, dan tautan gabungan menempati posisi tautan pertama.
 * Bila ada stylesheet LAIN yang menyelip di antaranya, penggabungan DIBATALKAN
 * -- menggabungkan dalam keadaan itu akan diam-diam memindahkan lapisan
 * melewati satu sama lain dan mengubah tampilan.
 */

const POLA_LINK = /[ \t]*<link\b[^>]*\brel="stylesheet"[^>]*>[ \t]*\r?\n?/g

const ambilHref = (tag) => {
  const m = tag.match(/\bhref="([^"]*)"/)
  return m ? m[1] : null
}

const adalahLapisanUi = (href) => typeof href === 'string' && href.includes('ui-iterations/') && href.includes('.css')

/**
 * Murni: tanpa fs, jaringan, atau jam.
 *
 * @returns {{ gabung: boolean, alasan?: string, berkas: string[], html?: string }}
 *   `berkas` adalah path relatif dist menurut urutan kaskade. `html` hanya ada
 *   bila penggabungan boleh dilakukan; `{{NAMA}}` di dalamnya adalah tempat
 *   nama berkas gabungan disisipkan setelah hash isinya diketahui.
 */
export function rencanakanGabung(html) {
  const cocok = [...html.matchAll(POLA_LINK)]
  const lapisan = []
  for (const m of cocok) {
    const href = ambilHref(m[0])
    if (adalahLapisanUi(href)) lapisan.push({ m, href })
  }
  if (lapisan.length === 0) return { gabung: false, alasan: 'tidak ada lapisan ui-iterations', berkas: [] }
  if (lapisan.length === 1) return { gabung: false, alasan: 'hanya satu lapisan; tidak ada yang digabung', berkas: [] }

  const indeksPertama = cocok.indexOf(lapisan[0].m)
  const indeksTerakhir = cocok.indexOf(lapisan[lapisan.length - 1].m)
  for (let i = indeksPertama; i <= indeksTerakhir; i += 1) {
    if (!adalahLapisanUi(ambilHref(cocok[i][0]))) {
      return {
        gabung: false,
        alasan: `stylesheet lain menyelip di antara lapisan ui-iterations: ${ambilHref(cocok[i][0])}`,
        berkas: [],
      }
    }
  }

  const berkas = lapisan.map(({ href }) => href.split(/[?#]/)[0].replace(/^\.?\//, ''))

  // Bangun ulang HTML: tautan pertama jadi penanda, sisanya dibuang.
  let keluar = ''
  let kursor = 0
  for (let i = 0; i < lapisan.length; i += 1) {
    const { m } = lapisan[i]
    keluar += html.slice(kursor, m.index)
    if (i === 0) keluar += '    <link rel="stylesheet" href="./{{NAMA}}" />\n'
    kursor = m.index + m[0].length
  }
  keluar += html.slice(kursor)

  return { gabung: true, berkas, html: keluar }
}

/** Murni: menyambung isi menurut urutan, dengan penanda asal tiap lapisan. */
export function sambungIsi(bagian) {
  return bagian.map(({ nama, isi }) => `/* ${nama} */\n${isi.trim()}\n`).join('\n')
}

/**
 * Jalankan penggabungan pada direktori hasil build.
 *
 * Bukan plugin tersendiri: hook `closeBundle` dijalankan Rollup secara
 * PARALEL, jadi plugin terpisah akan berlomba dengan peminifikasi lapisan --
 * ia sempat menghapus berkas yang sedang dibaca peminifikasi. Dipanggil
 * berurutan dari satu plugin, urutannya pasti: minify tiap lapisan, lalu
 * sambung, lalu tulis ulang index.html, lalu buang lapisan yang sudah tidak
 * dirujuk siapa pun.
 *
 * @returns {{ digabung: boolean, alasan?: string, nama?: string, bytes?: number, lapisan?: number }}
 */
export function gabungCssStatisDiDist(outDir) {
  const indexPath = join(outDir, 'index.html')
  if (!existsSync(indexPath)) return { digabung: false, alasan: 'index.html tidak ada' }
  const html = readFileSync(indexPath, 'utf8')
  const rencana = rencanakanGabung(html)
  if (!rencana.gabung) return { digabung: false, alasan: rencana.alasan }

  const bagian = []
  for (const rel of rencana.berkas) {
    const p = join(outDir, rel)
    if (!existsSync(p)) return { digabung: false, alasan: `${rel} tidak ada di ${outDir}` }
    bagian.push({ nama: rel, isi: readFileSync(p, 'utf8') })
  }

  const isi = sambungIsi(bagian)
  const hash = createHash('sha256').update(isi).digest('hex').slice(0, 8)
  const nama = `ui-iterations/panacea-ui-stack-${hash}.css`
  writeFileSync(join(outDir, nama), isi, 'utf8')
  writeFileSync(indexPath, rencana.html.replace('{{NAMA}}', nama), 'utf8')

  // Lapisan asal tidak lagi dirujuk siapa pun di dist.
  for (const rel of rencana.berkas) {
    try { unlinkSync(join(outDir, rel)) } catch { /* biarkan bila terkunci */ }
  }
  return { digabung: true, nama, bytes: Buffer.byteLength(isi, 'utf8'), lapisan: rencana.berkas.length }
}
