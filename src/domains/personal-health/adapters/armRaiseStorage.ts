// Only the two angles of a day are kept, on this device, one list per account. The picture is never stored.
import { parseArmDays, type ArmDay } from '../engine/armRaise.ts'

const keyFor = (owner: string) => `panacea.armRaise.v1:${owner}`

export function readArmDays(owner: string): ArmDay[] {
  try { return parseArmDays(localStorage.getItem(keyFor(owner))) ?? [] } catch { return [] }
}

/** The saved days, the newest measurement of a day replacing an earlier one; null when nothing was saved. */
export function saveArmDay(owner: string, entry: ArmDay): ArmDay[] | null {
  try {
    const before = parseArmDays(localStorage.getItem(keyFor(owner)))
    if (!before) return null
    const after = [...before.filter((e) => e.day !== entry.day), entry].sort((a, b) => a.day.localeCompare(b.day))
    localStorage.setItem(keyFor(owner), JSON.stringify(after))
    return after
  } catch { return null }
}

export function clearArmDays(owner: string): boolean {
  try { localStorage.removeItem(keyFor(owner)); return true } catch { return false }
}
