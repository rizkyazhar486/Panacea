import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../lib/store'
import type { SocialPost } from '../../lib/types'
import { getWorkouts } from '../../lib/workoutStore'
import { rankedWorkoutsFromStored } from '../../domains/personal-health'
import { workoutDurationSeconds } from '../../shared/kernel/workoutDurationEvidence'
import { calculateSeasonalRank, type RankedHealthEvidence } from '../../lib/seasonalHealthSportRank'
import { ForYouDailyStack } from '../ForYouDailyStack'
import { ForYouNetworkHub } from '../ForYouNetworkHub'
import { ForYouSocialPulse } from '../ForYouSocialPulse'
import { ForYouAffectArc } from '../ForYouAffectArc'
import { ShareToFeed } from '../ShareToFeed'
import { recordAffectEvent } from '../../domains/affect'
import { Prosa } from '../Prosa'

type FeedMode = 'all' | 'following' | 'fitness' | 'work' | 'people'

type FeedItem =
  | { kind: 'post'; id: string; post: SocialPost }
  | { kind: 'rank'; id: 'rank' }
  | { kind: 'network'; id: 'network' }
  | { kind: 'daily'; id: 'daily' }
  | { kind: 'community'; id: 'community' }
  | { kind: 'jobs'; id: 'jobs' }
  | { kind: 'pulse'; id: 'pulse' }
  | { kind: 'affect'; id: 'affect' }

const HEALTH_PROFILE_KEY = 'pmd_health_profile'

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toUpperCase() || 'U'
}

