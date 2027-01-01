// Draf komunikasi per hasil lab. Kuncinya id hasil, sehingga catatan satu pasien tidak pernah tampil atau terkirim di baris pasien lain.
import { COMMUNICATION_CHANNELS } from './labResultQueue'

export interface CommunicationDraft { channel: string; note: string }
export type CommunicationDrafts = ReadonlyMap<string, CommunicationDraft>

const EMPTY: CommunicationDraft = { channel: COMMUNICATION_CHANNELS[0], note: '' }

export const draftOf = (drafts: CommunicationDrafts, resultId: string): CommunicationDraft => drafts.get(resultId) ?? EMPTY

export const editDraft = (drafts: CommunicationDrafts, resultId: string, change: Partial<CommunicationDraft>): CommunicationDrafts =>
  new Map(drafts).set(resultId, { ...draftOf(drafts, resultId), ...change })

export function clearDraft(drafts: CommunicationDrafts, resultId: string): CommunicationDrafts {
  const next = new Map(drafts)
  next.delete(resultId)
  return next
}
