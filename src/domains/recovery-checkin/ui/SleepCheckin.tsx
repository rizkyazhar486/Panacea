import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { tr } from '../../../lib/i18n'
import { readTodaySleepQuality, saveTodaySleepQuality } from '../adapters/readinessStorage'
import { SLEEP_FACES, type SleepQuality } from '../model/types'

// Gaya inline untuk lantai sentuh 88px & bungkus teks (menjaga anggaran CSS & gerbang aksesibilitas).
const wajah = (aktif: boolean): CSSProperties => ({
  display: 'grid',
  gap: 5,
  placeItems: 'center',
  alignContent: 'center',
  minHeight: 88,
  padding: '8px 3px',
  borderRadius: 14,
  cursor: 'pointer',
  border: aktif ? '1.5px solid #047857' : '1px solid var(--separator)',
  backgroundColor: aktif ? 'rgba(4, 120, 87, 0.10)' : 'var(--surface-secondary)',
  color: aktif ? '#065f46' : 'var(--text-primary)',
  boxSizing: 'border-box',
  whiteSpace: 'normal',
  overflowWrap: 'normal',
  textAlign: 'center',
  transition: 'border-color 140ms ease, background-color 140ms ease',
})

export function SleepCheckin() {
  const [nilai, setNilai] = useState<SleepQuality | null>(readTodaySleepQuality)
  const [gagal, setGagal] = useState(false)

  const pilih = (q: SleepQuality) => {
    const ok = saveTodaySleepQuality(q)
    setGagal(!ok)
    if (ok) setNilai(q)
  }

  return (
    <section
      aria-labelledby="sleep-checkin-title"
      data-testid="sleep-checkin"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="pmd-surface-card space-y-3 p-4 sm:p-5"
      style={{ borderRadius: '20px' }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 id="sleep-checkin-title" className="m-0 text-[15px] font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          {tr('How did you sleep?')}
        </h3>
      </div>

      <div role="group" aria-labelledby="sleep-checkin-title" className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {SLEEP_FACES.map((f) => (
          <button
            key={f.value}
            type="button"
            data-pmd-native="true"
            onClick={() => pilih(f.value)}
            aria-pressed={nilai === f.value}
            data-testid={`sleep-${f.value}`}
            style={wajah(nilai === f.value)}
          >
            <span aria-hidden="true" className="text-[20px] leading-none sm:text-[23px]">{f.face}</span>
            <span className="text-[10.5px] font-semibold leading-tight sm:text-[11px]">{tr(f.label)}</span>
          </button>
        ))}
      </div>

      {nilai === null ? (
        <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
          {tr('Tap one. Your own rating, saved on this device.')}
        </p>
      ) : (
        <p className="m-0 text-xs font-semibold text-[#047857] dark:text-emerald-300">
          {tr('Saved for today.')}{' '}
          <Link to="/readiness" className="underline hover:opacity-80" style={{ color: 'inherit' }}>
            {tr('See more')}
          </Link>
        </p>
      )}
      {gagal && <p role="alert" className="m-0 text-xs font-semibold text-rose-600">{tr('This device could not save your choice.')}</p>}
    </section>
  )
}
