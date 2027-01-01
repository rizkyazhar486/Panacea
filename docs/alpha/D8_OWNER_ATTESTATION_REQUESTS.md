# D8 — Permintaan atestasi untuk Product Owner

**Status: D8 tetap REPORTED.** Dokumen ini tidak mengubah ledger dan **bukan** pernyataan kepemilikan atau lisensi. Pernyataan kepemilikan hanya sah bila ditulis dan ditandatangani pemilik; AI tidak membuatnya (aturan di `docs/alpha/D8_PUBLIC_ASSET_PROVENANCE_GAPS.md`).

Tersisa satu aset tanpa jejak provenance (`governance/PUBLIC_ASSET_PROVENANCE_BASELINE.json`). Di bawah ini fakta yang **dapat diamati mesin** untuk aset itu, pertanyaan yang hanya bisa dijawab pemilik, dan kolom jawaban yang sengaja kosong. Hash di bawah dijaga `scripts/qa/d8-attestation-facts.test.mjs`: bila berkas berubah, tes gagal dan atestasi harus diulang untuk berkas yang baru.

Reproduksi fakta: `sha256sum public/logo-mark.png public/media/tutorial-video.mp4`.

---

## Permintaan 1 — `public/logo-mark.png`

| Fakta teramati | Nilai |
|---|---|
| Ukuran | 19.867 byte; PNG 442 × 441 |
| SHA-256 | `e2509054be68890ca0aa142bb7eb68f55e9c4eaadd9f059f6e11bdf942852601` |
| Metadata tertanam | Blok XMP hanya berisi `tiff:Orientation = 1`. **Tidak ada** nama pencipta, hak cipta, atau lisensi di dalam berkas |
| Riwayat git | Satu commit: `e3e098316`, akun `rizkyazhar486`, 2026-06-19, pesan "Add files via upload" (diunggah lewat web GitHub) |
| Dipakai | 6 berkas `src/` (10 kemunculan): logo merek, kartu bagikan, notifikasi; juga ikon situs |

Yang **tidak** dapat dibuktikan dari repositori: siapa yang membuat karya ini dan atas dasar hak apa ia dipakai.

**Pertanyaan untuk pemilik**
1. Siapa pencipta logo ini (orang atau entitas), dan kapan dibuat?
2. Apa dasar hak Anda untuk memakainya dan mendistribusikannya secara publik (karya sendiri, kontrak kerja, lisensi pihak ketiga)?
3. Apakah ada unsur pihak ketiga di dalamnya (ikon, huruf, ilustrasi yang berlisensi)?
4. Teks atribusi apa yang harus ditampilkan, jika ada?

| Jawaban pemilik | |
|---|---|
| Pencipta / asal | ______________________________ |
| Dasar hak / lisensi | ______________________________ |
| Unsur pihak ketiga (ya/tidak, sebutkan) | ______________________________ |
| Teks atribusi | ______________________________ |
| Nama, jabatan, tanggal, tanda tangan | ______________________________ |

---

## Permintaan 2 — tertutup karena berkasnya diganti

Berkas lama (`b13d8fbb…`, 11.347.057 byte, dengan trek audio yang asalnya tidak tercatat) diganti pada 2027-01-01 atas persetujuan pemilik. `public/media/tutorial-video.mp4` sekarang adalah rekaman layar aplikasi tanpa audio, dibuat oleh `scripts/media/record-tutorial.mjs`: 3.971.716 byte, SHA-256 `83f9ff9daa606743d7f00c451a921cf402ae687f2c6ab5e96a16dfba38863d08`. Sumber dan lisensi tiap unsurnya ada di `public/media/ASSET_SOURCES.md`. Logo yang terlihat di dalamnya tetap mengikuti Permintaan 1.

---

## Setelah pemilik menjawab (pekerjaan engineering, bukan keputusan)

1. Catat jawaban yang ditandatangani di `public/media/ASSET_SOURCES.md` (video) dan berkas kredit untuk logo, mengutip pernyataan pemilik apa adanya.
2. Bila ada atribusi, tampilkan di halaman resmi (`public/bodyexposure/provenance.html` atau halaman aplikasi) dan tambahkan ke gerbang atribusi.
3. Hapus entri yang tertutup dari `governance/PUBLIC_ASSET_PROVENANCE_BASELINE.json` (baseline hanya boleh menyusut). `scripts/qa/d8-attestation-facts.test.mjs` sengaja gagal begitu daftar itu tidak lagi sama dengan aset di dokumen ini; perbarui atau hapus permintaan yang sudah terjawab dan tesnya dalam PR yang sama.
4. Perbarui bukti ledger; **D8 baru boleh VERIFIED** bila syarat di `D8_PUBLIC_ASSET_PROVENANCE_GAPS.md` terpenuhi seluruhnya, termasuk verifikasi lisensi CC0-1.0 atlas janin dan ICRP terhadap sumber primer, dan halaman atribusi yang menamai sumber.

## Di luar cakupan inventaris D8, tetapi terlihat

Beberapa berkas kode merujuk video yang di-host di luar repositori (mis. `src/lib/peregangan.ts` dan `src/lib/teknikLari.ts` yang memuat URL `https://d8j0ntlcm91z4.cloudfront.net/...mp4`). Inventaris D8 hanya mengukur `public/`, jadi video itu tidak tercakup. Syarat lisensinya (asal-usul dan hak pakai konten yang dihasilkan) perlu dicatat terpisah bila D8 akan diperluas.
