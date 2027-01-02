import { chk } from './check.mjs'
import { readFileSync } from 'node:fs'
// Mode RS: rekam SOAP, tanda vital, pasien dan antrean kirim tidak boleh bertahan
// di peramban. Penyimpanan palsu di sini punya `disk` terpisah, jadi uji melihat
// apa yang BENAR-BENAR tertulis, bukan apa yang dilihat aplikasi. Data sintetis.
const disk = new WeakMap<object, Map<string, string>>()
const isi = (s: object) => { let m = disk.get(s); if (!m) { m = new Map(); disk.set(s, m) } return m }
class StoragePalsu {
  getItem(k: string) { return isi(this).get(k) ?? null }
  setItem(k: string, v: string) { isi(this).set(k, String(v)) }
  removeItem(k: string) { isi(this).delete(k) }
  clear() { isi(this).clear() }
  key(i: number) { return [...isi(this).keys()][i] ?? null }
  get length() { return isi(this).size }
}
const g = globalThis as Record<string, unknown>
const pasangGlobal = (nama: string, value: unknown) => Object.defineProperty(g, nama, { configurable: true, writable: true, value })
pasangGlobal('Storage', StoragePalsu)
pasangGlobal('localStorage', new StoragePalsu())
pasangGlobal('sessionStorage', new StoragePalsu())
pasangGlobal('indexedDB', { open() { throw new Error('tidak dipakai') } })
const lokal = localStorage as unknown as object
const sesi = sessionStorage as unknown as object
const isiDisk = () => [lokal, sesi].flatMap((s) => [...isi(s).entries()].map(([k, v]) => `${k}=${v}`)).join('\n')

const P = await import('../../src/lib/governance/penjagaPenyimpananRs.ts')
const T = await import('../../src/lib/governance/transkripKlinisBrowser.ts')
const A = await import('../../src/lib/antreanKlinis.ts')

const LAMA = 'SINTETIS-LAMA-3b1e'
const SOAP = 'SINTETIS-SOAP-a90c'
const VITAL = 'SINTETIS-VITAL-172-98'
const op = (id: string, jenis: 'record' | 'vital', payload: unknown) => ({ opId: id, jenis, patientId: 'pasien-a', payload, dibuat: '2026-12-22T00:00:00.000Z' })
const putus = async () => { throw new TypeError('Failed to fetch') }

// 1. Profil publik: tidak ada yang berubah.
{
  chk('publik: penjaga tidak terpasang', P.penjagaTerpasang() === false)
  localStorage.setItem('panaceamed.state.v3', JSON.stringify({ chats: { 'pasien-a': [{ content: LAMA }] }, records: { 'pasien-a': LAMA } }))
  localStorage.setItem('ph_pasien-a', JSON.stringify([{ id: 's', messages: [LAMA] }]))
  await A.kirimAtauAntre(P.penyimpanSesiIni(localStorage), op('lama-1', 'record', LAMA), putus)
  chk('publik: state, riwayat dan antrean tetap ditulis ke peramban', (isiDisk().match(new RegExp(LAMA, 'g')) ?? []).length >= 4)
  chk('publik: IndexedDB tetap ada', typeof indexedDB !== 'undefined')
  chk('publik: tidak ada antrean lama yang dilaporkan', T.hitungAntreanLama() === 0)
}

// 2. RS diketahui dari server di tengah sesi: rujukan yang sudah dipegang modul lain ikut terjaga.
const dipegangSebelumnya = localStorage
const diskSebelum = isiDisk()
T.catatProfilServer('hospital')
{
  chk('RS: penjaga terpasang saat server melapor RS', P.penjagaTerpasang() === true)
  chk('RS: tanda profil bertahan di peramban', isi(lokal).get(T.KUNCI_TANDA_PROFIL) === 'hospital')
  dipegangSebelumnya.setItem('panaceamed.state.v3', JSON.stringify({ records: SOAP, vitals: VITAL }))
  chk('RS: rujukan lama tidak bisa menulis SOAP/vital ke peramban', !isiDisk().includes(SOAP) && !isiDisk().includes(VITAL))
  chk('RS: halaman tetap bekerja (terbaca lagi dari memori)', (localStorage.getItem('panaceamed.state.v3') ?? '').includes(SOAP))
}

