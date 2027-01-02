# E4 — Perlindungan data pasien: draf keputusan retensi, penghapusan, dan consent

**Status: DRAF UNTUK PERSETUJUAN PEMILIK. Belum disetujui, belum berlaku.**
Dokumen ini bukan nasihat hukum dan tidak menyatakan kepatuhan terhadap regulasi mana pun. Penerapan UU Pelindungan Data Pribadi dan aturan data kesehatan Indonesia pada Panacea harus dikonfirmasi penasihat hukum. Pasal di bagian 6 dibaca dari salinan naskah peraturan pada 2026-12-28 dan tetap perlu dicocokkan penasihat hukum.
**Pemilik menyetujui satu hal (2026-12-22, "E4 setuju"): masa tunggu 30 hari setelah akun dihapus atau persetujuan ditarik, tidak termasuk rekam klinis.** Penghapusan otomatisnya tetap dimatikan.
Kriteria E4 (`governance/ALPHA_ACCEPTANCE_LEDGER.json`): "Tidak ada PHI di log/repo; retensi dan consent sesuai kebijakan". Status ledger: **REPORTED — tidak diubah oleh dokumen ini.**

## 1. Yang sudah ada dan terbukti (fakta dari kode dan gerbang CI)

| Bagian kriteria | Bukti | Cakupan dan batas |
|---|---|---|
| Tanpa PHI di log | `server/uji/logPrivacyHttp.uji.ts` (gerbang `server-validate`): perjalanan klinis tidak menulis nama, email, MRN, teks atau nilai klinis ke log server | Hanya jalur yang diuji; log infrastruktur pihak ketiga (Render/Vercel) di luar jangkauan |
| Tanpa PHI di repo | `scripts/qa/phi-repo-scan.mjs` + `governance/PHI_SCAN_ALLOWLIST.json` (#2577) | Pola yang dikenal; bukan jaminan bebas PHI |
| Consent berbatas waktu atas data lab | `server/src/domains/clinical-records/labFhir.ts`: izin pasien→dokter bernama, `HARI_MAKS = 90`, kedaluwarsa dan pencabutan dihormati (`izinBerlaku`) | Dicabut = berhenti dilihat; baris izin tetap disimpan (lihat 2.3) |
| Pencabutan consent verifikasi (Connect) | `server/src/connect.ts` `tarikPersetujuan`: menghapus data verifikasi dan melepas ikatan nomor; catatan persetujuan disimpan dengan tanggal pencabutan sebagai bukti | Hanya data modul Connect |
| Token sesi dicabut saat logout | `server/src/store.ts` `cabutToken`: hanya hash disimpan, dipangkas setelah token kedaluwarsa | — |
| Audit lab/perawatan tidak dibuang saat melewati batas ukuran | `server/src/store.ts` `arsipkan()`: `labAudit`, `labReviews`, `careReports` yang tergeser dipindah append-only ke `PANACEA_ARCHIVE_DIR/*.jsonl` atau koleksi `arsip_*` (uji `server/uji/arsipKlinis.uji.ts`) | Hanya tiga koleksi itu; audit umum tidak diarsipkan (lihat 2.2) |

## 2. Celah dan keadaannya (diperbarui 2026-12-28)

| # | Celah | Keadaan |
|---|---|---|
| 1 | Hapus akun dan ekspor data oleh pemilik data | **Ada kodenya, penghapusan dimatikan.** `server/src/modules/accountData`: ekspor, permintaan hapus, batal, tarik dan pulihkan persetujuan. Mesin penghapusan menolak bekerja selama `accountDeletion.active` di `governance/RETENTION_POLICY.json` bernilai `false`. Uji: `server/uji/dataAkun.uji.ts` |
| 2 | Audit umum dibuang setelah 5000 entri | **Tertutup di #3544:** entri yang tergeser diarsipkan. Masa simpannya belum diputuskan (D4) |
| 3 | Pencabutan hanya penandaan | **Sebagian.** Menarik persetujuan data kesehatan langsung memutus izin lab dan token perangkat serta menolak data baru. Penghapusan isinya menunggu D6 |
| 4 | Tidak ada pekerjaan retensi terjadwal | **Sebagian.** Hanya untuk penghapusan akun, dan tidak aktif. Rekam klinis tidak disentuh |
| 5 | Cadangan dan arsip tanpa masa simpan | **Terbuka** (D8) |
| 6 | Inventaris tujuan pemrosesan | **Terbuka** (D7). Peta koleksi data ada di `server/src/modules/accountData/domain/petaData.ts`; tujuan dan dasar pemrosesannya belum |
| 7 | Pemberitahuan setelah data dihapus | **Terbuka.** Aplikasi memberi tahu saat permintaan dicatat, tetapi belum mengirim pemberitahuan setelah penghapusan selesai. Wajib ada sebelum penghapusan diaktifkan |
| 8 | Akun anak dan persetujuan orang tua | **Terbuka.** Belum diperiksa di kode |

## 3. Keputusan yang dibutuhkan dari pemilik

Setiap baris menyebut opsi dan usulan bawaan yang **belum berlaku sampai disetujui**.

| # | Keputusan | Opsi | Usulan (belum disetujui) | Bukti untuk menutup |
|---|---|---|---|---|
| D1 | Penanggung jawab pemrosesan dan kontak pelindungan data | nama dan kanal resmi | pemilik menunjuk | nama tercatat di dokumen final |
| D2 | Masa simpan data klinis (rekam, anamnesis, lab, rencana, laporan) | menurut ketentuan rekam medis yang berlaku vs. lebih singkat bila bukan fasilitas layanan | tentukan setelah penasihat hukum menyatakan Panacea berperan sebagai apa | pernyataan hukum tertulis + angka tahun |
| D3 | Masa simpan data swa-catat (seri kesehatan, catatan harian) | selama akun aktif / N bulan setelah tidak aktif | selama akun aktif, hapus N bulan setelah penghapusan akun | angka N disetujui |
| D4 | Masa simpan audit umum dan audit klinis | 5000 entri (saat ini) / berdasarkan waktu | audit klinis diarsipkan sesuai D2; audit umum berdasarkan waktu, bukan jumlah | angka disetujui |
| D5 | Penghapusan akun dan ekspor data | segera / tertunda sekian hari (masa tenang) | permintaan pemilik data dipenuhi dalam batas waktu yang ditetapkan pemilik; pengecualian retensi hukum dicatat | batas waktu disetujui |
| D6 | Perlakuan data yang dicabut/kedaluwarsa | tandai saja / hapus setelah N hari | hapus isi, simpan jejak minimal (siapa, kapan, apa) | angka N disetujui |
| D7 | Inventaris tujuan pemrosesan dan dasar pemrosesan | daftar tujuan + consent terpisah per tujuan | consent terpisah, dapat ditarik, tanpa menahan layanan inti | daftar tujuan disetujui |
| D8 | Cadangan | masa simpan, penghapusan ikut jadwal retensi | cadangan mengikuti D2/D3 | aturan disetujui |

## 4. Pekerjaan teknis

Selesai secara lokal dan teruji: rute hapus dan ekspor akun, penegakan penarikan persetujuan, penghapusan berjadwal dengan jam yang disuntikkan, uji batas 30 hari, dan satu berkas kebijakan yang dicocokkan dengan kode.
Belum: masa simpan arsip audit berbasis waktu, cadangan, pemberitahuan setelah penghapusan, dan persetujuan orang tua. Semuanya menunggu D2, D4, D7, dan D8.

**Mengaktifkan penghapusan** berarti mengubah `active` menjadi `true` di berkas kebijakan dan di `MASA_TUNGGU` (`server/src/modules/accountData/domain/jadwal.ts`), hanya setelah pemilik dan penasihat hukum menyetujui.

## 5. Syarat sebelum E4 boleh berstatus VERIFIED

1. Pemilik menyetujui D1–D8 secara tertulis (tanggal dan nama tercatat di dokumen final).
2. Pernyataan hukum atas D2 tersedia.
3. Mekanisme pada bagian 4 ada, diuji, dan hijau di CI pada SHA yang sama.
4. Gerbang PHI log/repo tetap hijau.

Sampai semuanya terpenuhi E4 tetap **REPORTED**; mengisi bukti sebelum itu akan menjadi klaim tanpa dasar.

## 6. Peraturan yang dibaca (bukan nasihat hukum)

| Peraturan | Isi yang relevan |
|---|---|
| UU 27/2022 | Pasal 4 ayat (2): data kesehatan bersifat spesifik. Pasal 7, 8, 9: hak akses dan salinan, penghapusan, penarikan persetujuan. Pasal 40: pemrosesan dihentikan paling lambat 3 x 24 jam sejak penarikan. Pasal 43 sampai 45: penghapusan, pemusnahan, pemberitahuan |
| PP 33/2026 (pelaksana UU 27/2022), berlaku pertengahan Januari 2027 | Pasal 38: data anak. Pasal 74 dan 75: catatan pemrosesan dan dokumen masa retensi. Pasal 77 dan 78: akses dan salinan. Pasal 82 dan 84: penghapusan dan pemusnahan. Pasal 87 ayat (5): pemberitahuan penghapusan, 3 x 24 jam. Pasal 92: penghentian, 3 x 24 jam. Pasal 120: penilaian dampak |
| Permenkes 24/2022 | Pasal 3: berlaku bagi fasilitas pelayanan kesehatan. Pasal 39 ayat (1): rekam medis elektronik disimpan paling singkat 25 tahun sejak kunjungan terakhir |

PP 33/2026 tidak menyebut batas hari untuk penghapusan itu sendiri dalam bagian yang terbaca. Angka 30 hari adalah keputusan pemilik, bukan angka dari peraturan.
