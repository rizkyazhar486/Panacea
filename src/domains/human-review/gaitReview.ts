// Lembar tanda tangan klinisi untuk batas selip kaki animasi jalan dan lari (D7, EXT-D7-A).
// Versi terikat pada berkas hasil ukur: bila rangka atau angkanya berubah, tanda tangan lama otomatis tidak berlaku.

/** 40 heksadesimal pertama dari SHA-256 bodyexposure/qa_reports/gait_measurability.json (dijaga scripts/uji/tanda-tangan-gerak.mts). */
export const GAIT_REVIEW = {
  featureId: 'EXT-D7-A',
  version: '0f2807e1dcfbb99e00dc044bf06b07a2a4d5d6f2',
  rmsLimitMm: 15,
  maxLimitMm: 30,
} as const

export type GaitClipName = 'WALK' | 'RUN'
export type GaitBody = 'adult_male' | 'vhf_denver_ct_adult_female'

/** Selip terbesar yang terukur per gerakan. Lari ini mendarat di kaki depan, jadi tumit memang tidak menapak. */
export const GAIT_RESULTS: readonly { body: GaitBody; clip: GaitClipName; part: 'tumit' | 'kaki depan'; rmsMm: number; maxMm: number }[] = [
  { body: 'adult_male', clip: 'WALK', part: 'tumit', rmsMm: 7.7, maxMm: 16.6 },
  { body: 'adult_male', clip: 'WALK', part: 'kaki depan', rmsMm: 6.9, maxMm: 16.1 },
  { body: 'adult_male', clip: 'RUN', part: 'kaki depan', rmsMm: 4.5, maxMm: 6 },
  { body: 'vhf_denver_ct_adult_female', clip: 'WALK', part: 'tumit', rmsMm: 5.1, maxMm: 9.7 },
  { body: 'vhf_denver_ct_adult_female', clip: 'WALK', part: 'kaki depan', rmsMm: 6.2, maxMm: 12.3 },
  { body: 'vhf_denver_ct_adult_female', clip: 'RUN', part: 'kaki depan', rmsMm: 2, maxMm: 3.1 },
]

export const GAIT_CHECKLIST: readonly string[] = [
  'Saya sudah memutar gerakan jalan dan lari, pada laki-laki dan perempuan',
  'Kaki yang menapak tidak tampak meluncur secara mengganggu',
  'Batas 15 mm rata-rata dan 30 mm terbesar layak untuk animasi belajar',
]

export const GAIT_TERMS: readonly string[] = [
  'Saya tenaga kesehatan berizin, dan nomor izin yang saya isi milik saya sendiri.',
  'Tanda tangan ini hanya untuk animasi belajar, bukan untuk memeriksa, mendiagnosis, atau mengobati pasien.',
  'Nama, peran, dan keputusan saya tampil di halaman ini. Nomor izin saya disamarkan.',
  'Panaceamed mencatat tanda tangan ini tanpa batas waktu dan tidak memeriksa nomor izin ke lembaga penerbit.',
  'Tanda tangan berlaku untuk versi ini saja. Kalau animasinya berubah, perlu tanda tangan baru.',
]

/** Kalimat yang ditandatangani; yang disimpan server sama persis dengan yang tampil di layar. */
export function gaitStatement(decision: 'approve' | 'reject'): string {
  const isi = decision === 'approve'
    ? `Saya menyetujui batas selip kaki ${GAIT_REVIEW.rmsLimitMm} mm rata-rata dan ${GAIT_REVIEW.maxLimitMm} mm terbesar untuk animasi belajar jalan dan lari.`
    : `Saya menolak batas selip kaki ${GAIT_REVIEW.rmsLimitMm} mm rata-rata dan ${GAIT_REVIEW.maxLimitMm} mm terbesar untuk animasi belajar jalan dan lari.`
  return [isi, 'Ketentuan yang saya setujui:', ...GAIT_TERMS.map((t, i) => `${i + 1}. ${t}`)].join('\n')
}
