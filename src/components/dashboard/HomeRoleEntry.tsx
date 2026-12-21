import { Link } from 'react-router-dom'
import { useStore } from '../../lib/store'
import { roleEntry } from '../../lib/navigation/roleEntry'

export function HomeRoleEntry() {
  const { account } = useStore()
  const entry = roleEntry(account?.role)
  if (!entry) return null
  return (
    <nav data-home-role-entry="v1" aria-label={entry.title} className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="text-[10.5px] font-semibold uppercase tracking-[.12em]" style={{ color: 'var(--text-tertiary)' }}>
        {entry.title}
      </span>
      {entry.links.map((link) => (
        <Link
          key={link.to}
          to={link.to}
          className="inline-flex min-h-[44px] items-center text-[12.5px] font-semibold hover:underline"
          style={{ color: 'var(--accent-brand)' }}
        >
          {link.label} →
        </Link>
      ))}
    </nav>
  )
}

export default HomeRoleEntry
