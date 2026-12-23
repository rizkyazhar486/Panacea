import { useEffect, useMemo, useState } from 'react'
import { Badge, Field } from '../../components/ui'
import { IconUsers, IconShield } from '../../components/icons'
import { useStore } from '../../lib/store'
import {
  ACTIVITY_OPTIONS, ACTIVITY_LABEL, LOOKING_FOR_LABEL, CHILDREN_LABEL, MATCH_LABEL,
  SAFETY_RULES, buildDeck, compatibility,
  type MatchProfile, type Preferences, type Sex,
} from '../../lib/matching'

// Connect — Bumble-style: women hold the initiative, men set preferences.
// Swipe left rejects, swipe right accepts.
//
// Safety is part of the product rather than a footnote: location is banded
// never exact, the deck is ordered by actual commonality rather than by
// engagement potential, and the safety rules must be acknowledged before the
// matches list becomes usable.

const PROFILE_KEY = 'pmd_connect_profile_v1'
const PREFS_KEY = 'pmd_connect_prefs_v1'
const SEEN_KEY = 'pmd_connect_seen_v1'
const LIKED_KEY = 'pmd_connect_liked_v1'
const POOL_KEY = 'pmd_connect_pool_v1'
const SAFETY_KEY = 'pmd_connect_safety_ack_v1'

function load<T>(k: string, f: T): T {
  try { const r = localStorage.getItem(k); return r ? (JSON.parse(r) as T) : f } catch { return f }
}
function store(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* ignore */ }
}

const BANDS: MatchProfile['distanceBand'][] = ['<5 km', '5-15 km', '15-50 km', '>50 km']

const FIELD_CLS =
  'w-full rounded-xl border border-black/12 bg-slate-50/80 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-emerald-400'

function pillClass(active: boolean) {
  return active
    ? 'border border-emerald-700 bg-emerald-700 text-white shadow-2xs dark:border-emerald-500 dark:bg-emerald-600'
    : 'border border-black/10 bg-slate-100/80 text-slate-700 hover:bg-slate-200/70 dark:border-white/12 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.12]'
}

function parseAge(raw: string): number | null {
  if (!/^\d{1,3}$/.test(raw.trim())) return null
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 18 || n > 99) return null
  return n
}

