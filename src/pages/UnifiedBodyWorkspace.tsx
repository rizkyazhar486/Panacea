import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PanaceaZoneNav } from '../components/PanaceaZoneNav'
import { OneShape } from '../components/OneShape'
import { SuperPageCapabilityRail } from '../components/SuperPageCapabilityRail'
import { PersonalBodyUnifiedSurface, PersonalBodySurfaceShown } from '../components/PersonalBodyUnifiedSurface'
import { SurfaceDepthNavigator } from '../components/SurfaceDepthNavigator'
import { hitungScrollAgarTerlihat } from '../lib/railViewport'
import { BatasKlaimKesehatan } from '../components/BatasKlaimKesehatan'
import { useOptionalStore } from '../lib/store'
import { useOptionalLongitudinalState } from '../lib/useLongitudinalState'
import { getVitals } from '../lib/healthVitals'
import { SearchableSelect } from '../components/ui/SearchableSelect'
import { AdaptiveDialog } from '../shared/adaptive/AdaptiveDialog'

const BodyComposition = lazy(() => import('./bodyhub/BodyComposition').then((m) => ({ default: m.BodyComposition })))
const BodyExposureOS = lazy(() => import('./bodyhub/BodyExposureOS').then((m) => ({ default: m.BodyExposureOS })))
const BodyToolkit = lazy(() => import('./bodyhub/BodyToolkit').then((m) => ({ default: m.BodyToolkit })))
const ShapeForming = lazy(() => import('./bodyhub/ShapeForming').then((m) => ({ default: m.ShapeForming })))
const PusatLatihan = lazy(() => import('./fitness/PusatLatihan').then((m) => ({ default: m.PusatLatihan })))
const HealthPerformanceLeague = lazy(() => import('./bodyhub/HealthPerformanceLeague').then((m) => ({ default: m.HealthPerformanceLeague })))
const PusatTubuh = lazy(() => import('./PusatTubuh').then((m) => ({ default: m.PusatTubuh })))
const PusatGizi = lazy(() => import('./bodyhub/PusatGizi').then((m) => ({ default: m.PusatGizi })))
const HealthProfile = lazy(() => import('./bodyhub/HealthProfile').then((m) => ({ default: m.HealthProfile })))
const VitaPulse = lazy(() => import('./bodyhub/VitaPulse').then((m) => ({ default: m.VitaPulse })))
const Longevity = lazy(() => import('./bodyhub/Longevity').then((m) => ({ default: m.Longevity })))
const DataLab = lazy(() => import('./bodyhub/DataLab').then((m) => ({ default: m.DataLab })))
const UniversalCompactBodyCockpit = lazy(() =>
  import('../components/bodyhub/UniversalCompactBodyCockpit').then((m) => ({ default: m.UniversalCompactBodyCockpit })),
)
const DigitalTwinScanFlow = lazy(() =>
  import('../components/scan/DigitalTwinScanFlow').then((m) => ({ default: m.DigitalTwinScanFlow })),
)
const RealityViewCockpit = lazy(() =>
  import('../components/reality-view/RealityViewCockpit').then((m) => ({ default: m.RealityViewCockpit })),
)
const LifeOrganization3DStage = lazy(() => import('./bodyhub/LifeOrganization3DStage'))

type BodyView = 'body' | 'life-continuum' | 'body-exposure' | 'reality-view' | 'twin-studio' | 'body-tools' | 'character' | 'training' | 'ranked' | 'workout' | 'recovery' | 'numbers' | 'nutrition' | 'health-data' | 'labs' | 'longevity' | 'vitapulse'
type View = { key: BodyView; label: string; short: string; component: ComponentType; childTab?: string; description: string }

// Each lens owns its main content. The Body overview owns the whole-body atlas.
const BodyAtlasStage = lazy(() => import('../app/BodyExposureAtlasRoute').then((m) => ({ default: m.BodyAtlasStage })))

