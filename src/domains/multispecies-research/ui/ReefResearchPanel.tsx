import { useEffect, useMemo, useState } from 'react'
import { NCRMP_FGB as TABLE } from '../data/ncrmpFgb.generated.ts'
import { NCRMP_FGB_MANIFEST as SOURCE } from '../data/ncrmpFgbManifest.ts'
import { buildEvidence, REEF_STATUS, reefSubjects } from '../engine/evidence.ts'
import { FGB_GRID_CELLS } from '../engine/coverage.ts'
import { PLOT_KINDS, PLOT_METRES, plotShares } from '../engine/reefPlot.ts'
import { researchAccess } from '../engine/separation.ts'
import { buildTimeline, NOT_RECORDED, stepSurvey } from '../engine/surveyTimeline.ts'
import { TRUTH_CLASSES, type TruthClass } from '../model/subject.ts'
import { PLOT_COLORS, PLOT_NAMES } from './plotColors.ts'
import { ReefCoverChart } from './ReefCoverChart.tsx'
import { ReefPlotViewer, type ReefView } from './ReefPlotViewer.tsx'

const TIMELINE = buildTimeline(TABLE)
const LAST = TIMELINE.length - 1
const BUTTON = 'min-h-11 rounded-xl border border-neutral-300 px-4 text-sm font-semibold text-neutral-800 disabled:opacity-40 dark:border-white/20 dark:text-neutral-100'
const NOTE = 'text-sm leading-relaxed text-neutral-600 dark:text-neutral-300'
const HEAD = 'cursor-pointer min-h-11 py-2 text-sm font-bold text-neutral-900 dark:text-white'
const pct = (v: number) => `${v.toFixed(1)}%`

const Tag = ({ of }: { of: TruthClass }) => (
  <span title={TRUTH_CLASSES[of]} className="inline-block rounded-full border border-neutral-400 px-2 text-xs font-semibold capitalize text-neutral-700 dark:border-white/30 dark:text-neutral-200">{of}</span>
)