function timeAgo(iso: string) {
  const age = Math.max(0, Date.now() - Date.parse(iso))
  const minutes = Math.floor(age / 60_000)
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.floor(hours / 24)}d`
}

function readHealth(): RankedHealthEvidence | undefined {
  try {
    const raw = localStorage.getItem(HEALTH_PROFILE_KEY)
    if (!raw) return undefined
    const x = JSON.parse(raw) as Record<string, unknown>
    return {
      weightKg: typeof x.weightKg === 'number' ? x.weightKg : undefined,
      restingHr: typeof x.restingHr === 'number' ? x.restingHr : undefined,
      recoveryPct: typeof x.recoveryPct === 'number' ? x.recoveryPct : undefined,
      sleepHours: typeof x.sleepH === 'number' ? x.sleepH : undefined,
      updatedAt: typeof x.updatedAt === 'string' ? x.updatedAt : undefined,
      history: Array.isArray(x.history)
        ? x.history
          .filter((row): row is Record<string, unknown> => !!row && typeof row === 'object')
          .map((row) => ({
            date: typeof row.date === 'string' ? row.date : '',
            recoveryPct: typeof row.recoveryPct === 'number' ? row.recoveryPct : undefined,
            sleepH: typeof row.sleepH === 'number' ? row.sleepH : undefined,
          }))
          .filter((row) => row.date)
        : [],
    }
  } catch {
    return undefined
  }
}

function useSeasonRank() {
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const update = () => setRevision((value) => value + 1)
    window.addEventListener('focus', update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener('focus', update)
      window.removeEventListener('storage', update)
    }
  }, [])

  return useMemo(() => {
    const stored = getWorkouts()
    return {
      ...calculateSeasonalRank({ health: readHealth(), workouts: rankedWorkoutsFromStored(stored) }, 'health', new Date()),
      unavailableDurationWorkouts: stored.filter(workout => workoutDurationSeconds(workout) === null).length,
    }
  }, [revision])
}

function matchesMode(post: SocialPost, mode: FeedMode, me?: string, follows: readonly string[] = []) {
  if (mode === 'all') return true
  const text = `${post.activity ?? ''} ${post.caption ?? ''} ${post.articleTitle ?? ''}`.toLowerCase()
  if (mode === 'following') return follows.includes(post.authorEmail)
  if (mode === 'fitness') return /(run|running|gym|workout|strength|cycling|swim|sport|fitness|padel|badminton|walk|yoga|training)/.test(text)
  if (mode === 'work') return /(job|hiring|intern|research|startup|cofounder|co-founder|work|career|opportunity|lowongan|role|collaborat)/.test(text)
  if (mode === 'people') return post.authorEmail !== me
  return true
}

function postPriority(post: SocialPost, mode: FeedMode, me?: string, follows: readonly string[] = []) {
  const ageDays = Math.max(0, (Date.now() - Date.parse(post.at)) / 86_400_000)
  const freshness = Math.max(0, 1 - ageDays / 30)
  const social = Math.min(1, ((post.likes ?? 0) + (post.comments ?? 0) * 2 + (post.reposts ?? 0) * 2) / 30)
  const media = post.videoUrl ? 1 : post.photos?.length ? 0.75 : 0.35
  const selfPenalty = post.authorEmail === me ? -0.08 : 0
  const modeBonus = mode === 'all' ? 0 : matchesMode(post, mode, me, follows) ? 0.15 : 0
  return freshness * 0.48 + social * 0.24 + media * 0.20 + modeBonus + selfPenalty
}

function PostCard({ post }: { post: SocialPost }) {
  const { state, toggleLike, toggleRepost, toggleBookmark } = useStore()
  const avatar = state.profiles[post.authorEmail]?.avatar
  const media = post.photos?.[0]

  return (
    <article className="pmd-surface-card snap-start p-4 text-slate-900 dark:text-white sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-black/10 bg-slate-100 text-[10px] font-black text-slate-700 dark:border-white/12 dark:bg-white/[.06] dark:text-slate-200">
          {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : initials(post.authorName)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-xs font-black text-slate-900 dark:text-white">{post.authorName}</span>
            <span className="shrink-0 text-[10px] font-bold text-slate-400 dark:text-slate-500">{timeAgo(post.at)}</span>
          </div>
          <div className="mt-0.5 truncate text-[10px] font-bold uppercase tracking-[.11em] text-slate-500 dark:text-slate-400">
            {post.activity || post.postType || 'Post'}{post.location ? ` · ${post.location}` : ''}
          </div>
        </div>
        <Link to="/feed" className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center text-xs font-black text-slate-400 hover:text-slate-900 dark:text-slate-500 dark:hover:text-white">•••</Link>
      </div>

      {(post.articleTitle || post.caption) && (
        <div>
          {post.articleTitle && <h3 className="mt-3 text-[15px] font-black leading-snug text-slate-900 dark:text-white">{post.articleTitle}</h3>}
          {post.caption && <p className="mt-2 whitespace-pre-wrap text-[13px] font-medium leading-relaxed text-slate-700 dark:text-slate-200">{post.caption}</p>}
        </div>
      )}

      {post.videoUrl ? (
        <div className="relative mt-4 overflow-hidden rounded-[20px] border border-black/10 bg-black dark:border-white/10">
          <video
            src={post.videoUrl}
            controls
            playsInline
            preload="metadata"
            className="mx-auto aspect-[9/16] max-h-[74vh] w-full bg-black object-contain sm:max-w-[430px]"
          />
          <div className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-[9px] font-black uppercase tracking-[.12em] text-white">
            Short
          </div>
        </div>
      ) : media ? (
        <div className="mt-4 overflow-hidden rounded-[20px] border border-black/10 bg-slate-100 dark:border-white/10 dark:bg-white/[.04]">
          <img src={media} alt="" loading="lazy" className="max-h-[72vh] w-full object-cover" />
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-black/8 pt-3 text-[11px] font-bold text-slate-500 dark:border-white/10 dark:text-slate-400">
        <button type="button" onClick={() => { toggleLike(post.id); recordAffectEvent('social_reaction', 1) }} className={post.likedByMe ? 'text-rose-600 dark:text-rose-300' : 'hover:text-slate-900 dark:hover:text-white'}>{post.likedByMe ? '♥' : '♡'} {post.hideLikes ? '—' : post.likes ?? 0}</button>
        <Link to="/feed" className="hover:text-slate-900 dark:hover:text-white">◌ {post.comments ?? 0}</Link>
        <button type="button" onClick={() => { toggleRepost(post.id); recordAffectEvent('social_reaction', 1) }} className={post.repostedByMe ? 'text-emerald-700 dark:text-emerald-300' : 'hover:text-slate-900 dark:hover:text-white'}>↻ {post.reposts ?? 0}</button>
        <button type="button" onClick={() => { toggleBookmark(post.id); recordAffectEvent('social_reaction', 0.5) }} className={post.bookmarkedByMe ? 'text-amber-600 dark:text-amber-300' : 'hover:text-slate-900 dark:hover:text-white'}>{post.bookmarkedByMe ? '★ Saved' : '☆ Save'}</button>
        <span className="ml-auto flex flex-wrap gap-3">
          {typeof post.distanceKm === 'number' && <span>{post.distanceKm.toFixed(1)} km</span>}
          {typeof post.durationMin === 'number' && <span>{Math.round(post.durationMin)} min</span>}
          {typeof post.calories === 'number' && <span>{Math.round(post.calories)} kcal</span>}
        </span>
      </div>
    </article>
  )
}

function RankCard() {
  const result = useSeasonRank()
  return (
    <section className="snap-start">
      <Link to="/fitness-hub?view=ranked" onClick={() => recordAffectEvent('achievement_view', Math.min(1, result.progressToNext / 100))} className="pmd-surface-card block p-4 transition hover:border-cyan-500/40 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[.16em] text-cyan-700 dark:text-cyan-300">Ranked Season</div>
            <div className="mt-0.5 flex items-baseline gap-2.5">
              <span className="text-lg font-black tracking-[-.03em] text-slate-900 dark:text-white">{result.currentTier.label}{result.division ? ` ${result.division}` : ''}</span>
              <span className="text-xs font-black text-amber-600 dark:text-amber-300">★ {result.stars.toFixed(2)}</span>
            </div>
          </div>
          <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${result.currentTier.accent} text-2xl font-black text-black shadow-xs`}>
            {result.currentTier.glyph}
          </div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
          <div className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400" style={{ width: `${result.progressToNext}%` }} />
        </div>
        <div className="mt-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
          {result.nextTier ? `★ ${result.starsToNext.toFixed(2)} to ${result.nextTier.label}` : 'Season cap reached'} · verified sessions only
        </div>
        {result.unavailableDurationWorkouts > 0 && <p role="note" className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
          Duration unavailable for {result.unavailableDurationWorkouts} stored workout{result.unavailableDurationWorkouts === 1 ? '' : 's'}; excluded from rank.
        </p>}
      </Link>
    </section>
  )
}

