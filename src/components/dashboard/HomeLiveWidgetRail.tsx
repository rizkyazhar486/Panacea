import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { useVitals } from '../../lib/useVitals'
import { deretMetrik } from '../../lib/riwayatVitals'
import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'

type SignalDef = {
  key: string
  field: string
  label: string
  unit: string
  to: string
  digits?: number
}

const SIGNALS: SignalDef[] = [
  { key: 'steps', field: 'steps', label: 'Steps', unit: 'steps', to: '/tubuh?t=gerak' },
  { key: 'heartRate', field: 'heartRate', label: 'Heart Rate', unit: 'bpm', to: '/tubuh?t=jantung' },
  { key: 'restingHr', field: 'restingHr', label: 'Resting HR', unit: 'bpm', to: '/tubuh?t=jantung' },
  { key: 'hrvMs', field: 'hrvMs', label: 'HRV', unit: 'ms', to: '/tubuh?t=jantung' },
  { key: 'sleepH', field: 'sleepH', label: 'Sleep', unit: 'h', to: '/pola-tidur', digits: 1 },
  { key: 'spo2Pct', field: 'spo2Pct', label: 'SpO₂', unit: '%', to: '/tubuh', digits: 1 },
  { key: 'respRate', field: 'respRate', label: 'Respiration', unit: '/min', to: '/tubuh', digits: 1 },
  { key: 'bodyTempC', field: 'bodyTempC', label: 'Temperature', unit: '°C', to: '/tubuh', digits: 1 },
  { key: 'vo2max', field: 'vo2max', label: 'VO₂max', unit: 'mL/kg/min', to: '/latihan?t=lab', digits: 1 },
  { key: 'recoveryPct', field: 'recoveryPct', label: 'Recovery', unit: '%', to: '/recovery' },
  { key: 'strain', field: 'strain', label: 'Strain', unit: 'load', to: '/readiness', digits: 1 },
  { key: 'bodyScore', field: 'bodyScore', label: 'Body Score', unit: '/100', to: '/tubuh' },
  { key: 'activeKcal', field: 'activeKcal', label: 'Active Energy', unit: 'kcal', to: '/latihan' },
  { key: 'weightKg', field: 'weightKg', label: 'Weight', unit: 'kg', to: '/tubuh', digits: 1 },
  { key: 'bodyFatPct', field: 'bodyFatPct', label: 'Body Fat', unit: '%', to: '/tubuh', digits: 1 },
  { key: 'leanMassKg', field: 'leanMassKg', label: 'Lean Mass', unit: 'kg', to: '/tubuh', digits: 1 },
  { key: 'bmi', field: 'bmi', label: 'BMI', unit: 'kg/m²', to: '/tubuh', digits: 1 },
  { key: 'skeletalMuscleKg', field: 'skeletalMuscleKg', label: 'Skeletal Muscle', unit: 'kg', to: '/tubuh', digits: 1 },
  { key: 'bodyWaterPct', field: 'bodyWaterPct', label: 'Body Water', unit: '%', to: '/tubuh', digits: 1 },
  { key: 'bodyAge', field: 'bodyAge', label: 'Body Age', unit: 'yr', to: '/tubuh' },
  { key: 'exerciseMin', field: 'exerciseMin', label: 'Exercise', unit: 'min', to: '/latihan' },
  { key: 'distanceKm', field: 'distanceKm', label: 'Distance', unit: 'km', to: '/latihan', digits: 1 },
  { key: 'flightsClimbed', field: 'flightsClimbed', label: 'Flights', unit: 'floors', to: '/tubuh?t=gerak' },
  { key: 'standHours', field: 'standHours', label: 'Stand', unit: 'h', to: '/tubuh?t=gerak', digits: 1 },
  { key: 'daylightMin', field: 'daylightMin', label: 'Daylight', unit: 'min', to: '/harian' },
  { key: 'cardioRecoveryBpm', field: 'cardioRecoveryBpm', label: 'Cardio Recovery', unit: 'bpm', to: '/latihan?t=analisis' },
  { key: 'walkingSpeedKmh', field: 'walkingSpeedKmh', label: 'Walking Speed', unit: 'km/h', to: '/tubuh?t=gerak', digits: 1 },
  { key: 'sixMinWalkM', field: 'sixMinWalkM', label: '6-Min Walk', unit: 'm', to: '/tubuh?t=gerak' },
  { key: 'runningPowerW', field: 'runningPowerW', label: 'Running Power', unit: 'W', to: '/latihan?t=analisis' },
  { key: 'runningSpeedKmh', field: 'runningSpeedKmh', label: 'Running Speed', unit: 'km/h', to: '/latihan?t=analisis', digits: 1 },
  { key: 'runningStrideLengthM', field: 'runningStrideLengthM', label: 'Stride Length', unit: 'm', to: '/latihan?t=analisis', digits: 2 },
  { key: 'runningGroundContactMs', field: 'runningGroundContactMs', label: 'Ground Contact', unit: 'ms', to: '/latihan?t=analisis' },
  { key: 'runningVerticalOscCm', field: 'runningVerticalOscCm', label: 'Vertical Osc.', unit: 'cm', to: '/latihan?t=analisis', digits: 1 },
]

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

function format(value: number | undefined, digits = 0): string {
  if (value == null) return '—'
  return value.toLocaleString(undefined, { maximumFractionDigits: digits })
}

function trend(field: string) {
  const points = deretMetrik(field, 14).slice(-14).filter((p) => Number.isFinite(p.nilai))
  if (points.length < 2) return { polyline: '', delta: '' }

  const values = points.map((p) => p.nilai)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(max - min, 1e-6)
  const polyline = points
    .map((p, i) => {
      const x = (i / Math.max(1, points.length - 1)) * 100
      const y = 30 - ((p.nilai - min) / span) * 24
      return `${x.toFixed(2)},${y.toFixed(2)}`
    })
    .join(' ')

  const first = values[0]
  const last = values[values.length - 1]
  const delta = first === 0 ? '' : `${last >= first ? '↑' : '↓'}${Math.abs(((last - first) / first) * 100).toFixed(0)}%`
  return { polyline, delta }
}

