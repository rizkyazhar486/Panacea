// Home command center "Needs you now" (blueprint Home: Priority Tasks).
// Only unread server items and recent high-priority smart signals qualify;
// everything else stays in the notification bell.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  PRIORITY_NOW_SMART_WINDOW_MS,
  priorityNow,
  type UnifiedNotification,
} from '../../src/lib/notificationPresentation.ts'

const now = Date.parse('2026-12-17T08:00:00.000Z')
const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString()

const item = (over: Partial<UnifiedNotification>): UnifiedNotification => ({
  id: over.id ?? 'x',
  title: 'T',
  body: 'B',
  route: null,
  at: hoursAgo(1),
  read: true,
  source: 'smart',
  priority: 'normal',
  domains: [],
  ...over,
})

// Read server items and normal smart signals never qualify.
assert.deepEqual(priorityNow([item({ id: 'a', source: 'server', read: true }), item({ id: 'b' })], now), [])

// Unread server items qualify; high priority sorts first, then newest.
const picked = priorityNow([
  item({ id: 'old-unread', source: 'server', read: false, at: hoursAgo(30) }),
  item({ id: 'new-unread', source: 'server', read: false, at: hoursAgo(2) }),
  item({ id: 'urgent', source: 'server', read: false, priority: 'high', at: hoursAgo(40) }),
  item({ id: 'smart-high', priority: 'high', at: hoursAgo(5) }),
], now)
assert.deepEqual(picked.map((n) => n.id), ['smart-high', 'urgent', 'new-unread'])

// The limit holds, and a stale or future-dated smart signal does not qualify.
assert.equal(priorityNow([item({ id: 'z', source: 'server', read: false })], now, 0).length, 0)
assert.equal(priorityNow([item({ priority: 'high', at: new Date(now - PRIORITY_NOW_SMART_WINDOW_MS - 1).toISOString() })], now).length, 0)
assert.equal(priorityNow([item({ priority: 'high', at: hoursAgo(-1) })], now).length, 0)
assert.equal(priorityNow([item({ priority: 'high', at: 'not a date' })], now).length, 0)

// Home mounts it in the summary column, right under the health brief.
const workspace = readFileSync('src/pages/HomeSocialWorkspace.tsx', 'utf8')
assert.match(workspace, /<HomeHealthBrief \/>\s*<HomePriorityNow \/>/)
const panel = readFileSync('src/components/dashboard/HomePriorityNow.tsx', 'utf8')
assert.match(panel, /if \(items\.length === 0\) return null/, 'no empty card on Home')
assert.doesNotMatch(panel, /setInterval/, 'Home must not add a second notification poller')

console.log('home-priority-now: unread + recent high-priority only, sorted, capped, no empty card.')