function CommunityCard() {
  return (
    <section className="snap-start">
      <div className="pmd-surface-card p-4 text-slate-900 dark:text-white sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[.16em] text-slate-500 dark:text-slate-400">People &amp; squads</div>
            <h3 className="mt-0.5 text-base font-black tracking-[-.02em] text-slate-900 dark:text-white">Connect, message, or train together</h3>
          </div>
        </div>
        <Prosa kelas="mt-1 text-xs text-slate-600 dark:text-slate-300">
          Jump straight into people discovery, clubs, or community discussions.
        </Prosa>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Link to="/connect" className="pmd-surface-grouped grid min-h-[42px] place-items-center text-[11px] font-bold text-slate-700 transition hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-300">Discover</Link>
          <Link to="/messages" className="pmd-surface-grouped grid min-h-[42px] place-items-center text-[11px] font-bold text-slate-700 transition hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-300">Messages</Link>
          <Link to="/clubs" className="pmd-surface-grouped grid min-h-[42px] place-items-center text-[11px] font-bold text-slate-700 transition hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-300">Squads</Link>
          <Link to="/?t=community" className="pmd-surface-grouped grid min-h-[42px] place-items-center text-[11px] font-bold text-slate-700 transition hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-300">Discuss</Link>
        </div>
      </div>
    </section>
  )
}

function JobsCard() {
  return (
    <section className="snap-start">
      <Link to="#network-os" className="pmd-surface-card flex items-center justify-between gap-4 p-4 text-slate-900 transition hover:border-emerald-500/40 dark:text-white sm:p-5">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[.16em] text-slate-500 dark:text-slate-400">Opportunity feed</div>
          <h3 className="mt-0.5 truncate text-base font-black tracking-[-.02em] text-slate-900 dark:text-white">Jobs, research &amp; collaborators</h3>
          <Prosa kelas="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Community roles, tasks, and external LinkedIn job search below.
          </Prosa>
        </div>
        <span className="shrink-0 text-xs font-bold text-emerald-700 dark:text-emerald-300">Network ↓</span>
      </Link>
    </section>
  )
}

