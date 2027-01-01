import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../lib/store'
import { ConsultChat } from '../ConsultChat'
import { Prosa } from '../Prosa'

type NetworkIntent = 'friends' | 'training' | 'dating' | 'mentor' | 'collaborate'
type WorkMode = 'any' | 'remote' | 'hybrid' | 'onsite'

interface WorkTask {
  id: string
  title: string
  dueAt?: string
  done: boolean
  createdAt: string
}

const TASK_KEY = 'pmd_for_you_workboard_v1'

const CHANNELS = [
  { id: 'general', label: '# general', copy: 'Open community discussion' },
  { id: 'training', label: '# training', copy: 'Sports, sessions and accountability' },
  { id: 'research', label: '# research', copy: 'Medicine, science and collaboration' },
  { id: 'jobs', label: '# opportunities', copy: 'Jobs, internships and projects' },
] as const

const INTENTS: Array<{ id: NetworkIntent; label: string; copy: string }> = [
  { id: 'friends', label: 'Friends', copy: 'Meet people with overlapping interests and activity.' },
  { id: 'training', label: 'Training partner', copy: 'Find someone to train, run, lift or play with.' },
  { id: 'dating', label: 'Relationship', copy: 'Open Panacea Connect for explicit mutual relationship intent.' },
  { id: 'mentor', label: 'Mentor', copy: 'Find people whose work or experience you want to learn from.' },
  { id: 'collaborate', label: 'Collaborator', copy: 'Meet people for research, startups, projects and professional work.' },
]

function safeTasks(): WorkTask[] {
  try {
    const raw = localStorage.getItem(TASK_KEY)
    const value = raw ? JSON.parse(raw) : []
    if (!Array.isArray(value)) return []
    return value
      .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string')
      .map((item) => ({
        id: item.id,
        title: item.title,
        dueAt: typeof item.dueAt === 'string' ? item.dueAt : undefined,
        done: item.done === true,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      }))
  } catch {
    return []
  }
}

function saveTasks(tasks: readonly WorkTask[]) {
  try { localStorage.setItem(TASK_KEY, JSON.stringify(tasks.slice(0, 100))) } catch { /* local quota */ }
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toUpperCase() || 'U'
}

