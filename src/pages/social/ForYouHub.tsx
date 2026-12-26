import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
const ForYouLifestyleDeck = lazy(() => import('../../components/foryou/ForYouLifestyleDeck'))
import { Link } from 'react-router-dom'
import { SuperPageCapabilityRail } from '../../components/SuperPageCapabilityRail'
import { ForYouOmniFeed } from '../../components/ForYouOmniFeed'
import { InfoDisclosure } from '../../components/ui/InfoDisclosure'
import { useOptionalStore } from '../../lib/store'
import { useOptionalLongitudinalState } from '../../lib/useLongitudinalState'
import { getVitals } from '../../lib/healthVitals'
import { askDraftScope } from '../../shared/hooks/askPanaceaDraft'
import { useAskPanacea } from '../../shared/hooks/useAskPanacea'
import { readPersonalHealthStorageScope, readToolkitStorage, writeToolkitStorage } from '../../domains/personal-health'
import { BUDGET_KEY, SCORE_KEY, sanitizeBudget, sanitizeScore, scopedLifestyleAccount, type LifestyleScope } from './forYouLifestyleStorage'
import {
  IconActivity,
  IconBook,
  IconChat,
  IconEMR,
  IconFood,
  IconLeaf,
  IconMoon,
  IconPlan,
  IconRun,
  IconSettings,
  IconUser,
  IconUsers,
} from '../../components/icons'

type Destination = {
  label: string
  to: string
  icon: typeof IconUsers
}

const INTELLIGENCE: Destination[] = [
  { label: 'Health Chat', to: '/chatbot', icon: IconChat },
  { label: 'AI-EMR', to: '/emr', icon: IconEMR },
  { label: 'Care Plan', to: '/care-episode', icon: IconPlan },
  { label: 'Materials', to: '/my-materials', icon: IconBook },
]

// Blueprint For You lane: wearables, sports coach, sleep, nutrition and
// longevity, one tap each. These are links only; no clinical data is read here.
const DAILY_HEALTH: Destination[] = [
  { label: 'Wearables & Sync', to: '/sync', icon: IconActivity },
  { label: 'Sports Coach', to: '/latihan?t=sportlab', icon: IconRun },
  { label: 'Sleep', to: '/tubuh?t=alat-tidur', icon: IconMoon },
  { label: 'Nutrition', to: '/gizi?t=makan', icon: IconFood },
  { label: 'Longevity', to: '/longevity', icon: IconLeaf },
]

const MOTIVATION = [
  'Small systems beat heroic bursts.',
  'Make the next healthy action obvious.',
  'Consistency compounds quietly.',
  'Protect attention; spend it on what matters.',
]

function DestinationRail({ label, items }: { label: string; items: Destination[] }) {
  return (
    <section aria-label={label} className="pmd-surface-card p-5">
      <div className="mb-3 text-[10px] font-bold uppercase tracking-[.14em] text-slate-500 dark:text-slate-400">{label}</div>
      <nav className="grid grid-cols-2 gap-2.5">
        {items.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.to}
              to={item.to}
              className="flex min-h-[48px] items-center justify-between gap-2 rounded-xl border border-black/10 bg-slate-50/80 px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:border-emerald-600/35 hover:bg-emerald-50/60 hover:text-emerald-800 dark:border-white/10 dark:bg-white/[.04] dark:text-slate-200 dark:hover:border-emerald-400/35 dark:hover:bg-white/[.08] dark:hover:text-emerald-300"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon size={16} className="shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span className="truncate">{item.label}</span>
              </span>
              <span className="text-slate-400 dark:text-slate-500" aria-hidden>↗</span>
            </Link>
          )
        })}
      </nav>
    </section>
  )
}