// 3. Semua jalur klinis yang dikenal, plus kunci yang belum pernah ada: tolak secara bawaan.
{
  for (const k of ['pmd_antrean_klinis_v1', 'pmd_galat_klinis_v1', 'pmd_vitals_v1', 'pmd_lab_scope_v1:x', 'pmd_riwayat_vitals', 'pm_assessment_v1', 'pm_chat_draft', 'panacea.konteks-klinis-spasial', 'pmd_health_profile', 'kunci-baru-tahun-depan']) {
    localStorage.setItem(k, SOAP); sessionStorage.setItem(k, VITAL)
    chk(`RS: ${k} hanya di memori`, !isiDisk().includes(SOAP) && !isiDisk().includes(VITAL) && localStorage.getItem(k) === SOAP && sessionStorage.getItem(k) === VITAL)
  }
  chk('RS: local dan session tidak tercampur', localStorage.getItem('pm_chat_draft') !== sessionStorage.getItem('pm_chat_draft'))
  chk('RS: IndexedDB tidak tersedia', typeof indexedDB === 'undefined')
  localStorage.removeItem('pmd_vitals_v1')
  chk('RS: hapus bekerja di memori', localStorage.getItem('pmd_vitals_v1') === null)
}

// 4. Preferensi tampilan dan sesi staf bertahan; sesi pasien (identitas pasien) tidak.
{
  localStorage.setItem('pmd-theme', 'dark')
  chk('RS: tema bertahan', isi(lokal).get('pmd-theme') === 'dark' && localStorage.getItem('pmd-theme') === 'dark')
  const akun = (role: string, name: string) => JSON.stringify({ loginAt: 1, account: { role, name, dob: '1990-01-01' } })
  localStorage.setItem(P.KUNCI_SESI, akun('dokter', 'Dokter Sintetis'))
  chk('RS: sesi dokter bertahan saat muat ulang', (isi(lokal).get(P.KUNCI_SESI) ?? '').includes('Dokter Sintetis'))
  localStorage.setItem(P.KUNCI_SESI, akun('pasien', 'Pasien Sintetis'))
  chk('RS: sesi pasien hanya di memori dan menggantikan salinan staf', !isi(lokal).has(P.KUNCI_SESI) && (localStorage.getItem(P.KUNCI_SESI) ?? '').includes('Pasien Sintetis'))
  localStorage.setItem(P.KUNCI_SESI, '{rusak')
  chk('RS: sesi yang tidak terbaca tidak ditulis', !isi(lokal).has(P.KUNCI_SESI))
  localStorage.removeItem(P.KUNCI_SESI)
}

// 5. Salinan lama: tidak terlihat, tidak dihapus, hanya dihitung.
{
  chk('RS: salinan lama tidak terlihat aplikasi', localStorage.getItem('ph_pasien-a') === null)
  const terlihat = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
  chk('RS: penelusuran kunci tidak menemukan salinan lama', !terlihat.includes('ph_pasien-a') && terlihat.includes('pmd-theme'))
  chk('RS: penelusuran berakhir dengan null', localStorage.key(localStorage.length) === null)
  localStorage.removeItem('ph_pasien-a')
  chk('RS: isi lama di peramban utuh', diskSebelum.split('\n').every((b) => isiDisk().includes(b)))
  chk('RS: satu pasien dengan transkrip lama dihitung', T.hitungSalinanLama() === 1, String(T.hitungSalinanLama()))
  chk('RS: satu tulisan lama belum terkirim dihitung, bukan dikirim', T.hitungAntreanLama() === 1)
}