export function Connect() {
  const { account } = useStore()
  const [profile, setProfile] = useState<MatchProfile | null>(() => load<MatchProfile | null>(PROFILE_KEY, null))
  const [prefs, setPrefs] = useState<Preferences>(() => load<Preferences>(PREFS_KEY, {
    interestedIn: 'P', ageMin: 20, ageMax: 40, maxDistanceBand: '15-50 km',
    mustShareActivity: false, nonSmokerOnly: false,
  }))
  const [ageMinInput, setAgeMinInput] = useState(() => String(prefs.ageMin))
  const [ageMaxInput, setAgeMaxInput] = useState(() => String(prefs.ageMax))
  const [seen, setSeen] = useState<string[]>(() => load<string[]>(SEEN_KEY, []))
  const [liked, setLiked] = useState<string[]>(() => load<string[]>(LIKED_KEY, []))
  const [pool] = useState<MatchProfile[]>(() => load<MatchProfile[]>(POOL_KEY, []))
  const [safetyAck, setSafetyAck] = useState<boolean>(() => load<boolean>(SAFETY_KEY, false))
  const [tab, setTab] = useState<'deck' | 'profil' | 'filter' | 'match' | 'aman'>(() => (load<MatchProfile | null>(PROFILE_KEY, null) ? 'deck' : 'profil'))

  useEffect(() => store(PREFS_KEY, prefs), [prefs])
  useEffect(() => store(SEEN_KEY, seen), [seen])
  useEffect(() => store(LIKED_KEY, liked), [liked])
  useEffect(() => store(SAFETY_KEY, safetyAck), [safetyAck])
  useEffect(() => { if (profile) store(PROFILE_KEY, profile) }, [profile])

  const parsedAgeMin = parseAge(ageMinInput)
  const parsedAgeMax = parseAge(ageMaxInput)
  const prefAgeError =
    parsedAgeMin === null || parsedAgeMax === null
      ? 'Age range must be between 18 and 99.'
      : parsedAgeMin > parsedAgeMax
        ? 'Minimum age cannot exceed maximum age.'
        : null

  const updateAgeMin = (raw: string) => {
    setAgeMinInput(raw)
    const parsed = parseAge(raw)
    if (parsed !== null && parsed <= (parseAge(ageMaxInput) ?? 99)) {
      setPrefs((prev) => ({ ...prev, ageMin: parsed }))
    }
  }

  const updateAgeMax = (raw: string) => {
    setAgeMaxInput(raw)
    const parsed = parseAge(raw)
    if (parsed !== null && parsed >= (parseAge(ageMinInput) ?? 18)) {
      setPrefs((prev) => ({ ...prev, ageMax: parsed }))
    }
  }

  const deck = useMemo(
    () => (profile ? buildDeck(profile, prefs, pool, seen) : []),
    [profile, prefs, pool, seen],
  )
  const current = deck[0] ?? null

  // Bumble model: the woman decides first. A man's right-swipe registers
  // interest but cannot start a conversation.
  const iInitiate = profile?.sex === 'P'

  function swipe(dir: 'left' | 'right') {
    if (!current) return
    setSeen((s) => [...s, current.id])
    if (dir === 'right') setLiked((l) => [...l, current.id])
  }

  const matches = useMemo(() => pool.filter((p) => liked.includes(p.id)), [pool, liked])

  const TABS = [
    { id: 'profil', l: 'Profile' },
    { id: 'filter', l: 'Preference' },
    { id: 'deck', l: 'Explore' },
    { id: 'match', l: `Matches (${matches.length})` },
    { id: 'aman', l: 'Safety' },
  ] as const

  return (
    <div data-pmd-unclamped="true" className="mx-auto w-full max-w-5xl space-y-4 px-4 py-4 pb-12 text-slate-900 dark:text-white">
      <header className="pmd-surface-card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-black/10 bg-emerald-50 text-emerald-700 dark:border-white/15 dark:bg-emerald-500/15 dark:text-emerald-300">
            <IconUsers size={20} />
          </span>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">Connect</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">Training partners &amp; verified lifestyle matches</p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Connect sections"
          className="pmd-surface-grouped no-scrollbar flex max-w-full gap-1 overflow-x-auto p-1"
        >
          {TABS.map((t) => {
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-pmd-native="true"
                onClick={() => setTab(t.id)}
                className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold transition ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                    : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {t.l}
              </button>
            )
          })}
        </div>
      </header>

      {tab === 'profil' && (
        <ProfileEditor
          initial={profile}
          defaultName={account?.name ?? ''}
          onSave={(savedProfile) => {
            const wasNew = !profile
            setProfile(savedProfile)
            if (wasNew) setTab('deck')
          }}
        />
      )}

      {tab === 'filter' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <section className="pmd-surface-card space-y-4 p-5 lg:col-span-7">
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">Matching Preference</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Decides who appears in Explore</p>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Interested in</div>
              <div className="mt-1.5 flex gap-2">
                {(['P', 'L'] as Sex[]).map((s) => {
                  const active = prefs.interestedIn === s
                  return (
                    <button
                      key={s}
                      type="button"
                      data-pmd-native="true"
                      aria-pressed={active}
                      onClick={() => setPrefs({ ...prefs, interestedIn: s })}
                      className={`min-h-[38px] cursor-pointer rounded-full px-4 text-xs font-bold transition ${pillClass(active)}`}
                    >
                      {s === 'P' ? 'Women' : 'Men'}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Minimum age (18–99)">
                <input
                  className={FIELD_CLS}
                  inputMode="numeric"
                  value={ageMinInput}
                  onChange={(e) => updateAgeMin(e.target.value)}
                />
              </Field>
              <Field label="Maximum age (18–99)">
                <input
                  className={FIELD_CLS}
                  inputMode="numeric"
                  value={ageMaxInput}
                  onChange={(e) => updateAgeMax(e.target.value)}
                />
              </Field>
            </div>
            {prefAgeError && (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {prefAgeError}
              </p>
            )}

            <div>
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Maximum distance</div>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {BANDS.map((b) => {
                  const active = prefs.maxDistanceBand === b
                  return (
                    <button
                      key={b}
                      type="button"
                      data-pmd-native="true"
                      aria-pressed={active}
                      onClick={() => setPrefs({ ...prefs, maxDistanceBand: b })}
                      className={`min-h-[38px] cursor-pointer rounded-full px-3.5 text-xs font-bold transition ${pillClass(active)}`}
                    >
                      {b}
                    </button>
                  )
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Coarse distance bands only — exact coordinates are never shared.
              </p>
            </div>
          </section>

          <section className="pmd-surface-card space-y-4 p-5 lg:col-span-5">
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">Lifestyle Filters</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Optional compatibility rules</p>
            </div>

            <div className="space-y-2.5">
              <label className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-xl border border-black/8 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
                <input
                  type="checkbox"
                  checked={prefs.mustShareActivity}
                  onChange={(e) => setPrefs({ ...prefs, mustShareActivity: e.target.checked })}
                />
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Must share at least one sport</span>
              </label>
              <label className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-xl border border-black/8 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
                <input
                  type="checkbox"
                  checked={prefs.nonSmokerOnly}
                  onChange={(e) => setPrefs({ ...prefs, nonSmokerOnly: e.target.checked })}
                />
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Non-smokers only</span>
              </label>
            </div>

            <div className="pmd-surface-grouped rounded-xl p-3.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <div className="font-bold text-slate-800 dark:text-slate-100">Active Summary</div>
              <div className="mt-1">
                {prefs.interestedIn === 'P' ? 'Women' : 'Men'} · Age {prefs.ageMin}–{prefs.ageMax} · Within {prefs.maxDistanceBand}
                {prefs.mustShareActivity ? ' · Shared sport required' : ''}
                {prefs.nonSmokerOnly ? ' · Non-smokers' : ''}
              </div>
            </div>

            <button
              type="button"
              data-pmd-native="true"
              disabled={Boolean(prefAgeError)}
              onClick={() => setTab('deck')}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Open Explore →
            </button>
          </section>
        </div>
      )}

      {tab === 'deck' && (
        !profile ? (
          <section className="pmd-surface-card flex min-h-[240px] flex-col items-center justify-center p-8 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-2xl border border-black/10 bg-slate-50 text-slate-700 dark:border-white/12 dark:bg-white/[0.06] dark:text-slate-200">
              <IconUsers size={20} />
            </div>
            <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">Complete your profile first</h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Save your name, age, city, and preferred activities in Profile before browsing Explore.
            </p>
            <button
              type="button"
              data-pmd-native="true"
              onClick={() => setTab('profil')}
              className="mt-4 inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white transition hover:bg-emerald-800"
            >
              Complete Profile →
            </button>
          </section>
        ) : !current ? (
          <section className="pmd-surface-card flex min-h-[240px] flex-col items-center justify-center p-8 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-2xl border border-black/10 bg-slate-50 text-slate-700 dark:border-white/12 dark:bg-white/[0.06] dark:text-slate-200">
              <IconUsers size={20} />
            </div>
            <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">No matching profiles yet</h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              No real profiles currently match your filters. Adjust preferences or wait for more members — Panacea shows zero invented profiles.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => setTab('filter')}
                className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white transition hover:bg-emerald-800"
              >
                Adjust Preference →
              </button>
              {seen.length > 0 && (
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setSeen([])}
                  className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl border border-black/12 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-200"
                >
                  Reset skipped ({seen.length})
                </button>
              )}
            </div>
          </section>
        ) : (
          <div className="mx-auto max-w-xl">
            <SwipeCard me={profile} them={current} iInitiate={iInitiate} onSwipe={swipe} remaining={deck.length} />
          </div>
        )
      )}

      {tab === 'match' && (
        !safetyAck ? (
          <section className="pmd-surface-card flex min-h-[240px] flex-col items-center justify-center p-8 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-2xl border border-black/10 bg-slate-50 text-emerald-700 dark:border-white/12 dark:bg-white/[0.06] dark:text-emerald-300">
              <IconShield size={20} />
            </div>
            <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">Review safety guidance first</h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Read and acknowledge the safety checklist in the Safety tab before viewing or messaging matches.
            </p>
            <button
              type="button"
              data-pmd-native="true"
              onClick={() => setTab('aman')}
              className="mt-4 inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white transition hover:bg-emerald-800"
            >
              Review Safety Guidance →
            </button>
          </section>
        ) : matches.length === 0 ? (
          <section className="pmd-surface-card flex min-h-[240px] flex-col items-center justify-center p-8 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-2xl border border-black/10 bg-slate-50 text-slate-700 dark:border-white/12 dark:bg-white/[0.06] dark:text-slate-200">
              <IconUsers size={20} />
            </div>
            <h2 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">No matches yet</h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              When both sides connect from Explore, your matches will appear here.
            </p>
            <button
              type="button"
              data-pmd-native="true"
              onClick={() => setTab('deck')}
              className="mt-4 inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white transition hover:bg-emerald-800"
            >
              Open Explore →
            </button>
          </section>
        ) : (
          <section className="pmd-surface-card space-y-4 p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">Your matches</div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {iInitiate
                  ? 'You start the conversation and can stop anytime.'
                  : 'Waiting for her to start the conversation.'}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {matches.map((m) => (
                <div key={m.id} className="pmd-surface-grouped rounded-xl p-3.5">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{m.displayName}, {m.age}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{m.city} · {m.distanceBand}</div>
                  {profile && (
                    <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {compatibility(profile, m).sharedActivities.join(', ') || 'No shared activities yet'}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )
      )}

      {tab === 'aman' && (
        <section className="pmd-surface-card space-y-4 p-5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <IconShield size={18} />
            </span>
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">Safety Guidance</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Required reading before your matches open</p>
            </div>
          </div>

          <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {SAFETY_RULES.map((r, i) => (
              <li key={i} className="flex gap-2.5 rounded-xl border border-black/8 bg-slate-50/80 p-3 text-xs leading-relaxed text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200">
                <span className="shrink-0 font-extrabold text-emerald-700 dark:text-emerald-400">{i + 1}.</span>
                <span>{r}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-3 border-t border-black/8 pt-4 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-emerald-600/20 bg-emerald-50/70 px-3.5 py-2.5 dark:border-emerald-400/25 dark:bg-emerald-500/10">
              <input type="checkbox" checked={safetyAck} onChange={(e) => setSafetyAck(e.target.checked)} />
              <span className="text-xs font-bold text-emerald-800 dark:text-emerald-200">I have read and understood this guidance</span>
            </label>

            <button
              type="button"
              data-pmd-native="true"
              disabled={!safetyAck}
              onClick={() => setTab('match')}
              className="inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              View Matches →
            </button>
          </div>
        </section>
      )}

      <footer className="rounded-2xl border border-black/8 bg-white/80 p-3.5 text-center text-[11px] leading-relaxed text-slate-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-400">
        Strictly 18+. Profiles stay local on this device — never include your home address, phone number, exact workplace, or national ID.
      </footer>
    </div>
  )
}

function SwipeCard({ me, them, iInitiate, onSwipe, remaining }: {
  me: MatchProfile; them: MatchProfile; iInitiate: boolean
  onSwipe: (d: 'left' | 'right') => void; remaining: number
}) {
  const c = compatibility(me, them)
  return (
    <section className="pmd-surface-card space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">{them.displayName}, {them.age}</h2>
          <div className="text-xs text-slate-500 dark:text-slate-400">{them.city} · {them.distanceBand} · looking for {LOOKING_FOR_LABEL[them.lookingFor]}</div>
        </div>
        <Badge tone={c.label === 'many' ? 'normal' : c.label === 'some' ? 'low' : 'neutral'}>{MATCH_LABEL[c.label]}</Badge>
      </div>

      {them.bio && <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">{them.bio}</p>}

      <div className="flex flex-wrap gap-1.5">
        {them.activities.map((a) => (
          <span key={a} className={`rounded-full px-3 py-1 text-xs font-bold ${pillClass(c.sharedActivities.includes(a))}`}>
            {a}
          </span>
        ))}
      </div>

      {c.agreements.length > 0 && (
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">In common</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {c.agreements.map((a, i) => <li key={i}>{a}</li>)}
          </ul>
        </div>
      )}

      {c.frictions.length > 0 && (
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-400">Differences</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {c.frictions.map((f, i) => <li key={i}>{f}</li>)}
          </ul>
        </div>
      )}

      <div className="flex gap-2.5 pt-1">
        <button
          type="button"
          data-pmd-native="true"
          onClick={() => onSwipe('left')}
          className="min-h-[44px] flex-1 cursor-pointer rounded-xl border border-black/10 bg-slate-100 px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-200 dark:border-white/12 dark:bg-white/10 dark:text-slate-200"
        >
          ← Skip
        </button>
        <button
          type="button"
          data-pmd-native="true"
          onClick={() => onSwipe('right')}
          className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800"
        >
          Like →
        </button>
      </div>
      <div className="text-center text-[11px] text-slate-500 dark:text-slate-400">
        {remaining} profiles left · {iInitiate ? 'You start the conversation if you match' : 'If you match, she starts the conversation'}
      </div>
    </section>
  )
}

function ProfileEditor({ initial, defaultName, onSave }: {
  initial: MatchProfile | null; defaultName: string; onSave: (p: MatchProfile) => void
}) {
  const [p, setP] = useState<MatchProfile>(initial ?? {
    id: Math.random().toString(36).slice(2),
    displayName: defaultName, age: 25, sex: 'P', city: '', distanceBand: '5-15 km',
    bio: '', activities: [],
    lifestyle: { smokes: false, drinks: 'tidak', exerciseDaysPerWeek: 3, sleepSchedule: 'fleksibel', wantsChildren: 'belum yakin' },
    lookingFor: 'teman olahraga',
  })
  const [ageInput, setAgeInput] = useState(() => String(initial?.age ?? 25))
  const [touched, setTouched] = useState<{ name?: boolean; age?: boolean; city?: boolean }>({})
  const [saved, setSaved] = useState(false)

  const trimmedName = p.displayName.trim()
  const trimmedCity = p.city.trim()
  const parsedAge = parseAge(ageInput)

  const nameError = trimmedName.length < 2 ? 'Display name must be at least 2 characters.' : null
  const ageError = parsedAge === null ? 'Age must be between 18 and 99.' : null
  const cityError = trimmedCity.length < 2 ? 'City is required (e.g. Jakarta Selatan).' : null
  const isFormValid = !nameError && !ageError && !cityError

  const toggleActivity = (a: string) =>
    setP((prev) => ({
      ...prev,
      activities: prev.activities.includes(a) ? prev.activities.filter((x) => x !== a) : [...prev.activities, a],
    }))

  const handleSave = () => {
    setTouched({ name: true, age: true, city: true })
    if (!isFormValid || parsedAge === null) return
    const next: MatchProfile = {
      ...p,
      displayName: trimmedName,
      city: trimmedCity,
      bio: p.bio.trim(),
      age: parsedAge,
    }
    setP(next)
    onSave(next)
    setSaved(true)
    window.setTimeout(() => setSaved(false), 1800)
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <section className="pmd-surface-card space-y-4 p-5 lg:col-span-7">
        <div>
          <h2 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">Your Profile</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">What other people see in Explore</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Field label="Display name *">
              <input
                className={FIELD_CLS}
                placeholder="Your name or nickname"
                value={p.displayName}
                onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                onChange={(e) => setP({ ...p, displayName: e.target.value })}
              />
            </Field>
            {touched.name && nameError && <div className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{nameError}</div>}
          </div>

          <div>
            <Field label="Age (18–99) *">
              <input
                className={FIELD_CLS}
                inputMode="numeric"
                value={ageInput}
                onBlur={() => setTouched((t) => ({ ...t, age: true }))}
                onChange={(e) => {
                  const raw = e.target.value
                  setAgeInput(raw)
                  const parsed = parseAge(raw)
                  if (parsed !== null) setP((prev) => ({ ...prev, age: parsed }))
                }}
              />
            </Field>
            {touched.age && ageError && <div className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{ageError}</div>}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Sex</div>
            <div className="mt-1.5 flex gap-2">
              {(['P', 'L'] as Sex[]).map((s) => {
                const active = p.sex === s
                return (
                  <button
                    key={s}
                    type="button"
                    data-pmd-native="true"
                    aria-pressed={active}
                    onClick={() => setP({ ...p, sex: s })}
                    className={`min-h-[38px] flex-1 cursor-pointer rounded-full px-3 text-xs font-bold transition ${pillClass(active)}`}
                  >
                    {s === 'P' ? 'Women' : 'Men'}
                  </button>
                )
              })}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Women initiate conversations first.
            </div>
          </div>

          <div>
            <Field label="City *">
              <input
                className={FIELD_CLS}
                placeholder="Jakarta Selatan"
                value={p.city}
                onBlur={() => setTouched((t) => ({ ...t, city: true }))}
                onChange={(e) => setP({ ...p, city: e.target.value })}
              />
            </Field>
            {touched.city && cityError && <div className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">{cityError}</div>}
          </div>
        </div>

        <Field label="About you">
          <textarea
            rows={2}
            maxLength={240}
            className={FIELD_CLS}
            placeholder="Morning runner, enjoys badminton and healthy cooking"
            value={p.bio}
            onChange={(e) => setP({ ...p, bio: e.target.value })}
          />
        </Field>
      </section>

      <section className="pmd-surface-card space-y-4 p-5 lg:col-span-5">
        <div>
          <h2 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">Sports &amp; Lifestyle</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Shared habits power compatibility</p>
        </div>

        <div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Sports you do</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {ACTIVITY_OPTIONS.map((a) => {
              const active = p.activities.includes(a)
              return (
                <button
                  key={a}
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={active}
                  onClick={() => toggleActivity(a)}
                  className={`min-h-[34px] cursor-pointer rounded-full px-3 text-xs font-bold transition ${pillClass(active)}`}
                >
                  {ACTIVITY_LABEL[a] ?? a}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Looking for</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {(['teman olahraga', 'hubungan serius', 'belum yakin'] as const).map((l) => {
              const active = p.lookingFor === l
              return (
                <button
                  key={l}
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={active}
                  onClick={() => setP({ ...p, lookingFor: l })}
                  className={`min-h-[34px] cursor-pointer rounded-full px-3 text-xs font-bold transition ${pillClass(active)}`}
                >
                  {LOOKING_FOR_LABEL[l]}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Children</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {(['ya', 'tidak', 'belum yakin'] as const).map((w) => {
              const active = p.lifestyle.wantsChildren === w
              return (
                <button
                  key={w}
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={active}
                  onClick={() => setP({ ...p, lifestyle: { ...p.lifestyle, wantsChildren: w } })}
                  className={`min-h-[34px] cursor-pointer rounded-full px-3 text-xs font-bold transition ${pillClass(active)}`}
                >
                  {CHILDREN_LABEL[w]}
                </button>
              )
            })}
          </div>
        </div>

        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-black/8 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
          <input
            type="checkbox"
            checked={p.lifestyle.smokes}
            onChange={(e) => setP({ ...p, lifestyle: { ...p.lifestyle, smokes: e.target.checked } })}
          />
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">I smoke</span>
        </label>

        <button
          type="button"
          data-pmd-native="true"
          disabled={!isFormValid}
          onClick={handleSave}
          className="flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {saved ? 'Saved ✓' : 'Save profile'}
        </button>
      </section>
    </div>
  )
}

export default Connect
