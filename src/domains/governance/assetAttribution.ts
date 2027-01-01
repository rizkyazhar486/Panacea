// Atribusi aset publik untuk halaman resmi (/legal).
//
// Syarat D8: "Setiap aset publik punya sumber, lisensi, dan atribusi terbaca dari
// halaman resmi". Jejaknya sudah ada di repositori: empat belas berkas kredit di
// public/. Yang belum ada adalah halaman resmi yang bisa dibuka pengguna; hanya
// bodyexposure/provenance.html yang tertaut dari aplikasi (CanonicalBody).
//
// Halaman ini TIDAK menyalin isi berkas kredit. Isinya diambil saat dibuka, jadi
// teksnya tidak bisa basi dan tidak ada transkripsi yang bisa salah. Daftar di
// bawah hanya menyebut berkasnya; gerbang scripts/uji/atribusi-aset-publik.mts
// gagal bila ada berkas kredit di public/ yang tidak disebut di sini.

export interface AssetCreditFile {
  /** Jalur relatif terhadap public/, tanpa garis miring di depan. */
  readonly path: string
  /** Nama kelompok aset, sebagaimana pengguna mengenalinya. */
  readonly label: string
  /** Apa yang dicakup berkas itu, satu kalimat. */
  readonly covers: string
}

export const ASSET_CREDIT_FILES: readonly AssetCreditFile[] = [
  { path: 'anatomy/CREDITS.txt', label: 'Atlas anatomi', covers: 'Bundel turunan Z-Anatomy dan garis keturunan BodyParts3D di baliknya.' },
  { path: 'atlas/CREDITS.txt', label: 'Atlas organ', covers: 'Model dan citra atlas organ.' },
  { path: 'bodyexposure/CREDITS.txt', label: 'Tubuh komputasional', covers: 'Fantom ICRP, atlas janin, dan geometri Visible Human.' },
  { path: 'cardio/CREDITS.txt', label: 'Kardiovaskular', covers: 'Aset jantung dan pembuluh darah.' },
  { path: 'home/CREDITS.txt', label: 'Beranda', covers: 'Citra dan model di layar beranda.' },
  { path: 'images/ASSET_SOURCES.md', label: 'Gambar antarmuka', covers: 'Berkas SVG di antarmuka, dengan penulis dan commit awalnya.' },
  { path: 'landing/CREDITS.txt', label: 'Halaman muka', covers: 'Aset halaman muka publik.' },
  { path: 'media/ASSET_SOURCES.md', label: 'Video', covers: 'Video berbasis kode dan tipografi yang dipakainya.' },
  { path: 'molecules/CREDITS.txt', label: 'Molekul', covers: 'Struktur molekul dan sumbernya.' },
  { path: 'molekul/PROVENANCE.json', label: 'Molekul (indeks)', covers: 'Indeks asal-usul struktur molekul dalam bentuk JSON.' },
  { path: 'organs/CREDITS.txt', label: 'Organ', covers: 'Citra WebP per organ, termasuk turunan thumb.' },
  { path: 'organs-atlas/CREDITS.txt', label: 'Organ (atlas)', covers: 'Lapisan atlas organ.' },
  { path: 'scale/CREDITS.txt', label: 'Skala', covers: 'Aset penjelajah skala, dari organisme sampai atom.' },
  { path: 'struktur/CREDITS.txt', label: 'Struktur', covers: 'Aset struktur anatomi.' },
  { path: 'bodyexposure/dataset-inspection/fetal-parcels/PROVENANCE.md', label: 'Parsel janin', covers: 'Parsel atlas MRI janin, dengan revisi terpin dan sidik SHA256-nya.' },
  { path: 'bodyexposure/dataset-inspection/fetal-parcels/mri/PROVENANCE.md', label: 'MRI janin', covers: 'Citra MRI janin dari atlas yang sama.' },
  { path: 'edukasi/koroner/PROVENANCE.txt', label: 'Edukasi koroner', covers: 'Lembar edukasi koroner dan kode QR yang dibuat di repositori ini.' },
  { path: 'prometheus/arena/PROVENANCE.md', label: 'Arena Prometheus', covers: 'Potret vektor yang dibuat sendiri di repositori ini.' },
  { path: 'vendor/molstar/LICENSE', label: 'Mol* (pustaka)', covers: 'Pustaka penampil struktur molekul yang ikut dikirim ke peramban.' },
  { path: 'vendor/rdkit/LICENSE', label: 'RDKit (pustaka)', covers: 'Pustaka kimia yang ikut dikirim ke peramban.' },
]

/** Halaman atribusi yang berdiri sendiri, tertaut dari layar tubuh. */
export const PROVENANCE_PAGE = 'bodyexposure/provenance.html'

export interface AttributionGap {
  readonly asset: string
  readonly known: string
  readonly needed: string
}

// Celah yang TIDAK ditutup dengan tebakan. Angkanya harus sama dengan
// governance/PUBLIC_ASSET_PROVENANCE_BASELINE.json (tanpaJejak), dan dikunci uji.
export const ATTRIBUTION_GAPS: readonly AttributionGap[] = [
  {
    asset: 'logo-mark.png',
    known: 'Diunggah akun pemilik lewat web GitHub pada 19 Juni 2026.',
    needed: 'Pernyataan pemilik bahwa ini karya asli, dan apakah memuat ikon atau huruf pihak ketiga.',
  },
  {
    asset: 'media/tutorial-video.mp4',
    known: 'Ditambahkan akun pemilik pada 11 Juli 2026.',
    needed: 'Asal pembuatan video dan hak atas gambar, musik, templat dan hurufnya.',
  },
]

// Izin yang belum terbukti, dinyatakan apa adanya di halaman resmi. Menyebut
// persetujuan internal pemilik sebagai lisensi akan menjadi klaim palsu.
export const UNVERIFIED_PERMISSIONS = [
  {
    subject: 'Fantom ICRP (Publikasi 145 dan 156)',
    state:
      'ICRP memegang hak ciptanya dan bahan gratisnya pun perlu izin untuk dipakai ulang, jadi izin turunan dan redistribusi mesh belum terbukti.',
    recorded: 'Persetujuan internal pemilik tercatat 3 Oktober 2026, dan itu bukan izin yang dikeluarkan ICRP.',
    policy: 'https://www.icrp.org/page.asp?id=5',
  },
] as const
