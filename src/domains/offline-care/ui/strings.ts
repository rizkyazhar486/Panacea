// Teks UI Project Nusantara. Sumber bahasa Inggris (konvensi repo), terjemahan Indonesia untuk Puskesmas.
const en = {
  appTitle: 'PanaceaMed Field Clinic',
  appSubtitle: 'Works without internet. Records stay encrypted on this device until they sync.',
  setupTitle: 'Protect this device',
  setupBody: 'Choose a PIN of at least 6 characters. Records on this device are encrypted with it. 10 wrong attempts erase the device.',
  pin: 'PIN', pinConfirm: 'Repeat PIN', createVault: 'Encrypt this device', unlock: 'Unlock', lock: 'Lock',
  unlockTitle: 'Unlock field clinic', wrongPin: 'Wrong PIN. Attempts left before erase:', weakPin: 'Use at least 6 characters, not repeated or sequential digits.',
  pinMismatch: 'The PINs do not match.', wiped: 'Too many wrong PINs. The device was erased.',
  online: 'Online', offline: 'Offline', pending: 'waiting to sync', conflicts: 'need a decision', rejected: 'refused by server',
  syncNow: 'Sync now', syncing: 'Syncing…', lastSync: 'Last sync', never: 'never',
  enrollTitle: 'Link this device', enrollBody: 'Linking needs internet once and a clinician login on this browser. A linked device can be revoked remotely if it is lost.',
  deviceLabel: 'Device name', enroll: 'Link device', enrolled: 'Linked as',
  patients: 'Patients', newPatient: 'New patient', name: 'Full name', sex: 'Sex', male: 'Male', female: 'Female', unknown: 'Unknown',
  dob: 'Date of birth', birthYear: 'Birth year (estimate)', village: 'Village / hamlet', save: 'Save', cancel: 'Cancel',
  noPatients: 'No patients on this device yet.', searchPatients: 'Search patients',
  visits: 'Visits', newVisit: 'New visit', noVisits: 'No visits yet.',
  subjective: 'S — Subjective', objective: 'O — Objective', assessment: 'A — Assessment', plan: 'P — Plan',
  chiefComplaint: 'Chief complaint', history: 'History of present illness', pastHistory: 'Past history', medications: 'Current medicines', allergies: 'Allergies',
  vitals: 'Vital signs (leave empty if not measured)', vitalsNote: 'Other observations', general: 'General appearance', systems: 'Examination by system',
  sbp: 'Systolic mmHg', dbp: 'Diastolic mmHg', hr: 'Pulse /min', rr: 'Resp. /min', temp: 'Temp °C', spo2: 'SpO₂ %', weight: 'Weight kg', height: 'Height cm',
  addProblem: 'Add problem', problem: 'Problem', basis: 'Basis', addPlan: 'Add plan item', planText: 'Plan', remove: 'Remove',
  saveVisit: 'Save visit', saved: 'Saved on this device', restoredNote: 'Unsaved notes were restored. Check them, then save the visit.', draftNote: 'Field records are drafts. A clinician signs them online in PanaceaMed.',
  statusDraft: 'Draft', statusQueued: 'Waiting to sync', statusSynced: 'Synced', statusConflict: 'Needs decision', statusRejected: 'Refused',
  conflictTitle: 'Someone else changed this visit', conflictBody: 'These fields were changed both here and on the server. Nothing was overwritten. Choose which version to keep.',
  lockedTitle: 'This visit was already signed online', lockedBody: 'Signed records cannot be changed from the field. Save your notes as a new visit instead.',
  thisDevice: 'This device', server: 'Server', keepMine: 'Keep this device’s version', takeServer: 'Use server version', saveAsNew: 'Save as new visit',
  corruptTitle: 'Damaged records quarantined', corruptBody: 'Some records failed their integrity check and were set aside. Other records are safe.',
  noAi: 'No AI is used on this screen. Everything works offline.',
  installHint: 'Install: use your browser menu → “Add to Home screen”.', offlineReady: 'Ready offline', offlineNotReady: 'Open once with internet to make this page available offline.',
  needsLogin: 'Please sign in to PanaceaMed in this browser, then sync again.', revokedWiped: 'This device was revoked. Local records were erased.',
  serverError: 'The server had a problem. The device will retry automatically.', notEnrolled: 'Link this device to sync.', syncInterrupted: 'The connection dropped. Records are safe on this device and will be sent again.',
  wrongAccount: 'This device belongs to another account. Sign in with the account that linked it; nothing was sent or erased.',
  deviceUnknown: 'The server does not recognise this device. Nothing was sent or erased; link it again or contact the clinic owner.',
  invalid: 'Check this field', required: 'Required', impossible: 'This value is not possible — check for a typo', diastolic: 'Must be lower than systolic',
  back: 'Back', field: 'Field',
}
export type Strings = typeof en
const id: Strings = {
  appTitle: 'Klinik Lapangan PanaceaMed',
  appSubtitle: 'Tetap jalan tanpa internet. Rekam terenkripsi di perangkat ini sampai tersinkron.',
  setupTitle: 'Lindungi perangkat ini',
  setupBody: 'Pilih PIN minimal 6 karakter. Rekam di perangkat ini dienkripsi dengannya. 10 kali salah menghapus isi perangkat.',
  pin: 'PIN', pinConfirm: 'Ulangi PIN', createVault: 'Enkripsi perangkat ini', unlock: 'Buka', lock: 'Kunci',
  unlockTitle: 'Buka klinik lapangan', wrongPin: 'PIN salah. Sisa percobaan sebelum dihapus:', weakPin: 'Minimal 6 karakter, bukan angka berulang atau berurutan.',
  pinMismatch: 'PIN tidak sama.', wiped: 'Terlalu banyak PIN salah. Isi perangkat sudah dihapus.',
  online: 'Daring', offline: 'Offline', pending: 'menunggu sinkron', conflicts: 'perlu keputusan', rejected: 'ditolak server',
  syncNow: 'Sinkronkan', syncing: 'Menyinkronkan…', lastSync: 'Sinkron terakhir', never: 'belum pernah',
  enrollTitle: 'Tautkan perangkat ini', enrollBody: 'Menautkan butuh internet sekali dan login klinisi di peramban ini. Perangkat tertaut bisa dicabut dari jauh bila hilang.',
  deviceLabel: 'Nama perangkat', enroll: 'Tautkan perangkat', enrolled: 'Tertaut sebagai',
  patients: 'Pasien', newPatient: 'Pasien baru', name: 'Nama lengkap', sex: 'Jenis kelamin', male: 'Laki-laki', female: 'Perempuan', unknown: 'Tidak diketahui',
  dob: 'Tanggal lahir', birthYear: 'Tahun lahir (perkiraan)', village: 'Desa / dusun', save: 'Simpan', cancel: 'Batal',
  noPatients: 'Belum ada pasien di perangkat ini.', searchPatients: 'Cari pasien',
  visits: 'Kunjungan', newVisit: 'Kunjungan baru', noVisits: 'Belum ada kunjungan.',
  subjective: 'S — Subjektif', objective: 'O — Objektif', assessment: 'A — Asesmen', plan: 'P — Rencana',
  chiefComplaint: 'Keluhan utama', history: 'Riwayat penyakit sekarang', pastHistory: 'Riwayat penyakit dahulu', medications: 'Obat saat ini', allergies: 'Alergi',
  vitals: 'Tanda vital (kosongkan bila tidak diukur)', vitalsNote: 'Pengamatan lain', general: 'Keadaan umum', systems: 'Pemeriksaan per sistem',
  sbp: 'Sistolik mmHg', dbp: 'Diastolik mmHg', hr: 'Nadi /menit', rr: 'Napas /menit', temp: 'Suhu °C', spo2: 'SpO₂ %', weight: 'Berat kg', height: 'Tinggi cm',
  addProblem: 'Tambah masalah', problem: 'Masalah', basis: 'Dasar', addPlan: 'Tambah rencana', planText: 'Rencana', remove: 'Hapus',
  saveVisit: 'Simpan kunjungan', saved: 'Tersimpan di perangkat', restoredNote: 'Catatan yang belum disimpan dipulihkan. Periksa, lalu simpan kunjungan.', draftNote: 'Rekam lapangan adalah draf. Klinisi menandatanganinya secara daring di PanaceaMed.',
  statusDraft: 'Draf', statusQueued: 'Menunggu sinkron', statusSynced: 'Tersinkron', statusConflict: 'Perlu keputusan', statusRejected: 'Ditolak',
  conflictTitle: 'Kunjungan ini juga diubah orang lain', conflictBody: 'Kolom ini diubah di sini dan di server. Tidak ada yang ditimpa. Pilih versi yang dipertahankan.',
  lockedTitle: 'Kunjungan ini sudah ditandatangani daring', lockedBody: 'Rekam bertanda tangan tidak bisa diubah dari lapangan. Simpan catatan Anda sebagai kunjungan baru.',
  thisDevice: 'Perangkat ini', server: 'Server', keepMine: 'Pakai versi perangkat ini', takeServer: 'Pakai versi server', saveAsNew: 'Simpan sebagai kunjungan baru',
  corruptTitle: 'Rekam rusak dikarantina', corruptBody: 'Beberapa rekam gagal cek integritas dan disisihkan. Rekam lain aman.',
  noAi: 'Layar ini tidak memakai AI. Semua berfungsi offline.',
  installHint: 'Pasang: menu peramban → “Tambahkan ke layar utama”.', offlineReady: 'Siap offline', offlineNotReady: 'Buka sekali dengan internet agar halaman ini tersedia offline.',
  needsLogin: 'Masuk ke PanaceaMed di peramban ini, lalu sinkronkan lagi.', revokedWiped: 'Perangkat ini dicabut. Rekam lokal sudah dihapus.',
  serverError: 'Server bermasalah. Perangkat akan mencoba lagi otomatis.', notEnrolled: 'Tautkan perangkat ini untuk sinkron.', syncInterrupted: 'Sambungan terputus. Rekam aman di perangkat ini dan akan dikirim lagi.',
  wrongAccount: 'Perangkat ini milik akun lain. Masuk dengan akun yang menautkannya; tidak ada yang dikirim atau dihapus.',
  deviceUnknown: 'Server tidak mengenali perangkat ini. Tidak ada yang dikirim atau dihapus; tautkan ulang atau hubungi pemilik klinik.',
  invalid: 'Periksa isian ini', required: 'Wajib diisi', impossible: 'Nilai ini tidak mungkin — periksa salah ketik', diastolic: 'Harus lebih rendah dari sistolik',
  back: 'Kembali', field: 'Kolom',
}

export function pickStrings(lang: string | undefined): Strings {
  return !lang || lang.toLowerCase().startsWith('id') ? id : en
}

/** Nama kolom SOAP server -> label yang dimengerti petugas. */
export function fieldLabel(s: Strings, path: string): string {
  const map: Record<string, keyof Strings> = {
    'anamnesis.keluhanUtama': 'chiefComplaint', 'anamnesis.rps': 'history', 'anamnesis.rpd': 'pastHistory',
    'anamnesis.riwayatPengobatan': 'medications', 'anamnesis.riwayatAlergi': 'allergies', 'physicalExam.general': 'general',
    'physicalExam.vitalsNote': 'vitalsNote', 'physicalExam.perSystem': 'systems', problems: 'assessment', plan: 'plan',
  }
  const k = map[path]
  return k ? String(s[k]) : path
}
