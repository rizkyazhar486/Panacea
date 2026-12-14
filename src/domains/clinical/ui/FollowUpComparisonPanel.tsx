import { useEffect, useMemo, useState } from 'react'
import { angka } from '../../../lib/perubahanLongitudinal'
import type { ConsentEnvelope, LongitudinalEvent } from '../../../lib/panaceaLongitudinalState'
import type { VitalTercatat } from '../../../lib/emrLongitudinalBridge'
import type { EMRRecord } from '../../../lib/types'
import {
  buildClinicalFollowUpState,
  buildFollowUpSoapDraft,
  compareAuthorizedFollowUpVisits,
  type ComparableObservationChange,
  type FollowUpAccessPolicy,
  type FollowUpActor,
  type FollowUpVisitWindow,
  type SupportiveResultTercatat,
  type TraceableObservation,
} from '../engine/followUpComparison'

export interface FollowUpComparisonPanelProps {
  readonly patientId: string
  readonly encounters: readonly EMRRecord[]
  readonly vitals: readonly VitalTercatat[]
  readonly supportive: readonly SupportiveResultTercatat[]
  readonly extraEvents?: readonly LongitudinalEvent[]
  readonly actor: FollowUpActor | null
  readonly policy: FollowUpAccessPolicy
  readonly canInsertSoap: boolean
  readonly onInsertIntoSoap: (objectiveText: string, subjectiveText: string) => void
  readonly now?: Date
}

function formatVisitOption(enc: EMRRecord, index: number): string {
  const date = enc.createdAt ? enc.createdAt.slice(0, 10) : 'undated'
  return `Visit ${index + 1} · ${date} · ${enc.signedBy ? `Signed (${enc.signedBy})` : 'Draft'} · ${enc.id.slice(0, 12)}`
}

function formatDelta(row: ComparableObservationChange): string {
  const sign = row.absoluteDelta > 0 ? '+' : row.absoluteDelta < 0 ? '−' : ''
  return `${sign}${angka(Math.abs(row.absoluteDelta))} ${row.unit}`
}

function VisitSelect({
  label,
  selectKey,
  value,
  encounters,
  onChange,
}: {
  label: string
  selectKey: 'visit-a' | 'visit-b'
  value: string
  encounters: readonly EMRRecord[]
  onChange: (id: string) => void
}) {
  return (
    <label className="block text-xs font-semibold text-neutral-700">
      <span className="mb-1 block text-[11px] uppercase tracking-wide text-neutral-500">{label}</span>
      <select
        aria-label={label}
        data-follow-up-select={selectKey}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-[44px] w-full rounded-xl border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
      >
        {encounters.map((enc, idx) => (
          <option key={enc.id} value={enc.id}>{formatVisitOption(enc, idx)}</option>
        ))}
      </select>
    </label>
  )
}

function ObservationBox({ label, obs }: { label: string; obs: TraceableObservation }) {
  return (
    <div className="rounded-lg border border-amber-200/80 bg-white px-2.5 py-2">
      <div className="text-[10px] font-bold uppercase text-neutral-500">{label} · {obs.date}</div>
      <div className="mt-0.5 text-sm font-extrabold tabular-nums text-neutral-900">
        {angka(obs.value)} <span className="text-xs font-medium text-neutral-600">{obs.unit}</span>
      </div>
      <div className="mt-0.5 text-[11px] text-neutral-600">Source: {obs.sourceLabel}</div>
    </div>
  )
}