export function ForYouHub() {
  const store = useOptionalStore()
  const account = store?.account ?? null
  const [, refresh] = useState(0)
  useEffect(() => {
    const onStorage = (event: StorageEvent) => { if (event.key === 'panaceamed.session.v1' || event.key === null) refresh(x => x + 1) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  const remembered = readPersonalHealthStorageScope()
  const scope = scopedLifestyleAccount(remembered, account)
  // Do not inherit device-global notes or retain a previous user's mounted form.
  const key = scope ? JSON.stringify([scope.token, account?.loggedAt, account?.role]) : 'unavailable'
  return <ForYouHubInner key={key} lifestyleScope={scope} />
}

function ForYouHubInner({ lifestyleScope }: { lifestyleScope: LifestyleScope }) {
  const store = useOptionalStore()
  const longitudinal = useOptionalLongitudinalState()
  const account = store?.account ?? null
  const [rev, setRev] = useState(0)
  useEffect(() => {
    const refresh = () => setRev((x) => x + 1)
    window.addEventListener('panacea:health-updated', refresh)
    window.addEventListener('panacea:body-character-updated', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('panacea:health-updated', refresh)
      window.removeEventListener('panacea:body-character-updated', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  const vitals = useMemo(() => {
    void rev
    return getVitals(account)
  }, [account, longitudinal, rev])
  const name = account?.name?.trim().split(/\s+/)[0] || 'You'
  const [score, setScore] = useState<number | null>(() => readToolkitStorage(SCORE_KEY, lifestyleScope, sanitizeScore))
  const [budget, setBudget] = useState(() => readToolkitStorage(BUDGET_KEY, lifestyleScope, sanitizeBudget))
  const [toolProblem, setToolProblem] = useState(false)
  const [motivation, setMotivation] = useState(0)
  const ask = useAskPanacea(askDraftScope(account, store?.activePatient.id, true))
  const [saved, setSaved] = useState(false)

  const triage = useMemo(() => {
    const pos = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
    const rhr = pos(vitals.restingHr) ?? pos(vitals.heartRate)
    const sbp = pos(vitals.systolic)
    const spo2 = pos(vitals.spo2Pct)
    const sleep = pos(vitals.sleepH)
    if (rhr == null && sbp == null && spo2 == null && sleep == null) {
      return {
        tier: 'NEUTRAL',
        badge: 'AWAITING FIRST READING',
        toneClass: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
        title: 'Start with one simple check-in or wearable sync',
        action: 'Open My Health Data to pair Bluetooth sensors or log sleep/blood pressure. Missing values stay empty.',
        to: '/fitness-hub?view=health-data',
        cta: 'Sync Health Data',
      }
    }
    if ((spo2 != null && spo2 < 94) || (sbp != null && sbp >= 160) || (rhr != null && rhr >= 120)) {
      return {
        tier: 'RED',
        badge: 'PROMPT CHECK RECOMMENDED',
        toneClass: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
        title: 'A recorded reading sits outside comfortable resting bounds',
        action: 'Sit quietly for 5 minutes and repeat measurement; if symptoms (chest pain, shortness of breath, dizziness) occur, seek urgent clinical evaluation.',
        to: '/emergency',
        cta: 'Emergency Triage',
      }
    }
    if ((sbp != null && sbp >= 135) || (sleep != null && sleep < 6) || (rhr != null && rhr >= 95)) {
      return {
        tier: 'AMBER',
        badge: 'GENTLE ATTENTION',
        toneClass: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
        title: 'Recovery or cardiovascular load deserves an easy day',
        action: 'Prioritize hydration, 10 minutes slow breathing, and an earlier bedtime tonight; discuss persistent elevated readings with a doctor.',
        to: '/fitness-hub?view=recovery',
        cta: 'Open Recovery',
      }
    }
    return {
      tier: 'GREEN',
      badge: 'WITHIN REFERENCE BOUNDS',
      toneClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
      title: 'Today’s recorded signals look steady',
      action: 'Keep up brisk walking / Zone-2 movement, regular sleep timing, and balanced meals. Draft preventive summary (clinicallyReviewed: false).',
      to: '/fitness-hub?view=body',
      cta: 'Review Your Body',
    }
  }, [vitals])

  const changeScore = (value: number) => {
    if (sanitizeScore(value) !== null && writeToolkitStorage(SCORE_KEY, lifestyleScope, value)) {
      setScore(value)
      setToolProblem(false)
    } else setToolProblem(true)
  }

  const saveBudget = () => {
    // Blank is a valid update to this account's own note; never touch old device-global keys.
    if (!writeToolkitStorage(BUDGET_KEY, lifestyleScope, budget.trim())) {
      setSaved(false)
      setToolProblem(true)
      return
    }
    setToolProblem(false)
    setSaved(true)
    window.setTimeout(() => setSaved(false), 1200)
  }

  return (
    <main data-for-you-root="true" className="mx-auto w-full max-w-[1440px] space-y-4 pb-24 text-slate-900 dark:text-white" aria-label="For You super page">
      <section className="pmd-surface-card space-y-3 p-4 sm:p-5" aria-label="Ask Panacea">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500 dark:text-slate-400">For You</div>
            <h1 className="truncate text-xl font-black tracking-[-.035em] text-slate-900 dark:text-white sm:text-2xl">{name}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav className="pmd-surface-grouped inline-flex items-center divide-x divide-black/10 overflow-hidden dark:divide-white/10" aria-label="Personal controls">
              <Link to="/messages" className="grid min-h-[38px] place-items-center px-3.5 text-xs font-bold text-slate-700 transition hover:bg-black/[.03] hover:text-slate-900 dark:text-slate-200 dark:hover:bg-white/[.06] dark:hover:text-white">Messages</Link>
              <Link to="/notifikasi" className="grid min-h-[38px] place-items-center px-3.5 text-xs font-bold text-slate-700 transition hover:bg-black/[.03] hover:text-slate-900 dark:text-slate-200 dark:hover:bg-white/[.06] dark:hover:text-white">Alerts</Link>
              <Link to="/settings" className="flex min-h-[38px] items-center justify-center gap-1.5 px-3.5 text-xs font-bold text-slate-700 transition hover:bg-black/[.03] hover:text-slate-900 dark:text-slate-200 dark:hover:bg-white/[.06] dark:hover:text-white"><IconSettings size={14} />Settings</Link>
            </nav>
            <Link
              to="/profile"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-black/10 bg-slate-50 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-white/12 dark:bg-white/[.06] dark:text-slate-200 dark:hover:bg-white/[.12] dark:hover:text-white"
              aria-label="Open account"
            >
              <IconUser size={18} />
            </Link>
          </div>
        </header>

        <form onSubmit={ask.submit} className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_104px]">
          <label className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-black/10 bg-slate-50/80 px-3.5 text-slate-900 transition focus-within:border-emerald-600 dark:border-white/12 dark:bg-white/[.05] dark:text-white dark:focus-within:border-emerald-400">
            <IconChat size={15} className="shrink-0 text-slate-500 dark:text-slate-400" />
            <span className="sr-only">Ask Panacea</span>
            <input
              value={ask.value}
              onChange={(event) => ask.change(event.target.value)}
              placeholder="Ask Panacea anything about your health or schedule…"
              className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500"
            />
          </label>
          <button
            type="submit"
            data-pmd-native="true"
            style={{ backgroundColor: '#00a857', color: '#071b10' }}
            className="grid min-h-[44px] place-items-center rounded-full px-4 text-xs font-black transition active:scale-[.98]"
          >
            Ask →
          </button>
          {ask.error && <p role="status" className="text-sm text-slate-700 dark:text-slate-200 sm:col-span-2">Open your own health context and try again. Your question has not been sent.</p>}
        </form>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-5">
        <div className="min-w-0 space-y-4 lg:col-span-7">
          <ForYouOmniFeed />

          <details className="group pmd-surface-card p-4">
            <summary className="flex min-h-[40px] cursor-pointer list-none items-center justify-between text-xs font-black text-slate-900 hover:text-emerald-700 dark:text-white dark:hover:text-emerald-300">
              <span>Lifestyle, Hobbies, Travel &amp; Privacy Shield</span>
              <span className="text-slate-400 dark:text-slate-500" aria-hidden>＋</span>
            </summary>
            <div className="pt-3">
              <Suspense fallback={<div className="p-3 text-xs text-slate-500 dark:text-slate-400">Loading lifestyle spaces…</div>}>
                <ForYouLifestyleDeck />
              </Suspense>
            </div>
          </details>
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
          <section aria-label="Personalized preventive triage" className="pmd-surface-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-extrabold tracking-[.1em] ${triage.toneClass}`}>
                  {triage.badge}
                </span>
                <InfoDisclosure title="Preventive Summary Notice" badge="draft" align="right">
                  <p>{triage.action}</p>
                  <p className="text-[10px] text-amber-700 dark:text-amber-300">Draft summary (clinicallyReviewed: false). Not clinician-reviewed.</p>
                </InfoDisclosure>
              </div>
            </div>
            <h2 className="mt-2.5 text-base font-black leading-snug text-slate-900 dark:text-white">{triage.title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{triage.action}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-black/10 pt-2.5 dark:border-white/10">
              <Link to={triage.to} className="inline-flex min-h-[36px] items-center text-xs font-black text-emerald-700 hover:text-emerald-900 dark:text-emerald-300 dark:hover:text-white">{triage.cta} →</Link>
              <Link to="/emergency" className="inline-flex min-h-[36px] items-center text-xs font-black text-rose-600 hover:text-rose-800 dark:text-rose-300 dark:hover:text-white">SOS 118/119 →</Link>
            </div>
          </section>

          <section aria-label="Personal tools" className="pmd-surface-card px-4 py-1 sm:px-5">
            <div className="border-b border-black/10 py-2.5 text-[10px] font-bold uppercase tracking-[.14em] text-slate-500 dark:border-white/10 dark:text-slate-400">
              Personal Tools
            </div>
            {(!lifestyleScope || toolProblem) && <p role="status" className="py-2 text-sm text-slate-700 dark:text-slate-200">Personal tools were not saved. Confirm your own account and try again.</p>}

            <details className="group border-b border-white/10">
              <summary className="flex min-h-[46px] cursor-pointer list-none items-center justify-between gap-4 text-xs font-black text-slate-900 dark:text-white">
                <span>Daily check-in</span>
                <span className="text-xl tabular-nums text-slate-900 dark:text-white">{score == null ? '—' : score}</span>
              </summary>
              <div className="pb-4">
                <div className="mb-2 text-[10px] font-bold uppercase tracking-[.12em] text-slate-500 dark:text-slate-400">Self-rated · 0–100</div>
                <input type="range" min="0" max="100" value={score ?? 50} disabled={!lifestyleScope} onChange={(event) => changeScore(Number(event.target.value))} className="block w-full accent-emerald-600 dark:accent-emerald-400" style={{ minHeight: 44 }} aria-label="Self-rated daily check-in" />
              </div>
            </details>

            <details className="group border-b border-black/10 dark:border-white/10">
              <summary className="flex min-h-[46px] cursor-pointer list-none items-center justify-between gap-4 text-xs font-black text-slate-900 dark:text-white">
                <span>Budget note</span>
                <span className="text-slate-400 dark:text-slate-500" aria-hidden>＋</span>
              </summary>
              <div className="grid gap-3 pb-4 sm:grid-cols-[minmax(0,1fr)_88px]">
                <input
                  value={budget}
                  disabled={!lifestyleScope}
                  onChange={(event) => setBudget(event.target.value)}
                  placeholder="Budget note"
                  className="min-h-[42px] rounded-xl border border-black/10 bg-slate-50 px-3 text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-600 dark:border-white/15 dark:bg-white/[.05] dark:text-white dark:placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={saveBudget}
                  disabled={!lifestyleScope}
                  data-pmd-native="true"
                  className="min-h-[42px] rounded-full border border-black/15 bg-slate-900 px-3 text-[11px] font-black text-white transition active:scale-[.98] dark:border-white/15 dark:bg-white dark:text-slate-900"
                >
                  {saved ? 'Saved ✓' : 'Save'}
                </button>
              </div>
            </details>

            <details className="group border-b border-black/10 dark:border-white/10">
              <summary className="flex min-h-[46px] cursor-pointer list-none items-center justify-between gap-4 text-xs font-black text-slate-900 dark:text-white">
                <span>Motivation</span>
                <span className="text-slate-400 dark:text-slate-500" aria-hidden>＋</span>
              </summary>
              <div className="flex items-center justify-between gap-4 pb-4">
                <span className="text-sm font-bold text-slate-700 dark:text-slate-200">{MOTIVATION[motivation]}</span>
                <button type="button" onClick={() => setMotivation((value) => (value + 1) % MOTIVATION.length)} className="min-h-[40px] shrink-0 px-2 text-xs font-black text-emerald-700 hover:text-emerald-900 dark:text-emerald-300 dark:hover:text-white">Next →</button>
              </div>
            </details>

            <Link to="/prayer-times" className="flex min-h-[46px] items-center justify-between text-xs font-black text-slate-700 hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-300">
              <span>Prayer times</span><span aria-hidden>→</span>
            </Link>
          </section>

          <DestinationRail label="Daily Health" items={DAILY_HEALTH} />
          <DestinationRail label="Clinical & Tools" items={INTELLIGENCE} />
        </aside>
      </div>

      <SuperPageCapabilityRail domain="for-you" initialLimit={24} />
    </main>
  )
}

export default ForYouHub
