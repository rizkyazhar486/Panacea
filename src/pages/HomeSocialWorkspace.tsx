import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { HomeCommandDeck } from '../components/HomeCommandDeck'
import { HomeHealthBrief } from '../components/HomeHealthBrief'
import { HomeLiveWidgetRail } from '../components/HomeLiveWidgetRail'
import { HomeRecoveryVisuals } from '../components/HomeRecoveryVisuals'
import { HomeEssentialTools } from '../components/HomeEssentialTools'
import { HomeVisualLanding } from '../components/HomeVisualLanding'
import { RelWidgetRumah } from '../components/RelWidgetRumah'
import { SuperPageLauncher } from '../components/SuperPageLauncher'
import { PanaceaImageSlider } from '../components/PanaceaImageSlider'
import { ThinkingOrb } from '../components/ThinkingOrb'
import { SimpleModeInvite } from '../domains/simple-mode'
import { PanaceaZoneNav } from '../components/PanaceaZoneNav'
import { Fold, FoldGroup } from '../shared/ui/Fold'
import { WhenOpened } from '../shared/ui/WhenOpened'
import { LivingBodyHero } from '../domains/body-exposure/ui/home-hero/LivingBodyHero'
import { IconGauge, IconHome, IconSearch, IconSparkle } from '../components/ui/icons'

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

