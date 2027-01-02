// Meja kerja rumah sakit: satu catatan pasien diketik sekali, semua keluaran disusun dari situ.
// Murni dan deterministik: tanpa AI, jaringan, atau penyimpanan. Yang kosong tetap kosong; tidak ada isi yang dikarang.
import { KARDEKS_SIMRS_DICTIONARY } from '../../medstudyhub/engine/kardeksFormularyEngine.ts'

export const CARE_TYPES = {
  igd: 'IGD', jalan: 'Rawat jalan', inap: 'Rawat inap', bedah: 'Bedah', ponek: 'Persalinan (PONEK)', intensif: 'ICU / HCU / NICU / PICU',
} as const
export type CareType = keyof typeof CARE_TYPES

const TEXT_KEYS = [
  'rumahSakit', 'pengirim', 'dpjp', 'pasien', 'usia', 'kelamin', 'kamar', 'tanggalMasuk', 'tanggalKeluar',
  'keluhan', 'riwayat', 'alergi', 'tensi', 'nadi', 'napas', 'suhu', 'spo2', 'fisik', 'lab', 'radiologi',
  'diagnosis', 'sekunder', 'kodeDiagnosis', 'kodeTindakan', 'obat', 'tindakan', 'jamVentilator', 'rencana',
  'perjalanan', 'keadaanPulang', 'obatPulang', 'kontrol', 'edukasi', 'tujuanRujuk', 'alasanRujuk',
] as const
export type NoteKey = (typeof TEXT_KEYS)[number]
export type CaseNote = { jenis: CareType } & Record<NoteKey, string>

export function emptyNote(jenis: CareType = 'igd'): CaseNote {
  return { jenis, ...(Object.fromEntries(TEXT_KEYS.map((k) => [k, ''])) as Record<NoteKey, string>) }
}

/** Contoh latihan. Semua orang, angka, dan rumah sakit di sini buatan. */
export function practiceNote(): CaseNote {
  return {
    ...emptyNote('inap'),
    rumahSakit: 'RS Latihan', pengirim: 'dr. Latihan', dpjp: 'dr. Contoh, Sp.PD', pasien: 'Ny. X', usia: '58', kelamin: 'Perempuan', kamar: 'Mawar 2',
    tanggalMasuk: '2027-01-04', tanggalKeluar: '2027-01-07',
    keluhan: 'Sesak sejak 2 hari, batuk berdahak, demam', riwayat: 'Hipertensi 5 tahun', alergi: 'Bactesyn',
    tensi: '150/90', nadi: '104', napas: '26', suhu: '38.4', spo2: '92', fisik: 'Ronki basah kanan bawah', lab: 'Leukosit 16.200', radiologi: 'Infiltrat paru kanan bawah',
    diagnosis: 'Pneumonia', sekunder: 'Hipertensi', kodeDiagnosis: 'J18.9\nI10', obat: 'Bactesyn 1,5 g tiap 8 jam\nSanmol 500 mg bila demam',
    rencana: 'Rawat inap\nOksigen nasal 3 liter', perjalanan: 'Sesak berkurang, bebas demam hari ke-3',
  }
}

export const lines = (text: string): string[] => text.split(/\n|;/).map((x) => x.trim()).filter(Boolean)
const join = (parts: readonly string[], by = ', ') => parts.filter(Boolean).join(by)
const withUnit = (label: string, value: string, unit: string) => (value.trim() ? `${label} ${value.trim()}${unit}` : '')

export function vitals(n: CaseNote): string {
  return join([withUnit('TD', n.tensi, ' mmHg'), withUnit('Nadi', n.nadi, 'x/menit'), withUnit('Napas', n.napas, 'x/menit'), withUnit('Suhu', n.suhu, '°C'), withUnit('SpO2', n.spo2, '%')])
}
const identity = (n: CaseNote) => join([n.pasien.trim(), n.usia.trim() && `${n.usia.trim()} tahun`, n.kelamin, n.kamar.trim()], ' / ')
const diagnoses = (n: CaseNote) => [...lines(n.diagnosis), ...lines(n.sekunder)]
const bullets = (items: readonly string[]) => items.map((x) => `- ${x}`).join('\n')
const block = (title: string, body: string) => (body.trim() ? `${title}:\n${body.trim()}` : '')
const objective = (n: CaseNote) => join([vitals(n), n.fisik.trim()], '\n')
const support = (n: CaseNote) => join([n.lab.trim() && `Lab: ${n.lab.trim()}`, n.radiologi.trim() && `Radiologi: ${n.radiologi.trim()}`], '\n')

