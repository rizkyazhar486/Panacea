import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { LANGS, setLang, tr } from '../../../lib/i18n'
import { useBahasa } from '../../../lib/useBahasa'
interface SvgIconProps { size?: number; className?: string }
function IconAlertTriangle({ size = 20, className }: SvgIconProps) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
}
function IconChat({ size = 20, className }: SvgIconProps) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" /></svg>
}
function IconCheck({ size = 12, className }: SvgIconProps) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
}
function IconHeart({ size = 20, className }: SvgIconProps) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z" /></svg>
}
function IconPill({ size = 20, className }: SvgIconProps) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" /><path d="m8.5 8.5 7 7" /></svg>
}
function IconSearch({ size = 16, className }: SvgIconProps) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
}
import { SleepCheckin } from '../../recovery-checkin/index'
import { readSimpleStart, writeSimpleStart } from '../adapters/simpleModeStorage'
import { SEE_EVERYTHING_ROUTE, SIMPLE_ACTIONS, type SimpleAction } from '../model/simpleActions'

const SENTUH = 72 // px, lantai sentuh aksesibilitas

const ACTION_ICONS: Record<SimpleAction['id'], typeof IconAlertTriangle> = {
  help: IconAlertTriangle,
  medicine: IconPill,
  ask: IconChat,
  body: IconHeart,
}

const tombolBesar: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 14,
  minHeight: 112,
  padding: '18px 20px',
  borderRadius: 20,
  color: '#fff',
  textDecoration: 'none',
  width: '100%',
  boxSizing: 'border-box',
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
}

const tombolHairline = (aktif: boolean): CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: SENTUH,
  padding: '10px 14px',
  borderRadius: 14,
  border: aktif ? '1.5px solid #047857' : '1px solid var(--separator)',
  backgroundColor: aktif ? 'rgba(4, 120, 87, 0.10)' : 'var(--surface-primary)',
  color: aktif ? '#065f46' : 'var(--text-primary)',
  fontSize: 13.5,
  fontWeight: 600,
  textDecoration: 'none',
  width: '100%',
  boxSizing: 'border-box',
  cursor: 'pointer',
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
  textAlign: 'center',
  transition: 'border-color 140ms ease, background-color 140ms ease',
})

