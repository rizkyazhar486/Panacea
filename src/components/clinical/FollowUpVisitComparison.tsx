// Two-visit clinical follow-up comparison panel embedded inside the existing AI-EMR screen.
// Reads ONE patient's encounters, vitals, and supportive results through the canonical
// LongitudinalPatientState — no parallel store, no automated diagnosis or therapy advice.
import { useEffect, useMemo, useState } from 'react'
import { Badge, Card, SectionTitle } from '../ui'
import {
  buildClinicalFollowUpState, compareFollowUpVisits, formatFollowUpComparisonForSoap,
  type FollowUpAccessContext, type FollowUpVisitRef,
} from '../../domains/clinical-operations/model/followUpVisitComparison'
import { angka } from '../../lib/perubahanLongitudinal'
import type { VitalTercatat } from '../../lib/emrLongitudinalBridge'
import type { EMRRecord, SupportiveResult } from '../../lib/types'

export interface FollowUpVisitComparisonProps {
  patientId: string; encounters: readonly EMRRecord[]; vitals: readonly VitalTercatat[]
  supportive: readonly SupportiveResult[]; access: FollowUpAccessContext
  canInsertIntoSoap: boolean; historicalReadOnly: boolean; onInsertIntoSoap: (summaryBlock: string) => void
}

function visitOptionLabel(v: EMRRecord): string {
  const date = (v.createdAt || v.updatedAt || '').slice(0, 10) || 'undated'
  const state = v.signedBy ? `Signed · ${v.signedBy}` : 'Draft'
  const c = v.anamnesis?.keluhanUtama?.trim()
  return `${date} · ${state} (${v.id})${c ? ` — ${c.slice(0, 42)}${c.length > 42 ? '…' : ''}` : ''}`
}