// ── Nama obat ───────────────────────────────────────────────────────────────
const normal = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const contains = (text: string, name: string) => name.length >= 3 && ` ${normal(text)} `.includes(` ${name} `)
const DRUGS = KARDEKS_SIMRS_DICTIONARY.map((d) => ({
  brand: d.kardeksName, generic: d.genericName, simrs: d.simrsName, highAlert: d.highAlert, lasa: d.lasa,
  names: [...d.kardeksName.split(/[/+]/), ...d.genericName.split('/')].map(normal).filter((x) => x.length >= 3),
}))
export interface DrugMatch { line: string; simrs: string; highAlert: boolean; lasa: boolean }
const findDrug = (line: string) => DRUGS.find((d) => d.names.some((name) => contains(line, name)))

/** Padanan nama di kardeks dengan nama umum di SIMRS. Hanya kecocokan nama utuh; yang tidak dikenal dikembalikan kosong, bukan ditebak. */
export function drugNames(n: CaseNote): DrugMatch[] {
  return [...lines(n.obat), ...lines(n.obatPulang)].map((line) => {
    const d = findDrug(line)
    return { line, simrs: d?.simrs ?? '', highAlert: d?.highAlert ?? false, lasa: d?.lasa ?? false }
  })
}

// ── Keluaran ────────────────────────────────────────────────────────────────
export interface OutputField { label: string; text: string }

/** Salam mengikuti jam yang diberikan pemanggil. */
export function greeting(hour: number): string {
  if (hour >= 4 && hour < 11) return 'Selamat pagi'
  if (hour >= 11 && hour < 15) return 'Selamat siang'
  if (hour >= 15 && hour < 18) return 'Selamat sore'
  return 'Selamat malam'
}

export function consultMessage(n: CaseNote, hour: number): string {
  const from = join([n.pengirim.trim(), join([CARE_TYPES[n.jenis], n.rumahSakit.trim()], ' ')])
  return [
    `${greeting(hour)} ${n.dpjp.trim() || 'dokter'}, izin konsul dari ${from}.`,
    identity(n),
    block('Diagnosis kerja', bullets(diagnoses(n))),
    block('Keluhan', n.keluhan), block('Riwayat', n.riwayat), block('Alergi', n.alergi),
    block('Pemeriksaan', objective(n)), block('Penunjang', support(n)),
    block('Obat yang sudah diberikan', bullets(lines(n.obat))), block('Rencana', bullets(lines(n.rencana))),
    'Mohon arahan selanjutnya. Terima kasih, Dok.',
  ].filter(Boolean).join('\n\n')
}

/** Enam kolom catatan perkembangan. Nama dalam kurung adalah kolom pemeriksaan_ralan / pemeriksaan_ranap di SIMRS Khanza. */
export function soapFields(n: CaseNote): OutputField[] {
  return [
    { label: 'S, keluhan', text: join([n.keluhan.trim(), n.riwayat.trim() && `Riwayat: ${n.riwayat.trim()}`, n.alergi.trim() && `Alergi: ${n.alergi.trim()}`], '\n') },
    { label: 'O, pemeriksaan', text: join([objective(n), support(n)], '\n') },
    { label: 'A, penilaian', text: diagnoses(n).join('\n') },
    { label: 'P, rencana (rtl)', text: join([lines(n.rencana).join('\n'), lines(n.tindakan).join('\n')], '\n') },
    { label: 'Instruksi', text: lines(n.obat).join('\n') },
    { label: 'Evaluasi', text: n.perjalanan.trim() },
  ]
}

