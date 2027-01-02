// The only place that reads or writes the diary. One key per account, so a shared phone does not mix two people.
import { addEntry, parseDiary, type PainEntry } from '../engine/painDiary'

const keyFor = (owner: string) => `panacea.painDiary.v1:${owner}`

export function readDiary(owner: string): PainEntry[] {
  try { return parseDiary(localStorage.getItem(keyFor(owner))) ?? [] } catch { return [] }
}

/** The saved diary, or null when the device refused or the old diary is unreadable (nothing is overwritten). */
export function saveEntry(owner: string, entry: PainEntry): PainEntry[] | null {
  try {
    const before = parseDiary(localStorage.getItem(keyFor(owner)))
    if (!before) return null
    const after = addEntry(before, entry)
    localStorage.setItem(keyFor(owner), JSON.stringify(after))
    return after
  } catch { return null }
}

export function clearDiary(owner: string): boolean {
  try { localStorage.removeItem(keyFor(owner)); return true } catch { return false }
}
