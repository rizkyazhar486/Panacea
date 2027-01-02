import { chk } from './check.mjs'
import { readFileSync } from 'node:fs'
// Mode RS: transkrip percakapan klinis Eden tidak tertinggal di peramban
// bersama. Semua data di sini sintetis; penanda dipakai untuk mencari jejak
// transkrip di seluruh isi localStorage palsu.
const simpanan = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => simpanan.get(k) ?? null,
  setItem: (k: string, v: string) => { simpanan.set(k, v) },
  removeItem: (k: string) => { simpanan.delete(k) },
  key: (i: number) => [...simpanan.keys()][i] ?? null,
  get length() { return simpanan.size },
}
const isiPeramban = () => [...simpanan.entries()].map(([k, v]) => `${k}=${v}`).join('\n')

const T = await import('../../src/lib/governance/transkripKlinisBrowser.ts')
const KUNCI_STATE = 'panaceamed.state.v3'
const pesan = (id: string, isi: string) => ({ id, role: 'user' as const, content: isi, at: '2026-12-17T03:00:00.000Z' })
// Tiru alur store: muat (JSON -> stateSaatDimuat) dan simpan (snapshotTanpaTranskripBaru -> JSON).
const muat = () => T.stateSaatDimuat(JSON.parse(simpanan.get(KUNCI_STATE) ?? '{"chats":{},"activePatientId":"none"}'))
const simpan = (st: { chats: Record<string, unknown[]>; activePatientId: string }) =>
  simpanan.set(KUNCI_STATE, JSON.stringify(T.snapshotTanpaTranskripBaru(st as never)))
const ulangPeramban = () => T._aturUlangUntukUji() // memori proses hilang, localStorage tetap

const LAMA = 'SINTETIS-LAMA-7f3a'
const BARU = 'SINTETIS-BARU-91c2'
const TENGAH = 'SINTETIS-TENGAH-44d0'

// 1. Profil publik: perilaku lama tidak berubah.
{
  chk('publik: bukan mode RS', T.modeRumahSakit() === false)
  T.catatProfilServer('public')
  chk('publik: laporan public tidak mengunci RS', T.modeRumahSakit() === false)
  let st = muat()
  st = { ...st, activePatientId: 'pasien-a', chats: { 'pasien-a': [pesan('m1', LAMA)] } }
  simpan(st)
  chk('publik: transkrip tetap tersimpan di state', simpanan.get(KUNCI_STATE)!.includes(LAMA))
  chk('publik: riwayat sesi tersimpan', T.simpanRiwayatTranskrip('pasien-a', [{ id: 's1', title: 't', messages: [pesan('m1', LAMA)], createdAt: '2026-12-17T03:00:00.000Z' }]) === true)
  chk('publik: riwayat sesi terbaca lagi', T.bacaRiwayatTranskrip('pasien-a').length === 1)
  ulangPeramban()
  chk('publik: muat ulang menampilkan transkrip', JSON.stringify(muat().chats).includes(LAMA))
  let ditolak = false
  try { T.pastikanEksporLokalDiizinkan() } catch { ditolak = true }
  chk('publik: ekspor lokal tetap diizinkan', ditolak === false)
  chk('publik: ganti pasien tidak membuang percakapan', JSON.stringify(T.stateSaatGantiPasien(st, 'pasien-b').chats).includes(LAMA))
}

// 2. Server melapor RS (frontend publik diarahkan ke API RS), lalu peramban dimulai ulang.
T.catatProfilServer('hospital')
chk('RS: laporan server mengunci mode RS', T.modeRumahSakit() === true)
ulangPeramban()
chk('RS: kunci bertahan setelah peramban dimulai ulang', T.modeRumahSakit() === true)
T.catatProfilServer('public')
chk('RS: laporan public tidak membuka kunci', T.modeRumahSakit() === true)
chk('RS: kunci tidak memuat data pasien', simpanan.get(T.KUNCI_TANDA_PROFIL) === 'hospital')

{
  const sebelum = simpanan.get(KUNCI_STATE)
  let st = muat()
  chk('RS: muat tidak membaca transkrip lama ke state', JSON.stringify(st.chats) === '{}')
  chk('RS: riwayat sesi lama tidak terbaca', T.bacaRiwayatTranskrip('pasien-a').length === 0)
  chk('RS: salinan lama dihitung tanpa dibaca isinya (1 pasien)', T.hitungSalinanLama() === 1, String(T.hitungSalinanLama()))

  st = { ...st, activePatientId: 'pasien-a', chats: { 'pasien-a': [pesan('m2', BARU)] } }
  simpan(st)
  chk('RS: transkrip baru tidak ditulis ke peramban', !isiPeramban().includes(BARU))
  chk('RS: salinan lama tidak dihapus diam-diam (state ditulis kembali apa adanya)', simpanan.get(KUNCI_STATE)!.includes(LAMA) && sebelum!.includes(LAMA))
  chk('RS: riwayat sesi baru ditolak', T.simpanRiwayatTranskrip('pasien-a', [{ id: 's2', title: 't', messages: [pesan('m2', BARU)], createdAt: '2026-12-17T03:00:00.000Z' }]) === false)
  chk('RS: riwayat sesi lama tetap utuh', (simpanan.get('ph_pasien-a') ?? '').includes(LAMA) && !isiPeramban().includes(BARU))

  let galat: unknown = null
  try { T.pastikanEksporLokalDiizinkan() } catch (e) { galat = e }
  chk('RS: panggilan langsung fungsi ekspor ditolak', galat instanceof T.GalatKebijakanTranskrip)

  const ganti = T.stateSaatGantiPasien(st, 'pasien-b')
  chk('RS: ganti pasien membuang percakapan sementara', JSON.stringify(ganti.chats) === '{}' && ganti.activePatientId === 'pasien-b')
  chk('RS: memilih pasien yang sama tidak membuang percakapan', JSON.stringify(T.stateSaatGantiPasien(st, 'pasien-a').chats).includes(BARU))

  const keluar = T.stateSaatSesiBerakhir(st)
  chk('RS: logout membuang percakapan sementara', JSON.stringify(keluar.chats) === '{}')
  simpan(keluar)
  ulangPeramban()
  const akunLain = muat()
  chk('RS: login akun lain setelah restart tidak melihat transkrip', !JSON.stringify(akunLain).includes(BARU) && !JSON.stringify(akunLain).includes(LAMA))
  chk('RS: tidak ada jejak transkrip baru di seluruh peramban', !isiPeramban().includes(BARU))
}