const VIEWS: View[] = [
  { key: 'body', label: 'Your Body', short: 'Body', component: BodyComposition, description: 'Body composition and core metrics.' },
  { key: 'life-continuum', label: 'Life 3D (12 Levels)', short: 'Life 3D', component: LifeOrganization3DStage, description: 'Real 3D biological organization from Quantum, Atom, Molecule & Cell to Organ, Organism, Population, Ecosystem & Biosphere.' },
  { key: 'body-exposure', label: 'Deep anatomy tools', short: 'Deep anatomy', component: BodyExposureOS, description: 'Multiscale, simulation projector, imaging and organ tools around the same body.' },
  { key: 'reality-view', label: 'Reality View', short: 'Reality View', component: RealityViewCockpit, description: 'System ontology, life-stage cohorts and the time axis.' },
  { key: 'twin-studio', label: 'Twin studio', short: 'Twin studio', component: DigitalTwinScanFlow, description: 'Digital twin scan, CAD/CAE, skin, brain/OSA and statistics tools.' },
  { key: 'body-tools', label: 'Body & Skin Tools', short: 'Body Tools', component: BodyToolkit, description: 'Skin checks and body region logs.' },
  { key: 'character', label: '3D Character', short: '3D Character', component: ShapeForming, description: 'Parametric 3D twin proportions.' },
  { key: 'training', label: 'Training', short: 'Training', component: PusatLatihan, childTab: 'rencana', description: 'Plans and training progression.' },
  { key: 'ranked', label: 'Ranked Season', short: 'League', component: HealthPerformanceLeague, description: '90-day health and sport rank.' },
  { key: 'workout', label: 'Workout', short: 'Workout', component: PusatLatihan, childTab: 'sesi', description: 'Daily strength and cardio sessions.' },
  { key: 'recovery', label: 'Recovery', short: 'Recovery', component: PusatTubuh, childTab: 'pulih', description: 'Sleep and recovery readiness.' },
  { key: 'numbers', label: 'Numbers', short: 'Numbers', component: PusatTubuh, childTab: 'energi', description: 'Recorded body signals.' },
  { key: 'nutrition', label: 'Nutrition', short: 'Nutrition', component: PusatGizi, childTab: 'makan', description: 'Fuel and hydration logs.' },
  { key: 'health-data', label: 'Health Data', short: 'Data', component: HealthProfile, description: 'Wearable sync and exports.' },
  { key: 'labs', label: 'Data Lab', short: 'Lab', component: DataLab, description: 'Structured biomarker trends.' },
  { key: 'longevity', label: 'Longevity', short: 'Longevity', component: Longevity, description: 'Long-term healthspan metrics.' },
  { key: 'vitapulse', label: 'VitaPulse', short: 'VitaPulse', component: VitaPulse, description: 'Compact vitality overview.' },
]
const VALID = new Set(VIEWS.map((view) => view.key))
// The daily lenses on the one body. Deep anatomy, Reality View and the twin studio stay one choice away under
// More features: they are tools around the body, not competing first screens.
const PRIMARY_VIEW_KEYS = new Set<BodyView>(['body', 'training', 'ranked', 'recovery', 'nutrition', 'health-data'])

const BODY_DEPTH_BY_VIEW: Record<BodyView, string> = {
  body: 'today',
  'life-continuum': 'domain',
  'body-exposure': 'domain',
  'reality-view': 'domain',
  'twin-studio': 'domain',
  'body-tools': 'domain',
  character: 'domain',
  training: 'domain',
  ranked: 'domain',
  workout: 'session',
  recovery: 'domain',
  numbers: 'metric',
  nutrition: 'domain',
  'health-data': 'source',
  labs: 'sample',
  longevity: 'today',
  vitapulse: 'today',
}

const BODY_VIEW_BY_DEPTH: Record<string, BodyView> = {
  today: 'body',
  domain: 'training',
  metric: 'numbers',
  session: 'workout',
  sample: 'labs',
  source: 'health-data',
}

