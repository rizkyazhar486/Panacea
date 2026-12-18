// Pemetaan draf SOAP offline <-> rekam EMR kanonik (src/lib/types.ts EMRRecord).
// Satu skema pasien: offline tidak punya format rekam sendiri, ia menulis kolom EMR yang sama.
//
// Aturan penting: kolom/butir yang TIDAK disunting di lapangan dikirim kembali persis seperti
// dasar dari server (termasuk provenance dan status verifikasi butir). Tanpa ini, membuka lalu
// menyimpan rekam akan "mengubah" rencana terverifikasi menjadi usulan dan menimpa provenance.
import type { OfflineEncounter, SoapDraft, SoapPlanCategory, SoapPlanItem, SoapProblem, SyncBase, VitalSigns } from '../model/types.ts'
import { emptySoapDraft } from '../model/validation.ts'

/** Kolom SOAP yang disinkronkan; sama dengan BIDANG_SOAP di server. */
export const SOAP_FIELDS = [
  'anamnesis.keluhanUtama', 'anamnesis.rps', 'anamnesis.rpd', 'anamnesis.riwayatPengobatan', 'anamnesis.riwayatAlergi',
  'physicalExam.general', 'physicalExam.vitalsNote', 'physicalExam.perSystem', 'problems', 'plan',
] as const

const ANAMNESIS_LENGKAP = ['keluhanUtama', 'rps', 'rpd', 'rpk', 'riwayatKehamilan', 'riwayatPengobatan', 'riwayatAlergi', 'riwayatTumbuhKembang', 'riwayatNutrisi', 'riwayatImunisasi', 'riwayatSosialEkonomi'] as const

const LABEL_VITAL: [keyof VitalSigns, string, string][] = [
  ['heartRateBpm', 'HR', '/min'], ['respiratoryRatePerMin', 'RR', '/min'], ['temperatureC', 'T', '°C'],
  ['spo2Percent', 'SpO2', '%'], ['weightKg', 'BW', 'kg'], ['heightCm', 'BH', 'cm'],
]

/** Format deterministik; hanya nilai yang diukur ditulis. Tidak ada nilai default. */
export function formatVitals(v: VitalSigns): string {
  const parts: string[] = []
  if (v.systolicMmHg !== undefined && v.diastolicMmHg !== undefined) parts.push(`BP ${v.systolicMmHg}/${v.diastolicMmHg} mmHg`)
  else if (v.systolicMmHg !== undefined) parts.push(`SBP ${v.systolicMmHg} mmHg`)
  else if (v.diastolicMmHg !== undefined) parts.push(`DBP ${v.diastolicMmHg} mmHg`)
  for (const [key, label, unit] of LABEL_VITAL) if (v[key] !== undefined) parts.push(`${label} ${v[key]} ${unit}`)
  return parts.join(', ')
}

const teks = (v: unknown) => (typeof v === 'string' ? v : '')
const KATEGORI: readonly SoapPlanCategory[] = ['Suportif', 'Definitif', 'Edukasi', 'Follow-up', 'Monitoring']

/** Bangun ulang bagian rekam server dari dasar sinkron (nilai kolom berupa JSON kanonik). */
export function recordFromSyncBase(base: SyncBase): Record<string, any> {
  const r: Record<string, any> = { id: base.recordId, anamnesis: {}, physicalExam: {} }
  for (const path of SOAP_FIELDS) {
    const raw = base.fields[path]
    if (typeof raw !== 'string') continue
    const value = JSON.parse(raw)
    const [head, tail] = path.split('.')
    if (tail) r[head!][tail] = value
    else r[head!] = value
  }
  return r
}

/**
 * Rekam server -> draf yang bisa disunting offline. Tanda vital dari server berupa teks bebas,
 * jadi dimasukkan ke catatan vital apa adanya (tidak diurai menjadi angka tebakan).
 */
