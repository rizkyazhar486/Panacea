import { useEffect, useState } from 'react'
import { api, backendEnabled } from '../../lib/api'
import { useStore } from '../../lib/store'

/** null while unknown: the control stays and the server decides, so a failed check never locks a doctor out. */
export function useVerifiedDoctor(): boolean | null {
  const { account } = useStore()
  const id = account?.id
  const [known, setKnown] = useState<{ id?: string; verified: boolean } | null>(null)
  useEffect(() => {
    if (!backendEnabled || !id) return
    let current = true
    api.amVerifiedDoctor().then((verified) => { if (current) setKnown({ id, verified }) }).catch(() => {})
    return () => { current = false }
  }, [id])
  return known && known.id === id ? known.verified : null
}

/** Says why a doctor-only step is closed for this account, and who can do it. */
export const verifiedDoctorNote = (step: string, role: string | undefined): string => {
  const who = `Only a doctor with a verified licence (STR) can ${step}.`
  if (role === 'owner') return `${who} Your owner account is not registered as a verified doctor, so a doctor on the care team needs to do this.`
  if (role === 'dokter') return `${who} Your licence is still waiting for verification.`
  return `${who} Ask a doctor on the care team.`
}

export function VerifiedDoctorNote({ step }: { step: string }) {
  const { account } = useStore()
  return <p role="note" className="rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">{verifiedDoctorNote(step, account?.isOwner ? 'owner' : account?.role)}</p>
}
