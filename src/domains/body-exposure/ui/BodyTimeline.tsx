import { useMemo, useState } from 'react'
import { useLongitudinalState } from '../../../lib/useLongitudinalState'
import { labelMetrik } from '../../../lib/perubahanLongitudinal'
import { systemsAt, timelineStops, type RangeStatus, type TimelineReading } from '../engine/bodyTimeline'

// Slide through time and see each organ system as your own recorded numbers stood
// then. Only real readings: nothing is interpolated, predicted or explained as a
// cause. Ranges are shown only for lab tests that have one recorded in the app.

type Lang = 'id' | 'en'
const T = {
  title: { id: 'Garis waktu tubuh Anda', en: 'Your body over time' },
  empty: { id: 'Belum ada angka tercatat yang bisa ditampilkan di garis waktu.', en: 'No recorded numbers to show on the timeline yet.' },
  at: { id: 'Keadaan per', en: 'As of' },
  ago: { id: 'hari sebelumnya', en: 'days earlier' },
  note: {
    id: 'Hanya angka yang benar-benar tercatat. Naik atau turun membandingkan dua catatan nyata: ini tren, bukan sebab, dan bukan prediksi klinis.',
    en: 'Only numbers that were actually recorded. Up or down compares two real readings: a trend, not a cause, and not a clinical prediction.',
  },
} as const
const STATUS: Record<RangeStatus, { id: string; en: string; cls: string }> = {
  below: { id: 'di bawah rentang', en: 'below range', cls: 'text-amber-600 dark:text-amber-300' },
  within: { id: 'dalam rentang', en: 'within range', cls: 'text-emerald-700 dark:text-emerald-300' },
  above: { id: 'di atas rentang', en: 'above range', cls: 'text-amber-600 dark:text-amber-300' },
  'no-range': { id: 'tanpa rentang', en: 'no range', cls: 'text-neutral-500' },
}
const ARROW = { up: '↑', down: '↓', same: '=', first: '•' } as const

const day = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

function Row({ r, lang, label }: { r: TimelineReading; lang: Lang; label: string }) {
  const s = STATUS[r.status]
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-2 text-[12px]" data-timeline-metric={r.metric}>
      <span className="font-semibold text-ink dark:text-white">{label}</span>
      <span>
        <span aria-label={r.change} className="mr-1">{ARROW[r.change]}</span>
        <b>{r.value}</b>{r.unit ? ` ${r.unit}` : ''}{' '}
        <span className={s.cls}>· {s[lang]}</span>
        {r.ageDays > 0 && <span className="text-neutral-500"> · {r.ageDays} {T.ago[lang]}</span>}
      </span>
    </li>
  )
}

export function BodyTimeline() {
  const { state, labels } = useLongitudinalState()
  const [lang, setLang] = useState<Lang>('id')
  const stops = useMemo(() => (state ? timelineStops(state) : []), [state])
  const [index, setIndex] = useState<number | null>(null)
  const i = index === null ? stops.length - 1 : Math.min(index, stops.length - 1)
  const at = stops[i]
  const systems = useMemo(() => (state && at ? systemsAt(state, at) : []), [state, at])

  return (
    <section aria-label={T.title[lang]} data-body-timeline className="rounded-2xl border border-neutral-200 p-3 dark:border-white/10">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-black text-ink dark:text-white">{T.title[lang]}</h2>
        <div role="group" aria-label="Language / Bahasa" className="flex gap-1 text-[11px] font-bold">
          {(['id', 'en'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}
              className={`min-h-[32px] rounded-full border px-2.5 ${lang === l ? 'border-emerald-500 bg-emerald-500/15' : 'border-neutral-300 dark:border-white/15'}`}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      {!state || stops.length === 0 ? (
        <p role="status" className="text-[12px] text-neutral-500">{T.empty[lang]}</p>
      ) : (
        <>
          <label className="block text-[12px] text-neutral-600 dark:text-neutral-300">
            {T.at[lang]} <b>{day(at!, lang)}</b> ({i + 1}/{stops.length})
            <input type="range" min={0} max={stops.length - 1} step={1} value={i}
              onChange={(e) => setIndex(Number(e.target.value))} className="mt-1 w-full" aria-valuetext={day(at!, lang)} />
          </label>
          <ul className="mt-2 space-y-2">
            {systems.map((s) => (
              <li key={s.system} data-timeline-system={s.system}>
                <p className="text-[11px] font-black uppercase tracking-wide text-neutral-500">{s.system}</p>
                <ul className="space-y-0.5">
                  {s.readings.map((r) => <Row key={r.metric} r={r} lang={lang} label={labelMetrik(r.metric, labels)} />)}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-2 text-[11px] text-neutral-500">{T.note[lang]}</p>
    </section>
  )
}

export default BodyTimeline