function buildMixedFeed(posts: SocialPost[], mode: FeedMode): FeedItem[] {
  const items: FeedItem[] = []

  if (mode === 'following') {
    return posts.map((post) => ({ kind: 'post', id: `post-${post.id}`, post }))
  }

  if (mode === 'fitness') {
    posts.forEach((post) => items.push({ kind: 'post', id: `post-${post.id}`, post }))
    items.push({ kind: 'rank', id: 'rank' }, { kind: 'affect', id: 'affect' })
    return items
  }

  if (mode === 'work') {
    posts.forEach((post) => items.push({ kind: 'post', id: `post-${post.id}`, post }))
    items.push({ kind: 'jobs', id: 'jobs' }, { kind: 'network', id: 'network' })
    return items
  }

  if (mode === 'people') {
    posts.forEach((post) => items.push({ kind: 'post', id: `post-${post.id}`, post }))
    items.push({ kind: 'community', id: 'community' }, { kind: 'network', id: 'network' }, { kind: 'pulse', id: 'pulse' })
    return items
  }

  // Default "For You" keeps initial scroll short and balanced: Daily Stack + Ranked Season + real posts.
  posts.forEach((post, index) => {
    items.push({ kind: 'post', id: `post-${post.id}`, post })
    if (index === 1) items.push({ kind: 'daily', id: 'daily' })
    if (index === 3) items.push({ kind: 'rank', id: 'rank' })
    if (index === 5) items.push({ kind: 'affect', id: 'affect' })
    if (index === 7) items.push({ kind: 'community', id: 'community' })
    if (index === 9) items.push({ kind: 'network', id: 'network' })
    if (index === 11) items.push({ kind: 'pulse', id: 'pulse' })
  })
  if (!posts.length) {
    items.push({ kind: 'daily', id: 'daily' }, { kind: 'rank', id: 'rank' })
  } else {
    if (!items.some((item) => item.kind === 'daily')) items.push({ kind: 'daily', id: 'daily' })
    if (!items.some((item) => item.kind === 'rank')) items.push({ kind: 'rank', id: 'rank' })
  }
  return items
}