function tokens(value: string) {
  return value.toLowerCase().split(/[^a-z0-9+#.-]+/).map((x) => x.trim()).filter((x) => x.length >= 2)
}

function timeLabel(iso?: string) {
  if (!iso) return 'No deadline'
  const at = new Date(iso).getTime()
  if (!Number.isFinite(at)) return 'No deadline'
  const diff = at - Date.now()
  const hours = Math.round(Math.abs(diff) / 3_600_000)
  if (diff < 0) return hours < 24 ? `Overdue · ${hours}h` : `Overdue · ${Math.ceil(hours / 24)}d`
  if (hours < 1) return 'Due within 1h'
  if (hours < 24) return `Due in ${hours}h`
  return `Due in ${Math.ceil(hours / 24)}d`
}

function linkedinJobsUrl(query: string, location: string, mode: WorkMode) {
  const params = new URLSearchParams()
  if (query.trim()) params.set('keywords', query.trim())
  if (location.trim()) params.set('location', location.trim())
  if (mode === 'remote') params.set('f_WT', '2')
  if (mode === 'hybrid') params.set('f_WT', '3')
  if (mode === 'onsite') params.set('f_WT', '1')
  return `https://www.linkedin.com/jobs/search/?${params.toString()}`
}

export function ForYouNetworkHub() {
  const { state, account } = useStore()
  const [intent, setIntent] = useState<NetworkIntent>('friends')
  const [tasks, setTasks] = useState<WorkTask[]>([])
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDueAt, setTaskDueAt] = useState('')
  const [nowTick, setNowTick] = useState(0)
  const [jobQuery, setJobQuery] = useState('')
  const [jobLocation, setJobLocation] = useState('')
  const [workMode, setWorkMode] = useState<WorkMode>('any')
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]['id']>('general')
  const [channelRoomOpen, setChannelRoomOpen] = useState(false)

  useEffect(() => {
    setTasks(safeTasks())
    const timer = window.setInterval(() => setNowTick((x) => x + 1), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const posts = useMemo(
    () => [...state.posts]
      .filter((post) => !post.archived && !post.locked)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    [state.posts],
  )

  const myActivities = useMemo(() => new Set(
    posts
      .filter((post) => post.authorEmail === account?.email)
      .map((post) => (post.activity ?? '').trim().toLowerCase())
      .filter(Boolean),
  ), [posts, account?.email])

  const people = useMemo(() => {
    const map = new Map<string, {
      email: string
      name: string
      activities: Set<string>
      posts: number
      lastAt: string
      avatar?: string
    }>()

    for (const post of posts) {
      if (!post.authorEmail || post.authorEmail === account?.email) continue
      const previous = map.get(post.authorEmail)
      const activity = (post.activity ?? '').trim()
      if (previous) {
        previous.posts += 1
        if (activity) previous.activities.add(activity)
        if (Date.parse(post.at) > Date.parse(previous.lastAt)) previous.lastAt = post.at
      } else {
        map.set(post.authorEmail, {
          email: post.authorEmail,
          name: post.authorName,
          activities: new Set(activity ? [activity] : []),
          posts: 1,
          lastAt: post.at,
          avatar: state.profiles[post.authorEmail]?.avatar,
        })
      }
    }

    return [...map.values()]
      .map((person) => {
        const shared = [...person.activities].filter((value) => myActivities.has(value.toLowerCase()))
        const recencyDays = Math.max(0, (Date.now() - Date.parse(person.lastAt)) / 86_400_000)
        const recency = Math.max(0, 1 - recencyDays / 30)
        const commonality = Math.min(1, shared.length / 2)
        const contribution = Math.min(1, person.posts / 5)
        // Public social commonality only. This is not a romantic compatibility,
        // attractiveness, health-status, or sensitive-trait score.
        const score = 0.55 * commonality + 0.30 * recency + 0.15 * contribution
        return { ...person, shared, score }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
  }, [posts, account?.email, myActivities, state.profiles])

  const opportunities = useMemo(() => {
    const markers = [
      'hiring', 'job', 'jobs', 'vacancy', 'lowongan', 'internship', 'intern',
      'research assistant', 'researcher', 'cofounder', 'co-founder', 'collaborator',
      'collaboration', 'freelance', 'position', 'role', 'opening',
    ]
    const queryTokens = tokens(jobQuery)
    return posts
      .filter((post) => {
        const body = `${post.caption ?? ''} ${post.articleTitle ?? ''} ${post.activity ?? ''}`.toLowerCase()
        return markers.some((marker) => body.includes(marker))
      })
      .map((post) => {
        const body = `${post.caption ?? ''} ${post.articleTitle ?? ''} ${post.activity ?? ''}`
        const bodyTokens = new Set(tokens(body))
        const queryMatch = queryTokens.length
          ? queryTokens.filter((token) => bodyTokens.has(token)).length / queryTokens.length
          : 0.5
        const ageDays = Math.max(0, (Date.now() - Date.parse(post.at)) / 86_400_000)
        const freshness = Math.max(0, 1 - ageDays / 45)
        return { post, score: 0.65 * queryMatch + 0.35 * freshness }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
  }, [posts, jobQuery])

  const pendingTasks = useMemo(
    () => [...tasks]
      .filter((task) => !task.done)
      .sort((a, b) => {
        if (!a.dueAt && !b.dueAt) return Date.parse(b.createdAt) - Date.parse(a.createdAt)
        if (!a.dueAt) return 1
        if (!b.dueAt) return -1
        return Date.parse(a.dueAt) - Date.parse(b.dueAt)
      }),
    [tasks, nowTick],
  )

  const addTask = () => {
    const title = taskTitle.trim()
    if (!title) return
    const next: WorkTask[] = [{
      id: Math.random().toString(36).slice(2),
      title,
      dueAt: taskDueAt ? new Date(taskDueAt).toISOString() : undefined,
      done: false,
      createdAt: new Date().toISOString(),
    }, ...tasks]
    setTasks(next)
    saveTasks(next)
    setTaskTitle('')
    setTaskDueAt('')
  }

  const toggleTask = (id: string) => {
    const next = tasks.map((task) => task.id === id ? { ...task, done: !task.done } : task)
    setTasks(next)
    saveTasks(next)
  }

  return (
    <section className="pmd-surface-card p-5 text-slate-900 dark:text-white" aria-label="People groups work and opportunities">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[.14em] text-slate-500 dark:text-slate-400">Network OS</div>
          <h2 className="mt-1 text-xl font-black tracking-[-.03em] text-slate-900 dark:text-white">People → groups → action → opportunity</h2>
          <Prosa kelas="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Meet with explicit intent, move into a squad or discussion, coordinate what needs to happen, then surface relevant work and collaboration.
          </Prosa>
        </div>
        <Link to="/connect" className="rounded-full border border-black/10 bg-slate-50 px-4 py-2 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:bg-white/[.06] dark:text-slate-200 dark:hover:text-white">
          Full Connect ↗
        </Link>
      </div>

      <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1" aria-label="Connection intent">
        {INTENTS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setIntent(item.id)}
            aria-pressed={intent === item.id}
            title={item.copy}
            data-pmd-native="true"
            style={intent === item.id ? { backgroundColor: '#00a857', color: '#ffffff', borderColor: '#00a857' } : undefined}
            className={`min-h-[38px] shrink-0 rounded-full border px-3.5 text-[11px] font-bold transition ${
              intent === item.id
                ? 'shadow-xs'
                : 'border-black/10 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/12 dark:bg-white/[.05] dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="min-w-0 border-t border-black/10 pt-4 dark:border-white/10">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500 dark:text-slate-400">Discover people</div>
              <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{INTENTS.find((x) => x.id === intent)?.copy}</div>
            </div>
            {intent === 'dating' && <Link to="/connect" className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">Mutual matching ↗</Link>}
          </div>

          <div className="mt-3 grid gap-2">
            {people.length ? people.map((person) => (
              <div key={person.email} className="flex items-center gap-3 border-b border-black/8 py-3 last:border-b-0 dark:border-white/[.08]">
                <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-black/10 bg-slate-100 text-[10px] font-bold text-slate-700 dark:border-white/12 dark:bg-white/[.06] dark:text-slate-200">
                  {person.avatar ? <img src={person.avatar} alt="" className="h-full w-full object-cover" /> : initials(person.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-slate-900 dark:text-white">{person.name}</div>
                  <div className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {person.shared.length
                      ? `Shared: ${person.shared.slice(0, 2).join(', ')}`
                      : `${person.posts} public contribution${person.posts === 1 ? '' : 's'} · recent community activity`}
                  </div>
                </div>
                <Link
                  to={`/messages?peer=${encodeURIComponent(person.name)}`}
                  className="shrink-0 rounded-full border border-black/10 bg-slate-50 px-3 py-2 text-[10px] font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:bg-white/[.06] dark:text-slate-200 dark:hover:text-white"
                >
                  Message
                </Link>
              </div>
            )) : (
              <div className="py-5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                No public people signals yet. Post an activity or join a community to create real common ground instead of synthetic matches.
              </div>
            )}
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            <Link to="/?t=community" className="pmd-surface-grouped grid min-h-[46px] place-items-center text-[11px] font-bold text-slate-700 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white">Community</Link>
            <Link to="/clubs" className="pmd-surface-grouped grid min-h-[46px] place-items-center text-[11px] font-bold text-slate-700 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white">Squads / Clubs</Link>
            <Link to="/feed" className="pmd-surface-grouped grid min-h-[46px] place-items-center text-[11px] font-bold text-slate-700 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white">Discussions</Link>
          </div>
        </div>

        <div className="min-w-0 border-t border-black/10 pt-4 dark:border-white/10">
          <div className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500 dark:text-slate-400">Workboard</div>
          <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">Slack-like tasks, without another page</div>

          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_72px]">
            <input
              value={taskTitle}
              onChange={(event) => setTaskTitle(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && addTask()}
              placeholder="What needs to be done?"
              className="min-h-[42px] rounded-xl border border-black/10 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-600 dark:border-white/15 dark:bg-white/[.05] dark:text-white dark:placeholder:text-slate-500"
            />
            <input
              type="datetime-local"
              value={taskDueAt}
              onChange={(event) => setTaskDueAt(event.target.value)}
              aria-label="Reminder date and time"
              className="min-h-[42px] rounded-xl border border-black/10 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 outline-none focus:border-emerald-600 dark:border-white/15 dark:bg-white/[.05] dark:text-slate-200"
            />
            <button
              type="button"
              onClick={addTask}
              disabled={!taskTitle.trim()}
              data-pmd-native="true"
              style={{ backgroundColor: '#00a857', color: '#ffffff' }}
              className="min-h-[42px] rounded-full text-[11px] font-bold disabled:opacity-40"
            >
              Add
            </button>
          </div>

          <div className="mt-3">
            {pendingTasks.length ? pendingTasks.slice(0, 5).map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => toggleTask(task.id)}
                className="flex w-full items-center gap-3 border-b border-black/8 py-3 text-left last:border-b-0 dark:border-white/[.08]"
              >
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-black/15 text-[9px] text-slate-600 dark:border-white/20 dark:text-slate-300">✓</span>
                <span className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800 dark:text-slate-200">{task.title}</span>
                <span className={`shrink-0 text-[10px] font-bold ${task.dueAt && Date.parse(task.dueAt) < Date.now() ? 'text-rose-600 dark:text-rose-300' : 'text-slate-500 dark:text-slate-400'}`}>
                  {timeLabel(task.dueAt)}
                </span>
              </button>
            )) : (
              <div className="py-5 text-xs text-slate-600 dark:text-slate-300">No open tasks. Add the next action and Panacea keeps it visible here until completed.</div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-5 border-t border-black/10 pt-4 dark:border-white/10">
        <div className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500 dark:text-slate-400">Channels</div>
        <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">Slack-like group discussion inside For You</div>
        <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto">
          {CHANNELS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => { setChannel(item.id); setChannelRoomOpen(true) }}
              title={item.copy}
              data-pmd-native="true"
              style={channel === item.id ? { backgroundColor: '#00a857', color: '#ffffff', borderColor: '#00a857' } : undefined}
              className={`min-h-[36px] shrink-0 rounded-full border px-3.5 text-[11px] font-bold ${
                channel === item.id
                  ? 'shadow-xs'
                  : 'border-black/10 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-white/[.05] dark:text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <details
          open={channelRoomOpen}
          onToggle={(event) => setChannelRoomOpen(event.currentTarget.open)}
          className="mt-3 rounded-xl border border-black/10 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/12 dark:bg-white/[.03]"
        >
          <summary className="flex min-h-[32px] cursor-pointer list-none items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100">
            <span>{CHANNELS.find((item) => item.id === channel)?.label ?? '# channel'} · Live room</span>
            <span aria-hidden="true" className="text-slate-400">{channelRoomOpen ? '−' : '+'}</span>
          </summary>
          {channelRoomOpen ? (
            <div className="pt-3">
              {account ? (
                <ConsultChat
                  room={`community-${channel}`}
                  name={account.name}
                  title={CHANNELS.find((item) => item.id === channel)?.label ?? '# channel'}
                  compact
                />
              ) : (
                <div className="pmd-surface-grouped py-4 text-center text-xs text-slate-600 dark:text-slate-300">Sign in to join live group discussion.</div>
              )}
            </div>
          ) : null}
        </details>
        <Prosa kelas="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Public community channels are for social/work discussion. Do not post private medical records, identifiers or confidential patient information.
        </Prosa>
      </div>

      <div className="mt-6 border-t border-black/10 pt-4 dark:border-white/10">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,.75fr)]">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500 dark:text-slate-400">For You · opportunities</div>
            <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">Jobs, research, startup and collaboration signals</div>
            <div className="mt-3 grid gap-2">
              {opportunities.length ? opportunities.map(({ post }) => (
                <Link key={post.id} to="/feed" className="block border-b border-black/8 py-3 last:border-b-0 dark:border-white/[.08]">
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{post.authorName} · {post.activity || 'Opportunity'}</div>
                  <div className="mt-1 line-clamp-2 text-xs font-semibold leading-relaxed text-slate-800 dark:text-slate-200">
                    {post.articleTitle || post.caption || 'Open community opportunity'}
                  </div>
                </Link>
              )) : (
                <div className="py-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  No community opportunity posts match yet. Panacea will surface real posts here when members publish hiring, research, internship, cofounder or collaboration signals.
                </div>
              )}
            </div>
            <Link to="/feed" className="mt-2 inline-flex min-h-[40px] items-center text-xs font-bold text-emerald-700 hover:text-emerald-900 dark:text-emerald-300 dark:hover:text-white">Post or browse community opportunities ↗</Link>
          </div>

          <div className="border-l-0 border-black/10 dark:border-white/10 lg:border-l lg:pl-4">
            <div className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500 dark:text-slate-400">External job search</div>
            <div className="mt-3 grid gap-2.5">
              <input value={jobQuery} onChange={(event) => setJobQuery(event.target.value)} placeholder="Role or skill: medical AI, doctor, research…" className="min-h-[42px] rounded-xl border border-black/10 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-600 dark:border-white/15 dark:bg-white/[.05] dark:text-white dark:placeholder:text-slate-500" />
              <input value={jobLocation} onChange={(event) => setJobLocation(event.target.value)} placeholder="Location" className="min-h-[42px] rounded-xl border border-black/10 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-600 dark:border-white/15 dark:bg-white/[.05] dark:text-white dark:placeholder:text-slate-500" />
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {(['any', 'remote', 'hybrid', 'onsite'] as WorkMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setWorkMode(mode)}
                    aria-pressed={workMode === mode}
                    data-pmd-native="true"
                    style={workMode === mode ? { backgroundColor: '#00a857', color: '#ffffff', borderColor: '#00a857' } : undefined}
                    className={`min-h-[34px] shrink-0 rounded-full border px-3 text-[10px] font-bold capitalize ${
                      workMode === mode
                        ? 'shadow-xs'
                        : 'border-black/10 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-white/[.05] dark:text-slate-300'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              <a
                href={linkedinJobsUrl(jobQuery, jobLocation, workMode)}
                target="_blank"
                rel="noreferrer"
                className="pmd-btn-secondary mt-1 grid min-h-[44px] place-items-center rounded-full text-xs font-bold"
              >
                Search LinkedIn Jobs ↗
              </a>
              <p className="text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                Panacea passes only the role/location/work-mode query you enter here. External listings remain LinkedIn's data, not Panacea claims.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default ForYouNetworkHub
