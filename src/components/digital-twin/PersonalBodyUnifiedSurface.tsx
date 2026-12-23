import { createContext, lazy, Suspense, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { BodySystemId } from '../../lib/bodySystemSourceWave'
import { sharePersonalBodyCanvas } from '../../lib/sharePersonalBody'
import { PersonalBodyAvatar3D } from '../PersonalBodyAvatar3D'
import { Portal } from '../Portal'
import { SurfaceGuide } from '../SurfaceGuide'
import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'
import { AdaptiveDialog } from '../../shared/adaptive/AdaptiveDialog'
import {
  PERSONAL_BODY_CLINICAL_ROUTE,
  personalBodyFocusOptions,
  personalBodyProjectorDomain,
  resolvePersonalBodyFocus,
  type PersonalBodyClinicalAccess,
  type PersonalBodyFocus,
} from './personalBodyFocus.ts'

const PersonalBodyGlassTelemetry = lazy(() => import('./PersonalBodyGlassTelemetry').then(m => ({ default: m.PersonalBodyGlassTelemetry })))
const UnifiedHumanSimulationProjector = lazy(() => import('../../pages/bodyhub/UnifiedHumanSimulationProjector'))
const PersonalAvatarCameraCapture = lazy(() => import('../../pages/bodyhub/PersonalAvatarCameraCapture'))

interface PersonalBodyUnifiedSurfaceProps {
  compact?: boolean
  defaultFocus?: PersonalBodyFocus
  shareable?: boolean
  cameraCapture?: boolean
  title?: string
  mode?: 'full' | 'overview'
  onOpenFullBody?: () => void
  /** `firewalled` on For You: no Clinical view, which can load EMR records; it links to the Clinical superpage instead. */
  clinicalAccess?: PersonalBodyClinicalAccess
}

// Satu halaman, satu tubuh. Your Body merender permukaan ini di kepalanya DAN
// memuat PusatTubuh (yang juga merendernya) sebagai isi tab — dua kanvas WebGL
// untuk orang yang sama. Halaman induk yang sudah menampilkannya membungkus
// isinya dengan penyedia ini, dan salinan bersarang tidak dirender lagi.
const SudahDitampilkan = createContext(false)

export function PersonalBodySurfaceShown({ children }: { children: ReactNode }) {
  return <SudahDitampilkan.Provider value>{children}</SudahDitampilkan.Provider>
}

// Di layar sempit dua kanvas 3D bertumpuk setinggi ~2.900 px dan mendorong isi
// halaman ke layar keempat. Di bawah lebar ini permukaannya menjadi satu kartu
// yang membuka tampilan layar penuh; di atasnya tetap tampil di tempat.
export const LEBAR_PERMUKAAN_DI_TEMPAT = '(min-width: 1024px)'

function useCukupLebar(): boolean {
  const cek = () => typeof window !== 'undefined' && !!window.matchMedia?.(LEBAR_PERMUKAAN_DI_TEMPAT).matches
  const [lebar, setLebar] = useState(cek)
  useEffect(() => {
    const mq = window.matchMedia?.(LEBAR_PERMUKAAN_DI_TEMPAT)
    if (!mq) return
    const ubah = () => setLebar(mq.matches)
    mq.addEventListener?.('change', ubah)
    return () => mq.removeEventListener?.('change', ubah)
  }, [])
  return lebar
}


export function PersonalBodyUnifiedSurface(props: PersonalBodyUnifiedSurfaceProps) {
  const sudahAda = useContext(SudahDitampilkan)
  const lebar = useCukupLebar()
  const [layarPenuh, setLayarPenuh] = useState(false)
  const title = props.title ?? 'My Body'

  // Tombol kembali di ponsel menutup layar penuh, bukan meninggalkan halaman.
  useEffect(() => {
    if (!layarPenuh) return
    const akar = document.documentElement
    const semula = akar.style.overflow
    akar.style.overflow = 'hidden'
    window.history.pushState({ ...(window.history.state ?? {}), pmdBody3d: true }, '')
    const tutup = () => setLayarPenuh(false)
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') window.history.back() }
    window.addEventListener('popstate', tutup)
    window.addEventListener('keydown', esc)
    return () => {
      akar.style.overflow = semula
      window.removeEventListener('popstate', tutup)
      window.removeEventListener('keydown', esc)
    }
  }, [layarPenuh])

  if (sudahAda) return null
  if (lebar) return <PermukaanTubuh {...props} />

  if (!layarPenuh) {
    return (
      // Kartunya sengaja bukan <button>: lapisan global v46 mengecat ulang setiap
      // tombol berkelas rounded/bg/border sebagai pil grafit, dan tata letak
      // kartu ikut rusak. Hanya tombol "Open 3D" yang memakai materi itu.
      <div
        data-personal-body-launcher="v1"
        onClick={() => setLayarPenuh(true)}
        className="pmd-surface-card grid w-full cursor-pointer grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3 p-3 text-left text-slate-900 dark:text-white"
      >
        <SiluetTubuh />
        <span className="min-w-0">
          <span className="block text-[15px] font-black tracking-[-.01em] text-slate-900 dark:text-white">{title}</span>
          <span className="block text-[12px] font-semibold text-slate-600 dark:text-white/65">Your 3D body and anatomy.</span>
        </span>
        <button type="button" data-pmd-native="true" aria-haspopup="dialog" style={{ backgroundColor: '#047857', color: '#ffffff' }} className="min-h-10 rounded-full px-4 text-[12px] font-black shadow-sm transition hover:brightness-95">Open 3D</button>
      </div>
    )
  }

  return (
    <Portal>
      <div role="dialog" aria-modal="true" aria-label={title} data-pmd-fullscreen="true" data-pmd-unclamped="true" data-pmd-liquid="off" className="dark fixed inset-0 z-[200] overflow-y-auto overscroll-contain bg-[#030405] pb-[env(safe-area-inset-bottom)]">
        <PermukaanTubuh
          {...props}
          compact={false}
          onClose={() => {
            setLayarPenuh(false)
            if (window.history.state?.pmdBody3d) window.history.back()
          }}
        />
      </div>
    </Portal>
  )
}

function SiluetTubuh() {
  return (
    <svg viewBox="0 0 56 84" className="h-[72px] w-[56px]" aria-hidden>
      <circle cx="28" cy="10" r="7" fill="none" stroke="#00BF63" strokeWidth="2" />
      <path
        d="M17 22h22l6 24-5 1-5-17v20l3 30h-6l-4-26-4 26h-6l3-30V30l-5 17-5-1z"
        fill="rgba(0,191,99,.12)"
        stroke="#00BF63"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PermukaanTubuh({
  compact = false,
  defaultFocus = 'identity',
  shareable = true,
  cameraCapture = true,
  title = 'My Body',
  mode = 'full',
  onOpenFullBody,
  clinicalAccess = 'inline',
  onClose,
}: PersonalBodyUnifiedSurfaceProps & { onClose?: () => void }) {
  const avatarRef = useRef<HTMLDivElement>(null)
  const [focus, setFocus] = useState<PersonalBodyFocus>(() => resolvePersonalBodyFocus(defaultFocus, mode, clinicalAccess))
  const focusOptions = personalBodyFocusOptions(clinicalAccess)
  const [systemId, setSystemId] = useState<BodySystemId>('cardiovascular')
  const [shareState, setShareState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [scanOpen, setScanOpen] = useState(false)

  const domain = personalBodyProjectorDomain(focus, mode, clinicalAccess)

  async function share() {
    const root = avatarRef.current
    if (!root || shareState === 'busy') return
    setShareState('busy')
    try {
      await sharePersonalBodyCanvas(root, { title: 'My Body · Panaceamed', fileName: 'panaceamed-my-body' })
      setShareState('done')
      window.setTimeout(() => setShareState('idle'), 1800)
    } catch {
      setShareState('error')
      window.setTimeout(() => setShareState('idle'), 2200)
    }
  }

  return (
    <section
      data-personal-body-unified-surface="v1"
      className={
        onClose
          ? '@container min-h-dvh overflow-x-clip bg-[#050708] text-white'
          : '@container pmd-surface-card overflow-x-clip rounded-[22px] text-slate-900 dark:text-white'
      }
      aria-label="Unified personal body and anatomy surface"
    >
      <header
        className={`grid gap-3 border-b border-black/10 px-4 py-3.5 dark:border-white/10 sm:px-5 ${
          onClose ? 'sticky top-0 z-20 bg-[#050708]/95 pt-[max(14px,env(safe-area-inset-top))] backdrop-blur-md' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-[140px] flex-1 items-center gap-2">
            <h2 className="shrink-0 whitespace-nowrap text-base font-extrabold tracking-tight text-slate-900 dark:text-white">{title}</h2>
            <BatasKlaimKesehatan permukaan="body.personal-surface" className="inline-block shrink-0" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {cameraCapture ? (
              <button
                type="button"
                data-pmd-native="true"
                aria-haspopup="dialog"
                onClick={() => setScanOpen(true)}
                className="pmd-btn-secondary min-h-[36px] shrink-0 rounded-full px-3.5 text-xs font-bold"
              >
                Avatar Scan
              </button>
            ) : null}

            {shareable ? (
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => void share()}
                disabled={shareState === 'busy'}
                className="pmd-btn-secondary min-h-[36px] shrink-0 rounded-full px-3.5 text-xs font-bold disabled:opacity-50"
              >
                {shareState === 'busy' ? 'Preparing…' : shareState === 'done' ? 'Shared ✓' : shareState === 'error' ? 'Try again' : 'Share'}
              </button>
            ) : null}

            {onClose ? (
              <button
                type="button"
                data-pmd-native="true"
                data-touch-compact="true"
                onClick={onClose}
                aria-label={`Close ${title}`}
                style={{ width: 36, minWidth: 36, height: 36, minHeight: 36 }}
                className="grid shrink-0 place-items-center rounded-full border border-black/10 bg-slate-100 text-[15px] font-black text-slate-900 dark:border-white/15 dark:bg-white dark:text-black"
              >
                ✕
              </button>
            ) : null}
          </div>
        </div>

        {mode !== 'overview' && (
          <div className={`pmd-surface-grouped grid ${focusOptions.length === 3 ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1`} role="tablist" aria-label="Personal body view">
            {focusOptions.map((item) => {
              const active = focus === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  data-pmd-native="true"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFocus(resolvePersonalBodyFocus(item.id, mode, clinicalAccess))}
                  className={`min-h-[38px] rounded-xl px-3 text-xs font-bold transition ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                      : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        )}

        {mode !== 'overview' && clinicalAccess === 'firewalled' ? (
          <p data-personal-body-clinical-firewall="for-you" className="text-[11px] leading-relaxed text-slate-600 dark:text-white/65">
            Clinical views and records stay in Clinical, away from your personal space.{' '}
            <Link to={PERSONAL_BODY_CLINICAL_ROUTE} className="font-bold text-emerald-700 underline dark:text-emerald-300">
              Open Clinical
            </Link>
          </p>
        ) : null}
      </header>

      {/* compact diletakkan di kolom sempit (mis. 340px di UnifiedBodyWorkspace): dua kolom dipilih dari LEBAR KOTAKNYA
          (container query), bukan lebar layar — breakpoint viewport menyisakan ~78px untuk kolom kedua di 1440px. */}
      <div className={`dark grid min-w-0 gap-0 bg-[#050708] text-white ${compact ? '@[44rem]:grid-cols-[minmax(320px,.95fr)_minmax(0,1.05fr)]' : 'lg:grid-cols-[minmax(340px,.9fr)_minmax(0,1.1fr)] lg:items-start'}`}>
        <div
          ref={avatarRef}
          className={`min-w-0 border-b border-white/10 ${
            compact
              ? '@[44rem]:border-b-0 @[44rem]:border-r'
              : 'lg:sticky lg:top-20 lg:self-start lg:border-b-0 lg:border-r'
          }`}
        >
          <PersonalBodyAvatar3D compact={compact} />
        </div>

        <div className="min-w-0 bg-black/25">
          <Suspense fallback={<div className="grid min-h-[320px] place-items-center text-xs font-bold text-white/55">Opening anatomy…</div>}>
            <UnifiedHumanSimulationProjector
              selectedSystemId={systemId}
              onSystemChange={setSystemId}
              requestedDomain={domain}
              compact={compact}
            />
          </Suspense>
        </div>
      </div>

      {cameraCapture ? (
        <AdaptiveDialog
          isOpen={scanOpen}
          onClose={() => setScanOpen(false)}
          title="3D Surface Avatar Scan"
          subtitle="Guided 9-angle RGB camera capture for My Body"
          maxWidth="5xl"
          footer={(
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <Link
                to="/scan"
                onClick={() => {
                  setScanOpen(false)
                  onClose?.()
                }}
                className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Open Full Scan Studio (Archetype · Skin · Brain) →
              </Link>
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => setScanOpen(false)}
                className="pmd-btn-secondary w-full rounded-xl px-4 py-2 text-sm font-semibold sm:w-auto"
              >
                Done
              </button>
            </div>
          )}
        >
          <Suspense fallback={<div className="grid min-h-56 place-items-center text-xs font-bold text-slate-500 dark:text-white/55">Opening camera…</div>}>
            <PersonalAvatarCameraCapture embedded />
          </Suspense>
        </AdaptiveDialog>
      ) : null}

      <footer className="space-y-4 border-t border-black/10 px-4 py-4 dark:border-white/10 sm:px-5">
        <Suspense fallback={null}>
          <PersonalBodyGlassTelemetry compact={mode === 'overview' || compact} onOpenFullBody={onOpenFullBody} />
        </Suspense>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] leading-relaxed text-slate-600 dark:text-white/65">Your outer avatar is personal; internal anatomy is a source-backed reference.</p>
          <SurfaceGuide
            label="How to use"
            summary="rotate yourself → open anatomy → Clinical for sourced context"
            steps={[
              'Rotate your personal avatar to orient the body.',
              'Open the matching anatomy system instead of hunting through menus.',
              'Share only the personal render you intentionally choose; internal anatomy stays reference-only until real patient imaging is registered.',
            ]}
          />
        </div>
      </footer>
    </section>
  )
}

export default PersonalBodyUnifiedSurface
export { PersonalBodyGlassTelemetry } from './PersonalBodyGlassTelemetry'
