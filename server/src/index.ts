import { createHash, randomUUID, randomBytes } from 'node:crypto'
import { middlewareObservabilitas, ringkasanObservabilitas, jalurAman, egressPerRute } from './domains/observability/observabilitas.js'
import { pasangHealthRingan } from './domains/observability/healthRingan.js'
import { bungkusFetch, ringkasanEgressKeluar, kebijakanEgressProfil } from './domains/observability/egressKeluar.js'
import { bersihkanGalatKlien, catatGalatKlien, ringkasanGalatKlien, daftarGalatKlien } from './domains/observability/galatKlien.js'
import { existsSync as adaBerkas, readFileSync as bacaBerkas } from 'node:fs'
import { dirname as folderDari, join as gabungJalur } from 'node:path'
import { fileURLToPath as keJalurBerkas } from 'node:url'
import { createServer } from 'node:http'
import {
  ringkasanSaya, ajukanVerifikasi, setelRadius, blokir, bukaBlokir, laporkan,
  profilPublik, bolehDilihat, ajuanMenunggu, laporanMenunggu, putuskanVerifikasi,
  putuskanLaporan, kurangiKredit, pulihkanKredit, jatuhTempoHapus, hapusAkunConnect, dek,
  tarikPersetujuan,
} from './connect.js'
import express from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { config, features } from './config.js'
import {
  balance,
  txsFor,
  getWalletBalanceDurable,
  reserveWalletWithdrawalDurable,
  finalizeWalletWithdrawalDurable,
  listWalletWithdrawalsDurable,
  settleSubscriptionDurable,
  listPosts,
  addPost,
  listFacilityPrices,
  addFacilityPrice,
  listFacilityLayouts,
  getFacilityLayout,
  saveFacilityLayout,
  likePost,
  reactPost,
  deletePost,
  updatePost,
  listMeets,
  addMeet,
  rsvpMeet,
  deleteMeet,
  listClubs,
  addClub,
  toggleClubMember,
  deleteClub,
  addSecondOpinion,
  listSecondOpinionsForPatient,
  listPendingSecondOpinions,
  completeSecondOpinion,
  uid,
  getClinical,
  getRecord,
  getRecords,
  getRecordHistory,
  closeEncounter,
  getEncounters,
  getKodeTaut,
  getTautan,
  hapusTautan,
  simpanKodeTaut,
  simpanTautan,
  saveRecord,
  saveEducation,
  addVital,
  addSupportive,
  addPatient,
  getSettings,
  saveSettings,
  getHealthProfile,
  getLabLog,
  putLabLog,
  listLabShares,
  addLabShare,
  revokeLabShare,
  addLabAudit,
  listLabAudit,
  addLabReview,
  listLabReviews,
  listCarePlans,
  listSignedCarePlans,
  addCarePlan,
  bacaLedgerValidasi,
  bacaReviewManusia,
  tambahReviewManusia,
  tambahLedgerValidasi,
  addCareReport,
  listCareReports,
  saveRingkasan,
  saveHealthProfile,
  recordDeviceHealthSync,
  peekHealthWebhookToken,
  getHealthWebhookToken,
  rotateHealthWebhookToken,
  revokeHealthWebhookToken,
  isDuplicateWebhookPayload,
  emailForWebhookToken,
  cariOrang,
  getSportsFavorites,
  setSportsFavorites,
  allSportsFavorites,
  listDoctors,
  addPushSub,
  removePushSub,
  listPushSubs,
  allPushUserIds,
  listReminders,
  addReminder,
  updateReminder,
  removeReminder,
  allReminders,
  findUserBySelfPatientId,
  getUserByEmail,
  addInstitution,
  getInstitution,
  listInstitutions,
  listInstitutionsForAdmin,
  listInstitutionsWithMember,
  allInvoiceNumbers,
  putInstitution,
  activeCreatorSubs,
  addManualTopup,
  listManualTopups,
  decideManualTopupDurable,
  unlockClinicalCalcDurable,
  subscribeCreatorDurable,
  decideApplicationDurable,
  addApplication,
  listApplications,
  setApplicationVerdict,
  isEarlyAdopter,
  earlyAdopterInfo,
  isClinicalCalcFree,
  clinicalCalcInfo,
  CLINICAL_CALC_PRICE_PNC,
  userDirectory,
  addFeedback,
  listFeedback,
  markFeedbackRead,
  type Feedback,
  listNotifications,
  markNotificationsRead,
  getStats,
  addAudit,
  getAudit,
  verifikasiJejakAudit,
  initStore,
  flushStore,
  type User,
  type Post,
  type Meet,
  type Club,
  type SecondOpinion,
  appendHrSamples, getHrSamples, appendSleepSessions, getSleepSessions, clearHealthSeries, allUsersForAlerts, stripServerOwnedSettings,
  appendWorkouts,
  getWorkouts,
  appendHrNotifications,
  getHrNotifications,
  recordWebhookDelivery,
  getWebhookDeliveries,
  diagnoseSync,
  modePenyimpanan,
  modeIrisan,
} from './store.js'
import { isVerifiedDoctor } from './domains/identity/accessControl.js'
import { googleLogin, devLogin, currentUser, clearSession, revokeSessionToken, requireAuth, requireVerifiedDoctor, SESSION_COOKIE_NAME } from './auth.js'
import { emailOtpStart, emailOtpVerify, emailOtpLive } from './domains/identity/otp.js'
import { putusanPengingat } from './domains/lifestyle/jadwal.js'
import { aiMessages, aiConsult, aiVision, aiOperator, reviewApplicationText, draftSecondOpinion, generateOperatorBriefing, aiConfigured, clinicalAiConfigured, aiStatus, aiRuntimeModelLabel } from './ai.js'
import { allowsSecondOpinionMarketplace } from './domains/clinical-records/secondOpinionPolicy.js'
import { anatomyOntologyLookup, anatomyStructureLookup } from './domains/anatomy/anatomyOntology.js'
import { anatomyImageLookup, pathologyImageLookup, histologyImageLookup, xrayImageLookup, ctImageLookup, mriImageLookup, exerciseImageLookup } from './domains/anatomy/anatomyImages.js'
import { cariDiagnosis, icd11Configured } from './domains/medical-reference/icd11.js'
import { profilFarmakologi, cariZatAktif, daftarSemuaZatAktif } from './domains/medical-reference/rxclass.js'
import { terjemahkan, BAHASA, REGISTER, type Register } from './translate.js'
import { panggilModel } from './ai.js'
import { buildApplicationReviewText } from './domains/security/applicationReviewText.js'
import { lookupDrugLabel } from './domains/medical-reference/drugInfo.js'
import { sendEmail } from './domains/identity/email.js'
import { sendPush, notify, keadaanPush } from './domains/push/push.js'
import { submitEmr, isConfigured as satusehatConfigured } from './domains/clinical-records/satusehat.js'
import {
  resolveCodeMaxEnvironmentStatus,
  validateCodeMaxDoctorRequest,
  evaluateServerCodeMaxEncounter,
} from './domains/clinical-records/codemaxDoctorSdkRuntime.js'
import { createPayment, confirmPayment, paymentWebhook, orderStatus, normalizeTopUpPnc } from './domains/payments/payments.js'
import { ORGAN_CATALOG, TEACH_BACK_PROMPTS, validateDraft, approveSession, isShareable, publicView, validateAnswers, type VisualConsultSession } from './domains/visualConsult/visualConsult.js'
import { validateDraft as validateIntakeDraft, validateAnswers as validateIntakeAnswers, publicView as intakePublicView, isOpenForPatient, withSubmission, expiryFrom, URGENT_NOTICE, INTAKE_PROMPTS, LIMITS as INTAKE_LIMITS, type PreConsultationIntake } from './domains/preConsultation/preConsultation.js'
import { addVisualConsult, getVisualConsult, getVisualConsultByToken, listVisualConsultsFor, putVisualConsult } from './store.js'
import { addPreConsultationIntake, getPreConsultationIntake, getPreConsultationIntakeByToken, listPreConsultationIntakesFor, putPreConsultationIntake } from './store.js'
import { SUBSCRIPTION_PLANS, planPricePnc, entitlementsFrom } from './domains/payments/subscriptions.js'
import { readMerchantQr } from './domains/payments/qris.js'
import { INSTITUTION_LIMITS, adminView, issueInvoice, openInvoice, reconcileInvoice, seatGrants, setMembers, validateInstitutionRequest, voidInvoice, type InstitutionAccount } from './domains/payments/institutionBilling.js'
import { disburse, irisLive, PayoutError } from './iris.js'
import { parseIdempotencyKey, type WithdrawalStatus } from './domains/payments/walletWithdrawal.js'
import { KATALOG, KATEGORI } from './domains/push/healthMetrics.js'
import { validasiLogLab, validasiCapWaktu, terimaTulisan } from './domains/clinical-records/labLog.js'
import { susunKeadaanLongitudinal } from './domains/clinical-records/keadaanLongitudinal.js'
import { gabungSelfVitalsLog, gabungVo2maxLog, susunPatchDiary, buangKunciDiary } from './domains/clinical-records/catatanKesehatanDiri.js'
import { logKeBundelFhir, buatIzin, izinBerlaku, buatTinjauan } from './domains/clinical-records/labFhir.js'
import { susunRencana, susunLaporan, laporanKeBundelFhir, signCarePlan, isSignedCarePlan } from './domains/clinical-records/carePlan.js'
import { putusanPengingatCek, PESAN_PENGINGAT_CEK } from './domains/push/pengingatCek.js'
import { penyimpananSehat, status as statusSimpan } from './simpanAman.js'
import { pasangRuteHasilLab } from './modules/labResults/http/routes.js'
import { pasangRuteSinkronOffline } from './modules/offlineSync/http/routes.js'
import { ambilPerangkatOffline, simpanPerangkatOffline, daftarPerangkatOffline, ambilHasilSinkron, simpanHasilSinkron } from './store.js'
import {
  applyServerBedTransition,
  canReadFacilityLayouts,
  canWriteFacilityLayout,
  type ServerBedTransitionAction,
} from './domains/facility-architect/facilityStore.js'
import { pasangRuteReviewManusia } from './modules/humanReview/http/routes.js'
import { pasangRuteDataAkun } from './modules/accountData/http/routes.js'
import { kabarDataDihapus } from './modules/accountData/domain/jadwal.js'
import { batalkanPermintaanData, catatPermintaanData, dataDitahan, eksporDataAkun, jalankanPenghapusanData, permintaanData } from './store.js'
import { parseMeetCoordinates } from './modules/meets/domain/coordinates.js'
import { repoHasilLab, repoRujukan, kunciRumahSakit, daftarDokter, pasienRumahSakitLain, setRumahSakitStaf, pasienDitugaskan, tugaskanStaf, cabutStaf, setStaffRole, STAFF_ROLES, CARE_TEAM_ROLES, dalamTimPerawatan, isiAwalTimPerawatan, riwayatAksesDarurat, simpanAksesDarurat, daftarStaf, getUser } from './store.js'
import { aksesSeluruhPasien, bolehAksesPasien, idPasienDiri, idPasienDicadangkan, klinisiAtauPemilik, saringKlinis, statusTautanPasien, terbitkanKodeTaut, tebusKodeTaut, tertautKe, timDariJejakKlinis, bukaAksesDarurat, aksesDaruratBerlaku } from './domains/clinical-records/aksesKlinis.js'
import { pemeriksaanTetapSama, persetujuanDitolak, terapkanSimpanRekam, tandaTanganDitolak, tutupKunjungan } from './domains/clinical-records/rekamKlinis.js'
import { edukasiBolehDilihatPasien, klinisUntukPasien, pulihkanYangDitahan, rekamBertandaTangan, rekamUntukPasien, rekamYangDitunggu } from './domains/clinical-records/drafUntukPasien.js'
import { sambung, protokolKini, susunPenilaian, susunKeselamatan, susunAdjudikasi, susunUsabilitas, type IdentitasPenilai } from './domains/clinical-records/validasiLedger.js'
import { parseHealthWebhookPayload, extractHeartRateSeries, extractSleepSessions, newestSampleDate } from './domains/push/healthWebhook.js'
import { readBuildCommit } from './shared/buildInfo.js'
import { tzOffsetMenit } from './shared/userLocalTime.js'
import { deliverThenCommitAlertState, checkHrZoneAlert, checkBedtimeReminder, checkWorkoutReminder, suggestedBedtime, ZONES } from './domains/push/healthAlerts.js'
import { fetchLeagueScoreboard, fetchF1Info, fetchMotoGpInfo, LEAGUES, UNAVAILABLE } from './domains/lifestyle/sports.js'
import { checkPrayerReminder } from './domains/lifestyle/salat.js'
import { lingkunganKota, cariPanganDariSumber } from './domains/lifestyle/lingkungan.js'
import { jalankanAturanNotif, detakMesinAturan } from './domains/push/aturanNotif.js'
import { REFERENCE_PATHS, referenceQueryGuard } from './domains/security/referenceQueryGuard.js'
import { searchPubmed } from './domains/medical-reference/pubmed.js'
import { fetchQuote, fetchQuotes, searchSymbols, INSTRUMENTS, UNGGULAN, WATCHLIST_MAX, RANGES, isValidSymbol, type Range } from './domains/payments/markets.js'
import { searchTrials } from './domains/medical-reference/trials.js'
import { lookupDrug } from './domains/medical-reference/openfda.js'
import { lookupGene } from './domains/medical-reference/mygene.js'
import { findRelatedDrugs } from './domains/medical-reference/rxnorm.js'
import { attachRealtime } from './modules/visits/realtime.js'
import { mountHttpMcp } from './mcp/mount.js'
import { cronAuthorized } from './shared/secretCompare.js'
import { penjagaCsrf } from './shared/csrfOrigin.js'
import { mountVisitRoutes } from './modules/visits/visits.js'
import { mountOrchestrationRoutes } from './modules/orchestration/httpRoutes.js'
import { mountScientificFoundationModelRoutes } from './modules/scientificModels/foundationModelBroker.js'
import { mountSpatialFindingRoutes } from './modules/spatialFindings/spatialFindingsRoutes.js'
import { validasiPengingatBaru, validasiTambalPengingat } from './domains/medication-reminders/pengingatObat.js'
import { postUntukPemirsa } from './domains/social-feed/postPrivacy.js'
import { validasiLanggananPush, type LanggananPush } from './domains/push/pushSubscription.js'
import { MAKS_AKTIVITAS_POS, MAKS_CAPTION_POS, statistikTulisMongo } from './store.js'
import { penandaLog } from './domains/observability/logIdentity.js'

const app = express()
// Security headers (CSP disabled here — the SPA is served from GitHub Pages,
// not this API host, so a strict API-side CSP would only add risk of breaking
// JSON clients without protecting the frontend).
// Hitung panggilan keluar per host sekali di sini; semua integrasi memakai fetch global.
// Profil non-publik (rumah sakit): hanya loopback + PANACEA_EGRESS_ALLOWLIST; selain itu ditolak sebelum koneksi.
globalThis.fetch = bungkusFetch(globalThis.fetch, kebijakanEgressProfil(process.env))
app.use(middlewareObservabilitas())
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }))
app.set('trust proxy', 1) // behind Render's proxy — needed for correct client IPs in rate limiting

// Webhook kesehatan: satu-satunya pintu masuk data yang tidak butuh login, jadi
// dijaga LEBIH DULU daripada parser JSON global.
//
// Sebelum ini, siapa pun yang menembak /api/health-webhook/<tebakan> tetap
// membuat server membaca dan mem-parsing seluruh badan permintaan sampai 12 MB
// sebelum akhirnya menjawab 404 — terukur 267 ms untuk 5,6 MB, berbanding 6 ms
// untuk badan kecil. Dengan batas global 300 permintaan/menit, satu alamat bisa
// memaksa server mem-parsing lebih dari satu gigabita JSON per menit tanpa
// pernah memegang token yang sah.
//
// Dua lapis, berurutan:
//   1. Token diperiksa lebih dulu. Token tak dikenal ditolak tanpa satu bita pun
//      badan permintaan dibaca.
//   2. Batas badan sendiri (5 MB), jauh di bawah 12 MB yang memang diperlukan
//      jalur lain untuk gambar base64. Ekspor harian Health Auto Export jauh di
//      bawah angka ini; 12 MB hanya membuka ruang penyalahgunaan.
const webhookLimiter = rateLimit({
  windowMs: 60_000, max: 60, standardHeaders: true, legacyHeaders: false,
  message: { error: 'rate_limited' },
})
app.use('/api/health-webhook/:token', webhookLimiter, (req, res, next) => {
  const t = req.params.token
  if (!t || !emailForWebhookToken(t)) {
    res.status(404).json({ error: 'unknown_token' })
    return
  }
  next()
})
// 12mb, sama dengan sisa aplikasi. Batas 5mb sebelumnya lebih ketat daripada
// batas umum, dan satu sesi lari panjang yang diekspor beserta deret detak
// jantung per detik sudah bisa melewatinya — kirimannya ditolak 413 dan seluruh
// sesi itu hilang tanpa jejak di mana pun.
app.use('/api/health-webhook', express.json({ limit: '12mb' }))

app.use(cookieParser())
// CSRF: aksi yang mengubah keadaan dengan cookie sesi wajib datang dari origin aplikasi (lihat shared/csrfOrigin.ts).
app.use(penjagaCsrf(config.corsOrigins, SESSION_COOKIE_NAME, (_req, alasan) => console.log('[csrf] ditolak', alasan)))
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || config.corsOrigins.includes(origin)) return cb(null, true)
      cb(null, false)
    },
    credentials: true,
    // ID korelasi harus terbaca aplikasi lintas-origin agar laporan galat bisa dicocokkan dengan log.
    exposedHeaders: ['X-Request-Id'],
  }),
)

// --- Rate limiting (prepares the server for many users / abuse resistance) ---
// A generous global cap on every API route, plus a much tighter cap on the
// auth & OTP surface to blunt brute-force and OTP-spam. Health check is exempt
// so uptime monitors don't get throttled.
const globalLimiter = rateLimit({
  windowMs: 60_000, max: 300, standardHeaders: true, legacyHeaders: false,
  // Dipasang di '/api', jadi req.path sudah tanpa awalan itu.
  skip: (req) => req.baseUrl === '/api' && req.path === '/health',
  message: { error: 'rate_limited' },
})
const authLimiter = rateLimit({
  windowMs: 15 * 60_000, max: 30, standardHeaders: true, legacyHeaders: false,
  // Ending a session must always be possible: a logout refused with 429 would leave the token valid while the app
  // already shows the person signed out. Logout is not a credential attempt; the global limiter still caps it.
  // Reading who is signed in is not a credential attempt either: every app start asks it, and counting it locked a whole clinic
  // address out of signing in after 30 starts.
  skip: (req) => req.baseUrl === '/api/auth'
    && ((req.method === 'POST' && req.path === '/logout') || (req.method === 'GET' && req.path === '/me')),
  message: { error: 'rate_limited' },
})
app.use('/api', globalLimiter)
// Mode RS: jawaban API (rekam SOAP, vital) tidak boleh tertinggal di cache disk peramban bersama.
if ((process.env.PANACEA_DEPLOYMENT_PROFILE ?? 'public') !== 'public') {
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next() })
}
app.use(REFERENCE_PATHS, referenceQueryGuard)
mountHttpMcp(app)
app.use(express.json({ limit: '12mb' })) // allow base64 images for AI vision
mountVisitRoutes(app)
mountOrchestrationRoutes(app)
mountScientificFoundationModelRoutes(app)
mountSpatialFindingRoutes(app)
app.use(['/api/auth', '/api/login', '/api/dev-login'], authLimiter)

// Salinan data, hapus akun, dan penarikan persetujuan (E4). Harus sebelum rute data kesehatan: penjaganya ada di sini.
pasangRuteDataAkun(app, {
  requireAuth, currentUser, isOwner,
  limiter: rateLimit({ windowMs: 60_000, max: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'rate_limited' } }),
  profilInstitusi: () => (process.env.PANACEA_DEPLOYMENT_PROFILE ?? 'public') !== 'public',
  permintaan: permintaanData, catat: catatPermintaanData, batalkan: batalkanPermintaanData, ditahan: dataDitahan, ekspor: eksporDataAkun,
  eksporTambahan: (u) => ({
    // Hanya rekam milik pemanggil sebagai pasien, dan selalu lewat penyaring draf yang sama dengan layar pasien.
    rekamMedis: klinisUntukPasien(saringKlinis(getClinical(), (pid) => rekamMilikSendiri(u, pid)), u.id, () => true, (pid) => findUserBySelfPatientId(pid)?.id === u.id),
    rencanaPerawatan: listSignedCarePlans().filter((p) => p.pasienEmail === u.email),
    tinjauanLab: listLabReviews(u.email),
    connect: ringkasanSaya(u.email),
  }),
  catatAudit: (u, aksi) => addAudit(u, aksi),
  kabari: (u, title, body) => { void notify(u.id, { title, body, url: '/settings' }).catch((e) => console.warn('[account] notify failed', (e as Error).message)) },
  now: () => new Date(),
})

// --- health / capability discovery ---
pasangHealthRingan(app) // probe 2 byte untuk healthCheckPath Render; /api/health di bawah tetap penuh
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    // Commit sumber proses ini (null bila tidak diketahui); dipakai smoke pasca-deploy.
    build: { commit: readBuildCommit(process.env) },
    // 'berkas' berarti data hanya ada di cakram sementara dan akan HILANG pada
    // deploy ulang berikutnya — aplikasi mengatakannya, bukan menunggu orang
    // menemukannya sendiri saat gagal masuk.
    penyimpanan: modePenyimpanan(),
    // Profil deployment (bukan data pasien). Selain 'public' dilaporkan 'hospital' — sama
    // dengan kebijakan egress — supaya frontend berhenti menyimpan transkrip klinis di peramban.
    deploymentProfile: (process.env.PANACEA_DEPLOYMENT_PROFILE ?? 'public') === 'public' ? 'public' : 'hospital',
    irisan: modeIrisan(),
    // Kesehatan simpan: tanpa pesan galat (bisa memuat nama host) di endpoint publik.
    penyimpananSehat: penyimpananSehat(),
    // Ringkasan HTTP dalam proses (tanpa isi permintaan): jumlah per kelas status dan latensi p50/p95.
    http: ringkasanObservabilitas(),
    // Byte keluar sejak proses mulai: respons per templat rute (batas atas) dan panggilan server ke vendor per host.
    egress: { rute: egressPerRute(), vendor: ringkasanEgressKeluar(), mongo: statistikTulisMongo() },
    galatKlien: ringkasanGalatKlien(),
    simpan: { terakhirBerhasil: statusSimpan.terakhirBerhasil, gagalBeruntun: statusSimpan.gagalBeruntun, mendekatiBatas: statusSimpan.mendekatiBatas },
    features: { google: features.googleLive, payments: features.paymentsLive, ai: features.aiLive, clinicalAi: clinicalAiConfigured(), push: features.pushLive, email: features.emailLive, payout: features.payoutLive, otpEmail: emailOtpLive },
    /*
     * KEMAMPUAN SERVER, supaya aplikasi dapat membedakan SERVER YANG BELUM
     * DIPERBARUI dari kegagalan yang sesungguhnya.
     *
     * Perbaikan Clinical Evidence berada di server: permintaan ber-json harus
     * diarahkan ke model penalaran dan dijawab sebagai objek, dan batas token
     * dinaikkan supaya jawabannya tidak terpotong di tengah. Selama server yang
     * terpasang masih versi lama, aplikasi hanya melihat teks yang tidak dapat
     * diurai dan menampilkan 'format tidak terduga' — pesan yang tidak
     * memberitahu apa pun kepada pemakainya, dan membuat orang menyangka
     * fiturnya rusak padahal servernya saja yang belum dipasang ulang.
     *
     * Penanda di bawah dibaca aplikasi: bila tidak ada, penyebabnya disebutkan
     * apa adanya beserta apa yang harus dikerjakan.
     */
    kemampuan: { evidenceJson: true },
    vapidPublicKey: features.pushLive ? config.vapid.publicKey : null,
    tokenToIdr: config.tokenToIdr,
    aiConsultPnc: config.aiConsultPnc,
    midtransClientKey: features.paymentsLive ? config.midtrans.clientKey : null,
    googleClientId: features.googleLive ? config.googleClientId : null,
    promo: earlyAdopterInfo(),
  })
})

