// Peta data akun (E4): setiap koleksi server dinyatakan nasibnya saat akun dihapus. Tidak ada koleksi yang boleh diam-diam
// terlewat: uji/dataAkun.uji.ts membandingkan daftar ini dengan `interface DB` di store.ts dan gagal bila ada yang belum diputuskan.
//
//   hapus    data milik akun, dihapus setelah masa tunggu
//   anonim   entri milik bersama tetap ada, identitas akun dilepas
//   tahan    TIDAK dihapus: rekam klinis, bukti klinis, keuangan, dan jejak audit menunggu keputusan penasihat hukum (EXT-E4-A)
//   teknis   bukan data pribadi, atau dikelola mekanisme lain
//
// Yang ragu selalu 'tahan': data yang salah terhapus tidak dapat dikembalikan, data yang tertahan masih dapat dihapus kemudian.

export type Nasib = 'hapus' | 'anonim' | 'tahan' | 'teknis'
export interface KeputusanKoleksi { nasib: Nasib; alasan: string; /** Juga dihapus bila hanya persetujuan data kesehatan mandiri yang ditarik. */ kesehatan?: true }

export const PETA_DATA_AKUN: Readonly<Record<string, KeputusanKoleksi>> = {
  // Data kesehatan yang dicatat sendiri atau dikirim perangkat
  healthProfiles: { nasib: 'hapus', alasan: 'profil dan catatan kesehatan mandiri', kesehatan: true },
  hrSeries: { nasib: 'hapus', alasan: 'deret denyut perangkat', kesehatan: true },
  sleepSeries: { nasib: 'hapus', alasan: 'deret tidur perangkat', kesehatan: true },
  deviceWorkouts: { nasib: 'hapus', alasan: 'latihan dari perangkat', kesehatan: true },
  hrNotifications: { nasib: 'hapus', alasan: 'notifikasi denyut dari perangkat', kesehatan: true },
  webhookDeliveries: { nasib: 'hapus', alasan: 'catatan kiriman perangkat', kesehatan: true },
  healthWebhookTokens: { nasib: 'hapus', alasan: 'token kiriman perangkat', kesehatan: true },
  ringkasan: { nasib: 'hapus', alasan: 'ringkasan harian perangkat', kesehatan: true },
  labLogs: { nasib: 'hapus', alasan: 'riwayat lab pribadi; ditahan bila pernah dibagikan ke dokter', kesehatan: true },
  // Data akun lain milik pemakainya
  users: { nasib: 'hapus', alasan: 'identitas akun; semua sesi berhenti berlaku' },
  settings: { nasib: 'hapus', alasan: 'pengaturan akun' },
  pushSubs: { nasib: 'hapus', alasan: 'langganan notifikasi' },
  notifications: { nasib: 'hapus', alasan: 'kotak notifikasi' },
  reminders: { nasib: 'hapus', alasan: 'pengingat obat buatan sendiri' },
  sportsFavorites: { nasib: 'hapus', alasan: 'tim favorit' },
  feedback: { nasib: 'hapus', alasan: 'pesan dan saran' },
  posts: { nasib: 'hapus', alasan: 'pos buatan akun; reaksi akun pada pos lain ikut dilepas' },
  connect: { nasib: 'hapus', alasan: 'profil dan verifikasi Connect; laporan pelanggaran tetap ditahan' },
  meets: { nasib: 'anonim', alasan: 'pertemuan milik bersama; keikutsertaan dan nama penyelenggara dilepas' },
  clubs: { nasib: 'anonim', alasan: 'klub milik bersama; keanggotaan dan nama penyelenggara dilepas' },
  facilityPrices: { nasib: 'anonim', alasan: 'papan harga bersama; nama pengirim dilepas' },
  // Ditahan sampai penasihat hukum memutuskan
  clinical: { nasib: 'tahan', alasan: 'rekam medis' },
  labShares: { nasib: 'tahan', alasan: 'bukti izin pasien ke dokter' },
  labReviews: { nasib: 'tahan', alasan: 'tinjauan dokter' },
  labAudit: { nasib: 'tahan', alasan: 'jejak akses lab' },
  carePlans: { nasib: 'tahan', alasan: 'rencana perawatan dokter' },
  careReports: { nasib: 'tahan', alasan: 'laporan pasien dalam rencana perawatan' },
  secondOpinions: { nasib: 'tahan', alasan: 'pendapat kedua dokter' },
  visitMemberships: { nasib: 'tahan', alasan: 'kunjungan pasien dan dokter' },
  visualConsults: { nasib: 'tahan', alasan: 'edukasi pasien yang disetujui dokter' },
  preConsultationIntakes: { nasib: 'tahan', alasan: 'isian pasien sebelum kunjungan' },
  spatialFindings: { nasib: 'tahan', alasan: 'temuan klinis pada tubuh 3D' },
  offlineSync: { nasib: 'tahan', alasan: 'perangkat dan hasil kirim catatan klinis' },
  validasiLedger: { nasib: 'tahan', alasan: 'bukti validasi klinis yang tidak boleh diubah' },
  humanReviews: { nasib: 'tahan', alasan: 'bukti tinjauan manusia yang tidak boleh diubah' },
  applications: { nasib: 'tahan', alasan: 'bukti verifikasi tenaga kesehatan' },
  audit: { nasib: 'tahan', alasan: 'jejak audit' },
  wallets: { nasib: 'tahan', alasan: 'catatan keuangan' },
  txs: { nasib: 'tahan', alasan: 'catatan keuangan' },
  orders: { nasib: 'tahan', alasan: 'catatan keuangan' },
  manualTopups: { nasib: 'tahan', alasan: 'catatan keuangan' },
  creatorSubs: { nasib: 'tahan', alasan: 'langganan berbayar antar akun' },
  subscriptionReceipts: { nasib: 'tahan', alasan: 'bukti pembelian' },
  aiConsultHolds: { nasib: 'tahan', alasan: 'bukti pembayaran konsultasi' },
  walletWithdrawals: { nasib: 'tahan', alasan: 'bukti penarikan dana' },
  institutions: { nasib: 'tahan', alasan: 'paket dan tagihan institusi' },
  facilityLayouts: { nasib: 'tahan', alasan: 'denah fasilitas milik institusi' },
  // Bukan data pribadi
  tokenDicabut: { nasib: 'teknis', alasan: 'hash token yang habis sendiri' },
  orchestration: { nasib: 'teknis', alasan: 'keadaan alur kerja internal' },
  penghapusanAkun: { nasib: 'teknis', alasan: 'daftar permintaan yang sedang menunggu; dibersihkan saat dijalankan' },
  akunDihapus: { nasib: 'tahan', alasan: 'bukti bahwa penghapusan dijalankan' },
}

