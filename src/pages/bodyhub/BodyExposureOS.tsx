import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { BodySystemId } from '../../lib/bodySystemSourceWave'
import type { SimulationDomain } from './UnifiedHumanSimulationProjector'
import { BodyExposurePatientOverlay } from '../../components/BodyExposurePatientOverlay'
import { SinyalPribadiDiTubuh } from '../../components/SinyalPribadiDiTubuh'
import { BodyExplorer } from './BodyExplorer'
import { hitungScrollAgarTerlihat } from '../../lib/railViewport'
import '../bodyExposureOS.css'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { loadBodyExposureLocalHub } from '../../domains/body-exposure'
import { Fold } from '../../shared/ui/Fold'

const UnifiedHumanSimulationProjector = lazy(() => import('./UnifiedHumanSimulationProjector'))
const PanelKoplingMultiSkala = lazy(() => import('../../components/digital-twin/PanelKoplingMultiSkala'))
const PanelUbiquitin = lazy(() => import('../../components/digital-twin/PanelUbiquitin'))
const BodyExposureLocalHub = lazy(loadBodyExposureLocalHub)

type ExposureMode = 'identity' | 'atlas' | 'localization' | 'physiology' | 'imaging' | 'endoscopy' | 'surgery' | 'molecular' | 'clinical'

type Mode = {
  key: ExposureMode
  label: string
  projectorDomain: SimulationDomain
  description: string
}

const MODES: Mode[] = [
  { key: 'identity', label: 'My Body', projectorDomain: 'personal-avatar', description: 'Scan or review your personal outer-body identity while the source-backed anatomy remains visible in the same projector.' },
  { key: 'atlas', label: 'Atlas', projectorDomain: 'anatomy', description: 'Whole-body layers, exact source structures and surface-to-depth exploration.' },
  { key: 'localization', label: 'Localize', projectorDomain: 'localization', description: 'Relate neurological findings to tract crossings, cranial nerve level and lesion side.' },
  { key: 'physiology', label: 'Physiology', projectorDomain: 'physiology', description: 'Connect anatomy to organ function, motion and reference physiology.' },
  { key: 'imaging', label: 'Imaging', projectorDomain: 'imaging', description: 'Move between anatomy, CT windows, DICOM context and volumetric reconstruction.' },
  { key: 'endoscopy', label: 'Scope', projectorDomain: 'endoscopy', description: 'Navigate a simulated endoluminal view with the anatomy route kept visible.' },
  { key: 'surgery', label: 'Surgery', projectorDomain: 'surgery', description: 'Explore operative approaches as ordered tissue and anatomical layers.' },
  { key: 'molecular', label: 'Micro → Gene', projectorDomain: 'cell', description: 'Descend from organs into tissue, cells, organelles, molecular pathways and genome.' },
  { key: 'clinical', label: 'Clinical', projectorDomain: 'pathophysiology', description: 'Relate the selected body context to disease mechanisms and clinically oriented learning.' },
]

const LIQUID_ACTIONS_ROOT_CLASS = 'pmd-liquid-actions-v45'
const BODY_EXPOSURE_ROOT_CLASS = 'pmd-body-exposure-active'

const DOMAIN_ALIASES: Record<string, SimulationDomain> = {
  'personal-avatar': 'personal-avatar',
  anatomy: 'anatomy',
  localization: 'localization',
  physiology: 'physiology',
  pathophysiology: 'pathophysiology',
  imaging: 'imaging',
  endoscopy: 'endoscopy',
  biomechanics: 'biomechanics',
  cell: 'cell',
  genome: 'genome',
  surgery: 'surgery',
  'robotics-anesthesia': 'robotics-anesthesia',
  robotics: 'robotics-anesthesia',
  anesthesia: 'robotics-anesthesia',
  'quantum-element': 'quantum-element',
  quantum: 'quantum-element',
  elements: 'quantum-element',
  pharmacology: 'pharmacology',
  drugs: 'pharmacology',
  'life-continuum': 'life-continuum',
  life: 'life-continuum',
  ecosystem: 'life-continuum',
  biosphere: 'life-continuum',
}