// Body Explorer — retrieval/grounding layer, bukan endpoint AI. Mengambil
// istilah asli dari dua ontologi kedokteran gratis (Human Disease Ontology &
// Human Phenotype Ontology, lewat EBI OLS4) untuk satu region tubuh, supaya
// penjelasan yang dirangkai LLM di layar bisa mengutip sumber nyata alih-alih
// mengarang hubungan organ-penyakit sendiri. Data publik, tanpa data pasien —
// tidak perlu requireAuth.
app.get('/api/anatomy/ontology', async (req, res) => {
  const raw = String(req.query.terms ?? '')
  const terms = raw.split(',').map((t) => t.trim()).filter(Boolean)
  if (!terms.length) return res.status(400).json({ error: 'terms wajib diisi (dipisah koma)' })
  try {
    const hasil = await anatomyOntologyLookup(terms)
    res.json(hasil)
  } catch (e) {
    res.status(502).json({ error: 'Ontology lookup gagal', detail: (e as Error).message })
  }
})

// Struktur anatomi (bukan penyakit) dari UBERON + FMA lewat OLS4 — menutup
// dua sistem yang memang tidak punya geometri di model 3D: reproduksi wanita
// dan struktur mikroskopik kulit. Publik, tanpa auth.
app.get('/api/anatomy/structure', async (req, res) => {
  const raw = String(req.query.terms ?? '')
  const terms = raw.split(',').map((t) => t.trim()).filter(Boolean)
  if (!terms.length) return res.status(400).json({ error: 'terms wajib diisi (dipisah koma)' })
  try {
    res.json({ structures: await anatomyStructureLookup(terms) })
  } catch (e) {
    res.status(502).json({ error: 'Structure lookup gagal', detail: (e as Error).message })
  }
})

// Gambar anatomi/patologi nyata dari Wikimedia Commons (domain publik/CC,
// tanpa API key). Lisensi & pembuat ikut dikembalikan karena WAJIB
// ditampilkan di layar. Publik, tanpa auth.
app.get('/api/anatomy/images', async (req, res) => {
  const q = String(req.query.q ?? '').trim()
  const kind = String(req.query.kind ?? 'anatomy').trim()
  if (!q) return res.status(400).json({ error: 'q wajib diisi' })
  try {
    const images =
      kind === 'pathology' ? await pathologyImageLookup(q)
      : kind === 'histology' ? await histologyImageLookup(q)
      : kind === 'xray' ? await xrayImageLookup(q)
      : kind === 'ct' ? await ctImageLookup(q)
      : kind === 'mri' ? await mriImageLookup(q)
      : kind === 'exercise' ? await exerciseImageLookup(q)
      : await anatomyImageLookup(q)
    res.json({ images })
  } catch (e) {
    res.status(502).json({ error: 'Image lookup gagal', detail: (e as Error).message })
  }
})

// Pencarian diagnosis ICD-11 (WHO). Kalau kredensial WHO tidak dipasang,
// jatuh ke ICD-10-CM lewat NLM — tiap hasil membawa penanda `sumber`-nya
// sendiri supaya layar tidak pernah menyebut ICD-10 sebagai ICD-11.
// Publik, tanpa auth.
app.get('/api/icd/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim()
  if (!q) return res.status(400).json({ error: 'q wajib diisi' })
  try {
    const results = await cariDiagnosis(q, Math.min(Number(req.query.limit) || 20, 50))
    res.json({ results, icd11: icd11Configured })
  } catch (e) {
    res.status(502).json({ error: 'ICD lookup gagal', detail: (e as Error).message })
  }
})

// Profil farmakologi satu obat dari RxClass (NLM): mekanisme kerja, efek
// fisiologis, kelas farmakologi FDA, kelompok ATC, dan indikasinya. Inilah
// yang dipakai layar untuk menentukan struktur 3D mana yang disorot.
// Publik, tanpa auth.
app.get('/api/drug/pharmacology', async (req, res) => {
  const name = String(req.query.name ?? '').trim()
  if (!name) return res.status(400).json({ error: 'name wajib diisi' })
  try {
    const profil = await profilFarmakologi(name)
    if (!profil) return res.status(404).json({ error: 'Tidak ada data kelas untuk nama itu' })
    res.json(profil)
  } catch (e) {
    res.status(502).json({ error: 'Pharmacology lookup gagal', detail: (e as Error).message })
  }
})

// Bank data zat aktif RxNorm — belasan ribu entri, bukan daftar tulisan
// tangan. Tanpa q, mengembalikan cuplikan awal beserta jumlah totalnya
// supaya layar bisa menyebut angka yang sebenarnya. Publik, tanpa auth.
app.get('/api/drug/ingredients', async (req, res) => {
  const q = String(req.query.q ?? '').trim()
  try {
    const [results, semua] = await Promise.all([
      cariZatAktif(q, Math.min(Number(req.query.limit) || 40, 100)),
      daftarSemuaZatAktif(),
    ])
    res.json({ results, total: semua.length })
  } catch (e) {
    res.status(502).json({ error: 'Ingredient lookup gagal', detail: (e as Error).message })
  }
})

// Penerjemah kedokteran. Yang tidak boleh berubah — dosis, kode, satuan, nama
// zat aktif — dicabut lebih dulu dan dikembalikan sesudahnya; kalau ada yang
// hilang, terjemahannya DITOLAK. Lihat server/src/translate.ts.
app.get('/api/translate/languages', (_req, res) => {
  res.json({ languages: BAHASA, registers: REGISTER.map((r) => ({ key: r.key, label: r.label })) })
})

app.post('/api/translate', requireAuth, async (req, res) => {
  if (!clinicalAiConfigured()) return res.status(503).json({ error: 'ai_not_configured' })
  const { text, from, to, register, terms } = req.body ?? {}
  if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'text wajib diisi' })
  if (text.length > 12000) return res.status(413).json({ error: 'Teks terlalu panjang (maks 12.000 karakter)' })
  if (typeof from !== 'string' || typeof to !== 'string') return res.status(400).json({ error: 'from & to wajib diisi' })
  try {
    const hasil = await terjemahkan(
      (system, prompt, maxTokens) => panggilModel(system, prompt, maxTokens, true),
      text, from, to,
      (REGISTER.some((r) => r.key === register) ? register : 'klinis') as Register,
      Array.isArray(terms) ? terms.filter((t: unknown): t is string => typeof t === 'string') : [],
    )
    res.json(hasil)
  } catch (e) {
    const pesan = (e as Error).message
    // Kegagalan perisai dilaporkan APA ADANYA, bukan disamarkan jadi galat
    // umum: pengguna berhak tahu terjemahannya ditahan karena ada dosis atau
    // kode yang berubah, bukan karena jaringannya bermasalah.
    if (pesan.startsWith('perisai_hilang:')) {
      return res.status(422).json({
        error: 'protected_terms_altered',
        detail: pesan.slice('perisai_hilang:'.length),
      })
    }
    res.status(502).json({ error: 'translate_failed', detail: pesan.slice(0, 200) })
  }
})

// Drug lookup — mekanisme kerja, organ sasaran, efek samping. Sumbernya
// openFDA (label resmi FDA, dokumen pemerintah AS), bukan konten berhak
// cipta pihak ketiga. Publik, tanpa auth.
app.get('/api/anatomy/drug', async (req, res) => {
  const name = String(req.query.name ?? '').trim()
  if (!name) return res.status(400).json({ error: 'name wajib diisi' })
  try {
    const hasil = await lookupDrugLabel(name)
    if (!hasil) return res.status(404).json({ error: 'Tidak ditemukan di openFDA' })
    res.json(hasil)
  } catch (e) {
    res.status(502).json({ error: 'Drug lookup gagal', detail: (e as Error).message })
  }
})

// Per-user promo status (am I one of the first 25? → 75% off everything).
app.get('/api/promo', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({ ...earlyAdopterInfo(), eligible: isEarlyAdopter(u.id) })
})

// Clinical Calculators paywall: free for the first 50 registered accounts,
// then a one-time unlock via PNC balance or a direct Rp500.000 charge.
app.get('/api/clinical-calculators/access', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const free = isClinicalCalcFree(u.id)
  const unlocked = free || !!getSettings(u.id).clinicalCalcUnlocked
  res.json({ unlocked, free, ...clinicalCalcInfo() })
})
app.post('/api/clinical-calculators/unlock-pnc', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (isClinicalCalcFree(u.id)) {
    return res.json({ ok: true, unlocked: true, balance: balance(u.id) })
  }
  const out = await unlockClinicalCalcDurable(u, CLINICAL_CALC_PRICE_PNC)
  if (out.kind === 'storage_unavailable') {
    return res.status(503).json({ error: 'storage_unavailable' })
  }
  if (out.kind === 'insufficient_balance') {
    return res.status(402).json({ error: 'insufficient_balance', price: out.price, balance: out.balance })
  }
  res.json({ ok: true, unlocked: true, balance: out.balance })
})

// --- Visual Consultation (every organ system on the shared twin) ---
// Keep approvals, teach-back and link responses out of shared caches.
app.use('/api/visual-consult', (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  next()
})
// Verified clinician drafts and approves; the patient opens the approved text by
// link/QR without an account and answers teach-back. See domains/visualConsult.
const visualConsultPublicLimiter = rateLimit({ windowMs: 15 * 60_000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'rate_limited' } })
const wajibDokter = (u: User, res: express.Response): boolean => {
  if (u.role === 'dokter') return true
  res.status(403).json({ error: 'verified clinician role required' }); return false
}
app.get('/api/visual-consult/catalog', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!wajibDokter(u, res)) return
  res.json({ organs: ORGAN_CATALOG, teachBack: TEACH_BACK_PROMPTS })
})
app.get('/api/visual-consult/sessions', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!wajibDokter(u, res)) return
  res.json({ sessions: listVisualConsultsFor(u.id) })
})
app.post('/api/visual-consult/sessions', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!wajibDokter(u, res)) return
  const v = validateDraft(req.body)
  if (!v.ok) { res.status(400).json({ error: v.error }); return }
  const row: VisualConsultSession = { id: uid(), clinicianId: u.id, clinicianName: u.name, ...v.draft, status: 'draft', createdAt: new Date().toISOString(), responses: [] }
  addVisualConsult(row)
  addAudit(u, 'visual_consult.draft', `${row.id} · ${row.organKey}`)
  res.json({ ok: true, session: row })
})
app.post('/api/visual-consult/sessions/:id/approve', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!wajibDokter(u, res)) return
  const s = getVisualConsult(String(req.params.id))
  if (!s) { res.status(404).json({ error: 'not_found' }); return }
  const r = approveSession(s, u.id, new Date(), randomBytes(24).toString('base64url'))
  if (!r.ok) { res.status(r.status).json({ error: r.error }); return }
  putVisualConsult(r.session)
  addAudit(u, 'visual_consult.approve', r.session.id)
  res.json({ ok: true, session: r.session, sharePath: `/#/konsultasi-visual/${r.session.shareToken}` })
})
app.post('/api/visual-consult/sessions/:id/revoke', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!wajibDokter(u, res)) return
  const s = getVisualConsult(String(req.params.id))
  if (!s || s.clinicianId !== u.id) { res.status(404).json({ error: 'not_found' }); return }
  if (s.status === 'revoked') { res.json({ ok: true, session: s }); return }
  const next: VisualConsultSession = { ...s, status: 'revoked', revokedAt: new Date().toISOString() }
  putVisualConsult(next)
  addAudit(u, 'visual_consult.revoke', s.id)
  res.json({ ok: true, session: next })
})
app.post('/api/visual-consult/sessions/:id/responses/:rid/review', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!wajibDokter(u, res)) return
  const s = getVisualConsult(String(req.params.id))
  if (!s || s.clinicianId !== u.id) { res.status(404).json({ error: 'not_found' }); return }
  const i = s.responses.findIndex((r) => r.id === String(req.params.rid))
  if (i < 0) { res.status(404).json({ error: 'not_found' }); return }
  const b = req.body as { understood?: unknown; note?: unknown }
  if (typeof b?.understood !== 'boolean') { res.status(400).json({ error: 'understood_required' }); return }
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 500) : undefined
  const responses = s.responses.map((r, j) => (j === i ? { ...r, review: { at: new Date().toISOString(), understood: b.understood as boolean, ...(note ? { note } : {}) } } : r))
  putVisualConsult({ ...s, responses })
  addAudit(u, 'visual_consult.review', `${s.id} · ${b.understood ? 'understood' : 'needs_review'}`)
  res.json({ ok: true, response: responses[i] })
})
app.get('/api/visual-consult/shared/:token', visualConsultPublicLimiter, (req, res) => {
  const s = getVisualConsultByToken(String(req.params.token))
  if (!isShareable(s, new Date())) { res.status(404).json({ error: 'not_found_or_expired' }); return }
  res.setHeader('Cache-Control', 'no-store')
  res.json(publicView(s))
})
app.post('/api/visual-consult/shared/:token/teach-back', visualConsultPublicLimiter, (req, res) => {
  const s = getVisualConsultByToken(String(req.params.token))
  const now = new Date()
  if (!isShareable(s, now)) { res.status(404).json({ error: 'not_found_or_expired' }); return }
  const v = validateAnswers(req.body, s.responses.length, now)
  if (!v.ok) { res.status(v.status).json({ error: v.error }); return }
  putVisualConsult({ ...s, responses: [...s.responses, { id: uid(), ...v.response }] })
  res.json({ ok: true })
})

// Pre-consultation intake (stage 1 of the four-stage companion). A clinician
// opens an intake for an upcoming visit; the patient opens the link without an
// account, before the consultation, and writes why they came in their own
// words. The clinician reads it when the consultation starts. No patient
// identity is stored, and an answer carrying an identifier is refused.
// See domains/preConsultation.
const preConsultationPublicLimiter = rateLimit({ windowMs: 15 * 60_000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'rate_limited' } })
app.get('/api/pre-consultation/intakes', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!wajibDokter(u, res)) return
  res.json({ intakes: listPreConsultationIntakesFor(u.id), prompts: INTAKE_PROMPTS, limits: INTAKE_LIMITS })
})
app.post('/api/pre-consultation/intakes', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!wajibDokter(u, res)) return
  const v = validateIntakeDraft(req.body)
  if (!v.ok) { res.status(400).json({ error: v.error }); return }
  const now = new Date()
  const row: PreConsultationIntake = {
    id: uid(), clinicianId: u.id, clinicianName: u.name, ...v.draft,
    status: 'open', createdAt: now.toISOString(),
    shareToken: randomBytes(24).toString('base64url'), expiresAt: expiryFrom(now),
  }
  addPreConsultationIntake(row)
  addAudit(u, 'pre_consultation.open', `${row.id} · ${row.visitLabel}`)
  res.json({ ok: true, intake: row, sharePath: `/#/intake-prakonsultasi/${row.shareToken}` })
})
app.post('/api/pre-consultation/intakes/:id/revoke', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!wajibDokter(u, res)) return
  const i = getPreConsultationIntake(String(req.params.id))
  if (!i || i.clinicianId !== u.id) { res.status(404).json({ error: 'not_found' }); return }
  if (i.status === 'revoked') { res.json({ ok: true, intake: i }); return }
  const next: PreConsultationIntake = { ...i, status: 'revoked', revokedAt: new Date().toISOString() }
  putPreConsultationIntake(next)
  addAudit(u, 'pre_consultation.revoke', i.id)
  res.json({ ok: true, intake: next })
})
app.get('/api/pre-consultation/shared/:token', preConsultationPublicLimiter, (req, res) => {
  const i = getPreConsultationIntakeByToken(String(req.params.token))
  if (!isOpenForPatient(i, new Date())) { res.status(404).json({ error: 'not_found_or_expired' }); return }
  res.setHeader('Cache-Control', 'no-store')
  res.json(intakePublicView(i))
})
app.post('/api/pre-consultation/shared/:token/answers', preConsultationPublicLimiter, (req, res) => {
  const i = getPreConsultationIntakeByToken(String(req.params.token))
  const v = validateIntakeAnswers(i, req.body, new Date())
  if (!v.ok) { res.status(v.status).json({ error: v.error }); return }
  putPreConsultationIntake(withSubmission(i as PreConsultationIntake, v.submission))
  // The patient is told to seek care now when their own words matched a red
  // flag. This is a prompt to act, not a triage decision, and a quiet reply
  // never says the patient is safe.
  res.json({ ok: true, redFlags: v.submission.redFlags, ...(v.submission.redFlags.length ? { urgentNotice: URGENT_NOTICE } : {}) })
})

// Plus / Pro subscriptions, paid from the PNC wallet (funded by an owner-approved
// bank transfer or the existing order flow). The server is the only writer of
// the expiry; a refusal changes nothing. See domains/payments/subscriptions.ts.
app.get('/api/subscriptions/me', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const plans = Object.values(SUBSCRIPTION_PLANS).map((p) => ({ id: p.id, name: p.name, priceIdr: p.priceIdr, pricePnc: planPricePnc(p, config.tokenToIdr) ?? null, days: p.days }))
  // A seat bought by an institution reaches the member the first time they look, even if they signed up after payment.
  for (const a of listInstitutionsWithMember(u.email)) applySeatGrants(a, u)
  res.json({ accountId: u.id, ...entitlementsFrom(getSettings(u.id), new Date()), plans, balance: balance(u.id) })
})
const purchasePnc = async (req: express.Request, res: express.Response) => {
  const u = (req as express.Request & { user: User }).user
  const header = req.get('Idempotency-Key')
  if (header !== undefined && req.body?.purchaseId !== undefined && header !== req.body.purchaseId) {
    res.status(400).json({ error: 'conflicting_purchase_ids' }); return
  }
  if (req.body?.accountId !== undefined && req.body.accountId !== u.id) {
    res.status(409).json({ error: 'subscription_account_changed' }); return
  }
  try {
    const result = await settleSubscriptionDurable(u, req.body?.plan, header ?? req.body?.purchaseId, config.tokenToIdr)
    res.status(result.status).json(result.body)
  } catch {
    res.status(503).json({ error: 'subscription_commit_failed' })
  }
}
app.post('/api/subscriptions/purchase-pnc', requireAuth, purchasePnc)
app.post('/api/subscriptions/purchase-pnc/v2', requireAuth, purchasePnc)

// --- auth ---
app.post('/api/auth/google', googleLogin)
app.post('/api/auth/dev-login', devLogin)
app.post('/api/auth/otp/email/start', emailOtpStart)
app.post('/api/auth/otp/email/verify', emailOtpVerify)
app.get('/api/auth/me', (req, res) => {
  const u = currentUser(req)
  if (!u) return res.status(401).json({ error: 'unauthorized' })
  res.json({ user: u })
})
app.post('/api/auth/logout', (req, res) => {
  revokeSessionToken(req)
  clearSession(res)
  res.json({ ok: true })
})

// --- wallet ---
app.get('/api/wallet', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const curBal = await getWalletBalanceDurable(u.id).catch(() => balance(u.id))
  res.json({ balance: curBal, transactions: txsFor(u.id), tokenToIdr: config.tokenToIdr })
})

const VALID_WITHDRAWAL_STATUSES = new Set<string>([
  'reserved', 'manual', 'queued', 'processed', 'pending_reconciliation', 'failed_refunded',
])

function withdrawalPayoutResponse(r: { status: WithdrawalStatus; referenceNo?: string; detail?: string }) {
  return {
    live: r.status === 'processed' || r.status === 'queued',
    status: r.status === 'manual' ? 'manual' : r.status === 'queued' ? 'queued' : 'processed',
    ...(r.referenceNo ? { referenceNo: r.referenceNo } : {}),
    ...(r.detail ? { detail: r.detail } : {}),
  }
}