export const KOLEKSI_KESEHATAN = Object.keys(PETA_DATA_AKUN).filter((k) => PETA_DATA_AKUN[k].kesehatan)

export interface PemilikData { id: string; email: string }
type Keadaan = Record<string, any>

const sama = (a: unknown, b: string) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase()
const daftar = (v: unknown): any[] => (Array.isArray(v) ? v : [])
const objek = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, any> : {})
const hapusKunci = (o: unknown, cocok: (k: string) => boolean): number => {
  const p = objek(o)
  const kena = Object.keys(p).filter(cocok)
  for (const k of kena) delete p[k]
  return kena.length
}

/** Id pasien yang benar-benar milik akun: rekam diri memakai id akun, bentuk lama memakai surel, atau tautan yang disetujui pasien. */
export function idPasienMilik(db: Keadaan, p: PemilikData): Set<string> {
  const id = new Set([`self-u-${p.id}`, `self-${p.email.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16)}`])
  for (const [pid, t] of Object.entries(objek(db.clinical?.tautan))) if (t?.userId === p.id) id.add(pid)
  return id
}

/** Jumlah entri yang DITAHAN per koleksi; hanya hitungan, tanpa isi. */
export function hitungDitahan(db: Keadaan, p: PemilikData): Record<string, number> {
  const milik = idPasienMilik(db, p)
  const klinis = objek(db.clinical)
  const hasil: Record<string, number> = {}
  const catat = (k: string, n: number) => { if (n > 0) hasil[k] = (hasil[k] ?? 0) + n }
  const saring = (k: string, cocok: (x: any) => boolean) => catat(k, (Array.isArray(db[k]) ? daftar(db[k]) : Object.values(objek(db[k]))).filter(cocok).length)

  const pasienAda = new Set<string>()
  for (const x of daftar(klinis.patients)) if (milik.has(String(x?.id ?? ''))) pasienAda.add(String(x.id))
  for (const b of ['vitals', 'supportive', 'records', 'recordEncounters', 'recordHistory', 'encounters', 'education', 'tautan']) {
    for (const pid of Object.keys(objek(klinis[b]))) if (milik.has(pid)) pasienAda.add(pid)
  }
  for (const b of ['hasilLab', 'rujukanKlinis']) for (const r of Object.values(objek(klinis[b]))) if (milik.has(String(r?.patientId ?? ''))) pasienAda.add(String(r.patientId))
  catat('clinical', pasienAda.size)
  catat('spatialFindings', Object.keys(objek(db.spatialFindings)).filter((pid) => milik.has(pid)).length)

  for (const k of ['labShares', 'labReviews', 'labAudit', 'carePlans', 'careReports']) saring(k, (x) => sama(x?.pasienEmail, p.email) || sama(x?.dokterEmail, p.email))
  saring('secondOpinions', (x) => sama(x?.patientEmail, p.email) || sama(x?.doctorEmail, p.email))
  saring('visitMemberships', (x) => x?.patientUserId === p.id || x?.clinicianUserId === p.id)
  for (const k of ['visualConsults', 'preConsultationIntakes']) saring(k, (x) => x?.clinicianId === p.id)
  saring('humanReviews', (x) => x?.authorUserId === p.id)
  saring('creatorSubs', (x) => x?.subscriberId === p.id || sama(x?.authorEmail, p.email))
  for (const k of ['applications', 'audit', 'txs', 'orders', 'manualTopups', 'aiConsultHolds', 'walletWithdrawals']) saring(k, (x) => x?.userId === p.id)
  saring('institutions', (x) => x?.adminUserId === p.id || daftar(x?.members).some((m) => sama(m, p.email)))
  catat('subscriptionReceipts', Object.keys(objek(db.subscriptionReceipts)).filter((k) => k.startsWith(`${JSON.stringify([p.id]).slice(0, -1)},`)).length)
  catat('offlineSync', Object.values(objek(db.offlineSync?.devices)).filter((d) => d?.userId === p.id).length)
  catat('wallets', Object.prototype.hasOwnProperty.call(objek(db.wallets), p.id) ? 1 : 0)
  return hasil
}

