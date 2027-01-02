import { useEffect, useState } from 'react'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

const IN_SECONDS = 4
const OUT_SECONDS = 6
const TOTAL_SECONDS = 90

/** One circle to breathe with for 90 seconds. It measures nothing and promises nothing. */
export function CalmBreath() {
  useBahasa()
  const [second, setSecond] = useState<number | null>(null)
  const running = second !== null && second < TOTAL_SECONDS
  const breathingIn = running && second % (IN_SECONDS + OUT_SECONDS) < IN_SECONDS

  useEffect(() => {
    if (!running) return
    const started = Date.now() - second * 1000
    const timer = setInterval(() => setSecond(Math.min(TOTAL_SECONDS, Math.floor((Date.now() - started) / 1000))), 250)
    return () => clearInterval(timer)
    // The clock starts once; each tick reads the wall time, so a slow phone does not stretch the breath.
  }, [running])

  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const words = !running ? (second === null ? tr('Start') : tr('Again')) : breathingIn ? tr('Breathe in') : tr('Breathe out')

  return (
    <main aria-labelledby="calm-title" className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 py-4 pb-28" data-pmd-unclamped="true" data-pmd-liquid="off">
      <h2 id="calm-title" className="text-2xl font-bold tracking-tight" style={{ margin: '0 0 16px', color: 'var(--text-primary)' }}>{second === TOTAL_SECONDS ? tr('Well done.') : tr('Follow the circle')}</h2>
      <div className="grid w-full place-items-center" style={{ height: 340 }}>
        <div data-calm-circle className="grid place-items-center" style={{
          width: 190, height: 190, borderRadius: 9999, background: 'radial-gradient(circle at 50% 40%, #60a5fa, #1d4ed8)',
          transform: `scale(${breathingIn && !still ? 1.6 : 1})`, transition: `transform ${breathingIn ? IN_SECONDS : OUT_SECONDS}s ease-in-out`,
        }}>
          {running
            ? <span aria-live="polite" className="text-xl font-bold" style={{ color: '#fff' }}>{words}</span>
            : <button type="button" data-pmd-native="true" onClick={() => setSecond(0)} className="text-2xl font-bold" style={{ width: '100%', height: '100%', borderRadius: 9999, background: 'transparent', color: '#fff' }}>{words}</button>}
        </div>
      </div>
      <p className="text-center text-base" style={{ margin: 0, color: 'var(--text-secondary)' }}>
        {running ? tr('{n} seconds left').replace('{n}', String(TOTAL_SECONDS - second)) : tr('90 seconds. Stop if you feel dizzy.')}
      </p>
      {running && <button type="button" data-pmd-native="true" onClick={() => setSecond(null)} className="mt-3 min-h-[48px] px-4 text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{tr('Stop')}</button>}
    </main>
  )
}
