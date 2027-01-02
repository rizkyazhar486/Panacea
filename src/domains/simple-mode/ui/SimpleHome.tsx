import { useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LANGS, setLang, tr } from '../../../lib/i18n'
import { useBahasa } from '../../../lib/useBahasa'
import { SleepCheckin } from '../../recovery-checkin/index'
import { usesSimpleView, writeSimpleStart } from '../adapters/simpleModeStorage'
import { SEE_EVERYTHING_ROUTE, SIMPLE_ACTIONS, stepForHour } from '../model/simpleActions'
import { BigTiles } from './BigTiles'

const SENTUH = 72 // px, lantai sentuh aksesibilitas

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

type Account = Parameters<typeof usesSimpleView>[0]

/** Layar pertama orang awam: satu pertanyaan, empat tombol, satu langkah kecil. `ask` = kotak tanya dari halaman. */
export function SimpleHome({ account, ask }: { account?: Account; ask?: ReactNode }) {
  const lang = useBahasa()
  const navigate = useNavigate()
  const [simple, setSimple] = useState(() => usesSimpleView(account))
  const [gagalSimpan, setGagalSimpan] = useState(false)

  const readyLangs = LANGS.filter((l) => l.siap)
  const upcomingLangs = LANGS.filter((l) => !l.siap)

  const ganti = () => {
    const mau = !simple
    const tersimpan = writeSimpleStart(mau)
    setGagalSimpan(!tersimpan)
    if (!tersimpan) return
    setSimple(mau)
    if (!mau) navigate('/')
  }

  return (
    <main
      aria-labelledby="simple-title"
      className="mx-auto w-full max-w-3xl space-y-4 px-4 py-4 pb-28"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
    >
      <h2 id="simple-title" className="text-2xl font-bold tracking-tight" style={{ margin: '0 0 16px', color: 'var(--text-primary)' }}>
        {tr('What do you need?')}
      </h2>

      {ask}
      <BigTiles actions={SIMPLE_ACTIONS} />

      <section className="pmd-surface-card p-4" style={{ borderRadius: '20px' }} data-testid="simple-step">
        <h3 className="m-0 text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>{tr('One small step now')}</h3>
        <p className="m-0 mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>{tr(stepForHour(new Date().getHours()))}</p>
      </section>

      <SleepCheckin />

      <details className="pmd-surface-card p-4" style={{ borderRadius: '20px' }}>
        <summary className="cursor-pointer text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>{tr('Language and display')}</summary>
        <div className="mt-3 space-y-3">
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
                        ✓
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

          <button
            type="button"
            data-pmd-native="true"
            onClick={ganti}
            aria-pressed={simple}
            data-testid="simple-start-toggle"
            style={tombolHairline(false)}
          >
            {simple ? tr('Switch to the full version') : tr('Make this my first screen')}
          </button>
          {!simple && <div data-pmd-unclamped="true"><p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>{tr('Also makes text and buttons bigger on every page.')}</p></div>}
          {gagalSimpan && (
            <p role="alert" className="m-0 text-xs font-semibold text-rose-600">
              {tr('This device could not save your choice.')}
            </p>
          )}
        </div>
      </details>

      <Link to={SEE_EVERYTHING_ROUTE} data-testid="simple-everything" style={tombolHairline(false)}>
        {tr('See everything')}
      </Link>
    </main>
  )
}
