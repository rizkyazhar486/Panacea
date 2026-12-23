import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, backendEnabled, type Notif } from '../../lib/api'
import { loadNotificationHistory } from '../../lib/notificationSignals'
import {
  notificationTimeAgo,
  priorityNow,
  serverNotification,
  smartNotification,
} from '../../lib/notificationPresentation'

/**
 * Home command center, "Priority tasks": the few things that need the person
 * now, from the same sources as the notification bell (server inbox and local
 * smart signals). It renders nothing when nothing qualifies, so Home never
 * shows an empty card. It loads once per visit and does not poll; the bell
 * keeps polling and owns marking items read.
 */
export function HomePriorityNow() {
  const [serverItems, setServerItems] = useState<Notif[]>([])
  const [smartItems, setSmartItems] = useState(loadNotificationHistory)
  const [now] = useState(() => Date.now())

  useEffect(() => {
    let alive = true
    if (backendEnabled) {
      api.notifications()
        .then((result) => { if (alive) setServerItems(result) })
        .catch(() => { /* The bell shows the refresh error; Home stays quiet. */ })
    }
    const onHistory = () => setSmartItems(loadNotificationHistory())
    window.addEventListener('panacea:notification-history', onHistory)
    return () => {
      alive = false
      window.removeEventListener('panacea:notification-history', onHistory)
    }
  }, [])

  const items = useMemo(
    () => priorityNow([...serverItems.map(serverNotification), ...smartItems.map(smartNotification)], now),
    [serverItems, smartItems, now],
  )

  if (items.length === 0) return null

  return (
    <section
      aria-label="Needs you now"
      data-home-priority-now="v1"
      className="rounded-xl border px-3.5 py-2.5"
      style={{ borderColor: 'var(--separator-strong)', background: 'var(--surface-primary)', color: 'var(--text-primary)' }}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[13px] font-semibold">Needs you now</h2>
        <Link to="/notifikasi" className="inline-flex min-h-[32px] items-center text-[12px] font-semibold" style={{ color: 'var(--accent-brand)' }}>
          All notifications →
        </Link>
      </div>
      <ul className="mt-1 space-y-1">
        {items.map((item) => {
          const line = (
            <>
              <span className="block min-w-0 truncate text-[12px] font-semibold">
                {item.priority === 'high' && <span className="mr-1.5 rounded-full bg-red-100 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-red-800 dark:bg-red-400/15 dark:text-red-200">high</span>}
                {item.title}
              </span>
              <span className="block truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {notificationTimeAgo(item.at)} · {item.body}
              </span>
            </>
          )
          return (
            <li key={item.id}>
              {item.route ? (
                <Link to={item.route} className="block min-h-[40px] rounded-lg py-1">{line}</Link>
              ) : (
                <div className="min-h-[40px] py-1">{line}</div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
