import { bacaAntrean } from '../../lib/antreanKlinis'
import { modeRumahSakit } from '../../lib/governance/transkripKlinisBrowser'

/** Mode RS: keluar membuang tulisan klinis yang belum sampai server, jadi klinisi memutuskan dengan sadar. */
export function bolehKeluar(): boolean {
  if (!modeRumahSakit()) return true
  const n = bacaAntrean(localStorage).length
  return n === 0 || window.confirm(`${n} clinical change${n > 1 ? 's have' : ' has'} not reached the server. Signing out discards ${n > 1 ? 'them' : 'it'}. Sign out anyway?`)
}