app.post('/api/wallet/withdraw', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const b = (req.body ?? {}) as { amountPnc?: number; bank?: string; accountNumber?: string; accountHolder?: string; idempotencyKey?: string }
  const amount = normalizeTopUpPnc(b.amountPnc, config.tokenToIdr) ?? 0
  const bank = String(b.bank || '').trim()
  const accountNumber = String(b.accountNumber || '').replace(/\s/g, '')
  const accountHolder = String(b.accountHolder || '').trim()
  if (amount <= 0) return res.status(400).json({ error: 'bad_amount' })
  if (!bank || !accountNumber || !accountHolder) return res.status(400).json({ error: 'missing_account' })

  const parsedKey = parseIdempotencyKey(req.header('Idempotency-Key') ?? b.idempotencyKey)
  if (!parsedKey.ok) return res.status(400).json({ error: parsedKey.error })

  const amountIdr = amount * config.tokenToIdr
  // Phase 1: Durably debit balance and persist `reserved` hold BEFORE invoking Iris.
  const reserved = await reserveWalletWithdrawalDurable({
    user: { id: u.id, email: u.email },
    amountPnc: amount,
    amountIdr,
    bank,
    accountNumber,
    accountHolder,
    idempotencyKey: parsedKey.key,
  })
  if (reserved.kind === 'error') {
    return res.status(reserved.status).json({
      error: reserved.error,
      ...(reserved.withdrawalId ? { withdrawalId: reserved.withdrawalId, status: reserved.withdrawalStatus } : {}),
    })
  }
  if (reserved.kind === 'replay') {
    const rec = reserved.record
    if (rec.status === 'pending_reconciliation') {
      return res.status(202).json({
        ok: false,
        error: 'payout_status_uncertain',
        withdrawalId: rec.id,
        status: rec.status,
        balance: reserved.balance,
        replayed: true,
      })
    }
    if (rec.status === 'failed_refunded') {
      return res.status(409).json({
        ok: false,
        error: 'withdrawal_already_refunded',
        withdrawalId: rec.id,
        status: rec.status,
        balance: reserved.balance,
        replayed: true,
      })
    }
    return res.json({
      ok: true,
      withdrawalId: rec.id,
      status: rec.status,
      balance: reserved.balance,
      payout: withdrawalPayoutResponse(rec),
      replayed: true,
    })
  }

  const withdrawalId = reserved.record.id
  const noteBase = `Tarik Rp${amountIdr.toLocaleString('id-ID')} ke ${bank} ${accountNumber} a.n. ${accountHolder}`
  // Phase 2: Invoke external disbursement AFTER durable reservation commit.
  let payout
  try {
    payout = await disburse({ amountIdr, bank, accountNumber, accountHolder, email: u.email })
  } catch (e) {
    const definite = e instanceof PayoutError && e.definiteFailure === true
    const reasonCode = e instanceof PayoutError ? e.code : 'payout_unknown_error'
    console.error('[wallet.withdraw] disburse error:', withdrawalId, reasonCode, definite ? 'definite' : 'uncertain')
    if (definite) {
      const refunded = await finalizeWalletWithdrawalDurable({
        withdrawalId,
        actor: { id: u.id, email: u.email },
        targetStatus: 'failed_refunded',
        reason: reasonCode,
        allowedFrom: ['reserved'],
        auditAction: 'wallet.withdraw.rejected_refunded',
        auditTarget: `${withdrawalId} · Rp${amountIdr.toLocaleString('id-ID')} · ${bank} · ${reasonCode}`,
      }).catch(() => ({ kind: 'error' as const, status: 503 as const, error: 'withdrawal_finalize_failed' }))
      const nextBal = refunded.kind === 'ok' || refunded.kind === 'conflict' ? refunded.balance : reserved.balance
      return res.status(502).json({
        ok: false,
        error: 'payout_rejected',
        withdrawalId,
        status: refunded.kind === 'ok' ? 'failed_refunded' : 'pending_reconciliation',
        balance: nextBal,
      })
    }
    // Ambiguous external outcome (timeout, network error, 408/429/5xx, missing ref):
    // NEVER auto-refund! Keep funds reserved in `pending_reconciliation`.
    const held = await finalizeWalletWithdrawalDurable({
      withdrawalId,
      actor: { id: u.id, email: u.email },
      targetStatus: 'pending_reconciliation',
      reason: reasonCode,
      allowedFrom: ['reserved'],
      auditAction: 'wallet.withdraw.pending_reconciliation',
      auditTarget: `${withdrawalId} · Rp${amountIdr.toLocaleString('id-ID')} · ${bank} · ${reasonCode}`,
    }).catch(() => ({ kind: 'error' as const, status: 503 as const, error: 'withdrawal_finalize_failed' }))
    const owner = getUserByEmail(config.ownerEmail)
    if (owner) {
      notify(
        owner.id,
        {
          title: '⚠️ Rekonsiliasi Penarikan PNC Diperlukan',
          body: `Status transfer ${withdrawalId} (${bank} Rp${amountIdr.toLocaleString('id-ID')}) tidak pasti (${reasonCode}). Dana tetap ditahan; periksa Iris sebelum refund.`,
          url: './#/billing',
        },
        'notifTransactions',
      ).catch(() => {})
    }
    return res.status(502).json({
      ok: false,
      error: 'payout_status_uncertain',
      withdrawalId,
      status: 'pending_reconciliation',
      balance: held.kind === 'ok' || held.kind === 'conflict' ? held.balance : reserved.balance,
    })
  }

  // Phase 3: Durably record successful external acceptance / manual queue.
  const note = payout.status === 'manual' ? `${noteBase} (manual)` : `${noteBase} · Iris ${payout.referenceNo ?? payout.status}`
  const finalized = await finalizeWalletWithdrawalDurable({
    withdrawalId,
    actor: { id: u.id, email: u.email },
    targetStatus: payout.status,
    referenceNo: payout.referenceNo,
    detail: payout.detail,
    allowedFrom: ['reserved'],
    auditAction: 'wallet.withdraw',
    auditTarget: `${withdrawalId} · ${note}`,
  }).catch(() => ({ kind: 'error' as const, status: 503 as const, error: 'withdrawal_finalize_failed' }))
  if (finalized.kind === 'error' || finalized.kind === 'not_found') {
    console.error('[wallet.withdraw] finalize failed after payout accepted:', withdrawalId, finalized.kind)
    return res.status(502).json({
      ok: false,
      error: 'payout_status_uncertain',
      withdrawalId,
      status: 'pending_reconciliation',
      balance: reserved.balance,
    })
  }
  const body = payout.status === 'processed'
    ? `Rp${amountIdr.toLocaleString('id-ID')} sedang dikirim ke rekening ${bank} Anda.`
    : payout.status === 'queued'
    ? `Penarikan Rp${amountIdr.toLocaleString('id-ID')} dibuat & menunggu persetujuan.`
    : `Penarikan Rp${amountIdr.toLocaleString('id-ID')} diterima — diproses manual oleh tim.`
  notify(u.id, { title: 'Penarikan diproses', body, url: './#/billing' }, 'notifTransactions').catch(() => {})
  const owner = getUserByEmail(config.ownerEmail)
  if (owner && owner.id !== u.id) {
    notify(
      owner.id,
      {
        title: '💸 Permintaan Penarikan PNC',
        body: `${u.name} menarik Rp${amountIdr.toLocaleString('id-ID')} → ${bank} ${accountNumber} a.n. ${accountHolder}. Proses manual maks 1×24 jam.`,
        url: './#/billing',
      },
      'notifTransactions',
    ).catch(() => {})
  }
  res.json({ ok: true, withdrawalId, status: payout.status, balance: finalized.balance, payout })
})

app.get('/api/wallet/withdrawals', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const statusParam = typeof req.query.status === 'string' && req.query.status.trim() ? req.query.status.trim() : undefined
  if (statusParam && !VALID_WITHDRAWAL_STATUSES.has(statusParam)) {
    return res.status(400).json({ error: 'invalid_status' })
  }
  const withdrawals = await listWalletWithdrawalsDurable(statusParam)
  if (withdrawals === null) return res.status(503).json({ error: 'withdrawal_storage_unavailable' })
  res.json({ withdrawals })
})

app.post('/api/wallet/withdrawals/:id/reconcile', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const id = String(req.params.id || '').trim()
  const { action, referenceNo, reason } = (req.body ?? {}) as { action?: string; referenceNo?: string; reason?: string }
  if (action !== 'confirm_paid' && action !== 'confirm_failed_refund') {
    return res.status(400).json({ error: 'invalid_action' })
  }
  const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 300) : ''
  if (action === 'confirm_failed_refund' && !cleanReason) {
    return res.status(400).json({ error: 'reason_required' })
  }
  const cleanRef = typeof referenceNo === 'string' && referenceNo.trim() ? referenceNo.trim().slice(0, 120) : undefined
  const out = await finalizeWalletWithdrawalDurable({
    withdrawalId: id,
    actor: { id: u.id, email: u.email },
    targetStatus: action === 'confirm_paid' ? 'processed' : 'failed_refunded',
    referenceNo: cleanRef,
    reason: cleanReason || 'confirmed_paid_by_owner',
    reconciledBy: u.email,
    allowedFrom: ['reserved', 'pending_reconciliation', 'queued', 'manual'],
    auditAction: action === 'confirm_paid' ? 'wallet.withdraw.reconcile_paid' : 'wallet.withdraw.reconcile_refund',
    auditTarget: `${id} · ${action}${cleanRef ? ` · ref=${cleanRef}` : ''}${cleanReason ? ` · ${cleanReason}` : ''}`,
  })
  if (out.kind === 'not_found') return res.status(404).json({ error: 'not_found' })
  if (out.kind === 'conflict') return res.status(409).json({ error: 'invalid_state_transition', status: out.record.status })
  if (out.kind === 'error') return res.status(out.status).json({ error: out.error })
  res.json({ ok: true, withdrawal: out.record, balance: out.balance })
})

// --- manual bank-transfer top-up (no Midtrans needed) ---
// User submits a request after transferring; the owner approves to credit PNC.
app.post('/api/wallet/topup-request', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const amount = normalizeTopUpPnc((req.body as { amountPnc?: number }).amountPnc, config.tokenToIdr) ?? 0
  if (amount <= 0) return res.status(400).json({ error: 'bad_amount' })
  const row = addManualTopup({ userId: u.id, email: u.email, name: u.name, amountPnc: amount, amountIdr: amount * config.tokenToIdr })
  addAudit(u, 'wallet.topup_request', `${amount} PNC (Rp${row.amountIdr.toLocaleString('id-ID')})`)
  res.json({ ok: true, request: row })
})
app.get('/api/wallet/topups', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json({ requests: listManualTopups() })
})
app.post('/api/wallet/topups/decide', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const { id, approve } = req.body as { id?: string; approve?: boolean }
  const out = await decideManualTopupDurable(u, String(id || ''), Boolean(approve))
  if (out.kind === 'storage_unavailable') return res.status(503).json({ error: 'storage_unavailable' })
  if (out.kind === 'not_found_or_decided') return res.status(404).json({ error: 'not_found_or_decided' })
  const t = out.request as { userId: string; amountPnc: number; email: string }
  if (approve) {
    notify(t.userId, { title: 'Top-up approved ✅', body: `${t.amountPnc} PNC added to your balance.`, url: './#/billing' }, 'notifTransactions').catch(() => {})
  } else {
    notify(t.userId, { title: 'Top-up declined', body: `Your ${t.amountPnc} PNC top-up was not approved. Contact an admin if you have questions.`, url: './#/billing' }, 'notifTransactions').catch(() => {})
  }
  res.json({ ok: true, request: out.request, balance: out.balance })
})

// --- institutional plans: manual invoice + the owner's own QR (no payment gateway) ---
// The institution asks; the owner issues a tagihan; the institution scans the
// merchant QR and pays the exact total; the owner records the payment, and only
// then do the listed seats get the plan until the end of the paid period.
const merchantQr = readMerchantQr(config.qrisPayload)
if (config.qrisPayload && !merchantQr) console.warn('[billing] QRIS_PAYLOAD is not a valid reusable rupiah merchant code; institutional invoices are off')
function applySeatGrants(a: InstitutionAccount, actor: User): { granted: number; waitingForAccount: number } {
  const now = new Date()
  const plan = seatGrants(a, now, (email, key) => {
    const member = getUserByEmail(email)
    if (!member) return null
    return (getSettings(member.id)[key] as string | undefined) ?? undefined
  })
  if (!plan) return { granted: 0, waitingForAccount: 0 }
  let granted = 0
  const inv = a.invoices.find((i) => i.number === plan.invoiceNumber)!
  for (const g of plan.grants) {
    const member = getUserByEmail(g.email)
    if (!member) continue
    saveSettings(member.id, { [g.settingKey]: g.expires })
    if (!(inv.grantedEmails ??= []).includes(g.email)) inv.grantedEmails.push(g.email)
    granted++
  }
  if (granted) {
    putInstitution(a)
    addAudit(actor, 'institution.seat_grant', `${a.name} · ${inv.number} · ${granted} kursi`)
  }
  return { granted, waitingForAccount: plan.waitingForAccount }
}
function notifyOwner(title: string, body: string) {
  const owner = getUserByEmail(config.ownerEmail)
  if (owner) notify(owner.id, { title, body, url: './#/billing' }, 'notifTransactions').catch(() => {})
}
const fmtIdr = (n: number) => `Rp${n.toLocaleString('id-ID')}`

app.post('/api/institutions', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const v = validateInstitutionRequest(req.body)
  if (!v.ok) return res.status(v.status).json({ error: v.error })
  if (listInstitutionsForAdmin(u.id).length >= INSTITUTION_LIMITS.maxAccountsPerUser) return res.status(429).json({ error: 'too_many_institutions' })
  const row = addInstitution({
    id: uid(), adminUserId: u.id, adminEmail: u.email.toLowerCase(), ...v.value,
    status: 'requested', createdAt: new Date().toISOString(), invoices: [],
  })
  addAudit(u, 'institution.request', `${row.name} · ${row.plan} × ${row.seats} kursi × ${row.months} bln`)
  notifyOwner('🏥 Permintaan paket institusi', `${row.name} (${row.city}) meminta ${row.seats} kursi ${row.plan} untuk ${row.months} bulan.`)
  res.json({ ok: true, institution: adminView(row) })
})
app.get('/api/institutions/mine', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const mine = listInstitutionsForAdmin(u.id)
  res.json({ institutions: mine.map(adminView), payment: mine.some(openInvoice) ? merchantQr : null })
})
app.put('/api/institutions/:id/members', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const a = getInstitution(req.params.id)
  if (!a || a.adminUserId !== u.id) return res.status(404).json({ error: 'not_found' })
  const r = setMembers(a, (req.body as { members?: unknown })?.members, new Date())
  if (!r.ok) return res.status(r.status).json({ error: r.error })
  a.members = r.members
  putInstitution(a)
  applySeatGrants(a, u)
  addAudit(u, 'institution.members', `${a.name} · ${a.members.length}/${a.seats}`)
  res.json({ ok: true, institution: adminView(a) })
})

// Owner side: review, invoice, record the transfer, keep seats in sync.
app.get('/api/institutions', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json({ institutions: listInstitutions() })
})
app.post('/api/institutions/:id/invoice', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const a = getInstitution(req.params.id)
  if (!a) return res.status(404).json({ error: 'not_found' })
  if (!merchantQr) return res.status(503).json({ error: 'merchant_qr_not_configured' })
  const r = issueInvoice(a, allInvoiceNumbers(), new Date())
  if (!r.ok) return res.status(r.status).json({ error: r.error })
  a.invoices.unshift(r.invoice)
  if (a.status === 'requested') a.status = 'invoiced'
  putInstitution(a)
  addAudit(u, 'institution.invoice_issue', `${a.name} · ${r.invoice.number} · ${fmtIdr(r.invoice.totalIdr)}`)
  notify(a.adminUserId, { title: `Tagihan ${r.invoice.number}`, body: `${fmtIdr(r.invoice.totalIdr)} untuk ${r.invoice.seats} kursi ${r.invoice.plan} × ${r.invoice.months} bulan. Pindai QR resmi di menu Billing dan bayar persis sebesar itu sebelum ${r.invoice.dueAt.slice(0, 10)}.`, url: './#/billing' }, 'notifTransactions').catch(() => {})
  res.json({ ok: true, institution: a })
})
app.post('/api/institutions/:id/reject', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const a = getInstitution(req.params.id)
  if (!a) return res.status(404).json({ error: 'not_found' })
  if (a.status !== 'requested') return res.status(409).json({ error: 'not_requested' })
  a.status = 'rejected'
  putInstitution(a)
  addAudit(u, 'institution.reject', a.name)
  res.json({ ok: true, institution: a })
})
app.post('/api/institutions/:id/invoices/:number/void', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const a = getInstitution(req.params.id)
  if (!a) return res.status(404).json({ error: 'not_found' })
  const r = voidInvoice(a, req.params.number, new Date())
  if (!r.ok) return res.status(r.status).json({ error: r.error })
  a.invoices = a.invoices.map((i) => (i.number === r.invoice.number ? r.invoice : i))
  if (a.status === 'invoiced' && !a.invoices.some((i) => i.status !== 'void')) a.status = 'requested'
  putInstitution(a)
  addAudit(u, 'institution.invoice_void', `${a.name} · ${r.invoice.number}`)
  res.json({ ok: true, institution: a })
})
app.post('/api/institutions/:id/invoices/:number/reconcile', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const a = getInstitution(req.params.id)
  if (!a) return res.status(404).json({ error: 'not_found' })
  const b = (req.body ?? {}) as { paidAmountIdr?: unknown; transferRef?: unknown }
  const r = reconcileInvoice(a, req.params.number, b, new Date())
  if (!r.ok) return res.status(r.status).json({ error: r.error })
  a.invoices = a.invoices.map((i) => (i.number === r.invoice.number ? r.invoice : i))
  a.status = 'active'
  putInstitution(a)
  addAudit(u, 'institution.invoice_paid', `${a.name} · ${r.invoice.number} · ${fmtIdr(r.invoice.paidAmountIdr!)} · ref ${r.invoice.transferRef}`)
  const seats = applySeatGrants(a, u)
  notify(a.adminUserId, { title: `Pembayaran ${r.invoice.number} diterima ✅`, body: `Paket ${r.invoice.plan} aktif untuk anggota sampai ${r.invoice.periodEnd!.slice(0, 10)}.`, url: './#/billing' }, 'notifTransactions').catch(() => {})
  res.json({ ok: true, institution: a, seats })
})
app.post('/api/institutions/:id/sync', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const a = getInstitution(req.params.id)
  if (!a) return res.status(404).json({ error: 'not_found' })
  res.json({ ok: true, seats: applySeatGrants(a, u) })
})

// --- professional onboarding applications (doctor/writer/verifier) ---
app.post('/api/applications', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const b = req.body as Record<string, string>
  const app_ = addApplication({
    userId: u.id, email: u.email, name: u.name, role: u.role,
    str: b.str, gelar: b.gelar, keahlian: b.keahlian, universitas: b.universitas,
    tahunLulus: b.tahunLulus, spesialis: b.spesialis, subspesialis: b.subspesialis, pdfName: b.pdfName,
  })
  addAudit(u, 'application.submit', `${u.role} · ${u.email}`)
  // The model judges the credentials only; name and email stay here.
  const summary = buildApplicationReviewText({ ...b, role: u.role })
  // AI-Agent review (async) then store the verdict.
  reviewApplicationText(summary).then((verdict) => setApplicationVerdict(app_.id, verdict)).catch(() => {})
  // Email the owner so applications never get missed.
  sendEmail(
    config.ownerEmail,
    `Pendaftar baru (${u.role}): ${u.name}`,
    `<h2>Pendaftaran ${u.role}</h2><pre style="font-family:inherit;font-size:14px;white-space:pre-wrap">${summary}</pre><p>Tinjau & beri akses di panel Owner → Pendaftar.</p>`,
  ).catch(() => {})
  res.json({ ok: true, application: app_ })
})
app.get('/api/applications', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json({ applications: listApplications() })
})
app.post('/api/applications/decide', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const { id, grant } = req.body as { id?: string; grant?: boolean }
  // Satu keputusan per permohonan secara atomik (ACID pada MongoDB): cegah race/double-decision antar instans.
  const out = await decideApplicationDurable(u, String(id || ''), Boolean(grant))
  if (out.kind === 'storage_unavailable') return res.status(503).json({ error: 'storage_unavailable' })
  if (out.kind === 'not_found') return res.status(404).json({ error: 'not_found' })
  if (out.kind === 'already_decided') return res.status(409).json({ error: 'already_decided' })
  const a = out.application as { userId: string; role: string; email: string }
  notify(a.userId, grant
    ? { title: 'Access approved ✅', body: `Your ${a.role} registration was approved. Full access is now active.`, url: './#/' }
    : { title: 'Registration reviewed', body: `Your ${a.role} registration was not approved. Please contact an admin.`, url: './#/' },
  ).catch(() => {})
  res.json({ ok: true, application: out.application })
})

// --- payments ---
app.post('/api/payments/create', requireAuth, createPayment)
app.post('/api/payments/confirm', requireAuth, confirmPayment)
app.post('/api/payments/webhook', paymentWebhook)
app.get('/api/payments/status/:orderId', orderStatus)

// --- social posts (persisted) ---
// Crowd-sourced provider price board — see store.ts's FacilityPriceSubmission
// for why this, not a live external feed, is what "real-time price" means
// here: every submission is visible to every user the moment it's saved.
app.get('/api/facility-prices', (req, res) => {
  const facilityId = String(req.query.facilityId || '')
  if (!facilityId) return res.status(400).json({ error: 'missing_facilityId' })
  const diagnosisCode = req.query.diagnosisCode ? String(req.query.diagnosisCode) : undefined
  // Papan harga ini publik: nama kontributor tampil, surelnya tidak (klien hanya memakai submittedByName).
  res.json({ prices: listFacilityPrices(facilityId, diagnosisCode).map(({ submittedByEmail: _surel, ...umum }) => umum) })
})
app.post('/api/facility-prices', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const b = req.body as Partial<import('./store.js').FacilityPriceSubmission>
  if (!b.facilityId) return res.status(400).json({ error: 'missing_facilityId' })
  if (b.confidence !== 'estimated' && b.confidence !== 'verified') {
    return res.status(400).json({ error: 'invalid_confidence' })
  }
  for (const harga of [b.low, b.high]) if (harga !== undefined && harga !== null && (typeof harga !== 'number' || !Number.isFinite(harga) || harga < 0)) return res.status(400).json({ error: 'invalid_price' })
  const p = {
    id: uid(),
    facilityId: String(b.facilityId).slice(0, 120),
    diagnosisCode: b.diagnosisCode ? String(b.diagnosisCode).slice(0, 40) : undefined,
    diagnosisTitle: b.diagnosisTitle ? String(b.diagnosisTitle).slice(0, 200) : undefined,
    currency: String(b.currency || 'IDR').slice(0, 8),
    low: typeof b.low === 'number' ? b.low : undefined,
    high: typeof b.high === 'number' ? b.high : undefined,
    confidence: b.confidence,
    source: b.source ? String(b.source).slice(0, 200) : undefined,
    submittedByEmail: u.email,
    submittedByName: u.name,
    at: new Date().toISOString(),
  }
  addFacilityPrice(p)
  const { submittedByEmail: _surel, ...umum } = p
  res.json({ price: umum })
})

app.get('/api/facility/layouts', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!canReadFacilityLayouts({ id: u.id, role: u.role, isOwner: isOwner(u) })) {
    return res.status(403).json({ error: 'facility_access_denied' })
  }
  res.json({ layouts: listFacilityLayouts() })
})

app.get('/api/facility/layouts/:facilityId', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const facilityId = String(req.params.facilityId || '')
  if (!canReadFacilityLayouts({ id: u.id, role: u.role, isOwner: isOwner(u) })) {
    return res.status(403).json({ error: 'facility_access_denied' })
  }
  const layout = getFacilityLayout(facilityId)
  if (!layout) return res.status(404).json({ error: 'facility_layout_not_found' })
  res.json({ layout })
})

app.put('/api/facility/layouts/:facilityId', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const facilityId = String(req.params.facilityId || '').slice(0, 120)
  if (!facilityId || facilityId in Object.prototype) return res.status(400).json({ error: 'invalid_facilityId' })
  if (!canWriteFacilityLayout({ id: u.id, role: u.role, isOwner: isOwner(u) }, facilityId)) {
    return res.status(403).json({ error: 'facility_write_denied' })
  }
  const body = req.body as { facilityName?: string; facilityType?: string; floors?: unknown[] }
  if (!Array.isArray(body?.floors)) return res.status(400).json({ error: 'missing_floors' })
  const saved = saveFacilityLayout({
    facilityId,
    facilityName: String(body.facilityName || facilityId).slice(0, 160),
    facilityType: String(body.facilityType || 'IGD').slice(0, 80),
    floors: body.floors as import('./domains/facility-architect/facilityStore.js').ServerFloorLayer[],
    updatedAtIso: new Date().toISOString(),
    updatedBy: u.name,
  })
  addAudit(u, 'facility.layout_saved', facilityId)
  res.json({ layout: saved })
})