function Loader({ exposure = false }: { exposure?: boolean }) {
  return (
    <div className={`grid min-h-[34vh] place-items-center rounded-[28px] border text-sm font-bold ${exposure ? 'border-cyan-300/10 bg-black text-white/45' : 'border-white/10 bg-black/10 text-neutral-500'}`} role="status">
      {exposure ? 'Opening Body Exposure…' : 'Loading Your Body…'}
    </div>
  )
}

export function UnifiedBodyWorkspace() {
  const [params, setParams] = useSearchParams()
  const requested = params.get('view') as BodyView | null
  const activeKey: BodyView = requested && VALID.has(requested) ? requested : 'body'
  const active = VIEWS.find((view) => view.key === activeKey) ?? VIEWS[0]
  const Active = active.component
  const isExposure = activeKey === 'body-exposure'
  const isCharacter = activeKey === 'character'
  const showAtlas = activeKey === 'body'
  const primaryViews = VIEWS.filter((view) => PRIMARY_VIEW_KEYS.has(view.key))
  const primarySelected = PRIMARY_VIEW_KEYS.has(activeKey)
  const secondaryViews = VIEWS.filter((view) => !PRIMARY_VIEW_KEYS.has(view.key))
  const secondaryValue = secondaryViews.some((view) => view.key === activeKey) ? activeKey : ''
  const workspaceRailRef = useRef<HTMLDivElement | null>(null)
  const [infoOpen, setInfoOpen] = useState(false)
  const [focusedPrimaryKey, setFocusedPrimaryKey] = useState<BodyView | null>(null)
  const [compModalOpen, setCompModalOpen] = useState(false)
  const [toolsModalOpen, setToolsModalOpen] = useState(false)

  useLayoutEffect(() => {
    const rail = workspaceRailRef.current
    const activeTab = rail?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    if (!rail || !activeTab) return
    const railBox = rail.getBoundingClientRect()
    const itemBox = activeTab.getBoundingClientRect()
    const next = hitungScrollAgarTerlihat({
      viewportWidth: rail.clientWidth,
      scrollWidth: rail.scrollWidth,
      itemLeft: rail.scrollLeft + itemBox.left - railBox.left,
      itemWidth: itemBox.width,
      currentScrollLeft: rail.scrollLeft,
    })
    if (Math.abs(next - rail.scrollLeft) > 1) rail.scrollLeft = next
  }, [activeKey])

  function select(view: View) {
    const next = new URLSearchParams(params)
    next.set('view', view.key)
    if (view.childTab) next.set('t', view.childTab)
    else next.delete('t')
    setParams(next, { replace: true })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function selectDepth(stopId: string) {
    const targetKey = BODY_VIEW_BY_DEPTH[stopId]
    if (!targetKey) return
    const target = VIEWS.find((view) => view.key === targetKey)
    if (target) select(target)
  }

  return (
    <div className="mx-auto w-full max-w-[1580px] space-y-4 pb-10">
      <div className="lg:hidden">
        <PanaceaZoneNav />
      </div>

      {/* Apple Light/Theme-aware single-row navigation bar — keeps 3D Atlas as the 1-screen focused dark stage */}
      <section
        className="pmd-surface-card relative rounded-[20px] p-2.5 sm:px-3.5 sm:py-2.5"
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
      >
        <div className="relative min-w-0">
          {/* Keep one semantic page title without duplicating the visible
              Body Exposure identity owned by BodyExposureOS. */}
          <h1 className="sr-only">Your Body · {active.label}</h1>

          {/* Wadah scroll memegang tablist DAN pemilih "More features": pemilih bukan tab, jadi tidak boleh menjadi anak
              role="tablist" (ARIA: tablist hanya memiliki tab; axe aria-required-children). */}
          <div
            ref={workspaceRailRef}
            className={`no-scrollbar flex flex-wrap items-center justify-between gap-2 ${isExposure ? 'mt-1' : ''}`}
            data-body-workspace-rail="v1"
          >
            <div className="no-scrollbar flex min-w-0 items-center gap-2 overflow-x-auto">
              <div
                role="tablist"
                aria-label="Your Body workspace"
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setFocusedPrimaryKey(null)
                }}
                data-one-shape="aria"
                className="inline-flex shrink-0 items-center gap-1 rounded-full p-1"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  border: '1px solid var(--separator)',
                }}
              >
                <OneShape />
                {primaryViews.map((view) => {
                  const selected = activeKey === view.key
                  return (
                    <button
                      key={view.key}
                      type="button"
                      data-pmd-native="true"
                      role="tab"
                      id={`body-workspace-tab-${view.key}`}
                      aria-controls="body-workspace-panel"
                      aria-selected={selected}
                      tabIndex={(focusedPrimaryKey
                        ? focusedPrimaryKey === view.key
                        : selected || (!primarySelected && view.key === primaryViews[0]?.key)) ? 0 : -1}
                      onFocus={() => setFocusedPrimaryKey(view.key)}
                      onKeyDown={(event) => {
                        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
                        const tabs = Array.from(event.currentTarget.closest('[role="tablist"]')?.querySelectorAll<HTMLButtonElement>('button[role="tab"]') ?? [])
                        const current = tabs.indexOf(event.currentTarget)
                        if (current < 0) return
                        let next: number
                        if (event.key === 'ArrowRight') next = (current + 1) % tabs.length
                        else if (event.key === 'ArrowLeft') next = (current + tabs.length - 1) % tabs.length
                        else if (event.key === 'Home') next = 0
                        else if (event.key === 'End') next = tabs.length - 1
                        else return
                        event.preventDefault()
                        // Manual activation: heavy Body tools load only on the native
                        // Enter/Space click, not while a keyboard user explores tabs.
                        tabs[next].focus({ preventScroll: true })
                        tabs[next].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
                      }}
                      onClick={() => select(view)}
                      className="min-h-[44px] shrink-0 snap-start cursor-pointer rounded-full px-3.5 text-xs font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
                      style={
                        selected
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
                      {view.short}
                    </button>
                  )
                })}
              </div>

              <label className="shrink-0">
                <span className="sr-only">More features</span>
                <SearchableSelect
                  aria-label="More features"
                  value={secondaryValue}
                  onChange={(event) => {
                    const target = VIEWS.find((view) => view.key === event.target.value)
                    if (target) select(target)
                  }}
                  className="min-h-[40px] cursor-pointer rounded-full px-3.5 text-xs font-semibold outline-none"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--separator)',
                  }}
                >
                  <option value="">More features</option>
                  {secondaryViews.map((view) => <option key={view.key} value={view.key}>{view.short}</option>)}
                </SearchableSelect>
              </label>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {showAtlas ? (
                <>
                  <button
                    type="button"
                    data-pmd-native="true"
                    onClick={() => { setCompModalOpen(true); requestAnimationFrame(() => document.getElementById('body-composition-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }}
                    aria-expanded={compModalOpen}
                    aria-controls="body-composition-panel"
                    className="min-h-[44px] cursor-pointer rounded-full px-3 text-xs font-semibold transition hover:brightness-95"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--separator)',
                    }}
                  >
                    Composition &amp; Vitals
                  </button>
                  <button
                    type="button"
                    data-pmd-native="true"
                    onClick={() => setToolsModalOpen(true)}
                    aria-haspopup="dialog"
                    className="min-h-[44px] cursor-pointer rounded-full px-3 text-xs font-semibold transition hover:brightness-95"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--separator)',
                    }}
                  >
                    All 97 Tools
                  </button>
                </>
              ) : null}

              <button
                type="button"
                data-pmd-native="true"
                onClick={() => setInfoOpen((v) => !v)}
                aria-expanded={infoOpen}
                aria-label={`About ${active.label}`}
                title={`About ${active.label}`}
                style={{
                  width: 44,
                  minWidth: 44,
                  height: 44,
                  minHeight: 44,
                  backgroundColor: 'var(--surface-secondary)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--separator)',
                }}
                className="grid shrink-0 cursor-pointer place-items-center rounded-full text-xs font-bold transition hover:brightness-95"
              >
                <span aria-hidden>i</span>
                <span className="sr-only">About {active.label}</span>
              </button>

              <BatasKlaimKesehatan permukaan="body.workspace" />
            </div>
          </div>

          {infoOpen ? (
            <div
              className="mt-2 rounded-2xl border px-3.5 py-2.5 text-xs"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                borderColor: 'var(--separator)',
                color: 'var(--text-secondary)',
              }}
            >
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                About {active.label}
              </div>
              <p className="mt-1 leading-relaxed">{active.description}</p>
              <ol className="mt-2 grid gap-1 leading-relaxed">
                {[
                  'Open Body to explore anatomy.',
                  'Use Composition & Vitals for baseline measurements.',
                  'Open More features or All 97 Tools for specialist calculators.',
                ].map((langkah, i) => (
                  <li key={langkah} className="flex gap-2">
                    <span className="font-bold text-[#047857] dark:text-emerald-400">{i + 1}</span>
                    {langkah}
                  </li>
                ))}
              </ol>
              <div className="mt-2.5 rounded-xl bg-slate-900/95 p-1.5 dark:bg-white/[.04]">
                <SurfaceDepthNavigator
                  surface="your-body"
                  activeStopId={BODY_DEPTH_BY_VIEW[activeKey]}
                  onSelect={selectDepth}
                />
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section
        id="body-workspace-panel"
        role={primarySelected ? 'tabpanel' : 'region'}
        aria-labelledby={primarySelected ? `body-workspace-tab-${activeKey}` : undefined}
        aria-label={primarySelected ? undefined : active.label}
        tabIndex={primarySelected ? 0 : undefined}
        className="min-w-0 space-y-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        {showAtlas ? (
          <section aria-label="Body atlas" data-body-stage="v1" className="dark rounded-[24px] border border-white/[.075] bg-[#020306]">
            <Suspense fallback={<Loader exposure />}><BodyAtlasStage /></Suspense>
          </section>
        ) : isCharacter ? (
          <>
            <div className="mx-auto w-full max-w-[720px]" data-body-workspace-personal>
              <PersonalBodyUnifiedSurface compact defaultFocus="identity" shareable cameraCapture />
            </div>
            <PersonalBodySurfaceShown>
              <Suspense fallback={<Loader />}><Active /></Suspense>
            </PersonalBodySurfaceShown>
          </>
        ) : (
          <Suspense fallback={<Loader exposure={isExposure} />}><Active /></Suspense>
        )}

        {showAtlas && compModalOpen ? (
          <section id="body-composition-panel" aria-label="Body composition and recorded numbers" className="pmd-surface-card space-y-4 rounded-[24px] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="min-w-0 text-base font-extrabold text-slate-900 dark:text-white">Composition &amp; vitals</h2>
              <button type="button" data-pmd-native="true" onClick={() => setCompModalOpen(false)} className="pmd-btn-secondary min-h-[44px] shrink-0 rounded-full px-4 text-xs font-semibold">Close</button>
            </div>
            <Suspense fallback={<Loader />}><BodyComposition /></Suspense>
            <Suspense fallback={<div className="p-4 text-xs text-slate-500 dark:text-white/50">Loading cockpit…</div>}>
              <UniversalCompactBodyCockpit />
            </Suspense>
            <YourBodyDailyStrip activeKey="health-data" />
          </section>
        ) : null}

        {!showAtlas && ['training', 'ranked', 'recovery', 'nutrition', 'health-data'].includes(activeKey) && (
          <YourBodyDailyStrip activeKey={activeKey} />
        )}
      </section>

      {!showAtlas && <SuperPageCapabilityRail domain="body" initialLimit={16} />}

      {/* Modals dari Body overview — menjaga halaman Body fokus 1 layar penuh pada Atlas 3D */}

      <AdaptiveDialog
        isOpen={toolsModalOpen}
        onClose={() => setToolsModalOpen(false)}
        title="All Body Capabilities"
        subtitle="Explore body composition, training, recovery, labs & genomics"
        maxWidth="4xl"
        footer={(
          <button
            type="button"
            data-pmd-native="true"
            onClick={() => setToolsModalOpen(false)}
            className="pmd-btn-secondary w-full rounded-xl px-4 py-2 text-sm font-semibold sm:w-auto"
          >
            Done
          </button>
        )}
      >
        <SuperPageCapabilityRail domain="body" initialLimit={24} />
      </AdaptiveDialog>
    </div>
  )
}

