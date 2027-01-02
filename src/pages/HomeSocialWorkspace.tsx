import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from 'react'
import { useSearchParams } from 'react-router-dom'
import { HomeHealthBrief } from '../components/HomeHealthBrief'
import { HomePriorityNow } from '../components/dashboard/HomePriorityNow'
import { HomeEssentialTools } from '../components/HomeEssentialTools'
import { HomeVisualLanding } from '../components/HomeVisualLanding'
import { SuperPageLauncher } from '../components/SuperPageLauncher'
import { HomeRoleEntry } from '../components/dashboard/HomeRoleEntry'
import { ThinkingOrb } from '../components/ThinkingOrb'
import { SimpleModeInvite } from '../domains/simple-mode'
import { Fold, FoldGroup } from '../shared/ui/Fold'
import { WhenOpened } from '../shared/ui/WhenOpened'
import { LivingBodyHero } from '../domains/body-exposure/ui/home-hero/LivingBodyHero'
import { IconSparkle } from '../components/ui/icons'

const HomeCommandDeck = lazy(() =>
  import('../components/HomeCommandDeck').then((m) => ({ default: m.HomeCommandDeck })),
)
const HomeLiveWidgetRail = lazy(() =>
  import('../components/HomeLiveWidgetRail').then((m) => ({ default: m.HomeLiveWidgetRail })),
)
const HomeRecoveryVisuals = lazy(() =>
  import('../components/HomeRecoveryVisuals').then((m) => ({ default: m.HomeRecoveryVisuals })),
)
const RelWidgetRumah = lazy(() =>
  import('../components/RelWidgetRumah').then((m) => ({ default: m.RelWidgetRumah })),
)
const PanaceaImageSlider = lazy(() =>
  import('../components/PanaceaImageSlider').then((m) => ({ default: m.PanaceaImageSlider })),
)

const QuickToolsDialog = lazy(() =>
  import('../components/dashboard/QuickToolsDialog').then((m) => ({ default: m.QuickToolsDialog })),
)

const Feed = lazy(() => import('./social/Feed'))
const Community = lazy(() => import('./social/Community').then((m) => ({ default: m.Community })))
const ClubHub = lazy(() => import('./social/ClubHub').then((m) => ({ default: m.ClubHub })))
const MoneyHub = lazy(() => import('./finance/MoneyHub').then((m) => ({ default: m.MoneyHub })))
const Markets = lazy(() => import('./finance/Markets').then((m) => ({ default: m.Markets })))
const SportsScores = lazy(() => import('./SportsScores').then((m) => ({ default: m.SportsScores })))
const ReligionWorkspace = lazy(() => import('./ReligionWorkspace').then((m) => ({ default: m.ReligionWorkspace })))
const MedStudyHub = lazy(() => import('./MedStudyHub').then((m) => ({ default: m.MedStudyHub })))
const ForYouHub = lazy(() => import('./social/ForYouHub').then((m) => ({ default: m.ForYouHub })))

type LegacyViewKey = 'social' | 'community' | 'clubs' | 'finance' | 'markets' | 'scores' | 'religion' | 'learn'
type HomeView = 'home' | 'for-you' | LegacyViewKey
type View = { key: LegacyViewKey; label: string; component: ComponentType }
type HomeTab = 'overview' | 'tools' | 'explore'

const HOME_TABS: ReadonlyArray<{ id: HomeTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'tools', label: 'Tools' },
  { id: 'explore', label: 'Explore' },
]

const LEGACY_VIEWS: View[] = [
  { key: 'social', label: 'Social', component: Feed },
  { key: 'community', label: 'Community', component: Community },
  { key: 'clubs', label: 'Club Hub', component: ClubHub },
  { key: 'finance', label: 'Finance', component: MoneyHub },
  { key: 'markets', label: 'Markets', component: Markets },
  { key: 'scores', label: 'Scores', component: SportsScores },
  { key: 'religion', label: 'Faith', component: ReligionWorkspace },
  { key: 'learn', label: 'Learn', component: MedStudyHub },
]