// 6. Antrean: bekerja di memori, hilang saat sesi berakhir, tidak pindah ke pengguna berikutnya.
{
  localStorage.setItem('pmd_antrean_klinis_v1', '[]')
  const author = 'synthetic-doctor'
  const authored = (id: string, jenis: 'record' | 'vital', payload: unknown) => ({ ...op(id, jenis, payload), akun: author })
  await A.kirimAtauAntre(P.penyimpanSesiIni(localStorage), authored('baru-1', 'record', SOAP), putus)
  chk('RS: gagal jaringan mengantre di memori', A.bacaAntrean(localStorage).length === 1 && !isiDisk().includes(SOAP))
  const terkirim: string[] = []
  await A.kurasAntrean(P.penyimpanSesiIni(localStorage), async (o) => { terkirim.push(o.opId) }, undefined, author)
  chk('RS: antrean memori terkirim, salinan lama tidak ikut', terkirim.join() === 'baru-1' && A.bacaAntrean(localStorage).length === 0)

  // An unowned synthetic operation must stay quarantined, even in RS memory.
  let unownedCalls = 0
  await A.kirimAtauAntre(P.penyimpanSesiIni(localStorage), op('tanpa-penulis', 'record', SOAP), async () => { unownedCalls++ })
  await A.kurasAntrean(P.penyimpanSesiIni(localStorage), async () => { unownedCalls++ }, undefined, author)
  chk('RS: antrean tanpa penulis tidak terkirim', unownedCalls === 0 && A.bacaAntrean(localStorage).map(o => o.opId).join() === 'tanpa-penulis')
  chk('RS: karantina tetap hanya di memori', !isiDisk().includes(SOAP))
  // Reset this synthetic fixture only, before testing an independent in-flight write.
  localStorage.setItem('pmd_antrean_klinis_v1', '[]')

  let gagalkan: (e: unknown) => void = () => {}
  let began: () => void = () => {}
  const started = new Promise<void>(resolve => { began = resolve })
  const menggantung = A.kirimAtauAntre(P.penyimpanSesiIni(localStorage), authored('dokter-1', 'vital', VITAL), () => new Promise((_, tolak) => { gagalkan = tolak; began() }))
  let timer: ReturnType<typeof setTimeout> | undefined
  const inFlight = await Promise.race([started.then(() => true), new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), 1000) })])
  clearTimeout(timer)
  chk('RS: pengiriman penulis benar-benar berjalan sebelum sesi berakhir', inFlight)
  const sebelum = P.penandaSesiRs()
  P.akhiriSesiRs()
  gagalkan(new TypeError('Failed to fetch')); await menggantung
  chk('RS: kiriman pengguna lama tidak mengantre di sesi berikutnya', A.bacaAntrean(localStorage).length === 0 && P.penandaSesiRs() === sebelum + 1)
  chk('RS: keluar mengosongkan memori', localStorage.getItem('panaceamed.state.v3') === null && sessionStorage.getItem('pm_chat_draft') === null)
  chk('RS: keluar tidak menghapus preferensi', localStorage.getItem('pmd-theme') === 'dark')
  const st = { chats: {}, activePatientId: 'pasien-a', records: { 'pasien-a': SOAP } }
  chk('RS: keluar membuang rekam di state', JSON.stringify(T.stateSaatSesiBerakhir(st, () => ({ chats: {}, activePatientId: 'none', records: {} as typeof st.records }))).includes(SOAP) === false)
}

// 6b. Ketiga jalur kirim (simpan, kuras, kirim sendiri catatan tertahan) terikat pada sesi penulisnya dan pada penyimpan sesi ini. Perilakunya (login berganti di tengah kuras,
// dengan dan tanpa sesi RS berakhir) diuji lewat toko dan api.ts yang asli di antrean-klinis-ganti-dokter.mts.
{
  const toko = ['lib/store.tsx', 'components/clinical/CatatanTertahan.tsx'].map((f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8').replace(/^import .*$/gm, '')).join('\n')
  const jumlah = (pola: RegExp) => (toko.match(pola) ?? []).length
  chk('ketiga jalur kirim terikat pada sesi penulis', jumlah(/kirimDalamSesi\(akun, kirimOperasiKlinis\)/g) === 3 && jumlah(/kirimOperasiKlinis/g) === 4)
  chk('RS: ketiga jalur kirim memakai penyimpan dan penerima sesi ini', jumlah(/penyimpanSesiIni\(localStorage\)/g) === 3 && jumlah(/terimaSesiIni\(terima\)/g) === 3)
}

// 7. Gagal tertutup bila peramban menolak penambalan.
{
  P._lepasPenjagaUntukUji()
  chk('uji: IndexedDB pulih setelah dilepas', typeof indexedDB !== 'undefined')
  Object.freeze(StoragePalsu.prototype)
  let galat = false
  try { P.pasangPenjagaPenyimpananRs() } catch { galat = true }
  chk('RS: penjaga yang tidak bisa dipasang menghentikan aplikasi', galat)
}

// 8. Kontrak sumber: penjaga dimuat pertama di tiap entri, dan daftar izin tidak bertambah diam-diam.
{
  const pertama = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').split('\n').find((b) => b.startsWith('import ')) ?? ''
  chk('entri utama memasang penjaga lebih dulu', pertama('src/main.tsx') === "import './app/pasangPenjagaRs'")
  chk('entri Klinik Lapangan memasang penjaga lebih dulu', pertama('src/app/nusantaraMain.tsx') === "import './pasangPenjagaRs'")
  const KLINIS = /antrean|galat|vital|lab|state|chat|ph_|record|emr|soap|patient|pasien|health|profile\b|assessment_v|konteks/i
  const curiga = [...P.KUNCI_DIIZINKAN.keys()].filter((k) => KLINIS.test(k) && k !== 'panacea.deployment_profile.v1')
  chk('daftar izin tidak memuat kunci klinis', curiga.length === 0, curiga.join())
  chk('daftar izin tetap 22 kunci (menambah = keputusan privasi)', P.KUNCI_DIIZINKAN.size === 22, String(P.KUNCI_DIIZINKAN.size))
}