export function recordToDraft(record: Record<string, any>): SoapDraft {
  const d = emptySoapDraft()
  const a = record?.anamnesis ?? {}
  const f = record?.physicalExam ?? {}
  d.subjective = { chiefComplaint: teks(a.keluhanUtama), history: teks(a.rps), pastHistory: teks(a.rpd), medications: teks(a.riwayatPengobatan), allergies: teks(a.riwayatAlergi) }
  d.objective = { vitals: {}, vitalsNote: teks(f.vitalsNote), general: teks(f.general), systems: teks(f.perSystem) }
  d.assessment.problems = (Array.isArray(record?.problems) ? record.problems : [])
    .filter((p: any) => p && typeof p.id === 'string')
    .map((p: any): SoapProblem => ({ id: p.id, title: teks(p.title), basis: teks(p.basis) }))
  d.plan.items = (Array.isArray(record?.plan) ? record.plan : [])
    .filter((p: any) => p && typeof p.id === 'string')
    .map((p: any): SoapPlanItem => ({ id: p.id, category: KATEGORI.includes(p.category) ? p.category : 'Follow-up', text: teks(p.text) }))
  return d
}

function teksAtauDasar(nilaiDraf: string, dasar: unknown, rapikan = false): string {
  // Bila tidak disunting, kirim nilai dasar mentah (mis. spasi asli) agar server melihatnya tidak berubah.
  if (dasar !== undefined && nilaiDraf === teks(dasar)) return teks(dasar)
  return rapikan ? nilaiDraf.trim() : nilaiDraf
}

function gabungButir<T extends { id: string }>(items: T[], dasar: unknown, sama: (item: T, b: any) => boolean, baru: (item: T, b: any | undefined) => Record<string, unknown>): Record<string, unknown>[] {
  const daftarDasar: any[] = Array.isArray(dasar) ? dasar : []
  return items.map((item) => {
    const b = daftarDasar.find((x) => x && x.id === item.id)
    return b && sama(item, b) ? b : baru(item, b)
  })
}

/** Isi rekam yang dikirim dari perangkat offline (kunci yang diizinkan server: KUNCI_REKAM_OFFLINE). */
export function encounterToRecord(e: Pick<OfflineEncounter, 'id' | 'patientId' | 'createdAt' | 'updatedAt' | 'draft' | 'syncBase'>): Record<string, unknown> {
  const d = e.draft
  const base = e.syncBase ? recordFromSyncBase(e.syncBase) : undefined
  const ba = base?.anamnesis ?? {}
  const bf = base?.physicalExam ?? {}
  const vitalsNote = [formatVitals(d.objective.vitals), d.objective.vitalsNote.trim()].filter(Boolean).join('; ')
  const anamnesis: Record<string, string> = Object.fromEntries(ANAMNESIS_LENGKAP.map((k) => [k, '']))
  anamnesis.keluhanUtama = teksAtauDasar(d.subjective.chiefComplaint, base ? ba.keluhanUtama : undefined, true)
  anamnesis.rps = teksAtauDasar(d.subjective.history, base ? ba.rps : undefined)
  anamnesis.rpd = teksAtauDasar(d.subjective.pastHistory, base ? ba.rpd : undefined)
  anamnesis.riwayatPengobatan = teksAtauDasar(d.subjective.medications, base ? ba.riwayatPengobatan : undefined)
  anamnesis.riwayatAlergi = teksAtauDasar(d.subjective.allergies, base ? ba.riwayatAlergi : undefined)
  return {
    id: e.id,
    patientId: e.patientId,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    anamnesis,
    physicalExam: {
      general: teksAtauDasar(d.objective.general, base ? bf.general : undefined),
      vitalsNote: base && vitalsNote === teks(bf.vitalsNote).trim() ? teks(bf.vitalsNote) : vitalsNote,
      perSystem: teksAtauDasar(d.objective.systems, base ? bf.perSystem : undefined),
      // Verifikasi pemeriksaan hanya dicap server untuk klinisi daring.
      doctorVerified: false,
    },
    problems: gabungButir(d.assessment.problems, base?.problems,
      (p, b) => teks(b.title) === p.title && teks(b.basis) === p.basis,
      (p, b) => ({ ...(b ?? { assessment: '' }), id: p.id, title: p.title.trim(), basis: p.basis })),
    plan: gabungButir(d.plan.items, base?.plan,
      (p, b) => teks(b.text) === p.text && b.category === p.category,
      // Butir yang disunting di lapangan kembali menjadi usulan; verifikasi lama tidak dibawa.
      (p) => ({ id: p.id, category: p.category, text: p.text.trim(), source: 'Dokter', status: 'usulan' })),
    references: [],
  }
}
