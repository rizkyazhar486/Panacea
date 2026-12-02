import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { LANGS, setLang, tr } from '../../../lib/i18n'
import { useBahasa } from '../../../lib/useBahasa'
import { IconAlertTriangle, IconChat, IconCheck, IconHeart, IconPill, IconSearch } from '../../../components/ui/icons'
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
  border: aktif ? '1.5px solid #00a857' : '1px solid var(--separator)',
  backgroundColor: aktif ? 'rgba(0, 168, 87, 0.12)' : 'var(--surface-primary)',
  color: aktif ? '#007a3d' : 'var(--text-primary)',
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

  const ganti = () => {
    const mau = !mulaiDi
    const tersimpan = writeSimpleStart(mau)
    setGagalSimpan(!tersimpan)
    if (tersimpan) setMulaiDi(mau)
  }

  return (
    <main
      aria-labelledby="simple-title"
      className="mx-auto w-full max-w-6xl px-4 py-5 pb-16 sm:px-6 lg:flex lg:min-h-[calc(100dvh-140px)] lg:flex-col lg:justify-center lg:py-8"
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

        {/* Right 5 cols: Sleep Check-in + Language & Display Preferences */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-5">
          <SleepCheckin />

          <section
            aria-label={tr('Language')}
            className="pmd-surface-card space-y-4 p-4 sm:p-5"
            style={{ borderRadius: '20px' }}
          >
            <h3 className="m-0 text-[15px] font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {tr('Language')}
            </h3>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {LANGS.map((l, idx) => {
                const active = l.id === lang
                const spanLast = idx === LANGS.length - 1 ? 'col-span-2 sm:col-span-2' : ''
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
                    title={l.siap ? undefined : tr('Translation coming soon')}
                    className={`relative flex h-full flex-col items-center justify-center gap-1 transition ${spanLast} ${
                      l.siap ? 'hover:border-emerald-500/40' : 'cursor-not-allowed opacity-55'
                    }`}
                    style={{ ...tombolHairline(active && l.siap), minHeight: SENTUH, overflowWrap: 'normal' }}
                  >
                    {active && l.siap && (
                      <span
                        aria-hidden="true"
                        className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-[#00a857] text-white"
                      >
                        <IconCheck size={10} />
                      </span>
                    )}
                    <span aria-hidden="true" className="text-lg leading-none">{l.flag}</span>
                    <span className="text-[12px] font-semibold leading-tight">{l.native}</span>
                    {!l.siap && (
                      <span className="text-[10px] font-semibold leading-tight opacity-70">
                        {tr('Coming soon')}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
              <Link
                to={SEE_EVERYTHING_ROUTE}
                data-testid="simple-everything"
                className="flex items-center justify-center gap-2 shadow-2xs transition hover:border-emerald-500/40"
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
                className="shadow-2xs transition hover:border-emerald-500/40"
                style={tombolHairline(mulaiDi)}
              >
                {mulaiDi ? tr('✓ This screen opens first. Tap to turn off.') : tr('Make this my first screen')}
              </button>
            </div>

            <div data-pmd-unclamped="true">
              <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
                {tr('Also makes text and buttons bigger on every page.')}
              </p>
            </div>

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
