import {
  compareWithLastVisit,
  lastClosed,
  VITAL_LABEL,
  type EncounterSnapshot,
  type VitalReading,
} from '../../domains/clinical-operations/model/encounterSinceLastVisit'

// Read-only comparison of the last closed encounter with today's draft, so the
// clinician sees what moved before writing the SOAP note. Computed in the browser
// from data already on screen; nothing is sent anywhere and nothing is judged
// normal or abnormal.
export function SinceLastVisitPanel({ encounters, current, vitals }: {
  encounters: ReadonlyArray<EncounterSnapshot & { closedAt: string }>
  current: EncounterSnapshot
  vitals: readonly VitalReading[]
}) {
  const previous = lastClosed(encounters)
  if (!previous) return null
  const d = compareWithLastVisit(previous, current, vitals)
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))
  const list = (label: string, items: string[], attr: string) =>
    items.length > 0 && (
      <p data-since={attr}>
        <span className="font-semibold">{label}:</span> {items.join('; ')}
      </p>
    )
  const dx = d.diagnosis
  return (
    <section aria-label="Since last visit" data-since-last-visit className="mt-2 rounded-lg border border-neutral-200 px-3 py-2 text-xs">
      <p className="font-semibold">Since last visit · {new Date(previous.closedAt).toLocaleDateString('en-US')}</p>
      <p className="text-neutral-500">Differences only. This view does not judge any value; read the full records before deciding.</p>
      {d.chiefComplaint.changed && (
        <p data-since="complaint"><span className="font-semibold">Chief complaint:</span> {d.chiefComplaint.before || '—'} → {d.chiefComplaint.now || '—'}</p>
      )}
      {dx.kind === 'changed' && <p data-since="diagnosis"><span className="font-semibold">Primary diagnosis:</span> {dx.from.code} {dx.from.title} → {dx.to.code} {dx.to.title}</p>}
      {dx.kind === 'added' && <p data-since="diagnosis"><span className="font-semibold">Primary diagnosis added:</span> {dx.code} {dx.title}</p>}
      {dx.kind === 'removed' && <p data-since="diagnosis"><span className="font-semibold">Primary diagnosis not set yet</span> (last visit: {dx.code} {dx.title})</p>}
      {list('New problems', d.problems.added, 'problems-added')}
      {list('Problems not on today’s list', d.problems.dropped, 'problems-dropped')}
      {list('New verified plan', d.verifiedPlan.added, 'plan-added')}
      {list('Verified plan not repeated today', d.verifiedPlan.dropped, 'plan-dropped')}
      {d.vitals.length > 0 ? (
        <ul className="mt-1" data-since="vitals">
          {d.vitals.map((v) => (
            <li key={v.key} className="flex justify-between gap-3 tabular-nums">
              <span>{VITAL_LABEL[v.key].label}</span>
              <span>{fmt(v.before)} → {fmt(v.after)} {VITAL_LABEL[v.key].unit} ({v.delta > 0 ? '+' : ''}{fmt(v.delta)})</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-neutral-500" data-since="vitals-missing">Vitals: needs a reading from before and after the last visit to compare.</p>
      )}
    </section>
  )
}