function resolveExposureMode(value: string | null): ExposureMode | null {
  if (!value) return null
  return MODES.some((mode) => mode.key === value) ? (value as ExposureMode) : null
}

function modeForDomain(domain: SimulationDomain): ExposureMode {
  return domain === 'personal-avatar' ? 'identity'
    : domain === 'localization' ? 'localization'
    : domain === 'physiology' || domain === 'biomechanics' ? 'physiology'
    : domain === 'imaging' ? 'imaging'
    : domain === 'endoscopy' ? 'endoscopy'
    : domain === 'surgery' || domain === 'robotics-anesthesia' ? 'surgery'
    : domain === 'cell' || domain === 'genome' || domain === 'quantum-element' || domain === 'life-continuum' ? 'molecular'
    : domain === 'pathophysiology' || domain === 'pharmacology' ? 'clinical'
    : 'atlas'
}

function resolveRequestedDomain(params: URLSearchParams): SimulationDomain | null {
  const direct = params.get('domain') ?? params.get('mode')
  if (direct && DOMAIN_ALIASES[direct]) return DOMAIN_ALIASES[direct]
  const mode = resolveExposureMode(params.get('mode'))
  if (!mode) return null
  return MODES.find((m) => m.key === mode)?.projectorDomain ?? null
}

export function BodyExposureOS() {
  const [searchParams] = useSearchParams()
  const rootRef = useRef<HTMLElement | null>(null)
  const systemsRef = useRef<HTMLDivElement | null>(null)
  const modeRailRef = useRef<HTMLElement | null>(null)
  const [requestedDomain, setRequestedDomain] = useState<SimulationDomain>(
    () => resolveRequestedDomain(searchParams) ?? 'personal-avatar',
  )
  const [activeMode, setActiveMode] = useState<ExposureMode>(() => {
    const requestedDom = resolveRequestedDomain(searchParams)
    if (requestedDom && !resolveExposureMode(searchParams.get('mode'))) return modeForDomain(requestedDom)
    return resolveExposureMode(searchParams.get('mode')) ?? 'identity'
  })
  const [immersive, setImmersive] = useState(false)
  const [selectedBodySystemId, setSelectedBodySystemId] = useState<BodySystemId>('cardiovascular')
  const [strukturDiminta, setStrukturDiminta] = useState<{ name: string; nonce: number } | null>(null)

  useEffect(() => {
    const requestedDom = resolveRequestedDomain(searchParams)
    if (requestedDom) {
      setRequestedDomain(requestedDom)
      setActiveMode(resolveExposureMode(searchParams.get('mode')) ?? modeForDomain(requestedDom))
    }
  }, [searchParams])

  useEffect(() => {
    const syncFullscreen = () => setImmersive(document.fullscreenElement === rootRef.current)
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => document.removeEventListener('fullscreenchange', syncFullscreen)
  }, [])

  useLayoutEffect(() => {
    // Body Exposure owns a dense anatomy/physiology interaction model. The later
    // global liquid-action material pass overrides those controls through an
    // html-level selector. Suspend it before first paint and keep it suspended
    // while mounted, even if a global runtime tries to re-assert the class.
    const html = document.documentElement
    let restoreLiquidActions = html.classList.contains(LIQUID_ACTIONS_ROOT_CLASS)

    const suppressGlobalControlSkin = () => {
      if (!html.classList.contains(LIQUID_ACTIONS_ROOT_CLASS)) return
      restoreLiquidActions = true
      html.classList.remove(LIQUID_ACTIONS_ROOT_CLASS)
    }

    html.classList.add(BODY_EXPOSURE_ROOT_CLASS)
    suppressGlobalControlSkin()

    const classObserver = new MutationObserver(suppressGlobalControlSkin)
    classObserver.observe(html, { attributes: true, attributeFilter: ['class'] })

    return () => {
      classObserver.disconnect()
      html.classList.remove(BODY_EXPOSURE_ROOT_CLASS)
      if (restoreLiquidActions) html.classList.add(LIQUID_ACTIONS_ROOT_CLASS)
    }
  }, [])

  useLayoutEffect(() => {
    const rail = modeRailRef.current
    const active = rail?.querySelector<HTMLElement>('[data-body-exposure-mode-active="true"]')
    if (!rail || !active) return
    const railBox = rail.getBoundingClientRect()
    const itemBox = active.getBoundingClientRect()
    const next = hitungScrollAgarTerlihat({
      viewportWidth: rail.clientWidth,
      scrollWidth: rail.scrollWidth,
      itemLeft: rail.scrollLeft + itemBox.left - railBox.left,
      itemWidth: itemBox.width,
      currentScrollLeft: rail.scrollLeft,
    })
    if (Math.abs(next - rail.scrollLeft) > 1) rail.scrollLeft = next
  }, [activeMode])

  function openPanel(mode: Mode) {
    setActiveMode(mode.key)
    setRequestedDomain(mode.projectorDomain)
    systemsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function syncModeFromProjector(domain: SimulationDomain) {
    setRequestedDomain(domain)
    setActiveMode(modeForDomain(domain))
  }

  function openSystemAtlas() {
    setActiveMode('atlas')
    setRequestedDomain('anatomy')
    systemsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function toggleImmersive() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await rootRef.current?.requestFullscreen()
    } catch {
      // Fullscreen is progressive enhancement. Body Exposure remains fully usable when a browser blocks it.
    }
  }

  const currentMode = MODES.find((mode) => mode.key === activeMode) ?? MODES[0]
  const current = { ...currentMode, projectorDomain: requestedDomain }

  return (
    <section
      ref={rootRef}
      className="body-exposure-os"
      aria-labelledby="body-exposure-os-title"
      data-pmd-body-exposure="true"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
    >
      <div className="body-exposure-os__ambient" aria-hidden />

      <header className="body-exposure-os__glass relative z-[2] overflow-hidden rounded-[24px] border border-white/10 p-3 sm:p-4">
        <div className="pointer-events-none absolute inset-x-[18%] -top-24 h-40 rounded-full bg-cyan-400/10 blur-3xl" aria-hidden />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-[9px] font-black uppercase tracking-[.22em] text-cyan-200/75">Body Exposure</div>
            <h2 id="body-exposure-os-title" className="mt-1 text-xl font-black tracking-[-.035em] text-white sm:text-2xl">
              Your body. Every scale.
            </h2>
            <BatasKlaimKesehatan permukaan="body.exposure-os" className="mt-2 text-[11px] leading-snug text-white/55" />
            <p className="mt-1 truncate text-[10px] font-bold text-white/42 sm:text-[11px]">
              You → anatomy → function → imaging → micro
            </p>
          </div>

          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={openSystemAtlas}
              aria-label="Explore 11 systems · one simulation projector"
              className="min-h-[44px] rounded-full border border-cyan-300/22 bg-cyan-300/[.08] px-4 text-[11px] font-black text-cyan-100 transition hover:bg-cyan-300/[.13] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
            >
              Explore 11 systems
            </button>
            <button
              type="button"
              onClick={toggleImmersive}
              className="min-h-[44px] rounded-full border border-white/10 bg-white/[.045] px-4 text-[11px] font-black text-white/72 transition hover:bg-white/[.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              {immersive ? 'Exit' : 'Immersive'}
            </button>
          </div>
        </div>
      </header>

      <nav
        ref={modeRailRef}
        className="body-exposure-os__dock relative z-[3] mt-3 overflow-x-auto rounded-[22px] border border-white/[.08] bg-black/55 p-1.5 backdrop-blur-2xl"
        aria-label="Body Exposure modes"
        data-body-exposure-mode-rail="v1"
      >
        <div className="flex min-w-max gap-1.5">
          {MODES.map((mode) => {
            const active = mode.key === activeMode
            return (
              <button
                key={mode.key}
                type="button"
                aria-pressed={active}
                data-body-exposure-mode-active={String(active)}
                onClick={() => openPanel(mode)}
                className={`min-h-[42px] rounded-[16px] border px-4 text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60 ${
                  active
                    ? 'border-white bg-white text-black shadow-sm'
                    : 'border-transparent bg-transparent text-white/45 hover:border-white/[.08] hover:bg-white/[.04] hover:text-white/80'
                }`}
              >
                {mode.label}
              </button>
            )
          })}
        </div>
      </nav>

      <div className="relative z-[2] mt-2 flex items-center justify-between gap-3 px-1 text-[10px] font-bold text-white/40" aria-live="polite">
        <span><span className="text-cyan-200/80">{current.label}</span> · {current.description}</span>
        <span className="hidden shrink-0 sm:inline">Educational atlas · not a patient-specific diagnosis</span>
      </div>

      <div ref={systemsRef} className="relative z-[2] mt-3 scroll-mt-4">
        <BodyExposurePatientOverlay selectedSystemId={selectedBodySystemId} onClinicalView={() => { setActiveMode('clinical'); setRequestedDomain('pathophysiology') }} onShowStructure={(s) => { setSelectedBodySystemId(s.systemId); setStrukturDiminta((k) => ({ name: s.name, nonce: (k?.nonce ?? 0) + 1 })) }} />
        <SinyalPribadiDiTubuh selectedSystemId={selectedBodySystemId} onSelectSystem={setSelectedBodySystemId} />
        <Suspense fallback={<div className="grid min-h-56 place-items-center rounded-[28px] border border-white/[.08] bg-black/35 text-xs font-bold text-white/35">Loading unified human simulation projector…</div>}>
          <UnifiedHumanSimulationProjector
            selectedSystemId={selectedBodySystemId}
            onSystemChange={setSelectedBodySystemId}
            requestedDomain={current.projectorDomain}
            onDomainChange={syncModeFromProjector}
            requestedStructure={strukturDiminta}
          />
        </Suspense>
      </div>

      {/* Closed by default: the hub is a tool, not the first thing on this page (legibility ratchet counts open text). */}
      <details style={{ borderColor: 'rgba(0, 191, 99, 0.28)' }} className="relative z-[2] mt-3 overflow-hidden rounded-[28px] border bg-black/35">
        <summary className="flex min-h-[54px] cursor-pointer list-none items-center justify-between gap-3 px-4 text-xs font-black text-white/80 transition hover:text-white">
          <span>Devices · Vitality · QR &amp; Barcode</span>
        </summary>
        <div className="border-t border-white/[.08] p-2 sm:p-3">
          <Suspense fallback={<div className="grid min-h-32 place-items-center text-xs font-bold text-white/40">Loading wearable hub…</div>}>
            <BodyExposureLocalHub />
          </Suspense>
        </div>
      </details>

      <Fold label="Multiscale" className="relative z-[2] mt-3">
        <Suspense fallback={null}>
          <PanelKoplingMultiSkala />
        </Suspense>
        <div className="mt-3">
          <Suspense fallback={null}>
            <PanelUbiquitin />
          </Suspense>
        </div>
      </Fold>

      <details className="body-exposure-os__labs relative z-[1] mt-3 overflow-hidden rounded-[28px] border border-white/[.08] bg-black/35">
        <summary className="flex min-h-[54px] cursor-pointer list-none items-center justify-between gap-3 px-4 text-xs font-black text-white/65 transition hover:text-white">
          <span>Deep reference labs</span>
          <span className="text-[9px] font-bold uppercase tracking-[.14em] text-white/30">all existing tools preserved · open on demand</span>
        </summary>
        <div
          id="body-exposure-core"
          className="body-exposure-os__core border-t border-white/[.08] p-2 sm:p-3"
        >
          <BodyExplorer />
        </div>
      </details>
    </section>
  )
}

export default BodyExposureOS