export function FollowUpVisitComparison({
  patientId, encounters, vitals, supportive, access, canInsertIntoSoap, historicalReadOnly, onInsertIntoSoap,
}: FollowUpVisitComparisonProps) {
  const sortedVisits = useMemo<EMRRecord[]>(() => {
    const byId = new Map<string, EMRRecord>()
    for (const enc of encounters) if (enc?.id && !byId.has(enc.id)) byId.set(enc.id, enc)
    return [...byId.values()].sort((a, b) => Date.parse(a.createdAt || a.updatedAt) - Date.parse(b.createdAt || b.updatedAt) || a.id.localeCompare(b.id))
  }, [encounters])

  const defaultVisitA = sortedVisits.length >= 2 ? sortedVisits[sortedVisits.length - 2]!.id : ''
  const defaultVisitB = sortedVisits.length >= 2 ? sortedVisits[sortedVisits.length - 1]!.id : ''
  const [visitAId, setVisitAId] = useState(defaultVisitA)
  const [visitBId, setVisitBId] = useState(defaultVisitB)
  const [insertedMessage, setInsertedMessage] = useState('')

  useEffect(() => { setVisitAId(defaultVisitA); setVisitBId(defaultVisitB); setInsertedMessage('') }, [patientId, defaultVisitA, defaultVisitB])

  const visitRefs = useMemo<FollowUpVisitRef[]>(
    () => sortedVisits.map((enc) => ({ id: enc.id, label: visitOptionLabel(enc), recordedAt: enc.createdAt || enc.updatedAt, record: enc })),
    [sortedVisits],
  )
  const selectedA = visitRefs.find((v) => v.id === visitAId) ?? null
  const selectedB = visitRefs.find((v) => v.id === visitBId) ?? null

  const comparison = useMemo(() => {
    if (!selectedA || !selectedB) return null
    const now = new Date()
    const { state, labels } = buildClinicalFollowUpState({ subjectId: patientId, vitals, supportive, asOf: now })
    return compareFollowUpVisits({ access, state, visitA: selectedA, visitB: selectedB, allVisits: visitRefs, asOf: now, consentPurpose: 'clinical-support', labels, sudut: 'dokter' })
  }, [access, patientId, selectedA, selectedB, supportive, visitRefs, vitals])

  const soapSummary = useMemo(
    () => (comparison && comparison.authorized && !comparison.error ? formatFollowUpComparisonForSoap(comparison) : ''),
    [comparison],
  )

  if (sortedVisits.length < 2) {
    return (
      <Card>
        <div data-followup-visit-comparison="empty">
          <SectionTitle title="Follow-up visit comparison" subtitle="Select two recorded visits to review comparable changes and separate incompatible readings without re-typing into SOAP." />
          <p className="text-xs text-neutral-500">At least two encounters are required to compare visits. Close a signed visit to start a follow-up visit; no placeholder visits are generated.</p>
        </div>
      </Card>
    )
  }

  function handleInsert() {
    if (!canInsertIntoSoap || historicalReadOnly || !soapSummary) return
    onInsertIntoSoap(soapSummary)
    setInsertedMessage('Inserted factual comparison into O · Objective (Vital Signs clinical notes). Review, save, and sign explicitly — never auto-signed.')
  }

  const hasObservations = Boolean(comparison && (comparison.comparable.length || comparison.notComparable.length || comparison.singleVisit.length))

  return (
    <Card>
      <div data-followup-visit-comparison="active" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionTitle title="Follow-up visit comparison" subtitle="Factual recorded observations across two visits — same method & unit show delta; different methods or units remain separate." />
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">No automated diagnosis or therapy</Badge>
            <button
              type="button" data-followup-insert-soap onClick={handleInsert}
              disabled={!canInsertIntoSoap || historicalReadOnly || !soapSummary || !comparison?.authorized}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-brand px-3.5 py-2 text-xs font-bold text-brand-dark transition hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Insert factual comparison into SOAP (Objective)
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {([['Earlier visit', 'data-followup-visit-a', visitAId, setVisitAId], ['Later visit', 'data-followup-visit-b', visitBId, setVisitBId]] as const).map(([label, attr, val, setter]) => (
            <label key={label} className="block text-xs">
              <span className="mb-1 block font-semibold uppercase tracking-wide text-neutral-500">{label}</span>
              <select
                aria-label={label} {...{ [attr]: '' }} value={val}
                onChange={(e) => { setter(e.target.value); setInsertedMessage('') }}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              >
                {visitRefs.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
            </label>
          ))}
        </div>

        {insertedMessage && <p role="status" data-followup-insert-status className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">{insertedMessage}</p>}
        {comparison && !comparison.authorized && <p role="alert" data-followup-denied={comparison.denialReason} className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">Access denied ({comparison.denialReason}): only authorized care-team clinicians may view this patient&apos;s longitudinal follow-up comparison.</p>}
        {comparison?.authorized && comparison.error === 'same-visit' && <p className="rounded-xl bg-neutral-50 px-3 py-2 text-xs text-neutral-600">Select two different visits to compare recorded changes.</p>}

        {comparison?.authorized && !comparison.error && (
          <div className="space-y-4">
            {!comparison.careTeamEnforced && <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">Session-scoped clinician preview: server-wide cross-clinician care-team isolation remains gated on PR #3323.</p>}

            <section aria-label="Comparable changes" data-followup-comparable>
              <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-500">Comparable observations ({comparison.comparable.length})</h3>
              {comparison.comparable.length === 0 ? (
                <p className="mt-1 text-xs text-neutral-500">No metrics share identical recorded method, unit, source kind, and observation type across these two visits.</p>
              ) : (
                <ul className="mt-2 divide-y divide-neutral-100 rounded-xl border border-neutral-100 bg-white">
                  {comparison.comparable.map((row) => (
                    <li key={`${row.metric}:${row.earlier.id}:${row.later.id}`} data-followup-comparable-metric={row.metric} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-neutral-900">{row.label}</div>
                        <div className="mt-0.5 text-[11px] text-neutral-500">{row.earlier.date} → {row.later.date} · {row.later.sourceLabel}</div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <div className="font-bold text-neutral-900">{angka(row.earlier.value)} → {angka(row.later.value)} <span className="font-normal text-neutral-500">{row.unit}</span></div>
                        <div className="text-[11px] font-semibold text-neutral-600">{row.absoluteDelta >= 0 ? '+' : '−'}{angka(Math.abs(row.absoluteDelta))} {row.unit}{row.relativeDelta !== null ? ` (${Math.round(Math.abs(row.relativeDelta) * 100)}%)` : ''}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-label="Separate observations not compared" data-followup-not-comparable>
              <h3 className="text-xs font-bold uppercase tracking-wide text-amber-800">Not comparable — shown separately without delta ({comparison.notComparable.length})</h3>
              {comparison.notComparable.length === 0 ? (
                <p className="mt-1 text-xs text-neutral-500">No incompatible cross-visit pairs in these two visits.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {comparison.notComparable.map((row) => (
                    <li key={`${row.metric}:${row.observations[0].id}:${row.observations[1].id}`} data-followup-withheld-metric={row.metric} data-followup-withheld-reason={row.reason} className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-neutral-900">{row.label}</span>
                        <span data-followup-no-delta className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">No delta computed</span>
                      </div>
                      <p className="mt-1 text-[11px] text-amber-900">{row.reasonLabel}</p>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {row.observations.map((obs, idx) => (
                          <div key={obs.id} data-followup-separate-observation={idx} className="rounded-lg border border-amber-200/70 bg-white px-2.5 py-2">
                            <div className="font-bold tabular-nums text-neutral-900">{angka(obs.value)} <span className="font-normal text-neutral-500">{obs.unit || '(no unit)'}</span></div>
                            <div className="mt-0.5 text-[11px] text-neutral-600">Date: {obs.date} · Source: {obs.sourceLabel}</div>
                          </div>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {comparison.singleVisit.length > 0 && (
              <section aria-label="Single-visit observations" data-followup-single-visit>
                <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-500">Recorded in one visit only ({comparison.singleVisit.length})</h3>
                <ul className="mt-1.5 divide-y divide-neutral-100 rounded-xl border border-neutral-100 bg-white text-xs">
                  {comparison.singleVisit.map(({ visitSlot, observation: o }) => (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <div><span className="font-semibold text-neutral-900">{o.label}</span><span className="ml-2 text-[11px] text-neutral-500">({visitSlot === 'earlier' ? 'Earlier visit' : 'Later visit'} · {o.date} · {o.sourceLabel})</span></div>
                      <span className="font-bold tabular-nums text-neutral-900">{angka(o.value)} <span className="font-normal text-neutral-500">{o.unit}</span></span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {comparison.visitNarrative && (
              <section aria-label="Visit SOAP summary" data-followup-narrative className="rounded-xl border border-neutral-100 bg-neutral-50/70 p-3 text-xs">
                <h3 className="font-bold uppercase tracking-wide text-neutral-500">Visit documentation summary</h3>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  {([['Earlier visit', comparison.visitNarrative.earlier], ['Later visit', comparison.visitNarrative.later]] as const).map(([title, entry]) => (
                    <div key={title} className="rounded-lg border border-neutral-200/80 bg-white p-2.5">
                      <div className="font-bold text-neutral-900">{title} · {entry.date} ({entry.signed ? `Signed by ${entry.signedBy ?? 'clinician'}` : 'Draft'})</div>
                      <p className="mt-1 text-neutral-700"><span className="font-semibold text-neutral-500">Chief complaint:</span> {entry.chiefComplaint}</p>
                      <p className="mt-0.5 text-neutral-700"><span className="font-semibold text-neutral-500">Problems:</span> {entry.problems.join('; ') || '—'}</p>
                      <p className="mt-0.5 text-neutral-700"><span className="font-semibold text-neutral-500">Verified plan:</span> {entry.verifiedPlan.join('; ') || '—'}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {!hasObservations && <p className="text-xs text-neutral-500">No active numeric observations were recorded in either selected visit (revoked, rejected, and simulated entries are excluded).</p>}
          </div>
        )}
      </div>
    </Card>
  )
}

export default FollowUpVisitComparison
