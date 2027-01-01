import { useEffect, useMemo, useState } from 'react'
import { Badge } from '../../components/ui'
import { getWorkouts } from '../../lib/workoutStore'
import { rankedWorkoutsFromStored } from '../../domains/personal-health'
import { workoutDurationSeconds } from '../../shared/kernel/workoutDurationEvidence'
import {
  RANK_TIERS,
  calculateSeasonalRank,
  daysUntilSeasonReset,
  type RankedHealthEvidence,
  type RankedMode,
  type RankedWorkoutEvidence,
} from '../../lib/seasonalHealthSportRank'
import { Fold } from '../../shared/ui/Fold'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'

const HEALTH_PROFILE_KEY = 'pmd_health_profile'

type StoredHealth = {
  weightKg?: number
  restingHr?: number
  recoveryPct?: number
  sleepH?: number
  updatedAt?: string
  history?: Array<{ date: string; recoveryPct?: number; sleepH?: number }>
}

function readHealthEvidence(): RankedHealthEvidence | undefined {
  try {
    const raw = localStorage.getItem(HEALTH_PROFILE_KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as StoredHealth
    return {
      weightKg: typeof parsed.weightKg === 'number' ? parsed.weightKg : undefined,
      restingHr: typeof parsed.restingHr === 'number' ? parsed.restingHr : undefined,
      recoveryPct: typeof parsed.recoveryPct === 'number' ? parsed.recoveryPct : undefined,
      sleepHours: typeof parsed.sleepH === 'number' ? parsed.sleepH : undefined,
      updatedAt: parsed.updatedAt,
      history: Array.isArray(parsed.history)
        ? parsed.history.map((x) => ({
            date: x.date,
            recoveryPct: typeof x.recoveryPct === 'number' ? x.recoveryPct : undefined,
            sleepH: typeof x.sleepH === 'number' ? x.sleepH : undefined,
          }))
        : [],
    }
  } catch {
    return undefined
  }
}

function readWorkoutEvidence(): RankedWorkoutEvidence[] {
  return rankedWorkoutsFromStored(getWorkouts())
}

const COMPONENT_META = [
  ['consistency', 'Consistency', 'Repeatable active days matter, but grinding extra sessions cannot dominate.'],
  ['energy', 'Energy', 'Recorded active calories are the base competitive currency, normalised to the person rather than compared raw.'],
  ['recovery', 'Recovery', 'Recovery/sleep context protects planned rest instead of rewarding unsafe suffering.'],
  ['progression', 'Progression', 'Comparable pace/speed evidence modifies the star only relative to your own recent baseline.'],
  ['evidence', 'Evidence', 'Source coverage determines how confidently the AI can size each effort star.'],
] as const

function formatDate(d: Date) {
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(d)
}

function pct(value: number) {
  return Math.round(Math.max(0, Math.min(100, value)))
}

export function HealthPerformanceLeague() {
  const [mode, setMode] = useState<RankedMode>('health')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const refresh = () => setRevision((x) => x + 1)
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  const evidence = useMemo(() => ({
    workouts: readWorkoutEvidence(),
    health: readHealthEvidence(),
  }), [revision])

  const result = useMemo(
    () => calculateSeasonalRank(evidence, mode, new Date()),
    [evidence, mode],
  )

  const daysLeft = daysUntilSeasonReset(new Date())
  const excludedDurationCount = getWorkouts().filter(workout => {
    const seconds = workoutDurationSeconds(workout)
    return seconds === null || seconds <= 0
  }).length
  const tierLabel = result.division ? `${result.currentTier.label} ${result.division}` : result.currentTier.label

  return (
    <div data-pmd-unclamped="true" className="w-full space-y-4 pb-10">
      <section className="dark relative overflow-hidden rounded-[24px] border border-cyan-300/15 bg-[#030509] p-5 text-white shadow-[0_20px_64px_rgba(0,0,0,.35)] sm:p-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_15%,rgba(34,211,238,.14),transparent_28%),radial-gradient(circle_at_78%_18%,rgba(168,85,247,.13),transparent_30%),radial-gradient(circle_at_50%_120%,rgba(16,185,129,.14),transparent_42%)]" />
        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-black uppercase tracking-[.24em] text-cyan-200/70">
                Panacea Ranked Season · {result.season.id}
              </div>
              <h2 className="mt-1 text-2xl font-black tracking-[-.035em] sm:text-3xl">Health &amp; Performance League</h2>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="rounded-2xl border border-white/10 bg-white/[.045] px-3.5 py-2 text-right">
                <div className="text-[9px] font-black uppercase tracking-[.18em] text-white/50">Season reset</div>
                <div className="text-sm font-black">{daysLeft} days</div>
                <div className="text-[10px] text-white/50">{formatDate(result.season.resetAt)}</div>
              </div>
              <BatasKlaimKesehatan permukaan="performance.health-league" />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-full border border-white/15 bg-black/45 p-1" role="group" aria-label="League rank mode">
              {([
                ['health', 'Health Rank'],
                ['sport', 'Sport Rank'],
              ] as [RankedMode, string][]).map(([value, label]) => {
                const active = mode === value
                return (
                  <button
                    key={value}
                    type="button"
                    data-pmd-native="true"
                    aria-pressed={active}
                    onClick={() => setMode(value)}
                    className="min-h-9 cursor-pointer rounded-full px-4 text-xs font-extrabold transition"
                    style={active
                      ? { backgroundColor: '#ffffff', color: '#0f172a' }
                      : { backgroundColor: 'transparent', color: 'rgba(255,255,255,0.72)' }}
                  >
                    {label}
                  </button>
                )
              })}
            </div>

            {result.workoutCount === 0 && (
              <a
                href="#/fitness-hub?view=data"
                data-pmd-native="true"
                className="inline-flex min-h-9 items-center rounded-full border border-emerald-400/40 bg-emerald-500/15 px-4 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25"
              >
                Log / Sync Workout →
              </a>
            )}
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
            <div className="relative overflow-hidden rounded-[22px] border border-white/10 bg-black/40 p-5 text-center">
              <div className={`mx-auto grid h-24 w-24 place-items-center rounded-[26px] border border-white/15 bg-gradient-to-br ${result.currentTier.accent} text-4xl text-black shadow-[0_18px_50px_rgba(34,211,238,.18)]`}>
                <span className="drop-shadow">{result.currentTier.glyph}</span>
              </div>
              <div className="mt-3.5 text-[10px] font-black uppercase tracking-[.22em] text-white/45">Current rank</div>
              <div className="mt-1 text-2xl font-black tracking-[-.03em]">{tierLabel}</div>
              <div className="mt-1 text-xs font-bold text-cyan-200">★ {result.stars.toFixed(2)} season stars</div>
              <div className="mt-3">
                <Badge tone={result.evidenceLabel === 'strong' ? 'normal' : 'neutral'}>
                  {result.evidenceLabel} evidence
                </Badge>
              </div>
            </div>

            <div className="rounded-[22px] border border-white/10 bg-white/[.035] p-4 sm:p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-[.18em] text-white/45">AI victory index</div>
                  <div className="mt-1 text-4xl font-black tabular-nums">{result.score}<span className="text-base text-white/40">/100</span></div>
                </div>
                <div className="text-right text-[11px] text-white/55">
                  <div>{result.calorieVerifiedWorkoutCount}/{result.workoutCount} calorie-recorded efforts</div>
                  {excludedDurationCount > 0 && <div>{excludedDurationCount} workouts without a known positive duration are not ranked.</div>}
                  <div>{result.eligibleWeeks} season weeks active</div>
                </div>
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-[.12em] text-white/50">
                  <span>{result.currentTier.label}</span>
                  <span>{result.nextTier ? result.nextTier.label : 'Season cap'}</span>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full border border-white/10 bg-black/45">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-emerald-300 to-violet-400 transition-all"
                    style={{ width: `${result.progressToNext}%` }}
                  />
                </div>
                <div className="mt-2 text-[11px] text-white/55">
                  {result.nextTier ? `★ ${result.starsToNext.toFixed(2)} to promotion` : 'Mythic Immortal reached for this season.'}
                </div>
              </div>

              <Fold label="Components" className="mt-4">
                <div className="grid gap-2 sm:grid-cols-5">
                  {COMPONENT_META.map(([key, label]) => {
                    const value = pct(result.components[key])
                    return (
                      <div key={key} className="rounded-xl border border-white/10 bg-white/[.04] p-3">
                        <div className="text-[9px] font-black uppercase tracking-[.12em] text-white/50">{label}</div>
                        <div className="mt-1 text-xl font-black tabular-nums">{value}</div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                          <div className="h-full rounded-full bg-white/80" style={{ width: `${value}%` }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </Fold>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
        <Fold label="Matches">
          <div className="pmd-surface-grouped space-y-3 rounded-2xl p-4 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[.16em] text-slate-500 dark:text-slate-400">Recent matches</div>
                <h3 className="mt-0.5 text-base font-extrabold">Every effort earns a weighted star</h3>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">0–3★ per effort</span>
            </div>
            <div className="grid gap-2">
              {result.effortWins.slice(-6).reverse().map((effort) => {
                const starScale = effort.stars >= 2.5 ? 'text-2xl' : effort.stars >= 1.75 ? 'text-xl' : 'text-lg'
                return (
                  <details key={effort.workoutId} className="rounded-xl border border-black/8 bg-white/80 p-3 dark:border-white/10 dark:bg-white/[.04]">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {new Date(effort.startedAt).toLocaleDateString()} · {Math.round(effort.calories)} kcal
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{effort.kcalPerKg.toFixed(1)} kcal/kg · {effort.size} effort win</div>
                      </div>
                      <div className={`${starScale} shrink-0 font-black text-amber-500`}>★ <span className="text-sm">{effort.stars.toFixed(2)}</span></div>
                    </summary>
                    <div className="mt-2.5 grid gap-1 border-t border-black/8 pt-2.5 dark:border-white/10">
                      {effort.rationale.map((line) => <div key={line} className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">{line}</div>)}
                    </div>
                  </details>
                )
              })}
              {result.effortWins.length === 0 && (
                <div className="rounded-xl border border-black/8 bg-white/75 p-4 text-xs leading-relaxed text-slate-600 dark:border-white/10 dark:bg-white/[.04] dark:text-slate-300">
                  No season efforts yet. Import or log a workout with active calories and positive duration to play your first match.
                </div>
              )}
            </div>
          </div>
        </Fold>

        <Fold label="Ladder">
          <div className="pmd-surface-grouped space-y-3 rounded-2xl p-4 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[.16em] text-slate-500 dark:text-slate-400">Rank ladder</div>
                <h3 className="mt-0.5 text-base font-extrabold">Master → Mythic Immortal</h3>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Resets quarterly</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {RANK_TIERS.map((tier) => {
                const active = tier.id === result.currentTier.id
                const reached = result.stars >= tier.minStars
                return (
                  <div
                    key={tier.id}
                    className={`rounded-xl border p-3 transition ${
                      active
                        ? 'border-emerald-600/50 bg-emerald-50/70 dark:border-cyan-400/45 dark:bg-cyan-400/[.08]'
                        : reached
                          ? 'border-black/10 bg-white/80 dark:border-white/15 dark:bg-white/[.05]'
                          : 'border-black/8 bg-white/50 opacity-65 dark:border-white/10 dark:bg-white/[.02]'
                    }`}
                  >
                    <div className={`grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br ${tier.accent} text-sm font-black text-black`}>{tier.glyph}</div>
                    <div className="mt-2 text-xs font-bold">{tier.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">★ {tier.minStars.toFixed(0)}</div>
                  </div>
                )
              })}
            </div>
          </div>
        </Fold>

        <Fold label="Promotion">
          <div className="pmd-surface-grouped space-y-3 rounded-2xl p-4 text-slate-900 dark:text-white">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[.16em] text-slate-500 dark:text-slate-400">Promotion objectives</div>
              <h3 className="mt-0.5 text-base font-extrabold">What raises your rank next</h3>
            </div>
            <div className="space-y-2">
              {result.promotionFocus.map((focus, index) => (
                <div key={focus} className="flex gap-3 rounded-xl border border-black/8 bg-white/80 p-3 dark:border-white/10 dark:bg-white/[.04]">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-100 text-[11px] font-extrabold text-emerald-800 dark:bg-cyan-300/15 dark:text-cyan-200">{index + 1}</span>
                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">{focus}</p>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-emerald-600/20 bg-emerald-50/70 p-3 text-xs leading-relaxed text-emerald-900 dark:border-emerald-300/20 dark:bg-emerald-500/10 dark:text-emerald-200">
              Recovery protection: planned rest days and medical modifications never penalize your rank.
            </div>
          </div>
        </Fold>

        <Fold label="Scoring">
          <div className="pmd-surface-grouped space-y-3 rounded-2xl p-4 text-slate-900 dark:text-white">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[.16em] text-slate-500 dark:text-slate-400">Scoring model</div>
              <h3 className="mt-0.5 text-base font-extrabold">Competitive, but clinically sane</h3>
            </div>
            <div className="rounded-xl border border-black/10 bg-[#0b1016] p-3 font-mono text-[11px] leading-relaxed text-cyan-200">
              ★ = Q0.25[(kcal / kg / 4) × personal difficulty × internal load × progression × recovery protection × evidence confidence]
              <br />
              max = 3.00★ per effort · no recorded calories = 0★
            </div>
            <div className="space-y-1.5">
              {COMPONENT_META.map(([key, label, description]) => (
                <div key={key} className="grid grid-cols-[92px_1fr] gap-2 text-xs">
                  <span className="font-bold text-slate-800 dark:text-slate-100">{label}</span>
                  <span className="leading-relaxed text-slate-600 dark:text-slate-300">{description}</span>
                </div>
              ))}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Gamification layer only — not a diagnosis, medical clearance, or substitute for clinician judgement.
            </p>
          </div>
        </Fold>

        <div className="lg:col-span-2">
          <Fold label="Seasons">
            <div className="pmd-surface-grouped space-y-3 rounded-2xl p-4 text-slate-900 dark:text-white">
              <div className="text-[10px] font-bold uppercase tracking-[.16em] text-slate-500 dark:text-slate-400">Game systems preserved</div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['90-day seasons', 'Quarterly hard reset of visible rank so each season becomes a new campaign.'],
                  ['Hidden MMR ready', 'Separate soft-reset rating ready for fair matching without affecting health rank.'],
                  ['Promotion divisions', 'Master through Mythic use V → I divisions before advancing tier.'],
                  ['Clan star mass', 'Clan totals sum weighted stars with daily caps to reward steady participation.'],
                ].map(([title, copy]) => (
                  <div key={title} className="rounded-xl border border-black/8 bg-white/80 p-3 dark:border-white/10 dark:bg-white/[.04]">
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white">{title}</div>
                    <div className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">{copy}</div>
                  </div>
                ))}
              </div>
            </div>
          </Fold>
        </div>
      </div>
    </div>
  )
}

export default HealthPerformanceLeague