export function FollowUpComparisonPanel({
  patientId, encounters, vitals, supportive, extraEvents, actor, policy, canInsertSoap, onInsertIntoSoap, now,
}: FollowUpComparisonPanelProps) {
  const chronological = useMemo(
    () => [...encounters].sort((a, b) => Date.parse(a.createdAt || a.updatedAt || '') - Date.parse(b.createdAt || b.updatedAt || '')),
    [encounters],
  )
  const [visitAId, setVisitAId] = useState('')
  const [visitBId, setVisitBId] = useState('')
  const [insertedKey, setInsertedKey] = useState<string | null>(null)

  useEffect(() => {
    if (chronological.length < 2) {
      setVisitAId('')
      setVisitBId('')
      setInsertedKey(null)
      return
    }
    const ids = new Set(chronological.map((e) => e.id))
    const defaultA = chronological[chronological.length - 2]!.id
    const defaultB = chronological[chronological.length - 1]!.id
    setVisitAId((prev) => (prev && ids.has(prev) ? prev : defaultA))
    setVisitBId((prev) => (prev && ids.has(prev) && prev !== defaultA ? prev : defaultB))
    setInsertedKey(null)
  }, [chronological])

  const evaluationTime = useMemo(() => now ?? new Date(), [now, patientId, vitals.length, supportive.length, visitAId, visitBId])

  const comparison = useMemo(() => {
    if (chronological.length < 2) return null
    const encA = chronological.find((e) => e.id === visitAId)
    const encB = chronological.find((e) => e.id === visitBId)
    if (!encA || !encB) return null
    const consent: ConsentEnvelope = { granted: true, purposes: ['clinical-support'], grantedAt: new Date(0).toISOString() }
    const { state, labels } = buildClinicalFollowUpState({
      patientId, vitals, supportive, extraEvents, consent, receivedAt: evaluationTime.toISOString(),
    })
    const toWindow = (enc: EMRRecord, idx: number): FollowUpVisitWindow => ({
      id: enc.id, patientId: enc.patientId, label: `Visit ${idx + 1}`, openedAt: enc.createdAt || enc.updatedAt, record: enc,
    })
    return compareAuthorizedFollowUpVisits({
      actor,
      policy,
      patientId,
      state,
      visitA: toWindow(encA, chronological.findIndex((e) => e.id === encA.id)),
      visitB: toWindow(encB, chronological.findIndex((e) => e.id === encB.id)),
      now: evaluationTime,
      labels,
    })
  }, [actor, chronological, evaluationTime, extraEvents, patientId, policy, supportive, visitAId, visitBId, vitals])

  const soapDraft = useMemo(() => (comparison && comparison.ok ? buildFollowUpSoapDraft(comparison) : null), [comparison])

  if (chronological.length < 2) {
    return (
      <div data-follow-up-comparison="empty" className="mt-4 rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 px-3 py-2.5 text-xs text-neutral-600">
        Follow-up comparison activates when at least two visits exist for this patient. Close a signed encounter to start a follow-up visit.
      </div>
    )
  }

  const pairKey = comparison && comparison.ok ? `${comparison.earlierVisit.id}::${comparison.laterVisit.id}` : ''
  const alreadyInserted = Boolean(pairKey && insertedKey === pairKey)

  return (
    <section data-follow-up-comparison="v1" aria-label="Follow-up visit comparison" className="mt-4 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-neutral-900">Follow-up comparison (two visits)</h3>
          <p className="mt-0.5 text-xs text-neutral-600">
            Compares only readings with matching method and unit. Different methods or units stay separate without a delta. No automatic diagnosis or therapy recommendation.
          </p>
        </div>
        <span className="rounded-full border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700">Deterministic · No AI</span>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <VisitSelect label="Baseline visit" selectKey="visit-a" value={visitAId} encounters={chronological} onChange={(id) => { setVisitAId(id); setInsertedKey(null) }} />
        <VisitSelect label="Follow-up visit" selectKey="visit-b" value={visitBId} encounters={chronological} onChange={(id) => { setVisitBId(id); setInsertedKey(null) }} />
      </div>

      {comparison && !comparison.ok && (
        <p role="alert" data-follow-up-error={comparison.reason} className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          {comparison.reason === 'same_visit' ? 'Choose two different visits to compare.'
            : comparison.reason === 'invalid_timestamp' ? 'Visit timestamps are incomplete; comparison cannot run.'
              : 'Follow-up comparison is unavailable for this account.'}
        </p>
      )}

      {comparison && comparison.ok && (
        <div className="mt-4 space-y-4">
          <div data-follow-up-comparable>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-brand-dark">Comparable changes ({comparison.comparable.length})</h4>
              <span className="text-[11px] text-neutral-500">{comparison.earlierVisit.date} → {comparison.laterVisit.date}</span>
            </div>
            {comparison.comparable.length === 0 ? (
              <p className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-600">
                No paired observations with matching method and unit between these two visits.
              </p>
            ) : (
              <>
                <div className="hidden overflow-hidden rounded-xl border border-neutral-200 bg-white lg:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-neutral-100 text-[11px] uppercase tracking-wide text-neutral-600">
                      <tr><th className="px-3 py-2 font-semibold">Metric</th><th className="px-3 py-2 font-semibold">Baseline</th><th className="px-3 py-2 font-semibold">Follow-up</th><th className="px-3 py-2 font-semibold">Change</th><th className="px-3 py-2 font-semibold">Source</th></tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {comparison.comparable.map((row) => (
                        <tr key={row.metric} data-comparable-metric={row.metric}>
                          <td className="px-3 py-2 font-bold text-neutral-900">{row.label}</td>
                          <td className="px-3 py-2 tabular-nums text-neutral-800"><span className="font-semibold">{angka(row.before.value)} {row.unit}</span><span className="ml-1.5 text-[11px] text-neutral-500">({row.before.date})</span></td>
                          <td className="px-3 py-2 tabular-nums text-neutral-800"><span className="font-semibold">{angka(row.after.value)} {row.unit}</span><span className="ml-1.5 text-[11px] text-neutral-500">({row.after.date})</span></td>
                          <td className="px-3 py-2 font-bold tabular-nums text-brand-dark">
                            {formatDelta(row)}
                            {row.relativeDelta !== null && <span className="ml-1 font-normal text-neutral-500">({row.relativeDelta >= 0 ? '+' : '−'}{Math.round(Math.abs(row.relativeDelta) * 100)}%)</span>}
                          </td>
                          <td className="px-3 py-2 text-neutral-600">{row.sourceLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="space-y-2 lg:hidden">
                  {comparison.comparable.map((row) => (
                    <li key={row.metric} data-comparable-card={row.metric} className="rounded-xl border border-neutral-200 bg-white p-3 text-xs">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-bold text-neutral-900">{row.label}</span>
                        <span className="font-bold tabular-nums text-brand-dark">{formatDelta(row)}</span>
                      </div>
                      <div className="mt-1 tabular-nums text-neutral-800">{angka(row.before.value)} {row.unit} ({row.before.date}) → {angka(row.after.value)} {row.unit} ({row.after.date})</div>
                      <div className="mt-1 text-[11px] text-neutral-500">Source: {row.sourceLabel}</div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          {comparison.incomparable.length > 0 && (
            <div data-follow-up-incomparable>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-900">Shown separately · not comparable ({comparison.incomparable.length})</h4>
              <ul className="space-y-2">
                {comparison.incomparable.map((pair) => (
                  <li key={`${pair.metric}:${pair.earlier.id}:${pair.later.id}`} data-incomparable-metric={pair.metric} data-incomparable-reason={pair.reason} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-bold text-neutral-900">{pair.label}</span>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">No delta · {pair.reason}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-amber-900">{pair.reasonLabel}</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <ObservationBox label="Observation 1" obs={pair.earlier} />
                      <ObservationBox label="Observation 2" obs={pair.later} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {comparison.singleVisitOnly.length > 0 && (
            <details className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs" data-follow-up-single-visit>
              <summary className="cursor-pointer font-semibold text-neutral-700">Recorded in one visit only ({comparison.singleVisitOnly.length}) — no paired reading</summary>
              <ul className="mt-2 divide-y divide-neutral-100">
                {comparison.singleVisitOnly.map((item) => (
                  <li key={item.observation.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span className="font-semibold text-neutral-800">{item.label} <span className="font-normal text-neutral-500">· {item.observation.date} · {item.observation.sourceLabel}</span></span>
                    <span className="font-bold tabular-nums text-neutral-900">{angka(item.observation.value)} {item.observation.unit}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <details className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs" data-follow-up-visit-context>
            <summary className="cursor-pointer font-semibold text-neutral-700">Recorded visit context ({comparison.earlierVisit.date} vs {comparison.laterVisit.date})</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {[comparison.earlierVisit, comparison.laterVisit].map((v) => (
                <div key={v.id} className="rounded-lg bg-neutral-50 p-2.5">
                  <div className="font-bold text-neutral-900">{v.label} · {v.date}</div>
                  <div className="mt-1 text-neutral-700">Chief complaint: {v.chiefComplaint || 'Not recorded'}</div>
                  <div className="mt-0.5 text-neutral-600">Verified plan: {v.verifiedPlanItems.length ? v.verifiedPlanItems.join('; ') : 'None recorded'}</div>
                  <div className="mt-0.5 text-[11px] text-neutral-500">{v.signedBy ? `Signed by ${v.signedBy}` : 'Unsigned draft'}</div>
                </div>
              ))}
            </div>
          </details>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-3">
            <p className="text-[11px] text-neutral-600" aria-live="polite" data-follow-up-soap-status>
              {alreadyInserted ? 'Comparison inserted into SOAP Objective below. Review, edit, save, and sign manually.'
                : canInsertSoap ? 'Insert these traceable observations directly into your active SOAP Objective without re-typing.'
                  : 'Open the active editable encounter as a verified clinician to insert into SOAP.'}
            </p>
            <button
              type="button"
              data-follow-up-insert-soap
              disabled={!canInsertSoap || !soapDraft || alreadyInserted}
              onClick={() => { if (soapDraft && canInsertSoap && pairKey) { onInsertIntoSoap(soapDraft.objectiveNote, soapDraft.subjectiveNote); setInsertedKey(pairKey) } }}
              className="min-h-[44px] shrink-0 rounded-xl bg-neutral-950 px-4 text-xs font-bold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {alreadyInserted ? 'Inserted into SOAP Objective ✓' : 'Insert comparison into SOAP Objective'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export default FollowUpComparisonPanel
