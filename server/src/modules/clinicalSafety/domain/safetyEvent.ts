// Kejadian keselamatan klinis: kewajiban yang tetap ada sampai ada orang yang bertindak dan
// mendokumentasikan hasilnya. Memakai mesin siklus hidup modul labResults (satu mesin, bukan salinan).
import type { AuditEntry, Lifecycle } from '../../labResults/domain/lifecycle.js'
import type { Disposition, SafetyLevel } from './disposition.js'

export const SAFETY_STATUSES = ['open', 'acknowledged', 'acting', 'resolved', 'dismissed', 'dismissal_confirmed'] as const
export type SafetyStatus = (typeof SAFETY_STATUSES)[number]

// Mengakui (acknowledged) BUKAN menangani: selesai hanya lewat 'acting' dan hasil yang ditulis.
// 'dismissed' = klinisi menilai peringatan tidak tepat; klinisi LAIN mengonfirmasi atau membukanya lagi.
export const safetyLifecycle: Lifecycle<SafetyStatus> = {
  initial: 'open',
  edges: {
    open: ['acknowledged', 'dismissed'],
    acknowledged: ['acting', 'dismissed'],
    acting: ['resolved', 'dismissed'],
    resolved: ['open'],
    dismissed: ['dismissal_confirmed', 'open'],
    dismissal_confirmed: ['open'],
  },
  roles: {
    open: ['clinician', 'nurse'],
    acknowledged: ['clinician', 'nurse'],
    acting: ['clinician'],
    resolved: ['clinician'],
    dismissed: ['clinician'],
    dismissal_confirmed: ['clinician'],
  },
  needsAuthorizedClinician: ['acting', 'resolved', 'dismissed', 'dismissal_confirmed'],
}

export const ENTRY_KINDS = ['action', 'consultation', 'patient-informed', 'patient-unreachable', 'note'] as const
export type EntryKind = (typeof ENTRY_KINDS)[number]
export interface SafetyEntry { kind: EntryKind | 'owner-changed'; text: string; at: string; by: string }

export const RESOLUTIONS = ['treated-here', 'referred-and-handed-over', 'transferred-emergency', 'patient-refused-with-plan', 'no-longer-present', 'patient-died'] as const
export type Resolution = (typeof RESOLUTIONS)[number]

export interface SafetyOwner { id: string; assignedBy: string; at: string }

export interface SafetyEvent {
  id: string; tenantId: string; patientId: string; status: SafetyStatus
  source: 'clinician' | 'nurse' | 'lab-staff' | 'close-override' | 'authority-override' | 'surveillance'
  level: SafetyLevel
  disposition: Disposition
  /** Temuan sebagaimana ditulis pelapor; server tidak menambah atau menafsirkannya. */
  findings: string
  rationale: string
  requiredResponse: string
  /** Protokol yang dirujuk pelapor; null = tidak disebut (bukan "sesuai protokol"). */
  protocol: string | null
  identifiedAt: string
  raisedBy: string
  /** null = belum ada penanggung jawab, dan itu sendiri dilaporkan sebagai kekurangan. */
  owner: SafetyOwner | null
  /** Batas waktu hanya ada bila orang menetapkannya beserta dasarnya; server tidak mengarang batas. */
  due: { at: string; basis: string; by: string } | null
  /** Hanya pada kejadian yang dibuka pemantauan. */
  surveillance?: { planId: string; group: 'deterioration' | 'missed'; codes: string[] }
  /** Batas waktu yang keterlambatannya sudah diberitahukan; batas baru memicu pemberitahuan baru. */
  overdueAlertedFor?: string
  referralId: string | null
  entries: SafetyEntry[]
  resolution: { outcome: Resolution; note: string; at: string; by: string } | null
  dismissal: { rationale: string; evidence: string; alternativePlan: string; at: string; by: string } | null
  trail: AuditEntry<SafetyStatus>[]
}

/** Kejadian yang lahir dari keputusan melewati aturan: pembuatnya tidak boleh menutupnya sendiri. */
export const needsOtherClinician = (e: Pick<SafetyEvent, 'source'>): boolean => e.source === 'close-override' || e.source === 'authority-override'
export const isFinished = (s: SafetyStatus): boolean => s === 'resolved' || s === 'dismissal_confirmed'
export const isOverdue = (e: Pick<SafetyEvent, 'due' | 'status'>, now: Date): boolean =>
  e.due !== null && !isFinished(e.status) && now.getTime() > Date.parse(e.due.at)
export const HIGH_RISK_LEVEL: SafetyLevel = 3
