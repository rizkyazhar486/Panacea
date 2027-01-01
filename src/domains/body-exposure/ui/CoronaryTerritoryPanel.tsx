import { useEffect, useMemo, useState } from 'react'
import {
  AHA17_LIMITATIONS, AHA17_RINGS, AHA17_SOURCES, DOMINANCE_PREVALENCE, branchForSegment, territoryForArtery,
  type CoronaryBranch, type SegmentInfo,
} from '../engine/vascularTerritoryEngine'

// Peta teritori koroner pada model AHA 17 segmen. Tata letak SENGAJA bukan diagram bull's-eye: sudut/orientasi segmen tidak ada pada teks
// yang dibaca, jadi hanya cincin (basal/tengah/apikal/apeks) dan urutan penomoran yang ditampilkan. Rujukan populasi, bukan data pasien.
type Filter = 'ALL' | CoronaryBranch
const FILTERS: readonly { id: Filter; label: string }[] = [
  { id: 'ALL', label: 'All' }, { id: 'LAD', label: 'LAD' }, { id: 'LCx', label: 'LCx' }, { id: 'RCA', label: 'RCA' },
]
const RING_LABEL: Record<string, string> = { basal: 'Basal', mid: 'Mid-cavity', apical: 'Apical', apex: 'Apex' }
// Warna hanya penguat; setiap kartu juga memuat singkatan cabangnya sebagai teks.
// Modifier `!` (Tailwind v4) + data-pmd-native="true" menjaga kontras di permukaan gelap maupun terang.
const BRANCH_STYLE: Record<CoronaryBranch, string> = {
  LAD: 'border-sky-500/60! bg-sky-100! text-sky-950! dark:border-sky-400/45! dark:bg-sky-500/15! dark:text-sky-100!',
  LCx: 'border-violet-500/60! bg-violet-100! text-violet-950! dark:border-violet-400/45! dark:bg-violet-500/15! dark:text-violet-100!',
  RCA: 'border-rose-500/60! bg-rose-100! text-rose-950! dark:border-rose-400/45! dark:bg-rose-500/15! dark:text-rose-100!',
}

export interface CoronaryTerritoryPanelProps {
  readonly defaultOpen?: boolean
  readonly initialSegment?: number | null
}