/** Urutan dan nama kolom mengikuti layar Resume Pasien Ranap di SIMRS Khanza. Kode diisi orang, tidak pernah ditebak. */
export function dischargeFields(n: CaseNote): OutputField[] {
  const second = lines(n.sekunder), icd10 = lines(n.kodeDiagnosis), acts = lines(n.tindakan), icd9 = lines(n.kodeTindakan)
  return [
    { label: 'Diagnosa Awal Masuk', text: lines(n.diagnosis)[0] ?? '' },
    { label: 'Alasan Masuk Dirawat', text: n.keluhan.trim() },
    { label: 'Keluhan Utama Riwayat Penyakit', text: join([n.keluhan.trim(), n.riwayat.trim()], '\n') },
    { label: 'Pemeriksaan Fisik', text: objective(n) },
    { label: 'Jalannya Penyakit Selama Perawatan', text: n.perjalanan.trim() },
    { label: 'Pemeriksaan Penunjang Rad Terpenting', text: n.radiologi.trim() },
    { label: 'Pemeriksaan Penunjang Lab Terpenting', text: n.lab.trim() },
    { label: 'Tindakan/Operasi Selama Perawatan', text: acts.join('\n') },
    { label: 'Obat-obatan Selama Perawatan', text: lines(n.obat).join('\n') },
    { label: 'Diagnosa Utama', text: lines(n.diagnosis)[0] ?? '' },
    { label: 'ICD10 Utama', text: icd10[0] ?? '' },
    ...second.slice(0, 4).flatMap((d, i) => [{ label: `Diagnosa Sekunder ${i + 1}`, text: d }, { label: `ICD10 Sek ${i + 1}`, text: icd10[i + 1] ?? '' }]),
    ...acts.slice(0, 4).flatMap((d, i) => [{ label: i ? `Prosedur Sekunder ${i}` : 'Prosedur Utama', text: d }, { label: i ? `ICD9 Sek${i}` : 'ICD9 Utama', text: icd9[i] ?? '' }]),
    { label: 'Alergi Obat', text: n.alergi.trim() },
    { label: 'Instruksi/Anjuran Dan Edukasi (Follow Up)', text: n.edukasi.trim() },
    { label: 'Keadaan Pulang', text: n.keadaanPulang.trim() },
    { label: 'Kontrol Kembali', text: n.kontrol.trim() },
    { label: 'Obat Pulang', text: lines(n.obatPulang).join('\n') },
  ]
}

/** Operan jaga (SBAR). */
export function handoverMessage(n: CaseNote): string {
  return [
    block('S, situasi', join([identity(n), n.keluhan.trim()], '\n')),
    block('B, latar belakang', join([n.riwayat.trim(), n.alergi.trim() && `Alergi: ${n.alergi.trim()}`, lines(n.obat).length ? `Obat: ${lines(n.obat).join(', ')}` : ''], '\n')),
    block('A, penilaian', join([vitals(n), diagnoses(n).join(', '), support(n)], '\n')),
    block('R, yang perlu dilakukan', bullets(lines(n.rencana))),
  ].filter(Boolean).join('\n\n')
}

export function referralLetter(n: CaseNote): string {
  return [
    `Kepada Yth. ${n.tujuanRujuk.trim() || '(isi RS tujuan)'}`,
    `Mohon penanganan lanjutan untuk pasien berikut.\n${identity(n)}`,
    block('Diagnosis', bullets(diagnoses(n))), block('Alasan dirujuk', n.alasanRujuk),
    block('Keluhan dan riwayat', join([n.keluhan.trim(), n.riwayat.trim()], '\n')), block('Alergi', n.alergi),
    block('Keadaan saat dirujuk', objective(n)), block('Penunjang', support(n)),
    block('Yang sudah dilakukan', bullets([...lines(n.obat), ...lines(n.tindakan)])),
    join([n.pengirim.trim(), n.rumahSakit.trim()], '\n'),
  ].filter(Boolean).join('\n\n')
}

export const REFERRAL_DOCUMENTS: readonly string[] = [
  'Status Sisrute sudah diterima, dicek tepat sebelum berangkat', 'Cetak bukti diterima di Sisrute', 'Surat pengantar rujukan (2)', 'Resume pasien rujukan (2)',
  'Ringkasan pasien pulang', 'Formulir transfer (2), satu lembar dibawa kembali', 'EKG selama dirawat', 'Hasil rontgen dan echo bila ada', 'Hasil laboratorium lengkap dan catatan obat',
]