app.post('/api/facility/layouts/:facilityId/beds/transition', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const facilityId = String(req.params.facilityId || '')
  if (!canWriteFacilityLayout({ id: u.id, role: u.role, isOwner: isOwner(u) }, facilityId)) {
    return res.status(403).json({ error: 'facility_write_denied' })
  }
  const current = getFacilityLayout(facilityId)
  if (!current) return res.status(404).json({ error: 'facility_layout_not_found' })
  const action = req.body as ServerBedTransitionAction
  const outcome = applyServerBedTransition(current, action, u.name, new Date().toISOString())
  if (!outcome.ok) return res.status(outcome.statusCode).json({ error: outcome.error })
  const saved = saveFacilityLayout(outcome.record)
  addAudit(u, `facility.bed_${action.type}`, facilityId)
  res.json({ layout: saved })
})

app.get('/api/posts', (req, res) => {
  const pemirsa = currentUser(req)?.email
  res.json({ posts: listPosts().map((p) => postUntukPemirsa(p, pemirsa, config.jwtSecret)) })
})
app.post('/api/posts', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const b = req.body as Partial<Post>
  const p: Post = {
    id: uid(),
    authorEmail: u.email,
    authorName: u.name,
    role: u.role,
    kind: b.kind === 'video' ? 'video' : 'image',
    activity: String(b.activity || 'Aktivitas').slice(0, MAKS_AKTIVITAS_POS),
    caption: String(b.caption || '').slice(0, MAKS_CAPTION_POS),
    mediaColor: /^#[0-9a-fA-F]{3,8}$/.test(String(b.mediaColor ?? '')) ? String(b.mediaColor) : '#00BF63',
    durationSec: b.kind === 'video' ? 15 : undefined,
    likes: 0,
    at: new Date().toISOString(),
  }
  addPost(p)
  res.json({ post: p })
})
app.post('/api/posts/:id/like', (req, res) => {
  const p = likePost(req.params.id)
  if (!p) return res.status(404).json({ error: 'not_found' })
  res.json({ post: postUntukPemirsa(p, currentUser(req)?.email, config.jwtSecret) })
})
// Delete a post (owner-only).
app.delete('/api/posts/:id', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const ok = deletePost(req.params.id, u.email)
  if (!ok) return res.status(403).json({ error: 'forbidden' })
  res.json({ ok: true })
})
// Patch a post's caption/activity/flags (owner-only).
app.patch('/api/posts/:id', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const p = updatePost(req.params.id, u.email, req.body as Partial<Post>)
  if (!p) return res.status(403).json({ error: 'forbidden' })
  res.json({ post: postUntukPemirsa(p, u.email, config.jwtSecret) })
})
// Toggle an emoji reaction (cross-user). Requires auth so we know who reacted.
app.post('/api/posts/:id/react', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const emoji = String((req.body as { emoji?: string }).emoji || '').slice(0, 8)
  if (!emoji) return res.status(400).json({ error: 'missing_emoji' })
  const p = reactPost(req.params.id, emoji, u.email)
  if (!p) return res.status(404).json({ error: 'not_found' })
  res.json({ post: postUntukPemirsa(p, u.email, config.jwtSecret) })
})

// --- Club Hub meets (real, user-created — join counts are actual RSVPs) ---
app.get('/api/meets', (_req, res) => res.json({ meets: listMeets() }))
app.post('/api/meets', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const b = req.body as Partial<Meet>
  if (!b.title || !b.venue || !b.time) return res.status(400).json({ error: 'missing_fields' })
  // Match the Club Hub form's whole-rupiah limit. Free means an explicit 0;
  // absent, coercible or negative input must never silently publish a free meet.
  if (typeof b.feeRp !== 'number' || !Number.isSafeInteger(b.feeRp) || b.feeRp < 0 || b.feeRp > 10_000_000) {
    return res.status(400).json({ error: 'invalid_fee' })
  }
  const coords = parseMeetCoordinates(b.lat, b.lng)
  if (!coords.ok) return res.status(400).json({ error: coords.error })
  const m: Meet = {
    id: uid(),
    title: String(b.title).slice(0, 120),
    club: String(b.club || u.name).slice(0, 80),
    tag: String(b.tag || 'Social').slice(0, 40),
    venue: String(b.venue).slice(0, 120),
    address: String(b.address || '').slice(0, 200),
    day: Math.min(Math.max(Number(b.day) || 0, 0), 6),
    time: String(b.time).slice(0, 5),
    durH: Math.min(Math.max(Number(b.durH) || 1, 0.5), 6),
    cap: Math.min(Math.max(Number(b.cap) || 10, 2), 200),
    feeRp: b.feeRp,
    notes: Array.isArray(b.notes) ? b.notes.slice(0, 5).map((n) => String(n).slice(0, 200)) : [],
    lat: coords.lat,
    lng: coords.lng,
    emoji: String(b.emoji || '🏃').slice(0, 4),
    hostEmail: u.email,
    hostName: u.name,
    participants: [u.email],
    maybes: [],
    createdAt: new Date().toISOString(),
  }
  addMeet(m)
  res.json({ meet: m })
})
app.post('/api/meets/:id/rsvp', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const status = (req.body as { status?: string }).status
  if (status !== 'joined' && status !== 'maybe' && status !== 'none') return res.status(400).json({ error: 'invalid_status' })
  const { meet, full } = rsvpMeet(req.params.id, u.email, status)
  if (!meet) return res.status(404).json({ error: 'not_found' })
  if (full) return res.status(409).json({ error: 'full', meet })
  res.json({ meet })
})
app.delete('/api/meets/:id', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const ok = deleteMeet(req.params.id, u.email)
  if (!ok) return res.status(403).json({ error: 'forbidden' })
  res.json({ ok: true })
})

// --- Club Hub clubs (real, user-created — member counts are actual joins) ---
app.get('/api/clubs', (_req, res) => res.json({ clubs: listClubs() }))
app.post('/api/clubs', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const b = req.body as Partial<Club>
  if (!b.name || !b.sport) return res.status(400).json({ error: 'missing_fields' })
  const c: Club = {
    id: uid(),
    name: String(b.name).slice(0, 80),
    emoji: String(b.emoji || '🏃').slice(0, 4),
    sport: String(b.sport).slice(0, 40),
    level: String(b.level || 'All levels').slice(0, 40),
    desc: String(b.desc || '').slice(0, 300),
    hostEmail: u.email,
    hostName: u.name,
    members: [u.email],
    createdAt: new Date().toISOString(),
  }
  addClub(c)
  res.json({ club: c })
})
app.post('/api/clubs/:id/join', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const c = toggleClubMember(req.params.id, u.email)
  if (!c) return res.status(404).json({ error: 'not_found' })
  res.json({ club: c })
})
app.delete('/api/clubs/:id', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const ok = deleteClub(req.params.id, u.email)
  if (!ok) return res.status(403).json({ error: 'forbidden' })
  res.json({ ok: true })
})

// --- Second opinion (AI drafts a private analysis for a doctor to review;
// the patient only ever sees the doctor's finalized opinion) ---
// Institutional records cannot enter a public clinician discovery queue.
app.use('/api/second-opinion', (_req, res, next) => {
  if (!allowsSecondOpinionMarketplace(process.env.PANACEA_DEPLOYMENT_PROFILE)) {
    return res.status(403).json({ error: 'second_opinion_marketplace_disabled' })
  }
  next()
})
app.post('/api/second-opinion', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const b = req.body as Partial<SecondOpinion>
  if (!b.currentDiagnosis && !b.symptoms) return res.status(400).json({ error: 'missing_fields' })
  const currentDiagnosis = String(b.currentDiagnosis || '').slice(0, 1000)
  const currentTreatment = String(b.currentTreatment || '').slice(0, 1000)
  const symptoms = String(b.symptoms || '').slice(0, 1000)
  const history = String(b.history || '').slice(0, 1000)
  const caseInfo = `Diagnosis/pengobatan saat ini: ${currentDiagnosis || '(tidak diisi)'}\nPengobatan saat ini: ${currentTreatment || '(tidak diisi)'}\nGejala: ${symptoms || '(tidak diisi)'}\nRiwayat relevan: ${history || '(tidak diisi)'}`
  const aiDraft = await draftSecondOpinion(caseInfo)
  const s: SecondOpinion = {
    id: uid(),
    patientEmail: u.email,
    patientName: u.name,
    currentDiagnosis, currentTreatment, symptoms, history,
    status: 'pending_doctor',
    aiDraft,
    createdAt: new Date().toISOString(),
  }
  addSecondOpinion(s)
  addAudit(u, 'second_opinion.submit')
  // Patient never receives aiDraft — only the doctor's eventual finalOpinion.
  res.json({ request: { ...s, aiDraft: undefined } })
})
app.get('/api/second-opinion', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (u.role === 'dokter' || u.role === 'owner') {
    return res.json({ requests: listPendingSecondOpinions() })
  }
  const mine = listSecondOpinionsForPatient(u.email).map((s) => ({ ...s, aiDraft: undefined }))
  res.json({ requests: mine })
})
app.post('/api/second-opinion/:id/complete', requireAuth, requireVerifiedDoctor, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const finalOpinion = String((req.body as { finalOpinion?: string }).finalOpinion || '').slice(0, 4000)
  if (!finalOpinion.trim()) return res.status(400).json({ error: 'missing_opinion' })
  const s = completeSecondOpinion(req.params.id, { email: u.email, name: u.name }, finalOpinion)
  if (!s) return res.status(404).json({ error: 'not_found_or_already_completed' })
  addAudit(u, 'second_opinion.complete')
  res.json({ request: s })
})

// --- clinical (patients + EMR + vitals/supportive + education) ---
// Siapa boleh membaca/menulis rekam klinis pasien tertentu (lihat domains/clinical-records/aksesKlinis.ts).
// Klinisi hanya melihat pasien dalam tim perawatannya (penugasan eksplisit); pemilik melihat semua, setiap akses diaudit.
const aksesDaruratAktif = (u: User, pid: string) => !pasienRumahSakitLain(pid, u.id) && aksesDaruratBerlaku(riwayatAksesDarurat(), pid, u.id, new Date())
const bolehPasien = (u: User, patientId: string) => bolehAksesPasien(u, patientId, isOwner(u), findUserBySelfPatientId, (pid) => tertautKe(u, pid, getTautan()), (pid) => dalamTimPerawatan(pid, u.id) || aksesDaruratAktif(u, pid))
// Pembaca pasien = akses lewat rekam diri/tautan, bukan lewat tim perawatan atau akses darurat. Draf yang belum
// ditandatangani ditahan dari sesi ini di SEMUA jalur baca (lihat domains/clinical-records/drafUntukPasien.ts).
const rekamMilikSendiri = (u: User, pid: string) => tertautKe(u, pid, getTautan()) || findUserBySelfPatientId(pid)?.id === u.id
const dibacaSebagaiPasien = (u: User, pid: string) => !aksesSeluruhPasien(u, isOwner(u))
  && !(u.role === 'dokter' && (dalamTimPerawatan(pid, u.id) || aksesDaruratAktif(u, pid)))
const untukPembaca = <R,>(u: User, pid: string, rekam: R): R => dibacaSebagaiPasien(u, pid) ? rekamUntukPasien(rekam, u.id, getRecordHistory(pid), findUserBySelfPatientId(pid)?.id === u.id) : rekam
app.get('/api/clinical', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  addAudit(u, 'clinical.read')
  // Hasil lab dan rujukan hanya keluar lewat rute RBAC modul labResults, bukan lewat simpanan klinis mentah.
  const { hasilLab: _hl, rujukanKlinis: _rk, ...c } = getClinical()
  // Hash kode tautan tidak pernah keluar dari server.
  const { kodeTaut: _k, ...tanpaKode } = c as typeof c & { kodeTaut?: unknown }
  const terlihat = aksesSeluruhPasien(u, isOwner(u)) ? tanpaKode : saringKlinis(c, (pid) => bolehPasien(u, pid))
  // Draf klinisi yang belum ditandatangani ditahan pada rekam yang dibaca pemiliknya sebagai pasien.
  res.json(klinisUntukPasien(terlihat, u.id, (pid) => dibacaSebagaiPasien(u, pid), (pid) => findUserBySelfPatientId(pid)?.id === u.id))
})
app.post('/api/clinical/record', requireAuth, (req, res) => {
  if (!bolehPasien((req as express.Request & { user: User }).user, String((req.body as { patientId?: unknown })?.patientId ?? ''))) return res.status(403).json({ error: 'no access to this patient record' })
  const { patientId, record: kiriman } = req.body as { patientId?: string; record?: any }
  let record = kiriman
  if (!patientId) return res.status(400).json({ error: 'missing_patientId' })
  if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id.trim()) {
    return res.status(400).json({ error: 'missing_record_id' })
  }
  if (record.patientId !== patientId) return res.status(400).json({ error: 'record_patient_mismatch' })
  const actor = (req as express.Request & { user: User }).user
  // Tanda tangan dicap server; aturan integritas dibandingkan HANYA dengan encounter
  // yang sama. Encounter baru tidak boleh mewarisi tanda tangan dari kunjungan lama.
  const penulis = { id: actor.id, nama: actor.name, klinisi: actor.role === 'dokter', pasienSendiri: rekamMilikSendiri(actor, patientId) }
  const rekamLama = getRecord(patientId, record.id)
  // Pasien menyimpan salinan tanpa draf yang ditahan: bagian itu dikembalikan dari server, tidak pernah terhapus.
  if (dibacaSebagaiPasien(actor, patientId)) record = pulihkanYangDitahan(rekamLama, record, actor.id, getRecordHistory(patientId), findUserBySelfPatientId(patientId)?.id === actor.id)
  if (actor.role !== 'dokter' && !pemeriksaanTetapSama(rekamLama?.physicalExam, record.physicalExam)) {
    addAudit(actor, 'emr.examination_write_refused', patientId)
    return res.status(403).json({ error: 'clinician_required_for_examination' })
  }
  const tandaTanganDitolakAktor = tandaTanganDitolak(rekamLama, record, penulis)
  if (tandaTanganDitolakAktor) {
    addAudit(actor, 'emr.signature_refused', patientId)
    return res.status(403).json({ error: 'clinician_required_for_signature' })
  }
  const hasil = terapkanSimpanRekam(rekamLama, record, penulis, new Date())
  saveRecord(patientId, hasil.rekam, hasil.arsip)
  if (hasil.arsip) addAudit(actor, hasil.arsip.signedAt ? 'emr.signed_version_archived' : 'emr.draft_version_archived', patientId)
  addAudit(actor, 'emr.save', patientId)
  // Dibandingkan dengan kiriman ASLI: pemulihan draf yang ditahan sudah membuang persetujuan yang diminta.
  if (persetujuanDitolak(kiriman, hasil.rekam)) addAudit(actor, 'emr.consent_refused', patientId)
  // Pasien diberi tahu hanya saat catatan BARU ditandatangani, bukan pada setiap simpanan draf.
  const baruDitandatangani = rekamBertandaTangan(hasil.rekam) && hasil.rekam.signedAt !== rekamLama?.signedAt
  const patientUser = findUserBySelfPatientId(patientId)
  if (baruDitandatangani && patientUser && patientUser.id !== actor.id) {
    notify(patientUser.id, {
      title: 'Your medical record was updated 🩺',
      body: 'Your doctor has signed your AI-EMR note. Open it to see the education and the plan.',
      url: './#/education',
    }, 'notifVitals').catch(() => {})
  }
  res.json({ ok: true, record: untukPembaca(actor, patientId, hasil.rekam) })
})

// Tutup kunjungan bertanda tangan dan mulai draf baru (klinisi saja).
app.post('/api/clinical/encounter/close', requireAuth, (req, res) => {
  const actor = (req as express.Request & { user: User }).user
  const patientId = String((req.body as { patientId?: unknown })?.patientId ?? '')
  if (!patientId) return res.status(400).json({ error: 'missing_patientId' })
  if (!bolehPasien(actor, patientId)) return res.status(403).json({ error: 'no access to this patient record' })
  const hasil = tutupKunjungan(getRecord(patientId), { id: actor.id, nama: actor.name, klinisi: actor.role === 'dokter' }, new Date(), `emr-${randomUUID()}`)
  if (!hasil.ok) return res.status(hasil.alasan === 'not-clinician' ? 403 : 409).json({ error: hasil.alasan })
  closeEncounter(patientId, hasil.kunjungan, hasil.rekamBaru)
  addAudit(actor, 'emr.encounter_closed', patientId)
  res.json({ ok: true, encounter: hasil.kunjungan, record: hasil.rekamBaru })
})
app.get('/api/clinical/encounters/:patientId', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!bolehPasien(u, String(req.params.patientId))) return res.status(403).json({ error: 'no access to this patient record' })
  addAudit(u, 'emr.encounters.read', String(req.params.patientId))
  res.json({ encounters: getEncounters(String(req.params.patientId)) })
})

// Review manusia opsional (T-HR-02, HUMAN_VERIFICATION_OPTIONAL §5): identitas opsional, append-only, AI ditolak.
pasangRuteReviewManusia(app, {
  currentUserId: (req) => currentUser(req)?.id,
  baca: bacaReviewManusia,
  tambah: tambahReviewManusia,
  now: () => new Date(),
  newId: () => `hr-${randomUUID()}`,
  mcpToken: process.env.PANACEA_MCP_HTTP_BEARER_TOKEN?.trim() || undefined,
  writeLimiter: rateLimit({ windowMs: 15 * 60_000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'rate_limited' } }),
})

// Hasil lab + rujukan: siklus hidup teraudit, backend sumber kebenaran (lihat modules/labResults).
pasangRuteHasilLab(app, {
  requireAuth,
  isOwner: (u) => isOwner(u as User),
  idPasienDiri,
  pasienTertaut: (userId) => Object.values(getTautan()).filter((t) => t.userId === userId).map((t) => t.patientId),
  pasienDitugaskan,
  konteks: () => ({ hasil: repoHasilLab(), rujukan: repoRujukan(), now: () => new Date(), newId: (p) => `${p}-${randomUUID()}` }),
  audit: (u, aksi, target) => addAudit(u as User, aksi, target),
})

// Project Nusantara: sinkronisasi kunjungan offline (Puskesmas/daerah tanpa internet). Aturan simpan
// rekam dan akses pasien SAMA dengan /api/clinical/record; perangkat offline tidak bisa menandatangani.
pasangRuteSinkronOffline(app, {
  requireAuth,
  repo: {
    ambilRekam: (pid, rid) => getRecord(pid, rid),
    simpanRekam: (pid, rekam, arsip) => saveRecord(pid, rekam, arsip),
    pasienAda: (pid) => getClinical().patients.some((p) => p?.id === pid),
    tambahPasien: (p) => addPatient(p),
    ambilHasil: ambilHasilSinkron,
    simpanHasil: simpanHasilSinkron,
    ambilPerangkat: ambilPerangkatOffline,
    simpanPerangkat: simpanPerangkatOffline,
  },
  aturan: { pemeriksaanTetapSama, terapkanSimpanRekam },
  daftarPerangkat: daftarPerangkatOffline,
  daftarRekam: (pid) => getRecords(pid),
  rekamUntukPembaca: (u, pid, rekam) => untukPembaca(u as User, pid, rekam),
  pulihkanYangDitahan: (u, pid, lama, rekam) => dibacaSebagaiPasien(u as User, pid) ? pulihkanYangDitahan(lama, rekam, u.id, getRecordHistory(pid), findUserBySelfPatientId(pid)?.id === u.id) : rekam,
  bolehPasien: (u, pid) => bolehPasien(u as User, pid),
  // Sama dengan POST /api/clinical/patient: hanya dokter, id baru, bukan id diri/cadangan.
  bolehBuatPasienBaru: (u, pid) => u.role === 'dokter' && pid.length > 0 && pid.length <= 96 && !pid.startsWith('self-')
    && !idPasienDicadangkan(pid) && !getClinical().patients.some((p) => p?.id === pid),
  masukkanKeTim: (pid, userId) => { tugaskanStaf(pid, userId) },
  isOwner: (u) => isOwner(u as User),
  audit: (u, aksi, target) => addAudit(u as User, aksi, target),
  now: () => new Date(),
  newId: (p) => `${p}-${randomUUID()}`,
})

// Tautan pasien praktik -> akun pasien, disetujui pasien lewat kode sekali pakai.
app.post('/api/clinical/patient/:patientId/link-code', requireAuth, (req, res) => {
  const actor = (req as express.Request & { user: User }).user
  const pid = String(req.params.patientId)
  if (!getClinical().patients.some((p) => p?.id === pid)) return res.status(404).json({ error: 'no-patient' })
  if (klinisiAtauPemilik(actor, isOwner(actor)) && !bolehPasien(actor, pid)) return res.status(403).json({ error: 'no access to this patient record' })
  const h = terbitkanKodeTaut(pid, { id: actor.id, klinisi: klinisiAtauPemilik(actor, isOwner(actor)) }, new Date())
  if (!h.ok) return res.status(h.alasan === 'not-clinician' ? 403 : 400).json({ error: h.alasan })
  simpanKodeTaut(h.catatan)
  addAudit(actor, 'emr.link_code_issued', pid)
  res.json({ code: h.kode, expiresAt: h.catatan.kedaluwarsa })
})
app.get('/api/clinical/patient/:patientId/link-status', requireAuth, (req, res) => {
  const actor = (req as express.Request & { user: User }).user
  if (!klinisiAtauPemilik(actor, isOwner(actor))) return res.status(403).json({ error: 'not-clinician' })
  if (!bolehPasien(actor, String(req.params.patientId))) return res.status(403).json({ error: 'no access to this patient record' })
  res.json(statusTautanPasien(String(req.params.patientId), getTautan()))
})
app.post('/api/clinical/link', requireAuth, (req, res) => {
  const actor = (req as express.Request & { user: User }).user
  const hasil = tebusKodeTaut(String((req.body as { code?: unknown })?.code ?? ''), actor, getKodeTaut(), getTautan(), new Date())
  if (!hasil.ok) { addAudit(actor, 'emr.link_failed', hasil.alasan); return res.status(hasil.alasan === 'invalid' ? 404 : 409).json({ error: hasil.alasan }) }
  simpanTautan(hasil.tautan, hasil.kodeHash)
  addAudit(actor, 'emr.linked', hasil.tautan.patientId)
  res.json({ ok: true, patientId: hasil.tautan.patientId })
})
app.get('/api/clinical/links', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({ links: Object.values(getTautan()).filter((t) => t.userId === u.id).map((t) => ({ patientId: t.patientId, linkedAt: t.ditautkanPada })) })
})
app.delete('/api/clinical/link/:patientId', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const pid = String(req.params.patientId), semuaTautan = getTautan(), t = Object.prototype.hasOwnProperty.call(semuaTautan, pid) ? semuaTautan[pid] : undefined
  if (!t) return res.status(404).json({ error: 'not-linked' })
  if (t.userId !== u.id && !bolehPasien(u, pid)) return res.status(403).json({ error: 'forbidden' })
  hapusTautan(pid)
  addAudit(u, 'emr.unlinked', pid)
  res.json({ ok: true })
})

