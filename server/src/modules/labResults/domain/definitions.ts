// Definisi siklus hidup hasil lab dan rujukan (data murni di atas mesin generik).
import type { ActorRole, Lifecycle } from './lifecycle.js'

export const RESULT_STATUSES = ['received', 'pending_review', 'reviewed', 'communicated', 'closed'] as const
export type ResultStatus = (typeof RESULT_STATUSES)[number]

// Tinjauan hanya oleh klinisi terotorisasi; komunikasi dan penutupan hanya oleh orang (bukan sistem).
export const resultLifecycle: Lifecycle<ResultStatus> = {
  initial: 'received',
  edges: { received: ['pending_review'], pending_review: ['reviewed'], reviewed: ['communicated'], communicated: ['closed'], closed: [] },
  roles: {
    pending_review: ['lab-staff', 'nurse', 'clinician', 'admin', 'system'],
    reviewed: ['clinician'],
    communicated: ['clinician', 'nurse'],
    closed: ['clinician', 'nurse'],
  },
  needsAuthorizedClinician: ['reviewed'],
}

export const REFERRAL_STATUSES = ['requested', 'accepted', 'scheduled', 'completed', 'result_returned', 'closed', 'declined', 'cancelled',
  'patient_refused', 'capacity_review', 'facility_unavailable', 'closed_without_transfer'] as const
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number]

// Siklus rujukan terpisah dari hasil. Penolakan RS tujuan (declined), RS tidak tersedia, dan penolakan
// pasien BUKAN akhir kewajiban: harus dialihkan (kembali ke requested) atau ditutup dengan rencana
// pengganti (closed_without_transfer), yang sengaja berbeda dari closed agar tidak terhitung berhasil.
export const referralLifecycle: Lifecycle<ReferralStatus> = {
  initial: 'requested',
  edges: {
    requested: ['accepted', 'declined', 'cancelled', 'patient_refused', 'capacity_review', 'facility_unavailable'],
    accepted: ['scheduled', 'cancelled', 'patient_refused', 'capacity_review', 'facility_unavailable'],
    scheduled: ['completed', 'cancelled', 'patient_refused', 'capacity_review', 'facility_unavailable'],
    completed: ['result_returned'],
    result_returned: ['closed'],
    declined: ['requested', 'closed_without_transfer'],
    facility_unavailable: ['requested', 'closed_without_transfer'],
    capacity_review: ['requested', 'patient_refused'],
    patient_refused: ['requested', 'closed_without_transfer'],
    closed: [], cancelled: [], closed_without_transfer: [],
  },
  roles: {
    requested: ['clinician'],
    accepted: ['clinician', 'admin'],
    declined: ['clinician', 'admin'],
    scheduled: ['clinician', 'nurse', 'admin'],
    completed: ['clinician'],
    result_returned: ['clinician', 'nurse'],
    closed: ['clinician'],
    cancelled: ['clinician', 'admin'],
    patient_refused: ['clinician'],
    capacity_review: ['clinician', 'nurse'],
    facility_unavailable: ['clinician', 'nurse', 'admin'],
    closed_without_transfer: ['clinician'],
  },
  needsAuthorizedClinician: ['requested', 'completed', 'closed', 'patient_refused', 'closed_without_transfer'],
}

/** Status tempat tidak ada lagi yang harus dikerjakan. */
export const REFERRAL_FINISHED: readonly ReferralStatus[] = ['closed', 'cancelled', 'closed_without_transfer']

/** Peran yang boleh membaca hasil/rujukan bila di tenant yang sama (pasien dinilai terpisah). */
export const STAFF_READ_ROLES: readonly ActorRole[] = ['clinician', 'nurse', 'lab-staff', 'admin']