/** Bonus pendaftaran membuat setiap akun punya baris dompet, transaksi, dan audit; itu saja bukan alasan menyimpan nama dan surel. */
const TANPA_IDENTITAS = new Set(['wallets', 'txs', 'audit'])
export const perluIdentitas = (ditahan: Record<string, number>) => Object.keys(ditahan).some((k) => !TANPA_IDENTITAS.has(k))

/** Riwayat lab yang pernah dibagikan ke dokter adalah bagian dari perawatan: ikut ditahan. */
export const labPernahDibagikan = (db: Keadaan, email: string) =>
  daftar(db.labShares).some((x) => sama(x?.pasienEmail, email)) || daftar(db.labReviews).some((x) => sama(x?.pasienEmail, email))

/** Hapus data kesehatan mandiri satu akun. Mengembalikan jumlah per koleksi yang benar-benar dihapus. */
export function hapusDataKesehatan(db: Keadaan, p: PemilikData): Record<string, number> {
  const hasil: Record<string, number> = {}
  const catat = (k: string, n: number) => { if (n) hasil[k] = n }
  for (const k of ['healthProfiles', 'hrSeries', 'sleepSeries', 'deviceWorkouts', 'hrNotifications', 'webhookDeliveries']) catat(k, hapusKunci(db[k], (e) => sama(e, p.email)))
  if (!labPernahDibagikan(db, p.email)) catat('labLogs', hapusKunci(db.labLogs, (e) => sama(e, p.email)))
  const token = objek(db.healthWebhookTokens)
  catat('healthWebhookTokens', hapusKunci(token, (t) => sama(token[t], p.email)))
  catat('ringkasan', hapusKunci(db.ringkasan, (u) => u === p.id))
  return hasil
}

const NAMA_DIHAPUS = 'Akun dihapus'

/**
 * Hapus data non-klinis satu akun. `milikSurel` = false bila surel yang sama sudah dipakai akun BARU: data berkunci surel
 * kini milik akun itu dan tidak boleh disentuh. Data klinis, keuangan, dan audit tidak pernah disentuh di sini.
 */