function YourBodyDailyStrip({ activeKey }: { readonly activeKey: BodyView }) {
  const store = useOptionalStore()
  const longitudinal = useOptionalLongitudinalState()
  const [rev, setRev] = useState(0)
  useEffect(() => {
    const bump = () => setRev((x) => x + 1)
    window.addEventListener('panacea:health-updated', bump)
    window.addEventListener('panacea:body-character-updated', bump)
    window.addEventListener('storage', bump)
    return () => {
      window.removeEventListener('panacea:health-updated', bump)
      window.removeEventListener('panacea:body-character-updated', bump)
      window.removeEventListener('storage', bump)
    }
  }, [])
  const vitals = useMemo(() => {
    void rev
    return getVitals(store?.account ?? null)
  }, [store?.account, longitudinal, rev])
  const rhr = typeof vitals.restingHr === 'number' && vitals.restingHr > 0 ? Math.round(vitals.restingHr) : null
  const hrv = typeof vitals.hrvMs === 'number' && vitals.hrvMs > 0 ? Math.round(vitals.hrvMs) : null
  const sleep = typeof vitals.sleepH === 'number' && vitals.sleepH > 0 ? vitals.sleepH.toFixed(1) : null
  const steps = typeof vitals.steps === 'number' && vitals.steps > 0 ? Math.round(vitals.steps) : null
  const weight = typeof vitals.weightKg === 'number' && vitals.weightKg > 0 ? vitals.weightKg : null

  const copy =
    activeKey === 'training' ? { title: 'Daily Training Target', detail: `RHR ${rhr ?? '—'} bpm · HRV ${hrv ?? '—'} ms · Steps ${steps?.toLocaleString('en-US') ?? '—'}`, to: '/fitness-hub?view=health-data', cta: 'Sync Wearable' }
    : activeKey === 'ranked' ? { title: '90-Day League Evidence', detail: `Tracked signals: RHR ${rhr ?? '—'} · HRV ${hrv ?? '—'} · Sleep ${sleep ?? '—'} h`, to: '/fitness-hub?view=training', cta: 'Log Training' }
    : activeKey === 'recovery' ? { title: 'Autonomic Recovery Focus', detail: `HRV ${hrv ?? '—'} ms · Sleep ${sleep ?? '—'} h · Slow 0.1 Hz vagal pacing & wearable fusion ready`, to: '/body-exposure', cta: 'Open EMV & Local Hub' }
    : activeKey === 'nutrition' ? { title: 'Daily Fluid & Energy Context', detail: weight != null ? `Recorded Weight ${weight.toFixed(1)} kg · Baseline fluid ~${Math.round(weight * 30)} mL/day` : 'Enter weight on Body tab for fluid target', to: '/fitness-hub?view=body', cta: 'Update Body' }
    : { title: 'Devices', detail: `${[rhr, hrv, sleep, steps, weight].filter((x) => x != null).length}/5 signals`, to: '/body-exposure', cta: 'Open hub' }

  return (
    <div
      className="pmd-surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
    >
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#047857] dark:text-emerald-400 dark:text-emerald-400">{copy.title}</div>
        <div className="mt-0.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>{copy.detail}</div>
      </div>
      <Link
        to={copy.to}
        data-pmd-native="true"
        className="inline-flex min-h-[44px] items-center rounded-full border px-4 text-xs font-semibold text-[#047857] dark:text-emerald-400 transition hover:border-emerald-500/40"
        style={{
          backgroundColor: 'var(--surface-secondary)',
          borderColor: 'var(--separator)',
          textDecoration: 'none',
        }}
      >
        {copy.cta} →
      </Link>
    </div>
  )
}

export default UnifiedBodyWorkspace
