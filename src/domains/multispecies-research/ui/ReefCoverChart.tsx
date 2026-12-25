import type { TimelineEntry } from '../engine/surveyTimeline.ts'

const W = 640, H = 210, LEFT = 38, RIGHT = 14, TOP = 12, BOTTOM = 34
const y = (pct: number) => TOP + (1 - pct / 100) * (H - TOP - BOTTOM)

/**
 * Mean stony coral cover per survey with its 95% range. Surveys are not joined by a line: each visited different
 * random sites, and the years between them have no value to pass through.
 */
export function ReefCoverChart({ timeline, active, onPick }: { timeline: readonly TimelineEntry[]; active: number; onPick: (index: number) => void }) {
  const x = (i: number) => LEFT + ((i + 0.5) / timeline.length) * (W - LEFT - RIGHT)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full text-neutral-500 dark:text-neutral-400" role="group" aria-label="Stony coral cover by survey year, percent, with 95% range">
      {[0, 25, 50, 75, 100].map((v) => (
        <g key={v}>
          <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity={v === 0 ? 0.6 : 0.18} />
          <text x={LEFT - 6} y={y(v) + 4} textAnchor="end" fontSize={12} fill="currentColor">{v}%</text>
        </g>
      ))}
      {timeline.map((t, i) => {
        if (t.kind === 'no-survey') return <text key={t.year} x={x(i)} y={H - 14} textAnchor="middle" fontSize={12} fill="currentColor" opacity={0.55}>–<title>{t.year}: no survey</title></text>
        const c = t.groups[0], range = c.range95 ?? [c.mean, c.mean], on = i === active
        return (
          <g key={t.year} className="cursor-pointer text-[#257de0] dark:text-[#338ced]" onClick={() => onPick(i)}>
            <title>{`${t.year}: ${c.mean.toFixed(1)}%, 95% range ${range[0].toFixed(1)} to ${range[1].toFixed(1)}%, ${t.sites} sites`}</title>
            <rect x={x(i) - 21} y={TOP} width={42} height={H - TOP} fill="transparent" />
            <line x1={x(i)} x2={x(i)} y1={y(range[1])} y2={y(range[0])} stroke="currentColor" strokeWidth={2} />
            <circle cx={x(i)} cy={y(c.mean)} r={on ? 7 : 5} fill="currentColor" className="stroke-white dark:stroke-neutral-900" strokeWidth={2} />
            {on && <text x={x(i)} y={y(range[1]) - 8} textAnchor="middle" fontSize={14} fontWeight={700} className="fill-neutral-900 dark:fill-white">{c.mean.toFixed(0)}%</text>}
            <text x={x(i)} y={H - 14} textAnchor="middle" fontSize={13} fontWeight={on ? 700 : 400} className="fill-neutral-700 dark:fill-neutral-200">{t.year}</text>
          </g>
        )
      })}
    </svg>
  )
}
