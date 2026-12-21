// Fantom CT SINTETIS untuk uji — bukan data pasien, bukan anatomi.
// Pembangkitnya kini tinggal di src/lib/pencitraan/fantomCt.ts, supaya aplikasi
// memakai fantom yang sama untuk tombol "Load a synthetic sample study".
// Berkas ini hanya meneruskan ekspornya, agar uji lama tetap jalan apa adanya.
export { irisanFantom, huFantom, seriFantomCt, CONTOH_FANTOM, type OpsiFantom, type IrisanContoh } from '../../src/lib/pencitraan/fantomCt.ts'