// 3. RS baru diketahui di tengah sesi: transkrip sesi ini tidak ikut ditulis setelahnya.
{
  simpanan.clear()
  ulangPeramban()
  simpanan.set(KUNCI_STATE, JSON.stringify({ activePatientId: 'pasien-c', chats: { 'pasien-c': [pesan('m1', LAMA)] } }))
  let st = muat() // dimuat sebagai publik
  st = { ...st, chats: { ...st.chats, 'pasien-c': [pesan('m1', LAMA), pesan('m3', TENGAH)] } }
  simpan(st)
  chk('tengah sesi: sebelum laporan server, perilaku publik', simpanan.get(KUNCI_STATE)!.includes(TENGAH))
  T.catatProfilServer('hospital')
  simpan(st)
  chk('tengah sesi: setelah laporan RS, transkrip sesi ini tidak lagi tersimpan', !isiPeramban().includes(TENGAH))
  chk('tengah sesi: salinan saat muat tetap utuh', simpanan.get(KUNCI_STATE)!.includes(LAMA))
}

// 4. Kabel ke aplikasi (penjaga sumber): store dan /chatbot memakai kebijakan ini.
const store = readFileSync(new URL('../../src/lib/store.tsx', import.meta.url), 'utf8')
chk('store: muat lewat stateSaatDimuat', /stateSaatDimuat\(\{ \.\.\.seed\(\), \.\.\.JSON\.parse\(raw\) \}\)/.test(store))
chk('store: simpan lewat snapshotTanpaTranskripBaru', /buildPersistedSnapshot\(snapshotTanpaTranskripBaru\(rest\)\)/.test(store))
chk('store: ganti pasien lewat stateSaatGantiPasien', /setActivePatient: \(id\) => setState\(\(st\) => stateSaatGantiPasien\(st, id\)\)/.test(store))
chk('store: tambah pasien lewat stateSaatGantiPasien', /setState\(\(st\) => stateSaatGantiPasien\(\{[\s\S]*?\}, p\.id\)\)/.test(store))
chk('store: logout lewat stateSaatSesiBerakhir', /stateSaatSesiBerakhir\(\{ \.\.\.st, account: null \}, seed\)/.test(store))
chk('store: login memulai dari stateSaatSesiBerakhir', /const st = stSebelum\.account\?\.email === account\.email \? stateSaatSesiBerakhir\(stSebelum\) : stateSaatSesiBerakhir\(stSebelum, seed\)/.test(store))
chk('store: profil server dicatat dari /api/health', /catatProfilServer\(h\.deploymentProfile\)/.test(store))

const chatbot = readFileSync(new URL('../../src/pages/clinical/Chatbot.tsx', import.meta.url), 'utf8')
chk('chatbot: tidak menyentuh localStorage langsung', !/localStorage/.test(chatbot))
chk('chatbot: riwayat lewat kebijakan', /const getHistory = bacaRiwayatTranskrip/.test(chatbot) && /const saveHistory = simpanRiwayatTranskrip/.test(chatbot))
const ekspor = chatbot.slice(chatbot.indexOf('function exportChat()'), chatbot.indexOf('function startNewChat()'))
chk('chatbot: ekspor diperiksa sebelum berkas dibuat', ekspor.indexOf('pastikanEksporLokalDiizinkan()') > -1 && ekspor.indexOf('pastikanEksporLokalDiizinkan()') < ekspor.indexOf('simpanTeks('))

const ai = readFileSync(new URL('../../src/lib/ai.ts', import.meta.url), 'utf8')
chk('klien AI: hanya ke backend sendiri, tanpa penyedia publik dari peramban', !/fetch\(|https?:\/\/|openrouter\.ai|api\.openai|api\.anthropic/.test(ai) && /api\.aiMessages\(/.test(ai))

const kebijakan = readFileSync(new URL('../../src/lib/governance/transkripKlinisBrowser.ts', import.meta.url), 'utf8')
chk('kebijakan: membaca profil build VITE_PANACEA_DEPLOYMENT_PROFILE', /import\.meta\.env\?\.VITE_PANACEA_DEPLOYMENT_PROFILE/.test(kebijakan))
