import { Link } from 'react-router-dom'
import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'

// Compact, at-a-glance snapshot of the user's saved health data (from
// /health-data). Reads the same local cache the health page writes and links
// to it. Used on the Profile and the Log & Statistik hub.
export function HealthSnapshot({ className = '' }: { className?: string }) {
  let h: Record<string, unknown> = {}
  try { h = JSON.parse(localStorage.getItem('pmd_health_profile') || '{}') } catch { /* ignore */ }
  const n = (v: unknown) => (typeof v === 'number' && v > 0 ? v : null)
  const stats = [
    { label: 'VO₂max', value: n(h.vo2max), unit: '' },
    { label: 'Resting HR', value: n(h.restingHr), unit: 'bpm' },
    { label: 'HRV', value: n(h.hrvMs), unit: 'ms' },
    { label: 'Sleep', value: n(h.sleepH), unit: 'h' },
  ].filter((s) => s.value != null)
  const src = typeof h.source === 'string' ? h.source : 'Manual'

  return (
    <section
      aria-label="Health Data snapshot"
      className={
        'pmd-surface-card rounded-2xl border border-emerald-600/20 bg-emerald-50/55 p-4 text-slate-900 dark:border-emerald-400/20 dark:bg-emerald-950/20 dark:text-white ' +
        className
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">Health Data</span>
        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Source: {src}</span>
      </div>
      <BatasKlaimKesehatan permukaan="wellness.health-snapshot" className="mt-1 text-[10px] leading-snug text-slate-500 dark:text-slate-400" />
      {stats.length ? (
        <div className="mt-2.5 grid grid-cols-4 gap-2">
          {stats.map((s) => (
            <div key={s.label} className="pmd-surface-grouped rounded-xl px-2 py-1.5 text-center">
              <div className="text-sm font-black text-slate-900 dark:text-white">
                {s.value}
                <span className="ml-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">{s.unit}</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{s.label}</div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          No vitals synced yet — log baseline measurements or pair a wearable to populate your Digital Twin.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          to="/health-data"
          className="inline-flex min-h-[44px] lg:min-h-[36px] flex-1 items-center justify-center rounded-xl border border-black/10 bg-white px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/15"
        >
          + Add Measurements
        </Link>
        <Link
          to="/sync"
          style={{ backgroundColor: '#047857', color: '#ffffff' }}
          className="inline-flex min-h-[44px] lg:min-h-[36px] flex-1 items-center justify-center rounded-xl px-3 text-xs font-bold transition hover:brightness-95"
        >
          Pair Device →
        </Link>
      </div>
    </section>
  )
}

// Tiny inline badge marking a calculator input as prefilled from /health-data.
export function PrefillBadge({ show }: { show: boolean }) {
  if (!show) return null
  return (
    <span className="ml-1 inline-flex items-center rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-dark align-middle" title="Auto-filled from Health Data">
      ❤ auto
    </span>
  )
}

export default HealthSnapshot
