# Mode RS: transkrip klinis tidak tertinggal di peramban

Status: kontrol aplikasi, diuji lokal dengan data sintetis. **Belum diverifikasi di staging RS.**
Bukan pernyataan siap dipakai dengan data pasien.

## Yang dilakukan

Di mode rumah sakit, percakapan klinis di `/chatbot` (Anamnesis Assistant / Eden):

| Jalur | Mode publik | Mode RS |
|---|---|---|
| Riwayat sesi per pasien (`ph_<pasien>`) | dibaca dan ditulis | tidak dibaca, tidak ditulis |
| `chats` di state tersimpan (`panaceamed.state.v3`) | ditulis | transkrip baru tidak ditulis |
| Ekspor `.txt` | diizinkan | ditolak di dalam fungsi ekspor (tombol juga disembunyikan) |
| Ganti pasien | percakapan tetap | percakapan sementara dibuang |
| Logout / login akun lain | percakapan tetap | percakapan sementara dibuang |
| Muat ulang / restart peramban | transkrip muncul lagi | tidak muncul |

Kode: `src/lib/governance/transkripKlinisBrowser.ts`, dipakai oleh `src/lib/store.tsx` dan
`src/pages/clinical/Chatbot.tsx`.

SOAP/EMR manual tidak berubah dan tetap tersimpan ke server saat AI lokal mati. Klien AI di
peramban hanya memanggil backend sendiri; backend profil RS tidak pernah memilih AI publik.

## Cara mengaktifkan

Dua sumber, mana pun yang lebih dulu menyatakan RS:

1. **Build frontend RS:** `VITE_PANACEA_DEPLOYMENT_PROFILE=hospital`. Ini kontrol utama, berlaku
   sejak muat pertama.
2. **Server:** `PANACEA_DEPLOYMENT_PROFILE` selain `public` membuat `/api/health` melaporkan
   `deploymentProfile: "hospital"`. Frontend mengunci mode RS dan mengingat tanda itu (tanpa data
   pasien) untuk muat berikutnya. Ini pertahanan berlapis bila frontend publik diarahkan ke API RS.

Tanpa flag build, ada jeda sebelum laporan server tiba. Transkrip yang ditulis di jeda itu tidak
ditulis lagi setelah mode RS diketahui. Untuk RS, pakai flag build.

## Salinan lama (keputusan untuk CTO / RS)

Salinan transkrip yang sudah ada di peramban sebelum kebijakan ini aktif **tidak dihapus diam-diam**.
Di mode RS salinan itu tidak dibaca, tidak ditampilkan, dan ditulis kembali apa adanya. Layar
`/chatbot` menyebut jumlah pasien yang punya salinan lama, tanpa isinya.

Pilihan yang perlu diputuskan RS sebelum pilot:

- hapus terkelola di setiap perangkat bersama (prosedur IT, dengan catatan siapa dan kapan);
- atau pasang perangkat RS dari profil peramban yang bersih;
- dan tentukan apakah perlu tombol hapus terkelola di aplikasi (belum ada di patch ini).

## Cakupan dan yang belum terbukti

- Patch ini hanya mencakup transkrip percakapan klinis. Data klinis lain di peramban di luar
  cakupan dan dinilai terpisah bersama CTO.
- Panel Eden di Home/Body/Clinical (#3359) belum boleh diperluas ke mode RS sampai memakai
  kebijakan yang sama dan diuji.
- Verifikasi jaringan RS, perangkat bersama yang sebenarnya, dan kebijakan peramban RS adalah tugas
  staging terpisah (lihat `HOSPITAL_STAGING_VERIFICATION.md` bila sudah ada di main).
- Bukan pen-test independen.

## Bukti lokal

- `scripts/uji/transkrip-klinis-rs.mts`: 40 cek, data sintetis (publik tidak berubah; RS: ganti
  pasien, logout/login akun lain, restart, tulis dan ekspor diblokir, salinan lama utuh). Kontrol
  negatif: dengan kebijakan dimatikan, 15 cek gagal.
- `server/uji/profilPenerapanHealth.uji.ts`: `/api/health` melaporkan profil (tanpa profil,
  `public`, `hospital`, nilai lain → `hospital`).
- `server/uji/hospitalAiEgressHttp.uji.ts`: kini juga memeriksa `deploymentProfile: "hospital"`;
  SOAP manual tetap tersimpan saat model mati; tidak ada panggilan keluar.

## Rollback

Revert commit PR ini. Tidak ada migrasi data: salinan lama tidak pernah diubah, jadi revert
mengembalikan perilaku publik sebelumnya. Kunci tanda `panacea.deployment_profile.v1` di peramban
tidak berpengaruh setelah revert.