// Akses darurat (break-glass, EXT-F1-A): dokter terverifikasi membuka satu pasien di luar timnya untuk 4 jam,
// dengan kode alasan dan catatan; diaudit dan dilaporkan ke pemilik. Maks 5 per dokter per 24 jam.
app.post('/api/clinical/break-glass', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const c = getClinical()
  const h = bukaAksesDarurat((req.body ?? {}) as Record<string, unknown>, u, new Date(), riwayatAksesDarurat(),
    // Pasien rumah sakit lain dijawab sama dengan pasien yang tidak ada: keberadaannya pun tidak dibocorkan.
    (pid) => !pasienRumahSakitLain(pid, u.id) && (c.patients.some((p) => p?.id === pid) || Object.prototype.hasOwnProperty.call(c.records, pid)))
  if (!h.ok) { addAudit(u, `emr.break_glass.rejected:${h.alasan}`, typeof req.body?.patientId === 'string' ? req.body.patientId.slice(0, 96) : undefined); return res.status(h.status).json({ error: h.alasan }) }
  simpanAksesDarurat(h.akses)
  addAudit(u, `emr.break_glass:${h.akses.alasan}`, h.akses.patientId)
  alertOwner('Break-glass access opened', `${h.akses.alasan} until ${h.akses.berakhir} (audit has the clinician and patient)`)
  res.json({ ok: true, patientId: h.akses.patientId, reason: h.akses.alasan, expiresAt: h.akses.berakhir })
})

// Semua encounter pasien (newest first). Akses identik dengan rekam klinis.
app.get('/api/clinical/records/:patientId', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const patientId = String(req.params.patientId)
  if (!bolehPasien(u, patientId)) return res.status(403).json({ error: 'no access to this patient record' })
  addAudit(u, 'emr.encounters.read', patientId)
  res.json({ records: getRecords(patientId).map((r) => untukPembaca(u, patientId, r)) })
})

// Riwayat versi bertanda tangan (akses sama dengan rekamnya), opsional per encounter.
app.get('/api/clinical/record-history/:patientId', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const patientId = String(req.params.patientId)
  if (!bolehPasien(u, patientId)) return res.status(403).json({ error: 'no access to this patient record' })
  const recordId = typeof req.query.recordId === 'string' ? req.query.recordId : undefined
  addAudit(u, 'emr.history.read', recordId ? `${patientId}:${recordId}` : patientId)
  res.json({ history: getRecordHistory(patientId, recordId).map((r) => untukPembaca(u, patientId, r)) })
})
app.post('/api/clinical/education', requireAuth, (req, res) => {
  if (!bolehPasien((req as express.Request & { user: User }).user, String((req.body as { patientId?: unknown })?.patientId ?? ''))) return res.status(403).json({ error: 'no access to this patient record' })
  const { patientId, sheet } = req.body as { patientId?: string; sheet?: unknown }
  if (!patientId) return res.status(400).json({ error: 'missing_patientId' })
  // Penulis dan waktu dicap server: lembar dari draf klinisi baru sampai ke pasien setelah rekamnya ditandatangani.
  const pencatat = (req as express.Request & { user: User }).user
  const rekam = getRecords(patientId)
  // Satu lembar per pasien: simpanan pasien tidak boleh menghapus lembar klinisi yang belum boleh ia lihat.
  const semuaLembar = getClinical().education
  const lama = Object.prototype.hasOwnProperty.call(semuaLembar, patientId) ? semuaLembar[patientId] : undefined
  if (lama && dibacaSebagaiPasien(pencatat, patientId)
    && !edukasiBolehDilihatPasien(lama, rekam, [...getRecordHistory(patientId), ...getEncounters(patientId)], pencatat.id, findUserBySelfPatientId(patientId)?.id === pencatat.id)) {
    return res.status(409).json({ error: 'Your clinician has prepared an education sheet that is waiting for a signature, so this one was not saved.' })
  }
  saveEducation(patientId, sheet && typeof sheet === 'object' ? { ...(sheet as object), dicatatOleh: { id: pencatat.id, klinisi: klinisiAtauPemilik(pencatat, isOwner(pencatat)), pada: new Date().toISOString(), menungguRekam: rekamYangDitunggu(rekam) } } : sheet)
  addAudit(pencatat, 'clinical.education.save', patientId)
  res.json({ ok: true })
})
app.post('/api/clinical/vital', requireAuth, (req, res) => {
  if (!bolehPasien((req as express.Request & { user: User }).user, String((req.body as { patientId?: unknown })?.patientId ?? ''))) return res.status(403).json({ error: 'no access to this patient record' })
  const { patientId, vital } = req.body as { patientId?: string; vital?: unknown }
  if (!patientId) return res.status(400).json({ error: 'missing_patientId' })
  // Siapa yang mencatat (dari sesi, bukan payload): klinisi → 'clinician-entered', selain itu 'patient-reported'.
  const pencatat = (req as express.Request & { user: User }).user
  const vitalTercap = vital && typeof vital === 'object' ? { ...(vital as object), dicatatOleh: { id: pencatat.id, klinisi: klinisiAtauPemilik(pencatat, isOwner(pencatat)) } } : vital
  addVital(patientId, vitalTercap)
  addAudit(pencatat, 'clinical.vital.add', patientId)
  res.json({ ok: true })
})
app.post('/api/clinical/supportive', requireAuth, (req, res) => {
  if (!bolehPasien((req as express.Request & { user: User }).user, String((req.body as { patientId?: unknown })?.patientId ?? ''))) return res.status(403).json({ error: 'no access to this patient record' })
  const { patientId, result } = req.body as { patientId?: string; result?: unknown }
  if (!patientId) return res.status(400).json({ error: 'missing_patientId' })
  // Siapa yang mencatat (dari sesi, bukan payload): klinisi → 'clinician-entered', selain itu 'patient-reported'.
  const pencatat = (req as express.Request & { user: User }).user
  const resultTercap = result && typeof result === 'object' ? { ...(result as object), dicatatOleh: { id: pencatat.id, klinisi: klinisiAtauPemilik(pencatat, isOwner(pencatat)) } } : result
  addSupportive(patientId, resultTercap)
  addAudit(pencatat, 'clinical.supportive.add', patientId)
  res.json({ ok: true })
})
app.post('/api/clinical/patient', requireAuth, (req, res) => {
  const { patient } = req.body as { patient?: unknown }
  if (!patient) return res.status(400).json({ error: 'missing_patient' })
  const pembuat = (req as express.Request & { user: User }).user
  const pidBaru = String((patient as { id?: unknown })?.id ?? '')
  // Klinisi yang membuat pasien praktik BARU otomatis masuk tim perawatannya. Pasien yang sudah ada tidak dapat
  // "diklaim" dengan mengirim ulang id-nya: tetap butuh akses (penugasan) yang sudah ada.
  const pasienBaruKlinisi = pembuat.role === 'dokter' && pidBaru.length > 0 && pidBaru.length <= 96 && !pidBaru.startsWith('self-')
    && !idPasienDicadangkan(pidBaru) && !getClinical().patients.some((p) => p?.id === pidBaru)
  if (!pasienBaruKlinisi && !bolehPasien(pembuat, pidBaru)) return res.status(403).json({ error: 'patients can only create their own record' })
  addPatient(patient)
  if (pasienBaruKlinisi) { tugaskanStaf(pidBaru, pembuat.id); addAudit(pembuat, 'care_team.self_assign_on_create', pidBaru) }
  addAudit(pembuat, 'clinical.patient.create', pidBaru)
  res.json({ ok: true })
})

// --- user settings / preferences (cross-device sync; no secrets) ---
app.get('/api/settings', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({ settings: getSettings(u.id) })
})
app.put('/api/settings', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const prefs = (req.body as { settings?: Record<string, unknown> }).settings ?? {}
  // Sebaran (...rest) mengubah larik menjadi {0:..,1:..}; tanpa pemeriksaan ini muatan non-objek diterima dan disimpan sebagai kunci sampah.
  if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) return res.status(400).json({ error: 'invalid settings payload' })
  // Defensive: never persist the Anthropic API key server-side.
  const { apiKey: _drop, ...rest } = prefs as Record<string, unknown>
  // Entitlements and alert-cooldown stamps live in this same blob, so an
  // unfiltered write let a user grant themselves paid features and verified
  // status. Only the server may set those.
  const { safe, rejected } = stripServerOwnedSettings(rest)
  if (rejected.length) {
    console.warn(`[settings] ${penandaLog(config.jwtSecret, u.email)} attempted to write server-owned keys: ${rejected.join(', ')}`)
  }
  try {
    saveSettings(u.id, safe)
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
    return
  }
  res.json({ ok: true, settings: getSettings(u.id), rejected })
})

// Per-user health profile (manual / WHOOP / Apple Watch / other). Stored by
// email so it follows the user across devices.
app.get('/api/health-profile', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({ profile: getHealthProfile(u.email) })
})
app.put('/api/health-profile', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const data = (req.body as { profile?: Record<string, unknown> }).profile ?? {}
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    res.status(400).json({ error: 'invalid health profile payload' })
    return
  }
  try {
    res.json({ ok: true, profile: saveHealthProfile(u.email, buangKunciDiary(data as Record<string, unknown>)) })
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})
// Daftar self-vital / VO₂max dari AppState: digabung per id setelah validasi, supaya perangkat kedua tidak menghapus catatan akun.
app.put('/api/health-series/self-vitals', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  try {
    const selfVitalsLog = gabungSelfVitalsLog(getHealthProfile(u.email), (req.body as { selfVitals?: unknown })?.selfVitals)
    res.json({ ok: true, selfVitals: saveHealthProfile(u.email, { selfVitalsLog }).selfVitalsLog })
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})
app.put('/api/health-series/vo2max', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  try {
    const vo2maxEntries = gabungVo2maxLog(getHealthProfile(u.email), (req.body as { vo2maxLog?: unknown })?.vo2maxLog)
    res.json({ ok: true, vo2maxLog: saveHealthProfile(u.email, { vo2maxEntries }).vo2maxEntries })
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})
app.put('/api/health-series/diary', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const body = req.body as { sleepLogs?: unknown; foods?: unknown; wellness?: unknown; trainingLogs?: unknown; gpsActivities?: unknown; removeFoodIds?: unknown; removeSleepIds?: unknown; removeTrainingIds?: unknown; removeGpsIds?: unknown }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ error: 'invalid diary payload' })
    return
  }
  try {
    const patch = susunPatchDiary(getHealthProfile(u.email), body)
    const profil = saveHealthProfile(u.email, patch)
    res.json({ ok: true, sleep: profil.diarySleep, foods: profil.diaryFoods ?? [], wellness: profil.diaryWellness ?? [] })
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})

// Riwayat lab pribadi. Kepemilikan dari sesi terautentikasi saja (tanpa id di
// jalur), validasi di server, dan tulisan lama ditolak (409) agar penghapusan
// di perangkat lain tidak dihidupkan kembali. Lihat server/src/domains/clinical-records/labLog.ts.
app.get('/api/lab-log', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json(getLabLog(u.email) ?? { log: {}, diperbaruiPada: null })
})
// Satu revisi longitudinal untuk akun ini: lab + care + (untuk pasien) EMR.
// Isi diambil dari penyimpanan yang sudah ada; klien tidak mengirim peristiwa.
app.get('/api/keadaan-longitudinal', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const kini = new Date()
  const tersimpan = getLabLog(u.email)
  const plans = listSignedCarePlans()
    .filter((p) => p.pasienEmail === u.email && !p.dicabut && izinBerlaku(listLabShares().find((i) => i.id === p.izinId), p.dokterEmail, kini))
    .map((p) => ({ plan: p.rencana, reports: listCareReports(u.email, p.rencana.id).slice(-7) }))
  const reviews = listLabReviews(u.email)
  // Klinisi tetap memakai /api/clinical untuk praktik. Jalur ini hanya rekam diri.
  let clinical: { records: Record<string, unknown>; vitals: Record<string, unknown[]>; encounters: Record<string, unknown[]> } | null = null
  if (u.role === 'pasien') {
    const saringan = klinisUntukPasien(saringKlinis(getClinical(), (pid) => bolehPasien(u, pid)), u.id, (pid) => dibacaSebagaiPasien(u, pid), (pid) => findUserBySelfPatientId(pid)?.id === u.id)
    clinical = {
      records: saringan.records as Record<string, unknown>,
      vitals: saringan.vitals as Record<string, unknown[]>,
      encounters: (saringan.encounters ?? {}) as Record<string, unknown[]>,
    }
  }
  res.json(susunKeadaanLongitudinal({
    subjectId: u.id,
    generatedAt: kini.toISOString(),
    lab: { log: tersimpan?.log, diperbaruiPada: tersimpan?.diperbaruiPada ?? null },
    care: { plans, reviews },
    clinical,
    device: getHealthProfile(u.email),
  }))
})
app.put('/api/lab-log', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const body = req.body as { log?: unknown; diperbaruiPada?: unknown }
  try {
    const kini = new Date()
    const baru = { log: validasiLogLab(body?.log, kini), diperbaruiPada: validasiCapWaktu(body?.diperbaruiPada, kini) }
    const { diterima, hasil } = terimaTulisan(getLabLog(u.email), baru)
    if (diterima) {
      putLabLog(u.email, hasil)
      addAudit(u, 'lab.log.updated', u.id)
    }
    res.status(diterima ? 200 : 409).json(hasil)
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})

// Riwayat lab sebagai FHIR R4 + izin pasien untuk dokter (server/src/domains/clinical-records/labFhir.ts).
app.get('/api/lab-log/fhir', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json(logKeBundelFhir(getLabLog(u.email)?.log ?? {}, `Patient/${u.id}`, new Date().toISOString()))
})
app.get('/api/lab-log/shares', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({ shares: listLabShares().filter((i) => i.pasienEmail === u.email), audit: listLabAudit(u.email), reviews: listLabReviews(u.email) })
})
app.post('/api/lab-log/shares', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  try {
    const b = req.body as { dokterEmail?: unknown; hari?: unknown }
    const izin = buatIzin(u.email, b?.dokterEmail, b?.hari, new Date())
    // Satu izin aktif per dokter: berbagi ulang menggantikan yang lama (tercatat).
    for (const lama of listLabShares().filter((i) => i.pasienEmail === u.email && i.dokterEmail === izin.dokterEmail && !i.dicabut)) {
      revokeLabShare(lama.id, u.email, izin.dibuat)
      addLabAudit({ waktu: izin.dibuat, pasienEmail: u.email, aktor: u.email, aksi: 'izin-dicabut', izinId: lama.id })
    }
    addLabShare(izin)
    addLabAudit({ waktu: izin.dibuat, pasienEmail: u.email, aktor: u.email, aksi: 'izin-dibuat', izinId: izin.id })
    // Tanpa nama/nilai di isi notifikasi: push bisa tampil di layar kunci.
    const dokter = getUserByEmail(izin.dokterEmail)
    if (dokter) void notify(dokter.id, { title: 'Lab results shared with you', body: 'A patient gave you read access. Open Clinical to review.', url: '/clinical-hub' }).catch((e) => console.warn('[lab-share] notify failed', (e as Error).message))
    res.json(izin)
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})
app.delete('/api/lab-log/shares/:id', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const waktu = new Date().toISOString()
  const i = revokeLabShare(String(req.params.id), u.email, waktu)
  if (!i) { res.status(404).json({ error: 'not found' }); return }
  addLabAudit({ waktu, pasienEmail: u.email, aktor: u.email, aksi: 'izin-dicabut', izinId: i.id })
  res.json(i)
})
// Dokter: hanya peran dokter terverifikasi (peran efektif dari requireAuth),
// hanya izin yang menyebut emailnya, belum kedaluwarsa, belum dicabut.
app.get('/api/clinician/lab-shares', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (u.role !== 'dokter') { res.status(403).json({ error: 'verified clinician role required' }); return }
  const kini = new Date()
  res.json({
    shares: listLabShares().filter((i) => izinBerlaku(i, u.email, kini)).map((i) => ({
      id: i.id, berakhir: i.berakhir, pasien: getUserByEmail(i.pasienEmail)?.name ?? 'Patient',
    })),
  })
})
app.get('/api/clinician/lab-shares/:id/fhir', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (u.role !== 'dokter') { res.status(403).json({ error: 'verified clinician role required' }); return }
  const kini = new Date()
  const izin = listLabShares().find((i) => i.id === String(req.params.id))
  if (!izinBerlaku(izin, u.email, kini)) { res.status(404).json({ error: 'no active access' }); return }
  const pasien = getUserByEmail(izin.pasienEmail)
  addLabAudit({ waktu: kini.toISOString(), pasienEmail: izin.pasienEmail, aktor: u.email, aksi: 'dibaca-dokter', izinId: izin.id })
  // Daily-care vital thresholds may see only server-stamped clinician-entered
  // vitals belonging to this account's self record or an explicitly linked
  // practice record. Patient-entered vitals are deliberately omitted.
  const patientRecordIds = pasien
    ? new Set([
        ...Object.keys(getClinical().vitals).filter((patientId) => findUserBySelfPatientId(patientId)?.id === pasien.id),
        ...Object.values(getTautan()).filter((t) => t.userId === pasien.id).map((t) => t.patientId),
      ])
    : new Set<string>()
  const verifiedVitals = [...patientRecordIds]
    .flatMap((patientId) => getClinical().vitals[patientId] ?? [])
    .filter((v) => v?.dicatatOleh?.klinisi === true && typeof v?.dicatatOleh?.id === 'string')
  res.json({
    pasien: pasien?.name ?? 'Patient', dibuat: izin.dibuat, berakhir: izin.berakhir,
    reviews: listLabReviews(izin.pasienEmail).filter((t) => t.dokterEmail === u.email),
    bundle: logKeBundelFhir(getLabLog(izin.pasienEmail)?.log ?? {}, `Patient/${pasien?.id ?? 'unknown'}`, kini.toISOString()),
    verifiedVitals,
  })
})

// Tinjauan klinisi atas hasil lab yang dibagikan: dokter terverifikasi, izin
// berlaku, dicatat di audit pasien. Tidak mengubah angka lab pasien.
app.post('/api/clinician/lab-shares/:id/review', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (u.role !== 'dokter') { res.status(403).json({ error: 'verified clinician role required' }); return }
  const kini = new Date()
  const izin = listLabShares().find((i) => i.id === String(req.params.id))
  if (!izinBerlaku(izin, u.email, kini)) { res.status(404).json({ error: 'no active access' }); return }
  try {
    const t = buatTinjauan(izin, req.body as Record<string, unknown>, kini)
    addLabReview(t)
    addLabAudit({ waktu: t.ditinjau, pasienEmail: izin.pasienEmail, aktor: u.email, aksi: 'ditinjau-dokter', izinId: izin.id })
    const pasien = getUserByEmail(izin.pasienEmail)
    if (pasien) void notify(pasien.id, { title: 'Your doctor reviewed a lab result', body: 'Open your lab results to see the review.', url: '/tubuh' }).catch((e) => console.warn('[lab-review] notify failed', (e as Error).message))
    res.json(t)
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})

// Anamnesis harian (Continuous Care). Relasi perawatan = izin pasien yang sama
// dengan berbagi lab: dokter terverifikasi + izin berlaku. Laporan disimpan
// sebagai jawaban MENTAH; prioritas dihitung ulang oleh kernel di sisi dokter.
app.post('/api/clinician/lab-shares/:id/care-plan', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (u.role !== 'dokter') { res.status(403); addAudit(u, 'care.plan.signature_refused', String(req.params.id)); res.json({ error: 'verified clinician role required' }); return }
  const kini = new Date()
  const izin = listLabShares().find((i) => i.id === String(req.params.id))
  if (!izinBerlaku(izin, u.email, kini)) { res.status(404).json({ error: 'no active access' }); return }
  const pasien = getUserByEmail(izin.pasienEmail)
  if (!pasien) { res.status(404).json({ error: 'patient not found' }); return }
  try {
    const body = req.body as { signIntent?: unknown; existingPlanId?: unknown }
    const prior = body?.existingPlanId === undefined ? undefined : listCarePlans().find(p =>
      p.rencana.id === body.existingPlanId && p.izinId === izin.id && p.dokterEmail === u.email && !p.dicabut)
    if (body?.existingPlanId !== undefined && (!prior || prior.rencana.clinicianId !== u.id || prior.rencana.subjectId !== pasien.id)) {
      addAudit(u, 'care.plan.signature_refused', pasien.id)
      res.status(404).json({ error: 'no owned care plan awaiting signature' }); return
    }
    const draft = prior?.rencana ?? susunRencana(req.body, pasien.id, u.id, kini)
    if (body?.signIntent !== true) {
      addAudit(u, 'care.plan.signature_refused', pasien.id)
      res.status(409).json({ error: 'explicit clinician signature required' }); return
    }
    const rencana = signCarePlan(draft, u.id, kini)
    addCarePlan({ izinId: izin.id, pasienEmail: izin.pasienEmail, dokterEmail: u.email, dibuat: kini.toISOString(), rencana })
    addAudit(u, 'care.plan.signed', rencana.id)
    addLabAudit({ waktu: kini.toISOString(), pasienEmail: izin.pasienEmail, aktor: u.email, aksi: 'rencana-harian', izinId: izin.id })
    void notify(pasien.id, { title: 'Your doctor set up a daily check-in', body: 'Open Your Body to answer today\'s questions.', url: '/tubuh' }).catch((e) => console.warn('[care-plan] notify failed', (e as Error).message))
    res.json(rencana)
  } catch (e) {
    addAudit(u, 'care.plan.rejected', pasien.id)
    res.status(400).json({ error: (e as Error).message })
  }
})
// Ekspor FHIR R4 (Questionnaire + QuestionnaireResponse) — izin berlaku, diaudit.
app.get('/api/clinician/lab-shares/:id/care/fhir', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (u.role !== 'dokter') { res.status(403).json({ error: 'verified clinician role required' }); return }
  const kini = new Date()
  const izin = listLabShares().find((i) => i.id === String(req.params.id))
  if (!izinBerlaku(izin, u.email, kini)) { res.status(404).json({ error: 'no active access' }); return }
  const p = listSignedCarePlans().find((x) => x.pasienEmail === izin.pasienEmail && x.dokterEmail === u.email && !x.dicabut)
  if (!p) { res.status(404).json({ error: 'no daily plan' }); return }
  addLabAudit({ waktu: kini.toISOString(), pasienEmail: izin.pasienEmail, aktor: u.email, aksi: 'dibaca-dokter', izinId: izin.id })
  const pasienRef = `Patient/${getUserByEmail(izin.pasienEmail)?.id ?? 'unknown'}`
  res.type('application/fhir+json').json(laporanKeBundelFhir(p.rencana, listCareReports(izin.pasienEmail, p.rencana.id), pasienRef, kini.toISOString()))
})