export function hapusDataAkun(db: Keadaan, p: PemilikData, milikSurel = true): Record<string, number> {
  const hasil: Record<string, number> = {}
  const catat = (k: string, n: number) => { if (n) hasil[k] = (hasil[k] ?? 0) + n }
  const buang = (k: string, cocok: (x: any) => boolean) => {
    if (!Array.isArray(db[k])) return
    const sisa = db[k].filter((x: any) => !cocok(x))
    catat(k, db[k].length - sisa.length)
    db[k] = sisa
  }
  for (const k of ['settings', 'pushSubs', 'notifications', 'reminders', 'sportsFavorites', 'ringkasan']) catat(k, hapusKunci(db[k], (u) => u === p.id))
  buang('feedback', (x) => x?.userId === p.id)
  buang('users', (x) => x?.id === p.id)
  if (!milikSurel) return hasil

  for (const [k, n] of Object.entries(hapusDataKesehatan(db, p))) catat(k, n)
  buang('posts', (x) => sama(x?.authorEmail, p.email))
  for (const x of daftar(db.posts)) for (const [e, orang] of Object.entries(objek(x?.reactions))) {
    x.reactions[e] = daftar(orang).filter((o) => !sama(o, p.email))
  }
  for (const k of ['meets', 'clubs']) for (const x of daftar(db[k])) {
    let kena = false
    for (const b of ['participants', 'maybes', 'members']) if (Array.isArray(x?.[b]) && x[b].some((o: unknown) => sama(o, p.email))) { x[b] = x[b].filter((o: unknown) => !sama(o, p.email)); kena = true }
    if (sama(x?.hostEmail, p.email)) { x.hostEmail = ''; x.hostName = NAMA_DIHAPUS; kena = true }
    catat(k, kena ? 1 : 0)
  }
  for (const x of daftar(db.facilityPrices)) if (sama(x?.submittedByEmail, p.email)) { x.submittedByEmail = ''; x.submittedByName = NAMA_DIHAPUS; catat('facilityPrices', 1) }
  return hasil
}

/** Salinan data milik akun untuk pemakainya sendiri. Tanpa token, tanpa data orang lain, tanpa draf dokter yang belum disahkan. */
export function kumpulkanEkspor(db: Keadaan, p: PemilikData): Record<string, unknown> {
  const perSurel = (k: string) => Object.entries(objek(db[k])).find(([e]) => sama(e, p.email))?.[1] ?? null
  const perId = (k: string) => objek(db[k])[p.id] ?? null
  const milik = (k: string, cocok: (x: any) => boolean) => daftar(db[k]).filter(cocok)
  return structuredClone({
    akun: daftar(db.users).find((x) => x?.id === p.id) ?? null,
    pengaturan: perId('settings'),
    kesehatanMandiri: {
      profil: perSurel('healthProfiles'), denyut: perSurel('hrSeries'), tidur: perSurel('sleepSeries'), latihan: perSurel('deviceWorkouts'),
      notifikasiDenyut: perSurel('hrNotifications'), riwayatLab: perSurel('labLogs'), ringkasanHarian: perId('ringkasan'), pengingat: perId('reminders') ?? [],
    },
    izinLab: milik('labShares', (x) => sama(x?.pasienEmail, p.email)),
    laporanHarian: milik('careReports', (x) => sama(x?.pasienEmail, p.email)),
    pendapatKedua: milik('secondOpinions', (x) => sama(x?.patientEmail, p.email)).map(({ aiDraft: _draf, ...x }) => x),
    pos: milik('posts', (x) => sama(x?.authorEmail, p.email)).map(({ reactions: _reaksi, ...x }) => x),
    masukan: milik('feedback', (x) => x?.userId === p.id),
    pengajuanProfesi: milik('applications', (x) => x?.userId === p.id).map(({ aiVerdict: _catatan, ...x }) => x),
    notifikasi: perId('notifications') ?? [],
    timFavorit: perId('sportsFavorites') ?? [],
    keuangan: {
      saldo: objek(db.wallets)[p.id] ?? 0,
      transaksi: milik('txs', (x) => x?.userId === p.id),
      pesanan: milik('orders', (x) => x?.userId === p.id),
      isiUlang: milik('manualTopups', (x) => x?.userId === p.id),
    },
  })
}
