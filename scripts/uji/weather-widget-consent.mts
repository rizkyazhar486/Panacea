import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// ─────────────────────────────────────────────────────────────────────────────
// WeatherWidget dulu memanggil navigator.geolocation.getCurrentPosition() di
// dalam useEffect(() => { requestLocation() }, []) — berjalan begitu widget
// ini dipasang, sebelum pengguna menyentuh apa pun. Di Chrome itu memunculkan
// pop-up izin lokasi ASLI peramban begitu halaman (mis. Feed) dibuka, yang
// terlihat persis seperti aplikasi meminta sesuatu tanpa diminta — bertentangan
// dengan aturan consent-first di CLAUDE.md §8. Tidak ada runner komponen React
// di repo ini (lihat scripts/uji/papan-widget-rumah.mts untuk pola yang sama),
// jadi uji ini membaca sumbernya langsung untuk mengunci perbaikannya: jangan
// meminta izin sebelum ada sentuhan pengguna ATAU izin itu sudah pernah
// diberikan sebelumnya (dibaca lewat Permissions API, yang TIDAK memunculkan
// pop-up untuk status yang sudah diketahui).
// ─────────────────────────────────────────────────────────────────────────────

const sumber = readFileSync(new URL('../../src/components/dashboard/WeatherWidget.tsx', import.meta.url), 'utf8')

assert.ok(!/useEffect\(\(\) => \{ requestLocation\(\) \}, \[\]\)/.test(sumber),
  'requestLocation() dipanggil tanpa syarat lagi saat widget dipasang — pop-up izin lokasi akan muncul tanpa sentuhan pengguna')

assert.ok(/permissionsApi\.query\(\{ name: 'geolocation' \}\)/.test(sumber),
  'status izin tidak lagi dibaca lewat Permissions API sebelum bertanya')

assert.ok(/izin\.state === 'granted'/.test(sumber),
  'izin yang sudah granted sebelumnya tidak lagi ditangani — pengguna lama akan diminta ulang')

assert.ok(/else setStatus\('ask'\)/.test(sumber),
  "status 'ask' (menunggu sentuhan) hilang — berarti kembali bertanya tanpa diminta")

assert.ok(/status === 'denied' \|\| status === 'ask' \? requestLocation\(\)/.test(sumber),
  "tombol tidak lagi memanggil requestLocation() saat status 'ask' disentuh — satu-satunya jalan untuk benar-benar meminta izin jadi hilang")

assert.ok(!/permissionsApi/.test(sumber) || /catch\(\(\) => \{ if \(!batal\) setStatus\('ask'\) \}\)/.test(sumber),
  'peramban tanpa dukungan Permissions API (katch gagal) harus jatuh ke status ask, bukan diam atau melempar')

console.log('weather-widget-consent: ok (izin lokasi hanya diminta setelah sentuhan pengguna, atau dibaca diam-diam bila sudah granted)')