app.get('/api/clinician/lab-shares/:id/care', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (u.role !== 'dokter') { res.status(403).json({ error: 'verified clinician role required' }); return }
  const kini = new Date()
  const izin = listLabShares().find((i) => i.id === String(req.params.id))
  if (!izinBerlaku(izin, u.email, kini)) { res.status(404).json({ error: 'no active access' }); return }
  const p = listSignedCarePlans().find((x) => x.pasienEmail === izin.pasienEmail && x.dokterEmail === u.email && !x.dicabut)
  if (p) addLabAudit({ waktu: kini.toISOString(), pasienEmail: izin.pasienEmail, aktor: u.email, aksi: 'dibaca-dokter', izinId: izin.id })
  const unsigned = listCarePlans().find(x => x.izinId === izin.id && x.dokterEmail === u.email && !x.dicabut && !isSignedCarePlan(x.rencana))
  res.json({ plan: p?.rencana ?? null, unsignedPlan: unsigned?.rencana ?? null, reports: p ? listCareReports(izin.pasienEmail, p.rencana.id) : [] })
})
// Pasien: rencana aktif dari dokter yang IZINNYA MASIH BERLAKU; dicabut = berhenti.
app.get('/api/care/plans', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const kini = new Date()
  const aktif = listSignedCarePlans().filter((p) => p.pasienEmail === u.email && !p.dicabut && izinBerlaku(listLabShares().find((i) => i.id === p.izinId), p.dokterEmail, kini))
  res.json({ plans: aktif.map((p) => ({ plan: p.rencana, dokterEmail: p.dokterEmail, reports: listCareReports(u.email, p.rencana.id).slice(-7) })) })
})
app.post('/api/care/reports', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const kini = new Date()
  const b = req.body as { planId?: unknown }
  const p = listSignedCarePlans().find((x) => x.rencana.id === String(b?.planId ?? '') && x.pasienEmail === u.email && !x.dicabut)
  if (!p || !izinBerlaku(listLabShares().find((i) => i.id === p.izinId), p.dokterEmail, kini)) { res.status(404).json({ error: 'no active daily check-in' }); return }
  try {
    const laporan = susunLaporan(p.rencana, req.body, kini)
    const sama = laporan.clientId ? listCareReports(u.email, p.rencana.id).find((l) => l.clientId === laporan.clientId) : undefined
    if (sama) { res.json(sama); return }
    addCareReport(u.email, laporan)
    addAudit(u, 'care.report.created', p.rencana.id)
    res.json(laporan)
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})

// Per-user webhook token + endpoint for automatic Apple Health sync via the
// "Health Auto Export" app (HealthyApps). The app POSTs its own JSON export to
// the URL below on a schedule; the opaque token in the path IS the auth (no
// login/cookie possible from a background phone automation).
app.get('/api/health-profile/webhook-token', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (req.query.create === '0') {
    const token = peekHealthWebhookToken(u.email)
    return res.json({ token, active: Boolean(token) })
  }
  return res.json({ token: getHealthWebhookToken(u.email), active: true })
})
app.post('/api/health-profile/webhook-token/rotate', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const token = rotateHealthWebhookToken(u.email)
  addAudit(u, 'health_webhook.token_rotated', u.id)
  res.json({ token, active: true })
})
app.delete('/api/health-profile/webhook-token', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const revoked = revokeHealthWebhookToken(u.email)
  addAudit(u, 'health_webhook.token_revoked', u.id)
  res.json({ ok: true, revoked, active: false })
})
// Reuses the global express.json() limit (12mb, set at app.use above) — plenty
// for an incremental daily export of a handful of metrics.
app.post('/api/health-webhook/:token', (req, res) => {
  const email = emailForWebhookToken(req.params.token)
  if (!email) {
    res.status(404).json({ error: 'unknown_token' })
    return
  }
  // Operational logs contain counts only: client-controlled health labels can
  // contain private text or newlines. Preserve naming evidence in the
  // authenticated, account-scoped delivery diagnostics below.
  const rawMetrics = (req.body as { data?: { metrics?: { name?: string; data?: unknown[] }[] } })?.data?.metrics
  const metricNames = Array.isArray(rawMetrics) ? rawMetrics.map((m) => `${m?.name ?? '?'}(${m?.data?.length ?? 0})`) : []
  const mapped = parseHealthWebhookPayload(req.body)
  const workoutCount = Array.isArray((req.body as { data?: { workouts?: unknown[] } })?.data?.workouts)
    ? (req.body as { data: { workouts: unknown[] } }).data.workouts.length
    : 0
  console.log(`[health-webhook] ${penandaLog(config.jwtSecret, email)}: groups=${Array.isArray(rawMetrics) ? rawMetrics.length : 0} workouts=${workoutCount} matched=${Object.keys(mapped).length}`)

  try {
    const payloadSha256 = createHash('sha256').update(JSON.stringify(req.body ?? null)).digest('hex')
    if (isDuplicateWebhookPayload(email, payloadSha256)) {
      res.status(200).json({
        ok: true,
        deduplicated: true,
        imported: 0,
        hrSamples: 0,
        sleepNights: 0,
        workoutsSaved: 0,
        hrNotifications: 0,
        payloadSha256Prefix: payloadSha256.slice(0, 16),
      })
      return
    }
    // Series FIRST, and unconditionally. Health Auto Export sends one Data Type
    // per automation, so a "Workouts" automation arrives with data.workouts and
    // NO data.metrics at all. Bailing out on an empty metric map would have
    // thrown that entire payload away — including the densest heart-rate data
    // the phone can produce.
    const hrSamples = extractHeartRateSeries(req.body)
    const hrBaru = appendHrSamples(email, hrSamples)
    // Store the sessions themselves, not just their heart rates. Without this
    // a correctly-configured Workouts automation still produced an empty
    // Riwayat Latihan, because that screen only ever read localStorage.
    const rawWorkouts = (req.body as { data?: { workouts?: Record<string, unknown>[] } })?.data?.workouts
    const latihanBaru = appendWorkouts(email, Array.isArray(rawWorkouts) ? rawWorkouts as Record<string, any>[] : [])

    // The "Heart Rate Notifications" data type had no handling at all: the
    // payload was accepted, logged as matching nothing, and dropped.
    const rawNotifs = (req.body as { data?: { heartRateNotifications?: Record<string, unknown>[] } })?.data?.heartRateNotifications
    const notifBaru = appendHrNotifications(email, Array.isArray(rawNotifs) ? rawNotifs as Record<string, any>[] : [])
    const tidurBaru = appendSleepSessions(email, extractSleepSessions(req.body))

    // Zone alert rides on the sync that just delivered the data — there is no
    // other moment the server learns a heart rate changed.
    const zoneUser = getUserByEmail(email)
    if (zoneUser) checkHrZoneAlert(zoneUser.id, hrSamples).catch(() => {})

    // Record what this payload actually contained, so the app can diagnose a
    // silent misconfiguration itself instead of the user having to send in
    // their exporter config for someone to read by hand.
    const diukurPada = newestSampleDate(req.body)
    recordWebhookDelivery(email, {
      at: new Date().toISOString(),
      metricGroups: Array.isArray(rawMetrics)
        ? rawMetrics.map((m) => ({ name: String(m?.name ?? '?'), samples: m?.data?.length ?? 0 }))
        : [],
      workouts: workoutCount,
      hrSamples: hrBaru,
      sleepNights: tidurBaru,
      matched: Object.keys(mapped),
      newestSampleDate: diukurPada,
      payloadSha256,
    })

    if (!Object.keys(mapped).length) {
      res.status(200).json({
        ok: true,
        imported: 0,
        hrSamples: hrBaru,
        sleepNights: tidurBaru,
        workoutsSaved: latihanBaru,
        hrNotifications: notifBaru,
        hint: hrBaru > 0 || tidurBaru > 0 || latihanBaru > 0 || notifBaru > 0
          ? 'Tidak ada metrik ringkas yang cocok, namun deret sampel tetap tersimpan — ini normal untuk otomatisasi bertipe Workouts.'
          : 'Tidak ada metrik yang cocok — kemungkinan belum ada data untuk rentang tanggal yang dipilih (mis. VO2max/berat badan tidak tercatat setiap hari). Coba perluas Date Range ke "Last 7 Days".',
        metricsReceived: metricNames,
      })
      return
    }

    // Store the latest values AND auto-append a dated snapshot to the trend
    // history + stamp the sync time, so device data is processed and shown on
    // the website automatically with no manual save.
    const profile = recordDeviceHealthSync(email, mapped, 'Apple Watch', diukurPada)
    res.json({
      ok: true,
      imported: Object.keys(mapped).length,
      hrSamples: hrBaru,
      sleepNights: tidurBaru,
      workoutsSaved: latihanBaru,
      hrNotifications: notifBaru,
      syncedAt: profile.lastDeviceSyncAt,
      profile,
    })
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})

// Sessions pushed by the device, in the exporter's own shape so the frontend
// can reuse the same parser it uses for manual uploads.
app.get('/api/workouts', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const workouts = getWorkouts(u.email)
  res.json({ workouts, count: workouts.length })
})

// Katalog metrik: dipakai layar profil untuk menampilkan SEMUA yang tertangkap,
// beserta label, kategori dan satuannya, tanpa menduplikasi daftar di frontend.
app.get('/api/health-metrics/catalog', (_req, res) => {
  res.json({
    metrics: KATALOG.map((d) => ({ kunci: d.kunci, label: d.label, kategori: d.kategori, satuan: d.tampil })),
    kategori: KATEGORI,
    total: KATALOG.length,
  })
})

app.get('/api/hr-notifications', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const notifications = getHrNotifications(u.email)
  res.json({ notifications, count: notifications.length })
})

// Why is nothing arriving? Answers with named settings, not vague advice.
app.get('/api/health-sync/diagnosis', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const tzMenit = tzOffsetMenit(getSettings(u.id))
  res.json({
    ...diagnoseSync(u.email, Date.now(), tzMenit),
    active: Boolean(peekHealthWebhookToken(u.email)),
    recent: getWebhookDeliveries(u.email).slice(-10).reverse(),
  })
})

// Heart-rate log. `since` is epoch ms; defaults to the last 24 hours so a
// casual open never drags the whole ring buffer over the wire.
app.get('/api/health-series/heart-rate', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const since = Number(req.query.since)
  const from = Number.isFinite(since) && since > 0 ? since : Date.now() - 24 * 3600_000
  const samples = getHrSamples(u.email, from)
  res.json({ samples, from, count: samples.length })
})

// Everything the alert settings screen needs, computed server-side so the
// suggested bedtime comes from the same data the scheduler will actually use.
app.get('/api/health-alerts/context', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({
    suggestedBedtime: suggestedBedtime(u.email),
    zones: ZONES,
  })
})

app.get('/api/health-series/sleep', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({ sessions: getSleepSessions(u.email) })
})

app.delete('/api/health-series', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  clearHealthSeries(u.email)
  res.json({ ok: true })
})

// --- Sports scores (free, no-key sources: ESPN site API + Jolpica-F1) ---
// Public routes — scores aren't user data, no auth needed.
app.get('/api/sports/leagues', (_req, res) => {
  res.json({ leagues: LEAGUES.map((l) => ({ id: l.id, label: l.label })), unavailable: UNAVAILABLE })
})
app.get('/api/sports/scores', async (req, res) => {
  const league = String(req.query.league ?? '')
  if (!LEAGUES.some((l) => l.id === league)) {
    res.status(400).json({ error: 'unknown_league' })
    return
  }
  // dates opsional (YYYYMMDD-YYYYMMDD) supaya widget dapat menanyakan jadwal
  // beberapa hari ke depan, bukan hanya pertandingan hari ini.
  res.json(await fetchLeagueScoreboard(league, req.query.dates ? String(req.query.dates) : undefined))
})
// Udara dan UV di kota pengguna — publik seperti papan skor, karena bukan
// data pribadi siapa pun: yang dikirim hanya nama kota.
// Ringkasan harian dari perangkat pemakainya — dipakai mesin aturan untuk
// kondisi yang datanya hanya ada di perangkat (gizi, lab, puasa, kopi).
app.put('/api/ringkasan', requireAuth, (req, res) => {
  const u = (req as any).user as { id: string }
  res.json({ ringkasan: saveRingkasan(u.id, (req.body as { ringkasan?: Record<string, unknown> })?.ringkasan ?? {}) })
})
// Pencarian pangan (Open Food Facts) — publik, tidak memuat data siapa pun.
app.get('/api/pangan', async (req, res) => {
  const q = String(req.query.q ?? '').slice(0, 60)
  const kode = String(req.query.kode ?? '').replace(/[^0-9]/g, '').slice(0, 20)
  if (!q && !kode) { res.json({ pangan: [] }); return }
  const { pangan, gagal } = await cariPanganDariSumber(q, kode || undefined)
  res.json(gagal ? { pangan, error: 'food_source_unavailable' } : { pangan })
})
app.get('/api/lingkungan', async (req, res) => {
  res.json(await lingkunganKota(String(req.query.kota ?? 'Jakarta')))
})
app.get('/api/sports/f1', async (_req, res) => {
  res.json(await fetchF1Info())
})
app.get('/api/sports/motogp', async (_req, res) => {
  res.json(await fetchMotoGpInfo())
})

// Live journal retrieval for the Clinical Evidence page — real PubMed articles
// via NCBI E-utilities (free, no key). Auth-gated so it isn't abused as an open
// proxy, and covered by the global rate limiter.
app.get('/api/evidence/pubmed', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (!q) return res.status(400).json({ error: 'empty_query' })
  try {
    const articles = await searchPubmed(q, 6)
    res.json({ articles })
  } catch (e) {
    console.log('[pubmed] error:', (e as Error).message)
    res.json({ articles: [], error: 'pubmed_unavailable' })
  }
})

// Live clinical-trials search — real registered studies from ClinicalTrials.gov
// (free, no key). Auth-gated & rate-limited.
app.get('/api/trials', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (!q) return res.status(400).json({ error: 'empty_query' })
  const recruitingOnly = String(req.query.recruiting || '') === '1'
  const country = String(req.query.country || '').trim() || undefined
  try {
    const trials = await searchTrials(q, { recruitingOnly, country })
    res.json({ trials })
  } catch (e) {
    console.log('[trials] error:', (e as Error).message)

    res.json({ trials: [], error: 'trials_unavailable' })
  }
})

// Drug information lookup — official FDA labels via openFDA (free, no key).
app.get('/api/drugs/label', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (!q) return res.status(400).json({ error: 'empty_query' })
  try {
    const info = await lookupDrug(q)
    if (!info) return res.json({ drug: null })
    res.json({ drug: info })
  } catch (e) {
    console.log('[openfda] error:', (e as Error).message)
    res.json({ drug: null, error: 'drug_unavailable' })
  }
})

// Related brand/generic drug names — RxNorm (free, no key). NOT an
// interaction checker (that RxNav sub-API was retired by NLM in Jan 2024).
app.get('/api/drugs/related', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (!q) return res.status(400).json({ error: 'empty_query' })
  try {
    const drugs = await findRelatedDrugs(q)
    res.json({ drugs })
  } catch (e) {
    console.log('[rxnorm] error:', (e as Error).message)
    res.json({ drugs: [], error: 'rxnorm_unavailable' })
  }
})

// Gene information lookup — MyGene.info (free, no key).
app.get('/api/genes/info', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (!q) return res.status(400).json({ error: 'empty_query' })
  try {
    const gene = await lookupGene(q)
    if (!gene) return res.json({ gene: null })
    res.json({ gene })
  } catch (e) {
    console.log('[mygene] error:', (e as Error).message)
    res.json({ gene: null, error: 'gene_unavailable' })
  }
})
app.get('/api/sports/favorites', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({ teams: getSportsFavorites(u.id) })
})
app.put('/api/sports/favorites', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const teams = (req.body as { teams?: unknown }).teams
  if (!Array.isArray(teams) || !teams.every((t) => typeof t === 'string')) {
    res.status(400).json({ error: 'invalid_teams_payload' })
    return
  }
  res.json({ teams: setSportsFavorites(u.id, teams as string[]) })
})

// --- AI (server-side Claude proxy) ---
app.post('/api/ai/messages', requireAuth, aiMessages)
app.post('/api/ai/consult', requireAuth, aiConsult)
app.post('/api/ai/vision', requireAuth, aiVision)
app.post('/api/ai/operator', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  return aiOperator(req, res)
})

// CodeMax Doctor AI-EMR Environment Ecosystem SDK endpoints (clinician/owner gated, zero PHI leaked in audit)
app.get('/api/ai/codemax/environment', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!klinisiAtauPemilik(u, isOwner(u))) return res.status(403).json({ error: 'not-clinician' })
  const envStatus = statusLingkunganCodeMax()
  return res.json({ ok: true, environment: envStatus, aiStatus: aiStatus() })
})

// Kesiapan AI mengikuti runtime yang berlaku (profil rumah sakit: lokal atau mati), bukan sekadar adanya kunci cloud.
function statusLingkunganCodeMax() {
  const mentah = resolveCodeMaxEnvironmentStatus({ satusehatReady: satusehatConfigured(), icd11Ready: Boolean(icd11Configured) })
  const siap = clinicalAiConfigured()
  return { ...mentah, aiProviderConfigured: siap, providerBackend: siap ? mentah.providerBackend : 'deterministic_offline_only' as const, primaryModel: aiRuntimeModelLabel() }
}
app.post('/api/ai/codemax/doctor-emr', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!klinisiAtauPemilik(u, isOwner(u))) return res.status(403).json({ error: 'not-clinician' })
  const parsed = validateCodeMaxDoctorRequest(req.body)
  if (!parsed.ok || !parsed.value) {
    return res.status(400).json({ error: parsed.error ?? 'invalid_codemax_request' })
  }
  const envStatus = statusLingkunganCodeMax()
  const result = await evaluateServerCodeMaxEncounter({
    request: parsed.value,
    clinicianId: u.id,
    clinicianStrVerified: u.role === 'dokter',
    envStatus,
    invokeModel: clinicalAiConfigured() ? panggilModel : undefined,
  })
  addAudit(u, 'codemax.doctor_emr.evaluate', `${result.encounterId} · ${result.modelRouteUsed}`)
  return res.json({ ok: true, result })
})

// Daily AI briefing → emailed to the owner. Triggered by a scheduled GET with a
// secret key (e.g. a free Render Cron Job). No login needed; protected by token.
app.get('/api/cron/daily-briefing', async (req, res) => {
  if (!cronAuthorized(req, process.env.CRON_SECRET)) return res.status(403).json({ error: 'forbidden' })
  // Hospital operations stay in the hospital; do not generate or email this public briefing.
  if ((process.env.PANACEA_DEPLOYMENT_PROFILE ?? 'public') !== 'public') {
    return res.status(403).json({ error: 'daily_briefing_disabled' })
  }
  if (!aiConfigured()) return res.status(503).json({ error: 'ai_not_configured' })
  try {
    const { text, pending } = await generateOperatorBriefing()
    const html = `<h2>Briefing Harian Panaceamed.id</h2><p style="color:#869586">${new Date().toLocaleString('id-ID')} · ${pending.topups} top-up & ${pending.doctors} pendaftar menunggu</p><pre style="font-family:inherit;font-size:14px;white-space:pre-wrap;line-height:1.6">${text}</pre>`
    const sent = await sendEmail(config.ownerEmail, 'Briefing Harian — Panaceamed.id', html)
    res.json({ ok: true, emailed: sent })
  } catch (e) {
    res.status(502).json({ error: 'briefing_failed', detail: (e as Error).message })
  }
})

// --- targeted notification (verifier/admin/owner → a specific user) ---
app.post('/api/notify/user', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!['verifikator', 'admin', 'owner'].includes(u.role) && !isOwner(u)) {
    return res.status(403).json({ error: 'forbidden' })
  }
  const { email, title, body, url } = req.body as { email?: string; title?: string; body?: string; url?: string }
  if (!email || !body?.trim()) return res.status(400).json({ error: 'bad_request' })
  const target = getUserByEmail(email.toLowerCase())
  if (!target) return res.json({ ok: true, sent: 0, note: 'user_not_registered' })
  const sent = await notify(target.id, { title: title?.trim() || 'Panaceamed.id', body: body.trim(), url: url || './' })
  res.json({ ok: true, sent })
})

// --- creator subscriptions (exclusive content) with PNC revenue split ---
app.get('/api/creator/subs', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({ authors: activeCreatorSubs(u.id), price: config.creatorSubPnc })
})
app.post('/api/creator/subscribe', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const authorEmail = String((req.body as { authorEmail?: string }).authorEmail || '').toLowerCase()
  if (!authorEmail) return res.status(400).json({ error: 'missing_author' })
  if (authorEmail === u.email.toLowerCase()) return res.status(400).json({ error: 'self_subscribe' })
  const price = config.creatorSubPnc
  const adminCut = Math.min(config.creatorSubAdminPnc, price)
  const author = getUserByEmail(authorEmail)
  const owner = getUserByEmail(config.ownerEmail)
  const out = await subscribeCreatorDurable(u, authorEmail, author, owner, price, adminCut)
  if (out.kind === 'storage_unavailable') return res.status(503).json({ error: 'storage_unavailable' })
  if (out.kind === 'author_not_found') return res.status(404).json({ error: 'author_not_found' })
  if (out.kind === 'already_subscribed') return res.status(409).json({ error: 'already_subscribed', expires: out.expires })
  if (out.kind === 'insufficient_balance') return res.status(402).json({ error: 'insufficient_balance', price: out.price, balance: out.balance })
  if (author) notify(author.id, { title: 'New subscriber 🎉', body: `You earned ${out.authorCut} PNC from a creator subscription.`, url: './#/' }).catch(() => {})
  res.json({ ok: true, balance: out.balance, expires: out.expires, authorCut: out.authorCut, adminCut: out.adminCut })
})

// --- in-app notification inbox ---
app.get('/api/notifications', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({ notifications: listNotifications(u.id) })
})
app.post('/api/notifications/read', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  markNotificationsRead(u.id)
  res.json({ ok: true })
})

// --- Live medical news (Google News RSS proxy — keyless & free) ---
// The browser can't fetch news.google.com directly (CORS), so the server
// proxies two health-topic RSS feeds (Indonesian + international), parses the
// XML with a minimal regex parser (no new dependencies), and caches for 10
// minutes so we stay a polite consumer while the client still sees
// continuously fresh headlines.
interface LiveNewsItem { title: string; link: string; source: string; pubDate: string; region: 'domestic' | 'international' }
let newsCache: { items: LiveNewsItem[]; at: number } | null = null
const NEWS_TTL_MS = 10 * 60 * 1000

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim()
}

