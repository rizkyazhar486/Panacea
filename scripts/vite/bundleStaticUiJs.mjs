import { createHash } from 'node:crypto'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Menggabungkan lapisan JS statis `ui-iterations/*.js` menjadi SATU berkas
 * ter-hash pada hasil build, dan menulis ulang `dist/index.html` agar hanya
 * merujuk berkas itu. Pasangan dari bundleStaticUiCss.mjs, dengan alasan yang
 * sama dan satu alasan tambahan yang terukur.
 *
 * KENAPA. Lima <script defer> terpisah adalah lima permintaan di jalur muat
 * pertama, dan gzip bekerja per berkas: tiap berkas membawa kamusnya sendiri,
 * sehingga lima lapisan yang mirip satu sama lain tidak pernah saling
 * memampatkan. Diukur pada hasil build repositori ini: 9.669 byte gzip bila
 * terpisah, 8.055 byte bila disambung -- 1.614 byte hilang tanpa satu baris
 * pun dihapus, ditambah empat perjalanan jaringan yang tidak perlu.
 *
 * SUMBER TIDAK DISENTUH. Seperti pada CSS, berkas di `public/ui-iterations/`
 * tetap terpisah dan server dev tetap memuat semuanya apa adanya; penggabungan
 * hanya terjadi pada artefak di `dist/`.
 *
 * URUTAN EKSEKUSI DIPERTAHANKAN PERSIS: lapisan disambung menurut urutan
 * kemunculan <script>-nya, dan skrip gabungan menempati posisi skrip pertama.
 * Bila ada skrip LAIN yang menyelip di antaranya, penggabungan DIBATALKAN --
 * menggabungkan dalam keadaan itu akan memindahkan lapisan melewati skrip lain
 * dan mengubah perilaku halaman. Tiap lapisan juga ditutup `;` saat disambung,
 * karena berkas yang berakhir tanpa titik koma akan membaca `(` di awal
 * lapisan berikutnya sebagai pemanggilan.
 */

const POLA_SKRIP = /[ \t]*<script\b[^>]*\bsrc="[^"]*"[^>]*>\s*<\/script>[ \t]*\r?\n?/g

const ambilSrc = (tag) => {
  const m = tag.match(/\bsrc="([^"]*)"/)
  return m ? m[1] : null
}

const adalahLapisanUi = (src) => typeof src === 'string' && src.includes('ui-iterations/') && src.includes('.js')

/**
 * Murni: tanpa fs, jaringan, atau jam.
 *
 * @returns {{ gabung: boolean, alasan?: string, berkas: string[], html?: string }}
 *   `berkas` adalah path relatif dist menurut urutan eksekusi. `html` hanya ada
 *   bila penggabungan boleh dilakukan; `{{NAMA}}` di dalamnya adalah tempat
 *   nama berkas gabungan disisipkan setelah hash isinya diketahui.
 */
export function rencanakanGabungJs(html) {
  const cocok = [...html.matchAll(POLA_SKRIP)]
  const lapisan = []
  for (const m of cocok) {
    if (adalahLapisanUi(ambilSrc(m[0]))) lapisan.push(m)
  }
  if (lapisan.length === 0) return { gabung: false, alasan: 'tidak ada lapisan ui-iterations', berkas: [] }
  if (lapisan.length === 1) return { gabung: false, alasan: 'hanya satu lapisan; tidak ada yang digabung', berkas: [] }

  const indeksPertama = cocok.indexOf(lapisan[0])
  const indeksTerakhir = cocok.indexOf(lapisan[lapisan.length - 1])
  for (let i = indeksPertama; i <= indeksTerakhir; i += 1) {
    if (!adalahLapisanUi(ambilSrc(cocok[i][0]))) {
      return {
        gabung: false,
        alasan: `skrip lain menyelip di antara lapisan ui-iterations: ${ambilSrc(cocok[i][0])}`,
        berkas: [],
      }
    }
  }

  const berkas = lapisan.map((m) => ambilSrc(m[0]).split(/[?#]/)[0].replace(/^\.?\//, ''))

  let keluar = ''
  let kursor = 0
  for (let i = 0; i < lapisan.length; i += 1) {
    const m = lapisan[i]
    keluar += html.slice(kursor, m.index)
    if (i === 0) keluar += '    <script defer src="./{{NAMA}}"></script>\n'
    kursor = m.index + m[0].length
  }
  keluar += html.slice(kursor)

  return { gabung: true, berkas, html: keluar }
}

/** Murni: menyambung isi menurut urutan, tiap lapisan ditutup titik koma. */
export function sambungIsiJs(bagian) {
  return bagian.map(({ nama, isi }) => `/* ${nama} */\n${isi.trim()}\n;\n`).join('\n')
}

/**
 * Jalankan penggabungan pada direktori hasil build. Dipanggil berurutan dari
 * plugin yang sama dengan penggabungan CSS, bukan sebagai plugin tersendiri:
 * `closeBundle` dijalankan Rollup secara paralel.
 *
 * @returns {{ digabung: boolean, alasan?: string, nama?: string, bytes?: number, lapisan?: number }}
 */
export function gabungJsStatisDiDist(outDir) {
  const indexPath = join(outDir, 'index.html')
  if (!existsSync(indexPath)) return { digabung: false, alasan: 'index.html tidak ada' }
  const html = readFileSync(indexPath, 'utf8')
  const rencana = rencanakanGabungJs(html)
  if (!rencana.gabung) return { digabung: false, alasan: rencana.alasan }

  const bagian = []
  for (const rel of rencana.berkas) {
    const p = join(outDir, rel)
    if (!existsSync(p)) return { digabung: false, alasan: `${rel} tidak ada di ${outDir}` }
    bagian.push({ nama: rel, isi: readFileSync(p, 'utf8') })
  }

  const isi = sambungIsiJs(bagian)
  const hash = createHash('sha256').update(isi).digest('hex').slice(0, 8)
  const nama = `ui-iterations/panacea-ui-runtime-${hash}.js`
  writeFileSync(join(outDir, nama), isi, 'utf8')
  writeFileSync(indexPath, rencana.html.replace('{{NAMA}}', nama), 'utf8')

  for (const rel of rencana.berkas) {
    try { unlinkSync(join(outDir, rel)) } catch { /* biarkan bila terkunci */ }
  }
  return { digabung: true, nama, bytes: Buffer.byteLength(isi, 'utf8'), lapisan: rencana.berkas.length }
}