export function ForYouOmniFeed() {
  const { state, account } = useStore()
  const [mode, setMode] = useState<FeedMode>('all')
  const [visible, setVisible] = useState(10)
  const [showMoreSpaces, setShowMoreSpaces] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)

  const posts = useMemo(() => [...state.posts]
    .filter((post) => !post.archived && !post.locked)
    .filter((post) => matchesMode(post, mode, account?.email, state.follows))
    .sort((a, b) => postPriority(b, mode, account?.email, state.follows) - postPriority(a, mode, account?.email, state.follows)), [state.posts, state.follows, mode, account?.email])

  const items = useMemo(() => buildMixedFeed(posts, mode), [posts, mode])

  useEffect(() => setVisible(10), [mode])

  useEffect(() => {
    const node = sentinelRef.current
    if (!node) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible((value) => {
          const next = Math.min(items.length, value + 6)
          if (next > value) recordAffectEvent('feed_reveal', next - value)
          return next
        })
      }
    }, { rootMargin: '500px 0px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [items.length])

  return (
    <section aria-label="All-in-one For You feed" className="relative space-y-4">
      <div className="sticky top-[env(safe-area-inset-top)] z-30 flex flex-col gap-2 sm:flex-row sm:items-center">
        <nav
          className="pmd-surface-grouped flex-1 p-1 shadow-xs backdrop-blur-md"
          aria-label="For You feed modes"
        >
          <div className="no-scrollbar flex gap-1 overflow-x-auto">
            {([
              ['all', 'For You'],
              ['following', 'Following'],
              ['fitness', 'Fitness'],
              ['work', 'Work'],
              ['people', 'People'],
            ] as Array<[FeedMode, string]>).map(([value, label]) => (
              <button
                key={value}
                type="button"
                data-pmd-native="true"
                onClick={() => { setMode(value); recordAffectEvent('mode_switch') }}
                aria-pressed={mode === value}
                className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold transition sm:flex-1 ${
                  mode === value
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </nav>

        <div className="shrink-0">
          <ShareToFeed defaultCaption="" activity="For You" />
        </div>
      </div>

      <div className="space-y-4">
        {state.stories.filter((story) => Date.now() - Date.parse(story.at) < 86_400_000).length > 0 && (
          <div className="pmd-surface-card no-scrollbar flex gap-3 overflow-x-auto p-3.5" aria-label="Stories">
            {state.stories
              .filter((story) => Date.now() - Date.parse(story.at) < 86_400_000)
              .slice(0, 12)
              .map((story) => (
                <Link key={story.id} to="/feed" className="w-16 shrink-0 text-center">
                  <span className="mx-auto grid h-14 w-14 place-items-center overflow-hidden rounded-full border-2 border-emerald-500/70 bg-slate-100 p-0.5 dark:border-emerald-400/70 dark:bg-white/[.05]">
                    {story.image ? <img src={story.image} alt="" className="h-full w-full rounded-full object-cover" /> : <span className="grid h-full w-full place-items-center rounded-full bg-slate-200 text-[10px] font-black text-slate-700 dark:bg-white/10 dark:text-white/80">{initials(story.authorName)}</span>}
                  </span>
                  <span className="mt-1 block truncate text-[10px] font-bold text-slate-600 dark:text-slate-300">{story.authorName.split(/\s+/)[0]}</span>
                </Link>
              ))}
          </div>
        )}

        {items.slice(0, visible).map((item) => {
          if (item.kind === 'post') return <PostCard key={item.id} post={item.post} />
          if (item.kind === 'rank') return <RankCard key={item.id} />
          if (item.kind === 'affect') return <ForYouAffectArc key={item.id} />
          if (item.kind === 'community') return <CommunityCard key={item.id} />
          if (item.kind === 'jobs') return <JobsCard key={item.id} />
          if (item.kind === 'daily') return <section key={item.id} className="snap-start"><ForYouDailyStack /></section>
          if (item.kind === 'pulse') return <section key={item.id} className="snap-start"><ForYouSocialPulse /></section>
          return <section id="network-os" key={item.id} className="snap-start"><ForYouNetworkHub /></section>
        })}

        {!posts.length && (
          <div className="pmd-surface-card p-6 text-center">
            <div className="text-sm font-black text-slate-900 dark:text-white">Your real social feed is still empty.</div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Panacea shows real activity instead of fabricating people or posts.</div>
            <Link
              to="/feed"
              data-pmd-native="true"
              style={{ backgroundColor: '#00a857', color: '#071b10' }}
              className="mt-3.5 inline-grid min-h-[40px] place-items-center rounded-full px-5 text-xs font-bold transition hover:opacity-95"
            >
              Create the first post ↗
            </Link>
          </div>
        )}

        {mode === 'all' && (
          <details
            className="group pmd-surface-card p-4"
            onToggle={(event) => setShowMoreSpaces(event.currentTarget.open)}
          >
            <summary className="flex min-h-[40px] cursor-pointer list-none items-center justify-between text-xs font-black text-slate-900 hover:text-emerald-700 dark:text-white dark:hover:text-emerald-300">
              <span>Mind Rhythm, Community Squads &amp; Work Channels</span>
              <span className="text-slate-400 dark:text-slate-500" aria-hidden>{showMoreSpaces ? '−' : '＋'}</span>
            </summary>
            {showMoreSpaces ? (
              <div className="space-y-4 pt-4">
                <ForYouAffectArc />
                <CommunityCard />
                <JobsCard />
                <div id="network-os">
                  <ForYouNetworkHub />
                </div>
              </div>
            ) : null}
          </details>
        )}

        <div ref={sentinelRef} className="h-4" aria-hidden />
      </div>
    </section>
  )
}

export default ForYouOmniFeed
