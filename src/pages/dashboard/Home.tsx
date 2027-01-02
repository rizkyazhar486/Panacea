import { Navigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../../lib/store'
import { HomeSocialWorkspace } from '../HomeSocialWorkspace'
import { CALM_ACTIONS, SimplePage, useSimpleView } from '../../domains/simple-mode'
import { SimpleStart } from './SimpleStart'

// Role-aware landing stays intact for contributor/verifier/admin accounts.
// Patient, doctor and owner accounts now land in one Home workspace that
// contains logs/stats, social, clubs, finance, markets, scores and reading.
export function Home() {
  const { account } = useStore()
  const simple = useSimpleView(account)
  if (!account) return null
  switch (account.role) {
    case 'kontributor':
      return <Navigate to="/editor" replace />
    case 'verifikator':
      return <Navigate to="/verification" replace />
    case 'perawat':
    case 'lab':
      return <Navigate to="/doctor-review/lab-results" replace />
    case 'admin':
      return <Navigate to="/admin" replace />
    default:
      // Pasien, dan siapa pun yang memilihnya, mendapat tampilan sederhana;
      // yang lain mendapat beranda penuh (dengan satu tautan besar menuju layar itu).
      if (simple) return <SimpleHomeSpace />
      return <HomeSocialWorkspace />
  }
}

// Alamat `/?t=` lain (klub, uang, bacaan) tetap membuka ruang penuhnya.
function SimpleHomeSpace() {
  const tab = useSearchParams()[0].get('t')
  if (tab === 'for-you') return <SimplePage title="Calm and money" actions={CALM_ACTIONS} />
  return tab ? <HomeSocialWorkspace /> : <SimpleStart />
}