const LEGACY_VALID = new Set(LEGACY_VIEWS.map((view) => view.key))

function isHomeTab(v: string | null): v is HomeTab {
  return v === 'overview' || v === 'tools' || v === 'explore'
}

// Matches the existing lg:grid/visibility boundary. A hidden mobile atlas should
// not mount its SVG/table/geometry observers or fetch reference geometry until
// the user opens it, but an already viewed atlas must retain its selected system
// and decoded image when switching Home tabs (including offline reopening).
const desktopHomeQuery = '(min-width: 1024px)'
function desktopHomeSnapshot() {
  return typeof window !== 'undefined' &&
    (typeof window.matchMedia === 'function' ? window.matchMedia(desktopHomeQuery).matches : window.innerWidth >= 1024)
}
function subscribeDesktopHome(listener: () => void) {
  if (typeof window.matchMedia !== 'function') {
    window.addEventListener('resize', listener)
    return () => window.removeEventListener('resize', listener)
  }
  const query = window.matchMedia(desktopHomeQuery)
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', listener)
    return () => query.removeEventListener('change', listener)
  }
  query.addListener(listener)
  return () => query.removeListener(listener)
}

function Loader() {
  return (
    <div className="grid min-h-[24vh] place-items-center border-y border-white/10 text-xs font-black text-white/50">
      <ThinkingOrb label="Loading space" size={20} />
    </div>
  )
}