const BASIC = ['SEP (surat eligibilitas peserta)', 'Resume medis ditandatangani dokter penanggung jawab', 'Hasil penunjang yang mendukung diagnosis']
/** Daftar awal untuk disesuaikan dengan aturan rumah sakit dan kesepakatan setempat; bukan daftar resmi BPJS. */
export const CLAIM_DOCUMENTS: Record<CareType, readonly string[]> = {
  igd: [...BASIC, 'Catatan triase dan keadaan gawat darurat'],
  jalan: [...BASIC, 'Bukti pelayanan dengan diagnosis dan tindakan'],
  inap: [...BASIC, 'Surat perintah rawat inap'],
  bedah: [...BASIC, 'Surat perintah rawat inap', 'Laporan operasi', 'Persetujuan tindakan', 'Catatan anestesi'],
  ponek: [...BASIC, 'Surat perintah rawat inap', 'Partograf atau laporan persalinan', 'Laporan operasi bila sesar', 'Data berat lahir bayi'],
  intensif: [...BASIC, 'Surat perintah rawat inap', 'Alasan masuk ruang intensif', 'Lembar pemantauan harian', 'Jam pasang dan lepas ventilator bila dipakai'],
}

// ── Pemeriksaan sebelum dikirim ─────────────────────────────────────────────
export type StepId = 'datang' | 'periksa' | 'obat' | 'pulang' | 'rujuk' | 'klaim'
export interface Finding { level: 'bahaya' | 'cek' | 'kurang'; step: StepId; text: string }

const ICD10 = /^[A-Z]\d{2}(\.\d{1,2})?$/
const ICD9 = /^\d{2}(\.\d{1,2})?$/
const RANGES: readonly [NoteKey, string, number, number][] = [['nadi', 'Nadi', 20, 260], ['napas', 'Napas', 4, 100], ['suhu', 'Suhu', 25, 44], ['spo2', 'SpO2', 30, 100], ['usia', 'Usia', 0, 120]]

const PENICILLIN_ALLERGY = /peni[cs]il/i
const PENICILLIN_DRUG = /[cs]il+in\b/i
const NO_ALLERGY = /^(tidak ada|tdk ada|tidak|tak ada|nihil|disangkal|-)\.?$/i

/** Obat yang namanya sama dengan kolom alergi, atau sesama penisilin. Golongan lain tidak diperiksa; checkNote selalu mengingatkan itu. */
export function allergyConflicts(n: CaseNote): string[] {
  const allergic = lines(n.alergi.replace(/,/g, '\n')).map((a) => ({ raw: normal(a), drug: findDrug(a) })).filter((a) => a.raw.length >= 4)
  return [...lines(n.obat), ...lines(n.obatPulang)].filter((line) => {
    const drug = findDrug(line)
    const penicillin = PENICILLIN_ALLERGY.test(n.alergi) && (PENICILLIN_DRUG.test(line) || PENICILLIN_DRUG.test(drug?.generic ?? ''))
    return penicillin || allergic.some((a) => contains(line, a.raw) || (a.drug && drug && a.drug.generic === drug.generic))
  })
}

function numberFrom(text: string): number | null {
  const t = text.trim().replace(',', '.')
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null
}

