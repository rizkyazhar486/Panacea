import type { Role } from '../types'

// Blueprint P1: Home is the command center with role-aware entry. A patient
// (the default) sees nothing extra here; clinical and content roles get one
// short row of doors into the work that waits for them. Links only.
export type RoleEntryLink = { to: string; label: string }

const CLINICAL_WORK: RoleEntryLink[] = [
  { to: '/visit-os', label: 'Visit OS' },
  { to: '/emr', label: 'AI-EMR' },
]
const MD_GATE: RoleEntryLink = { to: '/doctor-review', label: 'Doctor review' }
const LAB_REVIEW: RoleEntryLink = { to: '/doctor-review/lab-results', label: 'Lab results' }
const WRITE: RoleEntryLink = { to: '/editor', label: 'Write material' }
const VERIFY: RoleEntryLink = { to: '/verification', label: 'Verification queue' }

export function roleEntry(role: Role | undefined): { title: string; links: RoleEntryLink[] } | null {
  switch (role) {
    case 'dokter':
      return { title: 'Your clinical work', links: [...CLINICAL_WORK, MD_GATE] }
    case 'perawat':
      return { title: 'Your clinical work', links: CLINICAL_WORK }
    case 'lab':
      return { title: 'Your lab work', links: [LAB_REVIEW] }
    case 'kontributor':
      return { title: 'Your contributions', links: [WRITE] }
    case 'verifikator':
      return { title: 'Your review work', links: [VERIFY, WRITE] }
    case 'admin':
    case 'owner':
      return { title: 'Your work', links: [...CLINICAL_WORK, MD_GATE, VERIFY] }
    default:
      return null
  }
}