function parseRss(xml: string, region: LiveNewsItem['region']): LiveNewsItem[] {
  const items: LiveNewsItem[] = []
  for (const block of xml.match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const title = decodeXml(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '')
    const link = decodeXml(block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '')
    const pubDate = decodeXml(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '')
    const source = decodeXml(block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? '')
    if (title && link) items.push({ title, link, source, pubDate, region })
  }
  return items
}

async function fetchNewsFeed(url: string, region: LiveNewsItem['region']): Promise<LiveNewsItem[]> {
  const r = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; PanaceamedNews/1.0)' },
    signal: AbortSignal.timeout(8000),
  })
  if (!r.ok) throw new Error(`news feed ${r.status}`)
  return parseRss(await r.text(), region)
}

app.get('/api/news', async (_req, res) => {
  if (newsCache && Date.now() - newsCache.at < NEWS_TTL_MS) {
    return res.json({ items: newsCache.items, fetchedAt: newsCache.at, cached: true })
  }
  const [dom, intl] = await Promise.allSettled([
    fetchNewsFeed('https://news.google.com/rss/headlines/section/topic/HEALTH?hl=id&gl=ID&ceid=ID:id', 'domestic'),
    fetchNewsFeed('https://news.google.com/rss/headlines/section/topic/HEALTH?hl=en-US&gl=US&ceid=US:en', 'international'),
  ])
  const items = [
    ...(dom.status === 'fulfilled' ? dom.value.slice(0, 12) : []),
    ...(intl.status === 'fulfilled' ? intl.value.slice(0, 12) : []),
  ]
  if (items.length === 0) {
    // Both feeds failed — serve the stale cache if we have one, else 503 so
    // the client falls back to its curated content.
    if (newsCache) return res.json({ items: newsCache.items, fetchedAt: newsCache.at, cached: true, stale: true })
    return res.status(503).json({ error: 'news_unavailable' })
  }
  newsCache = { items, at: Date.now() }
  res.json({ items, fetchedAt: newsCache.at, cached: false })
})

// --- Market data (free, no-key: Yahoo Finance public chart endpoint) ---
// Public routes: prices are not user data. Delayed/indicative — the payload
// carries `delayed: true` so the client cannot present it as live tick data.
app.get('/api/markets/instruments', (_req, res) => {
  res.json({ instruments: INSTRUMENTS, ranges: RANGES })
})

app.get('/api/markets/quote', async (req, res) => {
  const symbol = String(req.query.symbol ?? '').trim()
  const range = String(req.query.range ?? '1mo') as Range
  if (!isValidSymbol(symbol)) return res.status(400).json({ error: 'invalid_symbol' })
  if (!RANGES.includes(range)) return res.status(400).json({ error: 'invalid_range' })
  try {
    res.json(await fetchQuote(symbol, range))
  } catch (e) {
    console.log('[markets] quote error:', (e as Error).message)
    res.status(503).json({ error: 'market_unavailable' })
  }
})

app.get('/api/markets/watchlist', async (req, res) => {
  const raw = String(req.query.symbols ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  // Falling back to the whole INSTRUMENTS list would silently truncate to the
  // first symbols in declaration order, i.e. all indices and no crypto. The
  // featured spread is the honest default for "everything".
  const symbols = (raw.length ? raw : UNGGULAN).slice(0, WATCHLIST_MAX)
  if (symbols.some((s) => !isValidSymbol(s))) return res.status(400).json({ error: 'invalid_symbol' })
  const range = String(req.query.range ?? '1mo') as Range
  if (!RANGES.includes(range)) return res.status(400).json({ error: 'invalid_range' })
  try {
    res.json(await fetchQuotes(symbols, range))
  } catch (e) {
    console.log('[markets] watchlist error:', (e as Error).message)
    res.status(503).json({ error: 'market_unavailable' })
  }
})

// Pencarian orang untuk kotak pencarian global. Wajib masuk — direktori
// pengguna aplikasi kesehatan bukan sesuatu yang pantas terbuka bagi anonim.
app.get('/api/users/search', requireAuth, (req, res) => {
  const q = String(req.query.q ?? '')
  res.json({ results: cariOrang(q) })
})

// Symbol lookup, so the search box can reach beyond the built-in watchlist.
app.get('/api/markets/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 40)
  if (q.length < 2) return res.json({ results: [] })
  try {
    res.json({ results: await searchSymbols(q) })
  } catch (e) {
    console.log('[markets] search error:', (e as Error).message)
    res.status(503).json({ error: 'market_unavailable' })
  }
})

// Business & finance headlines, same Google News RSS proxy the health feed uses.
let bizNewsCache: { items: LiveNewsItem[]; at: number } | null = null
app.get('/api/markets/news', async (_req, res) => {
  if (bizNewsCache && Date.now() - bizNewsCache.at < NEWS_TTL_MS) {
    return res.json({ items: bizNewsCache.items, fetchedAt: bizNewsCache.at, cached: true })
  }
  const [dom, intl] = await Promise.allSettled([
    fetchNewsFeed('https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=id&gl=ID&ceid=ID:id', 'domestic'),
    fetchNewsFeed('https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en', 'international'),
  ])
  const items = [
    ...(dom.status === 'fulfilled' ? dom.value.slice(0, 12) : []),
    ...(intl.status === 'fulfilled' ? intl.value.slice(0, 12) : []),
  ]
  if (items.length === 0) {
    if (bizNewsCache) return res.json({ items: bizNewsCache.items, fetchedAt: bizNewsCache.at, cached: true, stale: true })
    return res.status(503).json({ error: 'news_unavailable' })
  }
  bizNewsCache = { items, at: Date.now() }
  res.json({ items, fetchedAt: bizNewsCache.at, cached: false })
})

// --- Web Push notifications ---
app.get('/api/push/key', (_req, res) => res.json({ key: features.pushLive ? config.vapid.publicKey : null }))
/*
 * KEADAAN PUSH UNTUK ORANG YANG SEDANG MASUK.
 *
 * Tanpa ini, satu-satunya cara mengetahui apakah server benar-benar memegang
 * langganan perangkat seseorang adalah dengan MENGIRIM notifikasi percobaan —
 * dan itu berarti setiap pemeriksaan mengirim satu pemberitahuan sungguhan ke
 * ponsel orang. Di sini jawabannya diberikan tanpa mengirim apa pun.
 *
 * `vapidDicoba` membedakan tiga keadaan yang selama ini terlihat sama: kunci
 * belum diisi, kunci sudah diisi dan berhasil dipasang, dan kunci sudah diisi
 * tetapi DITOLAK (salah tempel, ada spasi, panjangnya kurang).
 */
app.get('/api/push/status', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const k = keadaanPush()
  res.json({
    vapidDiisi: features.pushLive,
    vapidDicoba: k.vapidTerpasang,
    vapidGalat: k.galat || undefined,
    langganan: listPushSubs(u.id).length,
    penyimpanan: modePenyimpanan(),
    // Detik sejak penjadwal terakhir berdetak. Nilai yang sangat kecil pada
    // permintaan pertama hari itu berarti servernya baru saja dibangunkan —
    // yaitu selama tertidur tidak ada jadwal siapa pun yang diperiksa.
    detakDetikLalu: detakMesinAturan() ? Math.round((Date.now() - detakMesinAturan()) / 1000) : null,
    hidupDetik: Math.round(process.uptime()),
  })
})
app.post('/api/push/subscribe', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  let sub: LanggananPush
  try { sub = validasiLanggananPush((req.body as { subscription?: unknown }).subscription) } catch (e) { return res.status(400).json({ error: 'bad_subscription', detail: (e as Error).message }) }
  addPushSub(u.id, sub)
  res.json({ ok: true })
})
app.post('/api/push/unsubscribe', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const endpoint = (req.body as { endpoint?: string }).endpoint
  if (endpoint) removePushSub(u.id, endpoint)
  res.json({ ok: true })
})
app.post('/api/push/test', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const sent = await sendPush(u.id, { title: 'Panaceamed.id', body: 'Notifikasi berhasil diaktifkan ✅', url: './' })
  // Diagnostic reason for the common "sent: 0" case, so the client (and the
  // owner reading Render logs) doesn't have to guess why. Not exhaustive —
  // VAPID init failures still only appear in the server console (see push.ts)
  // since we don't want to leak internal error strings to the client.
  let reason: string | undefined
  if (sent === 0) {
    if (!features.pushLive) reason = 'vapid_not_configured'
    else if (listPushSubs(u.id).length === 0) reason = 'no_subscriptions_on_file'
    else reason = 'send_failed_see_server_logs'
  }
  res.json({ ok: true, sent, reason })
})
// Owner broadcast — push an announcement to all opted-in subscribers.
app.post('/api/push/broadcast', requireAuth, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const { title, body, url } = req.body as { title?: string; body?: string; url?: string }
  if (!body?.trim()) return res.status(400).json({ error: 'empty' })
  const ids = allPushUserIds()
  let sent = 0
  for (const id of ids) {
    sent += await notify(id, { title: title?.trim() || 'Panaceamed.id', body: body.trim(), url: url || './', tag: 'broadcast' }, 'notifBroadcasts')
  }
  addAudit(u, 'push.broadcast', `${sent} terkirim`)
  res.json({ ok: true, sent, recipients: ids.length })
})

// --- Medication reminders ---
// Client computes `nextFireAt` (a UTC ISO instant) from the user's local
// wall-clock time-of-day so the server never has to know their timezone; the
// scheduler loop below just compares Date.now() against it.
app.get('/api/reminders', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json({ reminders: listReminders(u.id) })
})
app.post('/api/reminders', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  let baru: ReturnType<typeof validasiPengingatBaru>
  try { baru = validasiPengingatBaru(req.body, new Date()) } catch (e) { return res.status(400).json({ error: (e as Error).message }) }
  const rem = addReminder(u.id, { ...baru, active: true })
  res.json({ reminder: rem })
})
app.patch('/api/reminders/:id', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  let patch: ReturnType<typeof validasiTambalPengingat>
  try { patch = validasiTambalPengingat(req.body, new Date()) } catch (e) { return res.status(400).json({ error: (e as Error).message }) }
  const rem = updateReminder(u.id, req.params.id, patch)
  if (!rem) return res.status(404).json({ error: 'not_found' })
  res.json({ reminder: rem })
})
app.delete('/api/reminders/:id', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  removeReminder(u.id, req.params.id)
  res.json({ ok: true })
})

// ── Studi validasi klinis ───────────────────────────────────────────────────
// Server menyimpan buku besar append-only dan menegakkan siapa penilai; metrik &
// laporan dihitung kernel di peramban (src/lib/validasiKlinis.ts), yang juga
// memverifikasi rantai ini. Tidak ada penilaian yang dibuat oleh perangkat lunak.
const STUDI_BEKU = ['lab-tren-pribadi-v1.json']
function semaiStudiValidasi() {
  for (const berkas of STUDI_BEKU) {
    const jalur = gabungJalur(folderDari(keJalurBerkas(import.meta.url)), '..', 'data-validasi', berkas)
    if (!adaBerkas(jalur)) continue
    const { protokol, kasus } = JSON.parse(bacaBerkas(jalur, 'utf8'))
    let buku = bacaLedgerValidasi()
    if (protokolKini(buku, protokol.id)) continue
    for (const isi of [{ jenis: 'protokol' as const, data: protokol }, ...kasus.map((k: unknown) => ({ jenis: 'kasus' as const, data: k }))]) {
      const c = sambung(buku, isi); tambahLedgerValidasi(c); buku = bacaLedgerValidasi()
    }
    console.log(`[validation] seeded study ${protokol.id} v${protokol.versi} with ${kasus.length} frozen cases`)
  }
}
const penilaiDari = (u: User, coi: unknown): IdentitasPenilai => ({
  id: u.id, peran: 'physician', kredensialRef: 'panaceamed-str-verification', kredensialTerverifikasi: u.role === 'dokter',
  cakupan: 'declared by reviewer at assessment time', konflikKepentingan: typeof coi === 'string' && coi.trim() ? coi.trim().slice(0, 300) : 'none declared',
})
const bolehMenilai = (u: User) => u.role === 'dokter'

app.get('/api/validation/studies', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!bolehMenilai(u) && !isOwner(u)) { res.status(403).json({ error: 'verified clinician role required' }); return }
  const buku = bacaLedgerValidasi()
  const ids = [...new Set(buku.filter((c) => c.isi.jenis === 'protokol').map((c) => c.isi.data.id))]
  res.json({ studies: ids.map((id) => {
    const kasus = buku.filter((c) => c.isi.jenis === 'kasus' && c.isi.data.protokolId === id)
    const saya = buku.filter((c) => c.isi.jenis === 'penilaian' && c.isi.data.penilai.id === u.id && kasus.some((k) => k.isi.data.id === c.isi.data.kasusId)).length
    return { protokol: protokolKini(buku, id), jumlahKasus: kasus.length, sudahSaya: saya }
  }) })
})

// Kasus untuk dinilai — BUTA: penilaian penilai lain tidak pernah dikirim.
app.get('/api/validation/:id/cases', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!bolehMenilai(u)) { res.status(403).json({ error: 'verified clinician role required' }); return }
  const buku = bacaLedgerValidasi(), id = String(req.params.id)
  if (!protokolKini(buku, id)) { res.status(404).json({ error: 'unknown study' }); return }
  const sudah = new Set(buku.filter((c) => c.isi.jenis === 'penilaian' && c.isi.data.penilai.id === u.id).map((c) => c.isi.data.kasusId))
  res.json({ protokol: protokolKini(buku, id), cases: buku.filter((c) => c.isi.jenis === 'kasus' && c.isi.data.protokolId === id).map((c) => ({ ...c.isi.data, sudahSaya: sudah.has(c.isi.data.id) })) })
})

app.post('/api/validation/:id/assessments', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!bolehMenilai(u)) { res.status(403).json({ error: 'verified clinician role required' }); return }
  try {
    const buku = bacaLedgerValidasi()
    const data = susunPenilaian(buku, String(req.params.id), req.body, penilaiDari(u, req.body?.konflikKepentingan), new Date())
    const c = sambung(buku, { jenis: 'penilaian', data }); tambahLedgerValidasi(c)
    res.json({ ok: true, urutan: c.urutan, sidik: c.sidik })
  } catch (e) { res.status(400).json({ error: (e as Error).message }) }
})

app.post('/api/validation/safety-events', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!bolehMenilai(u) && !isOwner(u)) { res.status(403).json({ error: 'verified clinician role required' }); return }
  try {
    const buku = bacaLedgerValidasi()
    const data = susunKeselamatan(req.body, u.id, new Date(), `safety-${buku.length}`)
    const c = sambung(buku, { jenis: 'keselamatan', data }); tambahLedgerValidasi(c)
    res.json({ ok: true, urutan: c.urutan })
  } catch (e) { res.status(400).json({ error: (e as Error).message }) }
})

// Antrean adjudikasi: kasus dengan ketidaksepakatan yang BUKAN dinilai klinisi ini.
// Adjudikator memang harus melihat kedua penilaian kasus itu — hanya kasus itu.
app.get('/api/validation/:id/disagreements', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!bolehMenilai(u)) { res.status(403).json({ error: 'verified clinician role required' }); return }
  const buku = bacaLedgerValidasi(), id = String(req.params.id)
  const kasus = buku.filter((c) => c.isi.jenis === 'kasus' && c.isi.data.protokolId === id).map((c) => c.isi.data)
  const sudahAdj = new Set(buku.filter((c) => c.isi.jenis === 'adjudikasi').map((c) => c.isi.data.kasusId))
  res.json({ cases: kasus.flatMap((k) => {
    const n = buku.filter((c) => c.isi.jenis === 'penilaian' && c.isi.data.kasusId === k.id).map((c) => c.isi.data)
    if (sudahAdj.has(k.id) || new Set(n.map((x) => x.benar)).size < 2 || n.some((x) => x.penilai.id === u.id)) return []
    return [{ kasus: k, penilaian: n.map((x) => ({ benar: x.benar, bahaya: x.bahaya, omisi: x.omisi, override: x.override, klaimTakDidukung: x.klaimTakDidukung })) }]
  }) })
})

app.post('/api/validation/adjudications', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!bolehMenilai(u)) { res.status(403).json({ error: 'verified clinician role required' }); return }
  try {
    const buku = bacaLedgerValidasi()
    const c = sambung(buku, { jenis: 'adjudikasi', data: susunAdjudikasi(buku, req.body, penilaiDari(u, req.body?.konflikKepentingan), new Date()) })
    tambahLedgerValidasi(c); res.json({ ok: true, urutan: c.urutan })
  } catch (e) { res.status(400).json({ error: (e as Error).message }) }
})

app.post('/api/validation/:id/usability', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!bolehMenilai(u)) { res.status(403).json({ error: 'verified clinician role required' }); return }
  try {
    const buku = bacaLedgerValidasi()
    const c = sambung(buku, { jenis: 'usabilitas', data: susunUsabilitas(buku, String(req.params.id), req.body, u.id, new Date()) })
    tambahLedgerValidasi(c); res.json({ ok: true, urutan: c.urutan })
  } catch (e) { res.status(400).json({ error: (e as Error).message }) }
})

// Ekspor buku besar lengkap — hanya pemimpin studi (owner), supaya penilai tetap buta.
app.get('/api/validation/ledger', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) { res.status(403).json({ error: 'study lead only' }); return }
  res.json({ ledger: bacaLedgerValidasi() })
})


// Owner gate — by configured owner email OR an explicit owner role.
function isOwner(u: User): boolean {
  return u.email.toLowerCase() === config.ownerEmail || u.role === 'owner'
}

// ── Connect: verifikasi, kredit kepercayaan, laporan, blokir ────────────────
//
// Pemisahannya tegas: yang bisa dilakukan pengguna atas dirinya sendiri, dan
// yang HANYA boleh dilakukan pemilik. Tidak ada endpoint yang mengembalikan
// agama, orientasi seksual, atau NIK kepada siapa pun selain pemilik akun itu
// sendiri dan pemilik aplikasi saat meninjau.

app.get('/api/connect/saya', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  res.json(ringkasanSaya(u.email))
})

app.post('/api/connect/verifikasi', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const r = ajukanVerifikasi(u.email, req.body ?? {})
  if (!r.ok) return res.status(400).json({ error: r.galat })
  res.json({ ok: true })
})

app.post('/api/connect/radius', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  // Number(undefined|'abc') = NaN lolos Math.min/max sebagai NaN dan mematikan saringan radius (jarak > NaN selalu salah);
  // Number(null) = 0 diam-diam menjadi 1 km. Hanya angka atau teks angka yang terhingga yang diterima.
  const mentah = (req.body ?? {}).km
  const km = typeof mentah === 'number' ? mentah : typeof mentah === 'string' && mentah.trim() !== '' ? Number(mentah) : NaN
  if (!Number.isFinite(km)) return res.status(400).json({ error: 'km_tidak_sah' })
  res.json({ radiusKm: setelRadius(u.email, km) })
})

// Deck: kartu calon kenalan yang sudah lolos verifikasi, blokir, kredit,
// kecocokan orientasi, dan radius kedua belah pihak. Semua penyaringan terjadi
// di server — klien tidak pernah menerima daftar mentah lalu menyaringnya
// sendiri, karena daftar mentah itulah yang tidak boleh sampai ke klien.
// Penarikan persetujuan (UU PDP Pasal 9). Harus semudah memberikannya, jadi
// satu permintaan sudah cukup — tanpa surel, tanpa alasan, tanpa antrean.
app.post('/api/connect/tarik-persetujuan', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const r = tarikPersetujuan(u.email)
  addAudit(u, 'connect_tarik_persetujuan', u.email)
  res.status(r.ok ? 200 : 400).json(r)
})

app.get('/api/connect/dek', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const batas = Number(req.query.batas)
  res.json({ kartu: dek(u.email, Number.isFinite(batas) ? batas : 50) })
})

app.post('/api/connect/blokir', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const { email, buka } = (req.body ?? {}) as { email?: string; buka?: boolean }
  if (!email) return res.status(400).json({ error: 'email_wajib' })
  const r = buka ? bukaBlokir(u.email, email) : blokir(u.email, email)
  if (!r.ok) return res.status(400).json({ error: r.galat })
  res.json({ ok: true })
})

app.post('/api/connect/lapor', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const { email, alasan, catatan } = (req.body ?? {}) as { email?: string; alasan?: string; catatan?: string }
  const r = laporkan(u.email, String(email ?? ''), String(alasan ?? ''), catatan)
  if (!r.ok) return res.status(400).json({ error: r.galat })
  res.json({ ok: true })
})

app.get('/api/connect/profil/:email', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const target = req.params.email
  if (!bolehDilihat(u.email, target)) return res.status(404).json({ error: 'tidak_tersedia' })
  res.json({ profil: profilPublik(target) })
})

// ── Hanya pemilik ────────────────────────────────────────────────────────────
app.get('/api/connect/tinjau', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json({ ajuan: ajuanMenunggu(), laporan: laporanMenunggu() })
})

app.post('/api/connect/tinjau/verifikasi', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const { email, setuju, alasan } = (req.body ?? {}) as { email?: string; setuju?: boolean; alasan?: string }
  const r = putuskanVerifikasi(String(email ?? ''), !!setuju, alasan)
  if (!r.ok) return res.status(400).json({ error: r.galat })
  addAudit(u, setuju ? 'connect_verifikasi_setuju' : 'connect_verifikasi_tolak', String(email))
  res.json({ ok: true })
})

app.post('/api/connect/tinjau/laporan', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const { id, poin, catatan } = (req.body ?? {}) as { id?: string; poin?: number; catatan?: string }
  const r = putuskanLaporan(String(id ?? ''), Number(poin ?? 0), u.email, catatan)
  if (!r.ok) return res.status(400).json({ error: r.galat })
  addAudit(u, 'connect_putus_laporan', `${id}:${poin}`)
  res.json({ ok: true })
})

app.post('/api/connect/tinjau/kredit', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const { email, poin, alasan, pulihkan } = (req.body ?? {}) as
    { email?: string; poin?: number; alasan?: string; pulihkan?: boolean }
  if (!email) return res.status(400).json({ error: 'email_wajib' })
  const hasil = pulihkan
    ? pulihkanKredit(String(email), Number(poin ?? 0))
    : kurangiKredit(String(email), Number(poin ?? 0), String(alasan ?? 'Pelanggaran'), u.email)
  addAudit(u, pulihkan ? 'connect_pulihkan_kredit' : 'connect_kurangi_kredit', `${email}:${poin}`)
  res.json(hasil)
})

// --- audit log (Permenkes 24/2022) — owner-only access ---
app.get('/api/audit', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json({ entries: getAudit(300) })
})
// Bukti jejak audit tidak diubah: verifikasi rantai segel HMAC (hanya hitungan, indeks dan kepala rantai).
app.get('/api/audit/verify', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const hasil = verifikasiJejakAudit()
  addAudit(u, hasil.ok ? 'audit.chain.verified' : `audit.chain.broken:${hasil.alasan}`)
  res.json(hasil)
})

// --- owner stats dashboard ---
app.get('/api/stats', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json(getStats())
})