export function HomeSocialWorkspace() {
  const [params, setParams] = useSearchParams()
  const requested = params.get('t') as HomeView | null
  const activeKey: HomeView = requested === 'for-you' || (requested && LEGACY_VALID.has(requested as LegacyViewKey)) ? requested : 'home'
  const legacy = LEGACY_VIEWS.find((view) => view.key === activeKey)
  const LegacyActive = legacy?.component

  const rawTab = params.get('tab')
  const activeTab: HomeTab = isHomeTab(rawTab) ? rawTab : 'overview'
  const [mobileOverviewMode, setMobileOverviewMode] = useState<'summary' | 'body3d'>('summary')
  const desktopHome = useSyncExternalStore(subscribeDesktopHome, desktopHomeSnapshot, () => false)
  const atlasVisible = activeKey === 'home' && activeTab === 'overview' && (desktopHome || mobileOverviewMode === 'body3d')
  const [atlasVisited, setAtlasVisited] = useState(atlasVisible)
  const [toolsVisited, setToolsVisited] = useState(activeKey === 'home' && activeTab === 'tools')
  useEffect(() => {
    if (activeKey !== 'home') {
      setAtlasVisited(false)
      setToolsVisited(false)
    } else {
      if (atlasVisible) setAtlasVisited(true)
      if (activeTab === 'tools') setToolsVisited(true)
    }
  }, [activeKey, activeTab, atlasVisible])
  const [quickToolsOpen, setQuickToolsOpen] = useState(false)
  const secondaryHostRef = useRef<HTMLDivElement>(null)

  const selectTab = (next: HomeTab) => {
    const updated = new URLSearchParams(params)
    updated.delete('t')
    if (next === 'overview') updated.delete('tab')
    else updated.set('tab', next)
    setParams(updated)
  }

  // When navigating directly to Tools or Explore tabs, auto-open the relevant Fold
  // panel cleanly so users never land on a collapsed wall of closed accordions.
  useEffect(() => {
    const host = secondaryHostRef.current
    if (!host) return
    const folds = [...host.querySelectorAll<HTMLDetailsElement>('details.fold')]
    if (!folds.length) return

    if (activeTab === 'explore') {
      const deckFold = folds[3]
      folds.forEach((d) => { d.open = d === deckFold })
    } else if (activeTab === 'tools') {
      const toolFolds = folds.slice(0, 3)
      if (!toolFolds.some((d) => d.open)) {
        folds.forEach((d, idx) => { d.open = idx === 0 })
      }
    }
  }, [activeTab])

  return (
    <div className="panacea-liquid-home mx-auto w-full max-w-7xl pb-24 md:pb-6 lg:pb-2">
      {activeKey === 'home' ? (
        <div className="panacea-human-home">
          {/* Unified Segmented Switcher (Desktop & Mobile): Overview · Tools · Explore */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 ${
              activeTab === 'overview'
                ? ''
                : 'sticky top-0 z-20 border-b border-black/5 bg-[#f4faf6]/90 py-2 backdrop-blur-md dark:border-white/10 dark:bg-[#05080c]/90'
            }`}
            data-pmd-unclamped="true"
            data-pmd-liquid="off"
          >
            <nav
              aria-label="Home sections"
              className="pmd-surface-glass inline-flex items-center gap-1 rounded-full p-1 shadow-xs"
              style={{
                border: '1px solid var(--separator)',
              }}
            >
              {HOME_TABS.map(({ id, label }) => {
                const active = activeTab === id
                return (
                  <button
                    key={id}
                    type="button"
                    data-pmd-native="true"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => selectTab(id)}
                    className="min-h-[44px] cursor-pointer rounded-full px-3.5 text-xs font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 sm:px-4"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--surface-primary)',
                            color: 'var(--text-primary)',
                            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                            border: '1px solid var(--separator)',
                          }
                        : {
                            backgroundColor: 'transparent',
                            color: 'var(--text-secondary)',
                            border: '1px solid transparent',
                          }
                    }
                  >
                    {label}
                  </button>
                )
              })}
            </nav>

            <div className="ml-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
              {activeTab !== 'tools' && (
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setQuickToolsOpen(true)}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition hover:brightness-95 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 sm:min-h-[40px] sm:px-3.5"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--separator)',
                    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
                  }}
                >
                  <IconSparkle size={14} className="text-[#047857]" />
                  <span className="hidden sm:inline">Quick Tools</span>
                  <span className="sm:hidden">Quick</span>
                </button>
              )}
              <SimpleModeInvite />
            </div>
          </div>

          {activeTab === 'overview' && (
            <div className="flex items-center justify-between gap-2 lg:hidden">
              <div className="pmd-surface-grouped inline-flex items-center gap-1 rounded-full p-1" role="group" aria-label="Mobile overview mode">
                <button
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={mobileOverviewMode === 'summary'}
                  onClick={() => setMobileOverviewMode('summary')}
                  className={`min-h-[32px] rounded-full px-3 text-xs font-bold transition ${
                    mobileOverviewMode === 'summary'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                      : 'bg-transparent text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Summary
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={mobileOverviewMode === 'body3d'}
                  onClick={() => setMobileOverviewMode('body3d')}
                  className={`min-h-[32px] rounded-full px-3 text-xs font-bold transition ${
                    mobileOverviewMode === 'body3d'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                      : 'bg-transparent text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Body
                </button>
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {mobileOverviewMode === 'summary' ? 'Today & Spaces' : 'Body overview'}
              </span>
            </div>
          )}

          {/* TAB 1: Overview — 1-Screen Zero-Scroll Apple Cockpit (Full-Height 3D Body Left | Vitals + Actions + Compact Spaces Right; 2 focused modes on Mobile) */}
          <div className={activeTab === 'overview' ? 'block' : 'hidden'}>
            <div className="grid grid-cols-1 items-stretch gap-3 lg:min-h-[calc(100dvh-142px)] lg:grid-cols-12">
              <div className={`min-w-0 lg:col-span-6 ${mobileOverviewMode === 'body3d' ? 'block' : 'hidden lg:block'}`}>
                <div className="mb-2 flex items-center justify-between gap-2 lg:hidden">
                  <button
                    type="button"
                    data-pmd-native="true"
                    onClick={() => setMobileOverviewMode('summary')}
                    className="pmd-btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 text-xs font-bold"
                  >
                    ← Back to Summary
                  </button>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Body overview</span>
                </div>
                {(atlasVisible || atlasVisited) && <LivingBodyHero />}
              </div>

              <div className={`min-w-0 flex-col justify-between gap-2.5 lg:col-span-6 ${mobileOverviewMode === 'summary' ? 'flex' : 'hidden lg:flex'}`}>
                {/* Opens the body overview on phones. Plain wording: the body is reference anatomy and its values are
                    simulated, so nothing here may read as a live measurement of the user. */}
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setMobileOverviewMode('body3d')}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition lg:hidden"
                  style={{ borderColor: 'var(--separator-strong)', background: 'var(--surface-primary)', color: 'var(--text-primary)' }}
                >
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold">Body overview</span>
                    <span className="mt-0.5 block truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>Reference anatomy · simulated resting values</span>
                  </span>
                  <span className="shrink-0 text-[12px] font-semibold" style={{ color: 'var(--accent-brand)' }}>View →</span>
                </button>
                <HomeHealthBrief />
                <HomePriorityNow />
                <div className="space-y-1.5">
                  <HomeVisualLanding />
                  <HomeEssentialTools />
                </div>
                <SuperPageLauncher />
                <HomeRoleEntry />
              </div>
            </div>
          </div>

          {/* TAB 3 (Tools: Recovery + Widgets + Live 33 + Stories) & TAB 4 (Explore: 195+ Spotlight) */}
          <div
            ref={secondaryHostRef}
            className={activeTab === 'tools' || activeTab === 'explore' ? 'space-y-3.5' : 'hidden'}
          >
            <div className={activeTab === 'tools' ? 'block' : 'hidden'}>
              {(activeTab === 'tools' || toolsVisited) && (
                <Suspense fallback={null}>
                  <HomeRecoveryVisuals />
                </Suspense>
              )}
            </div>

            <FoldGroup name="home-secondary">
              <div className="pmd-fold-dock">
                <div className={activeTab === 'tools' ? 'contents' : 'hidden'}>
                  <Fold label="Widgets" subtitle="Tools">
                    <WhenOpened>
                      <Suspense fallback={null}><RelWidgetRumah /></Suspense>
                    </WhenOpened>
                  </Fold>
                  <Fold label="Live" subtitle="Vitals">
                    <WhenOpened>
                      <Suspense fallback={null}><HomeLiveWidgetRail /></Suspense>
                    </WhenOpened>
                  </Fold>
                  <Fold label="Stories" subtitle="Insights">
                    {/* Six organ photos: fetched when the fold is opened, not on every Home visit. */}
                    <WhenOpened>
                      <Suspense fallback={null}>
                        <PanaceaImageSlider />
                      </Suspense>
                    </WhenOpened>
                  </Fold>
                </div>
                <div className={activeTab === 'explore' ? 'w-full pmd-explore-stage' : 'hidden'}>
                  <Fold label="Deck" subtitle="Commands">
                    <WhenOpened>
                      <Suspense fallback={null}><HomeCommandDeck /></Suspense>
                    </WhenOpened>
                  </Fold>
                </div>
              </div>
            </FoldGroup>
          </div>

          {/* Apple Control Center / Sheet Popup for Quick Tools */}
          {quickToolsOpen && (
            <Suspense fallback={null}>
              <QuickToolsDialog open={quickToolsOpen} onClose={() => setQuickToolsOpen(false)} />
            </Suspense>
          )}
        </div>
      ) : activeKey === 'for-you' ? (
        <Suspense fallback={<Loader />}><ForYouHub /></Suspense>
      ) : LegacyActive ? (
        <section aria-label={legacy?.label ?? 'Home space'} className="min-w-0">
          <Suspense fallback={<Loader />}><LegacyActive /></Suspense>
        </section>
      ) : null}
    </div>
  )
}

export default HomeSocialWorkspace