export function SimpleHome() {
  const lang = useBahasa()
  const [mulaiDi, setMulaiDi] = useState(readSimpleStart)
  const [gagalSimpan, setGagalSimpan] = useState(false)

  const readyLangs = LANGS.filter((l) => l.siap)
  const upcomingLangs = LANGS.filter((l) => !l.siap)

  const ganti = () => {
    const mau = !mulaiDi
    const tersimpan = writeSimpleStart(mau)
    setGagalSimpan(!tersimpan)
    if (tersimpan) setMulaiDi(mau)
  }

  return (
    <main
      aria-labelledby="simple-title"
      className="mx-auto w-full max-w-6xl px-4 py-5 pb-28 sm:px-6 lg:flex lg:min-h-[calc(100dvh-140px)] lg:flex-col lg:justify-center lg:py-8 lg:pb-10"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
    >
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="simple-title" className="m-0 text-2xl font-bold tracking-tight sm:text-[26px]" style={{ color: 'var(--text-primary)' }}>
            {tr('What do you need?')}
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-tertiary)' }}>
            Essential care actions, daily sleep check-in, and readable view settings.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        {/* Left 7 cols: full-height 2x2 Apple high-contrast shortcut tiles matching right column */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7 lg:auto-rows-fr">
          {SIMPLE_ACTIONS.map((a) => {
            const Icon = ACTION_ICONS[a.id]
            return (
              <Link
                key={a.id}
                to={a.to}
                data-testid={`simple-${a.id}`}
                className="group h-full shadow-sm transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.99]"
                style={{ ...tombolBesar, background: a.background }}
              >
                <span
                  aria-hidden="true"
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl"
                  style={{ backgroundColor: 'rgba(255, 255, 255, 0.2)', color: '#ffffff' }}
                >
                  <Icon size={24} />
                </span>
                <span className="grid min-w-0 flex-1 gap-1.5 text-start" style={{ whiteSpace: 'normal' }}>
                  <span className="text-[19px] font-bold leading-snug tracking-tight">{tr(a.label)}</span>
                  <span className="text-[13.5px] font-medium leading-snug text-white/88">{tr(a.hint)}</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-sm text-white/80 transition-transform duration-150 group-hover:translate-x-0.5">
                  →
                </span>
              </Link>
            )
          })}
        </div>

        {/* Right 5 cols: Sleep Check-in, compact Language switcher, and Navigation/Display controls */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-5">
          <SleepCheckin />

          <section
            aria-label={tr('Language')}
            className="pmd-surface-card space-y-3 p-4 sm:p-5"
            style={{ borderRadius: '20px' }}
          >
            <h3 className="m-0 text-[15px] font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {tr('Language')}
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              {readyLangs.map((l) => {
                const active = l.id === lang
                return (
                  <button
                    key={l.id}
                    type="button"
                    data-pmd-native="true"
                    onClick={() => setLang(l.id)}
                    disabled={!l.siap}
                    aria-disabled={!l.siap}
                    aria-pressed={active}
                    lang={l.id}
                    className="relative flex h-full flex-col items-center justify-center gap-1 transition hover:border-emerald-600/40"
                    style={{ ...tombolHairline(active && l.siap), minHeight: SENTUH, overflowWrap: 'normal' }}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute right-2 top-2 grid h-4 w-4 place-items-center rounded-full bg-emerald-700 text-white"
                      >
                        <IconCheck size={10} />
                      </span>
                    )}
                    <span aria-hidden="true" className="text-lg leading-none">{l.flag}</span>
                    <span className="text-[12.5px] font-semibold leading-tight">{l.native}</span>
                  </button>
                )
              })}
            </div>

            {upcomingLangs.length > 0 && (
              <details className="group pt-0.5">
                <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl px-1 py-1 text-xs font-semibold text-slate-600 transition hover:text-slate-900 dark:text-slate-300 dark:hover:text-white">
                  <span>{`${upcomingLangs.length} more languages (${tr('Coming soon')})`}</span>
                  <span aria-hidden="true" className="text-[10px] transition-transform group-open:rotate-180">▾</span>
                </summary>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {upcomingLangs.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      data-pmd-native="true"
                      onClick={() => setLang(l.id)}
                      disabled={!l.siap}
                      aria-disabled={!l.siap}
                      aria-pressed={false}
                      lang={l.id}
                      title={tr('Translation coming soon')}
                      className="relative flex h-full cursor-not-allowed flex-col items-center justify-center gap-1 opacity-55 transition"
                      style={{ ...tombolHairline(false), minHeight: SENTUH, overflowWrap: 'normal' }}
                    >
                      <span aria-hidden="true" className="text-base leading-none">{l.flag}</span>
                      <span className="text-[12px] font-semibold leading-tight">{l.native}</span>
                      <span className="text-[10px] font-semibold leading-tight opacity-70">
                        {tr('Coming soon')}
                      </span>
                    </button>
                  ))}
                </div>
              </details>
            )}
          </section>

          <section
            aria-label="Simple view navigation and display"
            className="pmd-surface-card space-y-3 p-4 sm:p-5"
            style={{ borderRadius: '20px' }}
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Link
                to={SEE_EVERYTHING_ROUTE}
                data-testid="simple-everything"
                className="flex items-center justify-center gap-2 shadow-2xs transition hover:border-emerald-600/40"
                style={tombolHairline(false)}
              >
                <IconSearch size={16} className="shrink-0 text-slate-700 opacity-100 dark:text-slate-200" />
                <span>{tr('See everything')}</span>
              </Link>

              <button
                type="button"
                data-pmd-native="true"
                onClick={ganti}
                aria-pressed={mulaiDi}
                data-testid="simple-start-toggle"
                className="shadow-2xs transition hover:border-emerald-600/40"
                style={tombolHairline(mulaiDi)}
              >
                {mulaiDi ? tr('✓ This screen opens first. Tap to turn off.') : tr('Make this my first screen')}
              </button>
            </div>

            <div data-pmd-unclamped="true"><p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>{tr('Also makes text and buttons bigger on every page.')}</p></div>

            {gagalSimpan && (
              <p role="alert" className="m-0 text-xs font-semibold text-rose-600">
                {tr('This device could not save your choice.')}
              </p>
            )}
          </section>
        </div>
      </div>
    </main>
  )
}