const HOME_TABS: ReadonlyArray<{ id: HomeTab; label: string; Icon: typeof IconHome }> = [
  { id: 'overview', label: 'Overview', Icon: IconHome },
  { id: 'tools', label: 'Tools', Icon: IconGauge },
  { id: 'explore', label: 'Explore', Icon: IconSearch },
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
    <div className="panacea-liquid-home mx-auto w-full max-w-7xl pb-24 lg:pb-2">
      {/* Mobile & tablet top segmented zone nav (< 1024px) paired cleanly with Simple view */}
      <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between lg:hidden">
        <PanaceaZoneNav />
        {activeKey === 'home' && (
          <div className="flex items-center justify-between gap-2 px-0.5 sm:justify-end">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 sm:hidden">
              {HOME_TABS.find((t) => t.id === activeTab)?.label ?? 'Overview'}
            </span>
            <SimpleModeInvite />
          </div>
        )}
      </div>

      {activeKey === 'home' ? (
        <div className="panacea-human-home">
          {/* Desktop Apple Segmented Switcher (non-sticky on 1-screen Overview so pills never overlap LIVE or Connect; sticky frosted bar on Tools/Explore) */}
          <div
            className={`hidden flex-wrap items-center justify-between gap-2.5 lg:flex ${
              activeTab === 'overview'
                ? ''
                : 'lg:sticky lg:top-0 lg:z-20 lg:border-b lg:border-black/5 lg:bg-[#f4faf6]/90 lg:py-2 lg:backdrop-blur-md dark:lg:border-white/10 dark:lg:bg-[#05080c]/90'
            }`}
            data-pmd-unclamped="true"
            data-pmd-liquid="off"
          >
            <nav
              aria-label="Home sections"
              className="pmd-surface-glass hidden items-center gap-1 rounded-full p-1 shadow-xs lg:inline-flex"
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
                    className="min-h-[36px] cursor-pointer rounded-full px-4 text-xs font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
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

            <div className="ml-auto flex flex-wrap items-center gap-2">
              {activeTab !== 'tools' && (
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setQuickToolsOpen(true)}
                  className="hidden min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition hover:brightness-95 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 lg:inline-flex"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--separator)',
                    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
                  }}
                >
                  <IconSparkle size={14} className="text-[#00a857]" />
                  <span>Quick Tools</span>
                </button>
              )}
              <SimpleModeInvite />
            </div>
          </div>

          {/* TAB 1: Overview — 1-Screen Zero-Scroll Apple Cockpit (Full-Height 3D Body Left | Vitals + Actions + Compact Spaces Right) */}
          <div className={activeTab === 'overview' ? 'block' : 'hidden'}>
            <div className="grid grid-cols-1 items-stretch gap-3 lg:min-h-[calc(100dvh-142px)] lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-6">
                <LivingBodyHero />
              </div>

              <div className="flex min-w-0 flex-col justify-between gap-2.5 lg:col-span-6">
                <HomeHealthBrief />
                <div className="space-y-1.5">
                  <HomeVisualLanding />
                  <HomeEssentialTools />
                </div>
                <SuperPageLauncher />
              </div>
            </div>
          </div>

          {/* TAB 3 (Tools: Recovery + Widgets + Live 33 + Stories) & TAB 4 (Explore: 195+ Spotlight) */}
          <div
            ref={secondaryHostRef}
            className={activeTab === 'tools' || activeTab === 'explore' ? 'space-y-3.5' : 'hidden'}
          >
            <div className={activeTab === 'tools' ? 'block' : 'hidden'}>
              <HomeRecoveryVisuals />
            </div>

            <FoldGroup name="home-secondary">
              <div className="pmd-fold-dock">
                <div className={activeTab === 'tools' ? 'contents' : 'hidden'}>
                  <Fold label="Widgets" subtitle="Tools">
                    <RelWidgetRumah />
                  </Fold>
                  <Fold label="Live" subtitle="Vitals">
                    <HomeLiveWidgetRail />
                  </Fold>
                  <Fold label="Stories" subtitle="Insights">
                    {/* Six organ photos: fetched when the fold is opened, not on every Home visit. */}
                    <WhenOpened>
                      <PanaceaImageSlider />
                    </WhenOpened>
                  </Fold>
                </div>
                <div className={activeTab === 'explore' ? 'w-full pmd-explore-stage' : 'hidden'}>
                  <Fold label="Deck" subtitle="Commands">
                    <HomeCommandDeck />
                  </Fold>
                </div>
              </div>
            </FoldGroup>
          </div>

          {/* Mobile iPhone Bottom Tab Pill (< 1024px) — portaled to document.body so container-type on .pmd-page-stage cannot trap fixed positioning */}
          {typeof document !== 'undefined' &&
            createPortal(
              <nav
                aria-label="iPhone home navigation"
                data-pmd-unclamped="true"
                className="pmd-surface-glass fixed inset-x-3 bottom-[max(10px,env(safe-area-inset-bottom))] z-40 grid grid-cols-4 items-center gap-1 rounded-[24px] p-1.5 lg:hidden"
                style={{
                  border: '1px solid var(--separator)',
                  boxShadow: '0 10px 28px rgba(15, 23, 42, 0.14)',
                }}
              >
                {HOME_TABS.map(({ id, label, Icon }) => {
                  const active = activeTab === id
                  return (
                    <button
                      key={`mobile-tab-${id}`}
                      type="button"
                      data-pmd-native="true"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => selectTab(id)}
                      className="flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 py-1 text-[10px] font-semibold transition-colors focus:outline-none"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--surface-primary)',
                              color: 'var(--accent-brand)',
                              border: '1px solid var(--separator)',
                              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                            }
                          : {
                              backgroundColor: 'transparent',
                              color: 'var(--text-secondary)',
                              border: '1px solid transparent',
                            }
                      }
                    >
                      <Icon size={17} />
                      <span className="truncate">{id === 'overview' ? 'Home' : label}</span>
                    </button>
                  )
                })}
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setQuickToolsOpen(true)}
                  className="flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[18px] border border-transparent bg-transparent px-1 py-1 text-[10px] font-semibold transition-colors focus:outline-none"
                  style={{ color: quickToolsOpen ? 'var(--accent-brand)' : 'var(--text-secondary)' }}
                >
                  <IconSparkle size={17} />
                  <span className="truncate">Quick</span>
                </button>
              </nav>,
              document.body,
            )}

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
