# D8 — Pernyataan pemilik yang masih dibutuhkan

Satu daftar, disusun 26 Desember 2026. Semua pekerjaan teknis D8 yang bisa
dikerjakan tanpa pihak luar sudah selesai: jejak provenance lengkap (670 aset
publik, 2 tanpa jejak) dan atribusinya kini terbaca dari halaman resmi `/legal`
(PR #3582). Yang tersisa hanya yang tidak bisa diputuskan dari dalam repositori.

**Status D8 tetap REPORTED.** Tidak ada aset yang dihapus atau dipindahkan untuk
mengubah hitungan, dan tidak ada asal-usul yang diisi dengan tebakan.

## 1. `public/logo-mark.png`

| | |
|---|---|
| Yang diketahui | Diunggah akun pemilik lewat web GitHub, commit `e3e098316`, 19 Juni 2026. Riwayat itu membuktikan kontribusi, bukan siapa yang membuatnya. |
| Sudah dijawab | 22 Desember 2026: pemilik menyatakan logo PanaceaMed dibuat olehnya sendiri. |
| **Masih dibutuhkan** | **Apakah logo itu memuat ikon, bentuk, atau huruf dari pihak ketiga?** Kalau ya, nama dan lisensinya. Kalau tidak, satu kalimat bahwa seluruhnya karya asli, supaya dapat dicatat di halaman atribusi. |

## 2. `public/media/tutorial-video.mp4`

| | |
|---|---|
| Yang diketahui | Ditambahkan akun pemilik, PR #54, commit `dfc302653`, 11 Juli 2026. |
| Sudah dijawab | 22 Desember 2026: video akan dibuat ulang mengikuti UI terbaru. |
| **Masih dibutuhkan** | Untuk versi barunya: asal gambar, musik, templat dan hurufnya, beserta lisensi masing-masing. Pertanyaan ini hilang dengan sendirinya kalau seluruh isinya dibuat sendiri dan dinyatakan begitu. |

## 3. Fantom ICRP, Publikasi 145 dan 156 — keputusan terbesar

Ini menyangkut 2.772 struktur bernama dan 260 berkas fantom anak yang **sudah
terbit di produksi**.

Kebijakan resmi ICRP menyatakan ICRP memegang hak ciptanya, dan bahan yang
gratis pun tetap perlu izin untuk dipakai ulang. Persetujuan internal pemilik
tanggal 3 Oktober 2026 sudah tercatat, dan itu **bukan izin yang dikeluarkan
ICRP**. Jadi izin menurunkan dan menyebarkan mesh-nya belum terbukti.

**Pilihannya dua, dan ini keputusan pemilik:**

1. Minta izin tertulis dari ICRP yang mencakup derivasi dan redistribusi mesh,
   lewat alamat yang dipublikasikan di halaman kebijakannya. Sesi ini tidak
   menghubungi pihak luar, jadi langkah itu milik pemilik.
2. Ganti fantomnya dengan geometri yang lisensinya jelas. Repositori ini sudah
   memuat dua sumber berlisensi terbuka yang dapat menjadi dasar: geometri
   Visible Human dari University of Denver (CC BY 4.0) dan turunan Z-Anatomy
   (CC BY-SA 4.0). Keduanya dewasa, jadi fantom anak tidak tergantikan begitu
   saja dan perlu sumber anak yang terbuka.

Sampai salah satunya selesai, halaman resmi menyebut izin ini belum terbukti,
dan itu dikunci oleh gerbang `scripts/uji/atribusi-aset-publik.mts`.

## 4. Bukan pernyataan pemilik, tetapi perlu diketahui

Kode komposisi Remotion untuk video berbasis kode tidak ikut disimpan di
repositori, sehingga versi huruf yang benar-benar terpakai pada berkas biner
tidak dapat dibuktikan ulang. Lisensi hurufnya sendiri jelas: Plus Jakarta Sans,
SIL OFL 1.1, terverifikasi terhadap teks lisensi resmi pengembangnya.

## Yang tidak perlu ditanyakan lagi

Pemilik sudah menyetujui inventaris lisensi dan pekerjaan legal internal
PanaceaMed. Jangan meminta pemeriksaan administratif itu diulang. Persetujuan
tersebut tetap bukan bukti bahwa pemegang hak pihak ketiga memberikan hak
distribusi.