export function CoronaryTerritoryPanel({ defaultOpen = false, initialSegment = null }: CoronaryTerritoryPanelProps = {}) {
  const [filter, setFilter] = useState<Filter>('ALL')
  const [selected, setSelected] = useState<number | null>(initialSegment)
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen)

  useEffect(() => {
    if (initialSegment !== undefined) {
      setSelected(initialSegment)
      if (initialSegment !== null) {
        setIsOpen(true)
      }
    }
  }, [initialSegment])

  const bySegment = useMemo(() => {
    const map = new Map<number, SegmentInfo>()
    for (const a of ['LAD', 'LCx', 'RCA'] as const) {
      const r = territoryForArtery(a)
      if (r.ok) for (const s of r.segments) map.set(s.segment, s)
    }
    return map
  }, [])
  const detail = selected === null ? null : branchForSegment(selected)

  return (
    <details
      data-pmd-unclamped="true"
      className="rounded-2xl border border-neutral-200 bg-white/80 p-3.5 text-sm dark:border-white/10 dark:bg-[#0c1118] dark:text-slate-100"
      data-testid="coronary-territory-panel"
      open={isOpen}
      onToggle={(e) => setIsOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer rounded-md text-[13px] font-bold leading-snug focus:outline-none">
        Coronary territories on the 17-segment heart model (reference)
      </summary>
      <p className="mt-2.5 rounded-lg border border-amber-500/25 bg-amber-50 px-2.5 py-2 text-[12px] leading-relaxed text-amber-900 dark:border-amber-400/25 dark:bg-amber-400/[0.06] dark:text-amber-100/90" role="note">
        Atlas reference — not patient-specific: a population-average assignment, because real coronary supply varies, and not for diagnosis or procedural targeting.
      </p>

      <div className="mt-2.5 inline-flex flex-wrap gap-1 rounded-xl border border-neutral-200 bg-neutral-100/80 p-1 dark:border-white/10 dark:bg-white/[0.04]" role="group" aria-label="Show segments supplied by">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            data-pmd-native="true"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`min-h-[34px] min-w-[44px] rounded-lg border px-3 text-[12px] font-semibold transition-colors ${
              filter === f.id
                ? 'border-neutral-900! bg-neutral-900! text-white! dark:border-cyan-400/50! dark:bg-cyan-500/20! dark:text-cyan-100!'
                : 'border-transparent! bg-transparent! text-neutral-700! hover:bg-neutral-200/70! dark:border-transparent! dark:bg-transparent! dark:text-slate-300! dark:hover:bg-white/[0.06]!'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-2.5">
        {AHA17_RINGS.map((ring) => (
          <div key={ring.id}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-600 dark:text-slate-400">{RING_LABEL[ring.id]} ({ring.segments[0]}{ring.segments.length > 1 ? `–${ring.segments[ring.segments.length - 1]}` : ''})</p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {ring.segments.map((n) => {
                const s = bySegment.get(n)
                if (!s) return null
                const dim = filter !== 'ALL' && s.branch !== filter
                return (
                  <li key={n}>
                    <button
                      type="button"
                      data-pmd-native="true"
                      onClick={() => setSelected(selected === n ? null : n)}
                      aria-pressed={selected === n}
                      aria-label={`Segment ${n}, ${s.name}, assigned to ${s.branch}${s.contested ? ', contested' : ''}`}
                      className={`flex min-h-[44px] min-w-[56px] flex-col items-center justify-center rounded-xl border px-2 py-1 text-[11px] font-semibold leading-tight transition-opacity ${BRANCH_STYLE[s.branch]} ${dim ? 'opacity-25' : ''} ${selected === n ? 'ring-1 ring-neutral-900 dark:ring-cyan-300' : ''}`}
                    >
                      <span className="text-[14px] font-bold">{n}</span>
                      <span>{s.branch}{s.contested ? ' ⚠' : ''}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="mt-3 min-h-[2.75rem] text-[12.5px]" aria-live="polite">
        {detail && detail.ok ? (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50/80 p-2.5 dark:border-white/10 dark:bg-white/[0.03]" data-testid="coronary-segment-detail">
            <p className="font-bold">Segment {detail.info.segment}: {detail.info.name}</p>
            <p className="mt-0.5 text-neutral-700 dark:text-slate-300">Assigned by the AHA model to the <strong>{detail.info.branch}</strong>{detail.info.contested ? ' (contested in the literature)' : ''}.</p>
            {detail.info.evidence.length === 0
              ? <p className="mt-1 text-neutral-600 dark:text-slate-400">No segment-specific caveat is recorded in the sources read.</p>
              : <ul className="mt-1 list-disc space-y-0.5 pl-4 text-neutral-700 dark:text-slate-300">{detail.info.evidence.map((e) => <li key={e.note}>{e.note}</li>)}</ul>}
          </div>
        ) : <p className="text-[12px] text-neutral-600 dark:text-slate-400">Tap a segment to see its assignment and the evidence notes.</p>}
      </div>

      <details className="mt-2 rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-2.5 dark:border-white/10 dark:bg-white/[0.02]">
        <summary className="cursor-pointer rounded-md text-[12px] font-semibold text-neutral-800 focus:outline-none dark:text-slate-200">
          Limits of this map
        </summary>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11.5px] leading-relaxed text-neutral-700 dark:text-slate-300">{AHA17_LIMITATIONS.map((l) => <li key={l}>{l}</li>)}</ul>
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-neutral-700 dark:text-slate-300">Population prevalence of coronary dominance: right {DOMINANCE_PREVALENCE.right}, left {DOMINANCE_PREVALENCE.left}, codominant {DOMINANCE_PREVALENCE.codominant}. The map does not change with dominance.</p>
      </details>
      <p className="mt-2.5 text-[11px] leading-relaxed text-neutral-500 dark:text-slate-400">
        Sources read in full text: PubMed {AHA17_SOURCES.assignment.pmid} ({AHA17_SOURCES.assignment.pmcid}) and {AHA17_SOURCES.crossCheck.pmid} ({AHA17_SOURCES.crossCheck.pmcid}). The original AHA statement (PubMed {AHA17_SOURCES.assignment.originalPmid}) was not accessible. Segment layout is a grouped list, not a drawn bull's-eye, because the orientation is not in the text read.
      </p>
    </details>
  )
}
