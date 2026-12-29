// Reuse the canonical identity and toolkit storage adapter; these remain lifestyle-only keys.
import { matchesPersonalHealthAccount, type PersonalHealthStorageScope } from '../../shared/kernel/personalHealthStorageScope.ts'
export type LifestyleScope = Extract<PersonalHealthStorageScope, { kind: 'account' }> | null
export const SCORE_KEY = 'pm_for_you_score'
export const BUDGET_KEY = 'pm_for_you_budget_note'
export const sanitizeScore = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? v : null
export const sanitizeBudget = (v: unknown): string => typeof v === 'string' ? v : ''
export function scopedLifestyleAccount(remembered: PersonalHealthStorageScope, account: { id?: string; patientId?: string } | null): LifestyleScope {
  return remembered.kind === 'account' && matchesPersonalHealthAccount(remembered, account) ? remembered : null
}