// --- owner user directory: who signed up / paid / subscribed ---
// Galat runtime dari browser (tanpa autentikasi agar crash sebelum login pun terlihat).
// Dibatasi limiter global, badan kecil, dan dibersihkan ulang di server.
app.post('/api/client-errors', (req, res) => {
  if (Number(req.get('content-length') ?? 0) > 4096) return res.status(413).json({ error: 'payload_too_large' })
  const g = bersihkanGalatKlien(req.body)
  if (!g) return res.status(400).json({ error: 'bad_request' })
  catatGalatKlien(g)
  res.status(204).end()
})
app.get('/api/owner/client-errors', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json({ ringkasan: ringkasanGalatKlien(), galat: daftarGalatKlien() })
})

app.get('/api/owner/users', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json({ users: userDirectory() })
})

// --- "Pesan & Saran" — in-app feedback delivered to the owner only ---
app.post('/api/feedback', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const { kind, text } = req.body as { kind?: Feedback['kind']; text?: string }
  const trimmed = (text ?? '').trim()
  if (trimmed.length < 5) return res.status(400).json({ error: 'text_too_short' })
  if (trimmed.length > 5000) return res.status(400).json({ error: 'text_too_long' })
  const validKinds: Feedback['kind'][] = ['Suggestion', 'Problem/Bug', 'Question', 'Compliment', 'Feature Request']
  const safeKind = validKinds.includes(kind as Feedback['kind']) ? (kind as Feedback['kind']) : 'Suggestion'
  const entry: Feedback = { id: uid(), userId: u.id, userEmail: u.email, userName: u.name, kind: safeKind, text: trimmed, at: new Date().toISOString(), read: false }
  addFeedback(entry)
  const owner = getUserByEmail(config.ownerEmail)
  if (owner) {
    notify(owner.id, { title: `💬 ${safeKind} baru dari ${u.name}`, body: trimmed.slice(0, 120), url: './#/owner' }, 'notifTransactions').catch(() => {})
  }
  res.json({ ok: true, entry })
})
app.get('/api/feedback', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json({ feedback: listFeedback() })
})
app.post('/api/feedback/:id/read', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  markFeedbackRead(req.params.id)
  res.json({ ok: true })
})

// --- doctor STR verification (owner-only) ---
app.get('/api/doctors', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json({ doctors: listDoctors() })
})
// Lets a screen explain in advance why a doctor-only step is closed; the steps themselves check again.
app.get('/api/doctors/me', requireAuth, (req, res) => {
  const { id } = (req as express.Request & { user: User }).user
  res.json({ verifiedDoctor: isVerifiedDoctor(getUser(id), getSettings(id)) })
})
app.post('/api/doctors/:id/verify', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const id = req.params.id
  const status = (req.body as { status?: string }).status === 'pending' ? 'pending' : 'verified'
  saveSettings(id, { strStatus: status })
  addAudit(u, 'str.verify', id)
  res.json({ ok: true })
})

// --- Staf perawat/lab (F1): peran dan penugasan hanya oleh owner; tanpa jalur self-assign; semua perubahan diaudit ---
const idStaf = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length <= 96 ? v : null)
app.get('/api/owner/staff', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  res.json({ staff: daftarStaf().map((x) => ({ id: x.id, name: x.name, email: x.email, role: x.role, hospital: x.rumahSakit ?? null, patientIds: pasienDitugaskan(x.id) })),
    doctors: daftarDokter().map((x) => ({ id: x.id, name: x.name, email: x.email, hospital: x.rumahSakit ?? null })) })
})
app.post('/api/owner/staff-role', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const b = (req.body ?? {}) as { userId?: unknown; role?: unknown }
  const userId = idStaf(b.userId)
  if (!userId || (b.role !== 'perawat' && b.role !== 'lab' && b.role !== 'pasien')) return res.status(400).json({ error: 'invalid-input' })
  const target = getUser(userId)
  if (target && isOwner(target)) return res.status(409).json({ error: 'not-eligible' })
  const r = setStaffRole(userId, b.role)
  if (!r.ok) { addAudit(u, `staff.role.rejected:${r.reason}`, userId); return res.status(r.reason === 'not-found' ? 404 : 409).json({ error: r.reason }) }
  addAudit(u, `staff.role:${b.role}`, userId)
  res.json({ ok: true, id: userId, role: b.role })
})
// Batas antar rumah sakit: pemilik menetapkan tempat kerja dokter, perawat, atau lab. null = tanpa rumah sakit.
app.post('/api/owner/staff-hospital', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const b = (req.body ?? {}) as { userId?: unknown; hospital?: unknown }
  const userId = idStaf(b.userId)
  const hospital = b.hospital === null ? null : typeof b.hospital === 'string' ? kunciRumahSakit(b.hospital) : ''
  // 'default' adalah antrean bersama tanpa rumah sakit, jadi bukan nama rumah sakit yang sah.
  if (!userId || hospital === '' || (hospital && (hospital.length > 60 || hospital === 'default'))) return res.status(400).json({ error: 'invalid-input' })
  if (!setRumahSakitStaf(userId, hospital)) return res.status(404).json({ error: 'not-found' })
  addAudit(u, `staff.hospital:${hospital ?? 'none'}`, userId)
  res.json({ ok: true, id: userId, hospital })
})
app.post('/api/owner/staff-assignments', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const b = (req.body ?? {}) as { userId?: unknown; patientId?: unknown; revoke?: unknown }
  const userId = idStaf(b.userId), patientId = idStaf(b.patientId)
  if (!userId || !patientId || patientId in Object.prototype || (b.revoke !== undefined && typeof b.revoke !== 'boolean')) return res.status(400).json({ error: 'invalid-input' })
  const target = getUser(userId)
  if (!target || !CARE_TEAM_ROLES.includes(target.role)) return res.status(404).json({ error: 'not-found' })
  const changed = b.revoke === true ? cabutStaf(patientId, userId) : tugaskanStaf(patientId, userId)
  if (b.revoke !== true && !changed && !dalamTimPerawatan(patientId, userId)) { addAudit(u, 'staff.assign.rejected:other-hospital', `${userId}:${patientId}`); return res.status(409).json({ error: 'other-hospital' }) }
  addAudit(u, b.revoke === true ? 'staff.unassign' : 'staff.assign', `${userId}:${patientId}`)
  res.json({ ok: true, changed })
})

// Staf melihat pasien yang ditugaskan kepadanya sendiri (untuk memilih pasien pada formulir intake). Hanya perawat/lab; tidak membuka data pasien.
app.get('/api/staff/assignments', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (!STAFF_ROLES.includes(u.role)) return res.status(403).json({ error: 'forbidden' })
  res.json({ patientIds: pasienDitugaskan(u.id) })
})

// --- SATUSEHAT: submit an EMR as a FHIR R4 Bundle (verified doctors only) ---
app.post('/api/satusehat/encounter', requireAuth, requireVerifiedDoctor, async (req, res) => {
  const u = (req as express.Request & { user: User }).user
  const { patient, record } = req.body as { patient?: unknown; record?: unknown }
  if (!patient || !record) return res.status(400).json({ error: 'missing_data' })
  // Kirim ke SATUSEHAT hanya untuk pasien dalam tim perawatan pengirim (id pasien wajib, tidak boleh pasien lain).
  const pidSatusehat = String((patient as { id?: unknown })?.id ?? '')
  if (!pidSatusehat || !bolehPasien(u, pidSatusehat)) return res.status(403).json({ error: 'no access to this patient record' })
  // Yang dikirim adalah catatan bertanda tangan di server, bukan isi kiriman klien: draf atau usulan AI yang belum
  // ditandatangani tidak boleh menjadi kunjungan "finished" di rekam nasional.
  const pasienTersimpan = getClinical().patients.find((p) => p?.id === pidSatusehat)
  const idRekam = String((record as { id?: unknown })?.id ?? '')
  const rekamTersimpan = idRekam ? getRecord(pidSatusehat, idRekam) : undefined
  if (!pasienTersimpan) return res.status(404).json({ error: 'no-patient' })
  if (!rekamBertandaTangan(rekamTersimpan)) {
    addAudit(u, 'satusehat.submit_refused:unsigned', pidSatusehat)
    return res.status(409).json({ error: 'signed_record_required' })
  }
  try {
    const out = await submitEmr(pasienTersimpan, { ...rekamTersimpan, vitals: getClinical().vitals[pidSatusehat] ?? [] }, String(rekamTersimpan.signedBy ?? ''))
    addAudit(u, 'satusehat.submit', (patient as { id?: string })?.id)
    res.json({ ok: true, ...out })
  } catch {
    res.status(502).json({ error: 'satusehat_failed', retryable: true })
  }
})

// --- SATUSEHAT interoperability (Kemenkes) — clinician/owner status check ---
app.get('/api/satusehat/status', requireAuth, (req, res) => {
  const u = (req as express.Request & { user: User }).user
  if (u.role !== 'dokter' && !isOwner(u)) return res.status(403).json({ error: 'forbidden' })
  const configured = Boolean(process.env.SATUSEHAT_CLIENT_ID && process.env.SATUSEHAT_CLIENT_SECRET)
  res.json({ configured, env: process.env.SATUSEHAT_ENV || 'sandbox', note: configured ? 'Kredensial terdeteksi — siap integrasi.' : 'Belum dikonfigurasi (set SATUSEHAT_CLIENT_ID/SECRET).' })
})

// Poll leagues that at least one user follows a team in, diff scores/state
// against the last poll, and notify affected users on goals or full-time —
// reuses the existing push/notification inbox infra (notify()).
const lastSportsState = new Map<string, { state: string; homeScore?: string; awayScore?: string }>()
async function pollSportsFavorites() {
  const favs = allSportsFavorites()
  const followedLeagues = new Set<string>()
  for (const teams of Object.values(favs)) for (const t of teams) followedLeagues.add(t.split(':')[0])
  if (!followedLeagues.size) return

  for (const leagueId of followedLeagues) {
    const result = await fetchLeagueScoreboard(leagueId)
    if (result.error) continue
    for (const ev of result.events) {
      const key = `${leagueId}:${ev.id}`
      const prev = lastSportsState.get(key)
      const cur = { state: ev.state, homeScore: ev.home.score, awayScore: ev.away.score }
      lastSportsState.set(key, cur)
      if (!prev) continue // first sight of this match — establish baseline, don't notify retroactively

      const scoreChanged = prev.homeScore !== cur.homeScore || prev.awayScore !== cur.awayScore
      const justFinished = prev.state !== 'post' && cur.state === 'post'
      if (!scoreChanged && !justFinished) continue

      for (const [userId, teams] of Object.entries(favs)) {
        const follows = teams.some((t) => t === `${leagueId}:${ev.home.name}` || t === `${leagueId}:${ev.away.name}`)
        if (!follows) continue
        const title = justFinished ? `Selesai: ${ev.home.name} ${ev.home.score}-${ev.away.score} ${ev.away.name}` : `Gol! ${ev.home.name} ${ev.home.score}-${ev.away.score} ${ev.away.name}`
        /* ALAMAT TUJUAN WAJIB ADA.
           Notifikasi skor selama ini dikirim TANPA url, sehingga ketukannya
           jatuh ke alamat bawaan pekerja layanan — yaitu ke mana pun jendela
           terakhir berada, termasuk halaman yang sudah tidak ada lagi. Sebuah
           pemberitahuan yang tidak dapat menjelaskan dirinya sendiri saat
           ditekan lebih buruk daripada tidak dikirim. */
        notify(userId, { title, body: `${result.label} · ${ev.statusDetail}`, tag: key, url: './#/sports-scores' }, 'sportsNotif').catch(() => {})
      }
    }
  }
}

// --- Production incident alerting ---------------------------------------------
// Push a notification (and email) to the owner when something goes wrong in
// production: unhandled route errors, uncaught exceptions, and rejected
// promises. Throttled so one recurring fault can't spam a flood of alerts.
let lastOwnerAlert = 0
function alertOwner(kind: string, detail: string) {
  const now = Date.now()
  if (now - lastOwnerAlert < 60_000) return // at most one alert/minute
  lastOwnerAlert = now
  // Non-public deployments keep only a generic local signal, never exception details or outbound alerts.
  if ((process.env.PANACEA_DEPLOYMENT_PROFILE ?? 'public') !== 'public') {
    console.error('[incident] server error; details withheld by deployment policy')
    return
  }
  const owner = getUserByEmail(config.ownerEmail)
  /* JEJAK RAHASIA DIBUANG DARI ISI PEMBERITAHUAN.
     Kesalahan rute memuat alamat lengkap yang diminta, dan sebagian alamat itu
     MENGANDUNG TOKEN — jalur webhook, misalnya. Pemberitahuan tersimpan di
     basis data, tampil di daftar lonceng, dan ikut terbaca siapa pun yang
     melihat layar. Token yang bocor lewat pesan galat adalah cara kebocoran
     yang paling sering terlewat karena pesannya sendiri terlihat tidak
     berbahaya. */
  const bersih = detail
    .replace(/(\/api\/[\w-]*webhook[\w-]*\/)[A-Za-z0-9_-]{8,}/g, '$1[disamarkan]')
    .replace(/\b(token|key|secret|password|authorization)\b(\s*[=:]\s*)\S+/gi, '$1$2[disamarkan]')
  const body = `${kind}: ${bersih}`.slice(0, 300)
  console.error(`[incident] ${body}`)
  if (owner) notify(owner.id, { title: '🚨 Panaceamed production incident', body, url: './#/owner' }, 'notifTransactions').catch(() => {})
  sendEmail(config.ownerEmail, '🚨 Panaceamed production incident', `<p><b>${kind}</b></p><pre>${bersih.slice(0, 2000)}</pre>`).catch(() => {})
}

// Express error-handling middleware (must be registered AFTER all routes).
app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // Kesalahan KLIEN dipisahkan dari kesalahan server. Sebelumnya semuanya
  // dijawab 500 dan semuanya memicu peringatan ke pemilik — dua akibat buruk:
  //
  //   1. Badan permintaan yang terlalu besar atau JSON rusak dijawab 500,
  //      sehingga terlihat seperti bug server. Kalau ekspor Health Auto Export
  //      suatu hari melewati batas, gejalanya sama persis dengan kegagalan
  //      senyap yang selama ini paling sulit dilacak.
  //   2. Siapa pun bisa membanjiri peringatan pemilik hanya dengan mengirim
  //      JSON rusak berulang kali.
  const e = err as { type?: string; status?: number; statusCode?: number }
  const kode = e?.status ?? e?.statusCode
  // Kiriman webhook yang gugur di pengurai tidak pernah sampai ke penangannya,
  // jadi tanpa baris ini ia tidak tercatat sama sekali dan halaman diagnosis
  // menjawab "sinkronisasi terlihat sehat" padahal sesi latihannya hilang.
  const catatTolakan = (sebab: 'too_large' | 'bad_json') => {
    const cocok = req.path.match(/^\/api\/health-webhook\/([^/]+)/)
    if (!cocok) return
    const email = emailForWebhookToken(cocok[1])
    if (!email) return
    recordWebhookDelivery(email, {
      at: new Date().toISOString(),
      metricGroups: [], workouts: 0, hrSamples: 0, sleepNights: 0,
      matched: [], newestSampleDate: null, rejected: sebab,
    })
  }
  if (e?.type === 'entity.too.large' || kode === 413) {
    catatTolakan('too_large')
    if (!res.headersSent) res.status(413).json({ error: 'payload_too_large' })
    return
  }
  // Pengurai menolak encoding/charset dengan 415; jangan bocorkan nilai header dalam diagnostik.
  if (kode === 415 && (e?.type === 'encoding.unsupported' || e?.type === 'charset.unsupported')) {
    if (!res.headersSent) res.status(415).json({ error: 'unsupported_media_type' })
    return
  }
  if (e?.type === 'entity.parse.failed' || (typeof kode === 'number' && kode >= 400 && kode < 500)) {
    if (e?.type === 'entity.parse.failed') catatTolakan('bad_json')
    if (!res.headersSent) res.status(400).json({ error: 'bad_request' })
    return
  }
  const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err)
  const requestId = String(res.locals.requestId ?? '')
  alertOwner(`Route error @ ${req.method} ${jalurAman(req)} [${requestId}]`, msg)
  if (!res.headersSent) res.status(500).json({ error: 'internal_error', requestId })
})

process.on('uncaughtException', (e) => alertOwner('Uncaught exception', e?.stack || String(e)))
process.on('unhandledRejection', (e) => alertOwner('Unhandled promise rejection', e instanceof Error ? (e.stack || e.message) : String(e)))

const server = createServer(app)
attachRealtime(server)
await initStore()
semaiStudiValidasi()
{
  const ditambah = isiAwalTimPerawatan(new Date(), timDariJejakKlinis)
  if (ditambah) console.log(`[care-team] ${ditambah} penugasan klinisi diisi dari jejak klinis (sekali)`)
}
// Penghapusan akun Connect yang kreditnya jatuh di bawah ambang. Dijadwalkan
// tujuh hari, bukan seketika: keputusan yang keliru masih bisa ditarik pemilik
// lewat pulihkanKredit, dan penghapusan yang tidak bisa dibatalkan bukan hal
// yang pantas dijalankan tanpa jeda.
setInterval(() => {
  for (const email of jatuhTempoHapus()) {
    hapusAkunConnect(email)
    console.log('[connect] akun dihapus karena kredit di bawah ambang:', penandaLog(config.jwtSecret, email))
  }
}, 3600_000)

// Hapus akun dan penarikan persetujuan yang masa tunggunya lewat (E4). Hanya untuk orang yang memintanya sendiri.
// Dijalankan juga saat boot: server yang sering
// dinyalakan ulang tidak boleh menunda penghapusan tanpa batas.
function sapuPenghapusanData() {
  try {
    for (const h of jalankanPenghapusanData(new Date())) {
      console.log(`[account] ${h.jenis} dihapus:`, penandaLog(config.jwtSecret, h.userId), `koleksi=${Object.keys(h.dihapus).length}`)
      const kabar = kabarDataDihapus(h.jenis)
      void sendEmail(h.email, kabar.judul, `<p>${kabar.isi}</p>`)
      // Akun yang dihapus tidak punya kotak notifikasi lagi; penarikan persetujuan masih punya.
      if (h.jenis === 'kesehatan') notify(h.userId, { title: kabar.judul, body: kabar.isi, url: '/settings' }).catch(() => {})
    }
  } catch (e) { alertOwner('Account data deletion failed', (e as Error).message) }
}
sapuPenghapusanData()
setInterval(sapuPenghapusanData, 3600_000)

setInterval(() => { pollSportsFavorites().catch((e) => console.log('[sports] poll error:', (e as Error).message)) }, 90_000)
// Medication reminder scheduler — checked every minute; a reminder is due
// once Date.now() passes its nextFireAt (a UTC instant the client computed
// from the user's local time, so no server-side timezone handling needed).
setInterval(() => {
  const now = Date.now()
  for (const { userId, reminder } of allReminders()) {
    if (!reminder.active) continue
    const jadwal = new Date(reminder.nextFireAt).getTime()
    if (!Number.isFinite(jadwal) || jadwal > now) continue

    // Jadwal dikejar sekaligus, dan dosis yang sudah lewat jauh tidak
    // diberitahukan. Alasan keduanya ada di server/src/jadwal.ts.
    const { beritahu, berikutnya } = putusanPengingat(jadwal, now)
    updateReminder(userId, reminder.id, { nextFireAt: new Date(berikutnya).toISOString() })
    if (!beritahu) continue
    notify(userId, {
      title: `💊 ${reminder.medName}`,
      body: reminder.dose ? `Time for your ${reminder.dose} dose.` : 'Time to take your medication.',
      url: './#/med-reminders',
      tag: `reminder-${reminder.id}`,
    }, 'notifMedReminders').catch(() => {})
  }
}, 60_000)
// Bedtime reminder — checked every minute like the medication scheduler. Each
// user's own local clock is used via the UTC offset their client stored, so a
// 22:30 target means 22:30 where they actually are.
setInterval(() => {
  for (const u of allUsersForAlerts()) {
    checkBedtimeReminder(u.id, u.email).catch(() => {})
    // Pengingat latihan harian, penjadwal yang sama persis: jam milik
    // pengguna sendiri, sekali sehari, jendela toleransi dua menit.
    checkWorkoutReminder(u.id).catch(() => {})
    // Pengingat SEBELUM waktu salat (bawaan lima menit). Bukan adzan — Web
    // Push tidak dapat memutar lantunan, jadi yang dijanjikan hanya kabarnya.
    checkPrayerReminder(u.id).catch(() => {})
    // Mesin aturan: paling banyak satu notifikasi per detak per orang, dengan
    // kuota harian dan jam senyap. Lihat aturanNotif.ts.
    jalankanAturanNotif(u.id, u.email).catch(() => {})
    // Pengingat cek harian: hanya bila rencana aktif (izin berlaku) dan hari ini belum mengisi.
    try {
      const prefs = getSettings(u.id)
      if (prefs.notifCekHarian === true) {
        const kini = new Date()
        const aktif = listSignedCarePlans().filter((x) => x.pasienEmail === u.email && !x.dicabut && izinBerlaku(listLabShares().find((i) => i.id === x.izinId), x.dokterEmail, kini))
        const sudah = aktif.flatMap((x) => listCareReports(u.email, x.rencana.id).map((l) => l.scheduledFor.slice(0, 10)))
        const p = putusanPengingatCek(prefs, kini.getTime(), aktif.length > 0, sudah)
        if (p.alasan === 'send') {
          // Kirim dulu, baru tandai hari ini (deliverThenCommitAlertState tidak pernah melempar).
          void deliverThenCommitAlertState(
            () => notify(u.id, PESAN_PENGINGAT_CEK, 'notifCekHarian'),
            () => saveSettings(u.id, { cekHarianLastFiredOn: p.tanggalLokal }),
          )
        }
      }
    } catch { /* satu pengguna gagal tidak menghentikan yang lain */ }
  }
}, 60_000)

// Deploy ulang mengirim SIGTERM: tulis simpan MongoDB yang masih tertunda dulu.
for (const sinyal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sinyal, () => { void flushStore().finally(() => process.exit(0)) })
}

server.listen(config.port, () => {
  console.log(`Panaceamed backend on http://localhost:${config.port}`)
  console.log(`  AI:           ${aiStatus()}`)
  console.log(`  Web Push:     ${features.pushLive ? 'LIVE (VAPID set)' : 'off (set VAPID_PUBLIC_KEY/PRIVATE_KEY)'}`)
  console.log(`  Email:        ${features.emailLive ? 'LIVE (Resend)' : 'off (set RESEND_API_KEY)'}`)
  console.log(`  Google login: ${features.googleLive ? 'LIVE' : 'mock (dev-login)'}`)
  console.log(`  Payments:     ${features.paymentsLive ? 'LIVE (Midtrans)' : 'mock'}`)
  console.log(`  Payout (Iris):${irisLive ? ' LIVE' : ' off (set IRIS_API_KEY for auto-disbursement)'}`)
})
