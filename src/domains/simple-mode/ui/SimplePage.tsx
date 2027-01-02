import { Link } from 'react-router-dom'
import { tr } from '../../../lib/i18n'
import { useBahasa } from '../../../lib/useBahasa'
import { SEE_EVERYTHING_ROUTE, type SimpleAction } from '../model/simpleActions'
import { BigTiles } from './BigTiles'

/** Halaman sederhana untuk satu urusan: judul, empat tombol, dan jalan ke semuanya. */
export function SimplePage({ title, actions }: { title: string; actions: readonly SimpleAction[] }) {
  useBahasa()
  return (
    <main aria-labelledby="simple-page-title" className="mx-auto w-full max-w-3xl space-y-4 px-4 py-4 pb-28" data-pmd-unclamped="true" data-pmd-liquid="off">
      <h2 id="simple-page-title" className="text-2xl font-bold tracking-tight" style={{ margin: '0 0 16px', color: 'var(--text-primary)' }}>{tr(title)}</h2>
      <BigTiles actions={actions} />
      <Link to={SEE_EVERYTHING_ROUTE} className="flex min-h-[44px] items-center justify-center text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{tr('See everything')}</Link>
    </main>
  )
}