export function HomeLiveWidgetRail() {
  const vitals = useVitals() as unknown as Record<string, unknown>
  const railRef = useRef<HTMLDivElement>(null)

  const stepRail = (dir: -1 | 1) => {
    const el = railRef.current
    if (!el) return
    const end = el.scrollWidth - el.clientWidth
    // At either end the arrow goes round to the other side; it used to do nothing there.
    if (dir < 0 ? el.scrollLeft <= 1 : el.scrollLeft >= end - 1) {
      el.scrollTo({ left: dir < 0 ? end : 0, behavior: 'smooth' })
      return
    }
    el.scrollBy({ left: dir * Math.max(240, el.clientWidth), behavior: 'smooth' })
  }

  return (
    <section aria-labelledby="home-live-widget-rail-title" className="mb-4">
      <BatasKlaimKesehatan permukaan="wellness.home-live-rail" />
      <div className="mb-2 flex items-center justify-between gap-3 px-0.5">
        <div>
          <div className="text-[9px] font-black uppercase tracking-[.18em] text-brand-dark dark:text-[#00BF63]">{SIGNALS.length} health signals</div>
          <h3 id="home-live-widget-rail-title" className="mt-0.5 text-[15px] font-black tracking-[-.02em] text-slate-900 dark:text-white">
            Your recorded signals
          </h3>
        </div>
        <Link to="/health-data" className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center text-[10px] font-black text-brand-dark dark:text-[#00BF63]">Data ↗</Link>
      </div>

      <div className="flex items-center gap-1.5 sm:block">
        <button
          type="button"
          data-pmd-native="true"
          data-touch-compact="true"
          onClick={() => stepRail(-1)}
          aria-label="Previous health signals"
          style={{ width: 28, minWidth: 28, height: 32, minHeight: 32 }}
          className="grid shrink-0 place-items-center rounded-full border border-black/10 bg-white text-sm font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-900 dark:text-white sm:hidden"
        >
          ‹
        </button>

        <div ref={railRef} className="no-scrollbar flex min-w-0 flex-1 snap-x snap-mandatory gap-2 overflow-x-auto pb-1 sm:gap-2.5 sm:pb-2" aria-label="Scrollable health signals">
          {SIGNALS.map((signal) => {
            const value = number(vitals[signal.key])
            const history = trend(signal.field)
            return (
              <Link
                key={signal.key}
                to={signal.to}
                className="panacea-live-signal-card group relative min-h-[144px] w-[calc(50%-4px)] min-w-0 shrink-0 snap-start overflow-hidden rounded-[20px] p-2.5 transition active:scale-[.97] sm:min-h-[148px] sm:w-[158px] sm:rounded-[22px] sm:p-3"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="truncate text-[8.5px] font-black uppercase tracking-[.1em] text-emerald-600 dark:text-[#00BF63] sm:text-[9px] sm:tracking-[.13em]">{signal.label}</span>
                  <span className="shrink-0 text-[9px] font-black text-slate-400 dark:text-white/55 sm:text-[10px]" aria-label={history.delta ? `14-day change ${history.delta}` : 'Not enough history'}>
                    {history.delta || '—'}
                  </span>
                </div>

                <div className="mt-3.5 flex items-baseline gap-1 sm:mt-4">
                  <strong className="text-[24px] font-black leading-none tracking-[-.045em] tabular-nums text-slate-900 dark:text-white sm:text-[27px]">
                    {format(value, signal.digits)}
                  </strong>
                  {value != null && <span className="max-w-[54px] truncate text-[8px] font-bold text-slate-500 dark:text-white/65">{signal.unit}</span>}
                </div>

                <div className="mt-2.5 h-[34px] w-full sm:mt-3 sm:h-[38px]">
                  {history.polyline ? (
                    <svg viewBox="0 0 100 34" preserveAspectRatio="none" className="h-full w-full" role="img" aria-label={`${signal.label} recorded trend`}>
                      <line x1="0" y1="30" x2="100" y2="30" stroke="currentColor" className="text-slate-200 dark:text-white/10" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                      <polyline
                        points={history.polyline}
                        fill="none"
                        stroke="#00BF63"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  ) : (
                    <div className="flex h-full items-center text-[8.5px] font-bold text-slate-400 dark:text-white/45 sm:text-[9px]">Trend after 2 records</div>
                  )}
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-1 border-t border-black/5 pt-1.5 text-[7.5px] font-black uppercase tracking-[.05em] whitespace-nowrap text-slate-400 dark:border-white/10 dark:text-white/50 sm:text-[8px] sm:tracking-[.1em]">
                  <span className="shrink-0">{value == null ? 'No data yet' : 'Recorded'}</span>
                  <span className="shrink-0 text-emerald-600 transition group-active:translate-x-0.5 dark:text-[#00BF63]">Open →</span>
                </div>
              </Link>
            )
          })}
        </div>

        <button
          type="button"
          data-pmd-native="true"
          data-touch-compact="true"
          onClick={() => stepRail(1)}
          aria-label="Next health signals"
          style={{ width: 28, minWidth: 28, height: 32, minHeight: 32 }}
          className="grid shrink-0 place-items-center rounded-full border border-black/10 bg-white text-sm font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-white/15 dark:bg-neutral-900 dark:text-white sm:hidden"
        >
          ›
        </button>
      </div>
    </section>
  )
}

export default HomeLiveWidgetRail
