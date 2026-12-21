// Seri contoh sintetis: dibangkitkan dari rumus, lalu dibaca kembali oleh
// pengurai DICOM dan penyusun volume yang sama dengan berkas unggahan. Kalau
// uji ini lulus, tombol "Load a synthetic sample study" punya volume nyata
// untuk di-ray-cast, bukan sekadar tombol yang tidak menampilkan apa-apa.
import assert from 'node:assert/strict'
import { seriFantomCt, huFantom, CONTOH_FANTOM } from '../../src/lib/pencitraan/fantomCt'
import { bacaDicom, urutkanSeri, nilaiDi } from '../../src/lib/dicom'
import { buatVolumeMpr } from '../../src/lib/dicomMpr'

const irisan = seriFantomCt(CONTOH_FANTOM)
assert.equal(irisan.length, 48, 'seri contoh harus 48 irisan')
assert.ok(irisan.every((x) => /^fantom-sintetis-\d{3}\.dcm$/.test(x.nama)), 'nama irisan harus bernomor')

// Setiap irisan harus lewat pengurai sungguhan, bukan jalur khusus uji.
const citra = []
for (const x of irisan) {
  const hasil = bacaDicom(x.isi)
  assert.ok(hasil.ok, `irisan ${x.nama} harus terurai: ${hasil.ok ? '' : hasil.alasan}`)
  citra.push(hasil.data)
}
assert.equal(citra[0].modalitas, 'CT', 'modalitas harus CT, supaya jendela HU bersumber dipakai')
assert.equal(citra[0].kolom, 64)
assert.equal(citra[0].baris, 64)

// Volume harus tersusun dengan jarak voxel fisik yang benar.
const volume = buatVolumeMpr(urutkanSeri(citra.map((c) => ({ citra: c }))).map((x) => x.citra))
assert.ok(volume.ok, `volume harus tersusun: ${volume.ok ? '' : volume.alasan}`)
assert.equal(volume.volume.kolom, 64)
assert.equal(volume.volume.baris, 64)
assert.equal(volume.volume.kedalaman, 48)

// Tiga penanda HU: udara di sudut, jaringan lunak di tepi elipsoid, tulang di tengah.
const tengah = citra[Math.floor(citra.length / 2)]
assert.equal(nilaiDi(tengah, 0, 0), -1000, 'sudut irisan tengah harus udara -1000 HU')
assert.equal(nilaiDi(tengah, 32, 32), 900, 'pusat irisan tengah harus tulang 900 HU')
assert.equal(huFantom(32, 32, 24, CONTOH_FANTOM), 900, 'rumus dan piksel harus sepakat di pusat')
assert.equal(huFantom(0, 0, 24, CONTOH_FANTOM), -1000, 'rumus dan piksel harus sepakat di sudut')

// Ada jaringan lunak 40 HU di antara keduanya, jadi volumenya tidak hanya dua nilai.
let adaLunak = false
for (let x = 0; x < 64 && !adaLunak; x++) if (huFantom(x, 32, 24, CONTOH_FANTOM) === 40) adaLunak = true
assert.ok(adaLunak, 'harus ada voxel jaringan lunak 40 HU')

// Irisan pertama dan terakhir harus beda posisi, supaya urutannya bermakna.
const pertama = citra[0].posisiPasien, terakhir = citra[citra.length - 1].posisiPasien
assert.ok(pertama && terakhir && pertama[2] !== terakhir[2], 'posisi z irisan pertama dan terakhir harus berbeda')

console.log('fantom-ct-contoh: 48 irisan sintetis terurai, volume 64x64x48 tersusun, penanda HU cocok OK')