export default function ReefResearchPanel() {
  const [index, setIndex] = useState(LAST)
  const [playing, setPlaying] = useState(false)
  const [view, setView] = useState<ReefView>('side')
  const entry = TIMELINE[index]
  const groups = entry.kind === 'survey' ? entry.groups : null
  const shares = useMemo(() => (groups ? plotShares(groups) : null), [groups])
  const subjects = useMemo(() => reefSubjects(TABLE), [])
  const surveyAt = TABLE.years.indexOf(entry.year)

  useEffect(() => {
    if (!playing) return
    const next = stepSurvey(TIMELINE, index, 1)
    if (next === index) { setPlaying(false); return }
    const timer = setTimeout(() => setIndex(next), 1800)
    return () => clearTimeout(timer)
  }, [playing, index])

  const pick = (i: number) => { setPlaying(false); setIndex(i) }
  const play = () => { if (!playing && index === LAST) setIndex(0); setPlaying(!playing) }
  const save = () => {
    const evidence = buildEvidence(TABLE, SOURCE, TIMELINE, entry.year)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(evidence, null, 1)], { type: 'application/json' }))
    link.download = `reef-evidence-${entry.year}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  if (entry.kind !== 'survey' || !shares) return null
  const coral = entry.groups[0]
  return (
    <section data-reef-panel data-reef-year={entry.year} aria-labelledby="reef-title" className="space-y-4">
      <header className="space-y-1">
        <h3 id="reef-title" className="text-lg font-bold text-neutral-900 dark:text-white">Coral reef, Flower Garden Banks</h3>
        <p className={NOTE}>Real diver surveys from NOAA, 2013 to 2026. For research and teaching. Not yet checked against independent field data.</p>
      </header>

      <div aria-live="polite">
        <p className="text-3xl font-bold text-neutral-900 dark:text-white">{pct(coral.mean)} <span className="text-base font-semibold">stony coral in {entry.year}</span></p>
        <p className={NOTE}>
          {coral.range95 && <>95% range {pct(coral.range95[0])} to {pct(coral.range95[1])}. </>}{entry.sites} sites, {entry.from} to {entry.to}. <Tag of="derived" />
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={BUTTON} disabled={stepSurvey(TIMELINE, index, -1) === index} onClick={() => pick(stepSurvey(TIMELINE, index, -1))}>Earlier</button>
        <button type="button" className={BUTTON} aria-pressed={playing} onClick={play}>{playing ? 'Pause' : 'Play surveys'}</button>
        <button type="button" className={BUTTON} disabled={stepSurvey(TIMELINE, index, 1) === index} onClick={() => pick(stepSurvey(TIMELINE, index, 1))}>Later</button>
        <button type="button" className={BUTTON} onClick={() => setView(view === 'side' ? 'above' : 'side')}>{view === 'side' ? 'See from above' : 'See from the side'}</button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <figure className="min-w-0 space-y-2">
          <ReefPlotViewer shares={shares} view={view} label={`Drawn ${PLOT_METRES} by ${PLOT_METRES} metre reef plot with ${pct(shares[0])} stony coral, matching the ${entry.year} survey`} />
          <figcaption className={NOTE}><Tag of="simulated" /> The share of each colour matches the {entry.year} survey. Where the colonies sit and how they look is drawn, not measured.</figcaption>
        </figure>
        <ul className="space-y-1 self-start text-sm text-neutral-800 dark:text-neutral-100">
          {PLOT_KINDS.map((k, i) => (
            <li key={k} className="flex items-center gap-2 py-1">
              <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded" style={{ background: PLOT_COLORS[k] }} />
              <span className="flex-1">{PLOT_NAMES[k]}</span><span className="tabular-nums">{pct(shares[i])}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-1">
        <ReefCoverChart timeline={TIMELINE} active={index} onPick={pick} />
        <p className={NOTE}>Each survey visited different random sites, so a change between years is not the growth or death of a followed colony. A dash is a year without a survey.</p>
      </div>

      <details>
        <summary className={HEAD}>Numbers by year</summary>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-neutral-800 dark:text-neutral-100">
            <thead><tr><th className="p-1">Year</th><th className="p-1">Stony coral</th><th className="p-1">95% range</th><th className="p-1">Sites</th><th className="p-1">Depth blank</th></tr></thead>
            <tbody>{TIMELINE.map((t) => (t.kind === 'survey'
              ? <tr key={t.year}><td className="p-1">{t.year}</td><td className="p-1">{pct(t.groups[0].mean)}</td><td className="p-1">{t.groups[0].range95?.map(pct).join(' to ') ?? 'too few sites'}</td><td className="p-1">{t.sites}</td><td className="p-1">{t.missingDepth}</td></tr>
              : <tr key={t.year}><td className="p-1">{t.year}</td><td className="p-1" colSpan={4}>No survey</td></tr>))}</tbody>
          </table>
        </div>
      </details>

      <details>
        <summary className={HEAD}>Coral species recorded</summary>
        <p className={NOTE}>NOAA’s mean cover in {entry.year}. <Tag of="reference" /> Name ids come from the World Register of Marine Species, as NOAA filed them. Single colonies were not recorded.</p>
        <ul className="mt-2 grid gap-x-6 text-sm text-neutral-800 sm:grid-cols-2 dark:text-neutral-100">
          {TABLE.species.map((s, i) => {
            const c = s.cover[surveyAt]
            return <li key={s.name} className="flex justify-between gap-3 py-1"><span><i>{s.name}</i> <span className="text-xs text-neutral-500 dark:text-neutral-400">{subjects[0].taxa[i].id ?? 'no id in source'}</span></span><span className="tabular-nums">{c === null ? 'no value' : c[2] === 0 ? 'not seen' : `${c[0].toFixed(2)}%`}</span></li>
          })}
        </ul>
      </details>

      <details>
        <summary className={HEAD}>Source, method and limits</summary>
        <div className={`space-y-2 ${NOTE}`}>
          <p>{SOURCE.acquisition} Cover is coral points divided by all valid points. The range uses the standard error for sites drawn at random from {FGB_GRID_CELLS} grid cells.</p>
          <ul className="list-disc space-y-1 pl-5">{SOURCE.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
          <p>Not recorded: {NOT_RECORDED.join(', ')}. {researchAccess('read-site-position').reason}</p>
          <dl className="grid gap-1 sm:grid-cols-[auto_1fr] sm:gap-x-4">{Object.entries(REEF_STATUS).map(([k, v]) => <div key={k} className="contents"><dt className="font-semibold capitalize">{k.replace(/([A-Z])/g, ' $1').toLowerCase()}</dt><dd>{v}</dd></div>)}</dl>
          <p>{SOURCE.licence} {SOURCE.allowedUse}</p>
          <p className="break-words">{SOURCE.attribution}</p>
          <p><a className="font-semibold underline" href={SOURCE.sourceUrl} target="_blank" rel="noreferrer">Open the NOAA archive</a></p>
        </div>
      </details>

      <button type="button" className={BUTTON} onClick={save}>Save the {entry.year} evidence file</button>
    </section>
  )
}