export function checkNote(n: CaseNote): Finding[] {
  const out: Finding[] = []
  const add = (level: Finding['level'], step: StepId, text: string) => { out.push({ level, step, text }) }
  const need = (key: NoteKey, step: StepId, what: string) => { if (!n[key].trim()) add('kurang', step, `${what} belum diisi`) }

  for (const line of allergyConflicts(n)) add('bahaya', 'obat', `Pasien alergi, tetapi ada di daftar obat: ${line}`)
  if (n.alergi.trim() && !NO_ALLERGY.test(n.alergi.trim()) && (n.obat.trim() || n.obatPulang.trim())) {
    add('cek', 'obat', `Alergi "${n.alergi.trim()}": cek sendiri golongan setiap obat. Alat ini hanya mengenali nama yang sama dan penisilin`)
  }

  need('pasien', 'datang', 'Inisial pasien'); need('keluhan', 'datang', 'Keluhan'); need('alergi', 'datang', 'Alergi (tulis "tidak ada" bila sudah ditanyakan)')
  if (!vitals(n)) add('kurang', 'periksa', 'Tanda vital belum diisi')
  need('fisik', 'periksa', 'Pemeriksaan fisik'); need('diagnosis', 'periksa', 'Diagnosis utama')
  for (const [key, label, low, high] of RANGES) {
    if (!n[key].trim()) continue
    const value = numberFrom(n[key])
    if (value === null || value < low || value > high) add('cek', key === 'usia' ? 'datang' : 'periksa', `${label} "${n[key].trim()}" tampak salah ketik`)
  }
  if (n.tensi.trim()) {
    const m = /^(\d{2,3})\s*\/\s*(\d{2,3})$/.exec(n.tensi.trim())
    if (!m || Number(m[1]) <= Number(m[2])) add('cek', 'periksa', `Tekanan darah "${n.tensi.trim()}" tampak salah ketik`)
  }
  if (n.diagnosis.trim() && !n.lab.trim() && !n.radiologi.trim()) add('cek', 'periksa', 'Belum ada hasil lab atau radiologi yang mendukung diagnosis')

  if (n.jenis !== 'igd' && n.jenis !== 'jalan') {
    need('perjalanan', 'pulang', 'Jalannya penyakit selama dirawat'); need('keadaanPulang', 'pulang', 'Keadaan pulang'); need('kontrol', 'pulang', 'Jadwal kontrol')
    need('tanggalMasuk', 'pulang', 'Tanggal masuk'); need('tanggalKeluar', 'pulang', 'Tanggal keluar')
  }
  if (n.tanggalMasuk && n.tanggalKeluar && n.tanggalKeluar < n.tanggalMasuk) add('cek', 'pulang', 'Tanggal keluar lebih awal dari tanggal masuk')

  const dx = diagnoses(n), icd10 = lines(n.kodeDiagnosis), acts = lines(n.tindakan), icd9 = lines(n.kodeTindakan)
  if (dx.length !== icd10.length) add('cek', 'klaim', `Ada ${dx.length} diagnosis tetapi ${icd10.length} kode ICD-10`)
  if (acts.length !== icd9.length) add('cek', 'klaim', `Ada ${acts.length} tindakan tetapi ${icd9.length} kode ICD-9-CM`)
  for (const c of icd10) if (!ICD10.test(c.toUpperCase())) add('cek', 'klaim', `Kode "${c}" bukan bentuk ICD-10`)
  for (const c of icd9) if (!ICD9.test(c)) add('cek', 'klaim', `Kode "${c}" bukan bentuk ICD-9-CM`)
  if (new Set(icd10.map((c) => c.toUpperCase())).size !== icd10.length) add('cek', 'klaim', 'Ada kode diagnosis yang ditulis dua kali')
  if (n.jenis === 'bedah' && !acts.length) add('kurang', 'klaim', 'Tindakan operasi belum diisi')

  const hours = numberFrom(n.jamVentilator)
  if (n.jamVentilator.trim() && hours === null) add('cek', 'klaim', 'Lama ventilator harus berupa angka jam')
  const under = icd9.includes('96.71'), over = icd9.includes('96.72')
  if ((under || over) && hours === null) add('kurang', 'klaim', 'Kode ventilator dipakai, tetapi lama pemakaiannya belum diisi')
  if (hours !== null && hours >= 96 && under) add('cek', 'klaim', `Ventilator ${hours} jam, tetapi kode 96.71 untuk kurang dari 96 jam`)
  if (hours !== null && hours < 96 && over) add('cek', 'klaim', `Ventilator ${hours} jam, tetapi kode 96.72 untuk 96 jam atau lebih`)
  const order = { bahaya: 0, cek: 1, kurang: 2 }
  return out.sort((a, b) => order[a.level] - order[b.level])
}

export const fieldsToText = (fields: readonly OutputField[]) => fields.filter((f) => f.text).map((f) => `${f.label}:\n${f.text}`).join('\n\n')
