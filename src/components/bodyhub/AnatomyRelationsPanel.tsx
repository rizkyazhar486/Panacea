import { useEffect, useState } from 'react'
import type { BodySystemId } from '../../lib/bodySystemSourceWave'
import {
  anatomyRelationCoverage,
  anatomyRelationTarget,
  anatomyTargetConnections,
  loadAnatomyRelations,
  type AnatomyRelation,
  type AnatomyRelationsData,
} from '../../domains/body-exposure/data/anatomyRelations'

interface AnatomyRelationsPanelProps {
  systemId: BodySystemId
  targets: readonly { id: string; label: string }[]
}

const LIST_LIMIT = 8

// One group of related structures. An empty group says Uberon asserts nothing there rather than staying silent,
// so a missing nerve or vessel reads as a gap in the ontology, not as "none exists".
function RelationGroup({ title, edges, side }: { title: string; edges: readonly AnatomyRelation[]; side: 'from' | 'to' }) {
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? edges : edges.slice(0, LIST_LIMIT)
  return (
    <div className="rounded-[12px] border border-white/[.06] bg-black/20 p-2">
      <div className="text-[8px] font-black uppercase tracking-[.14em] text-white/45">{title} · {edges.length}</div>
      {edges.length === 0 ? (
        <div className="mt-1 text-[9px] text-white/30">Not asserted in this Uberon release</div>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {shown.map((edge) => {
            const id = side === 'from' ? edge.from : edge.to
            return (
              <li key={`${edge.relation}|${edge.from}|${edge.to}`} className="flex items-baseline justify-between gap-2 text-[9px]">
                <span className="min-w-0 truncate font-bold text-white/75">{side === 'from' ? edge.fromLabel : edge.toLabel}</span>
                <span className="shrink-0 font-mono text-[8px] text-white/30" title={`${edge.uberonRelation} (${edge.uberonRelationId ?? 'no RO id'})${edge.source ? ` · source ${edge.source}` : ''}`}>{id}</span>
              </li>
            )
          })}
        </ul>
      )}
      {edges.length > LIST_LIMIT && (
        <button
          type="button"
          data-pmd-native="true"
          onClick={() => setExpanded((value) => !value)}
          className="mt-1 min-h-8 text-[9px] font-black text-cyan-200/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50"
        >
          {expanded ? 'Show fewer' : `Show all ${edges.length}`}
        </button>
      )}
    </div>
  )
}

export default function AnatomyRelationsPanel({ systemId, targets }: AnatomyRelationsPanelProps) {
  const [data, setData] = useState<AnatomyRelationsData | null>(null)
  const [error, setError] = useState('')
  const [targetId, setTargetId] = useState(targets[0]?.id ?? '')

  useEffect(() => {
    let alive = true
    loadAnatomyRelations()
      .then((loaded) => { if (alive) setData(loaded) })
      .catch(() => { if (alive) setError('Anatomical relations could not be loaded.') })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    setTargetId(targets[0]?.id ?? '')
  }, [systemId, targets])

  if (error) return <p role="alert" className="text-[9px] text-red-100/80">{error}</p>
  if (!data) return <p role="status" className="text-[9px] text-white/40">Loading Uberon relations…</p>

  const target = anatomyRelationTarget(data, systemId, targetId)
  const connections = target ? anatomyTargetConnections(target) : null
  const coverage = anatomyRelationCoverage(data)

  return (
    <div className="space-y-2" data-anatomy-relations="uberon">
      <label className="block text-[8px] font-black uppercase tracking-[.14em] text-white/45">
        Structure
        <select
          value={targetId}
          onChange={(event) => setTargetId(event.target.value)}
          className="mt-1 min-h-10 w-full rounded-[12px] border border-white/[.08] bg-black/40 px-2 text-[10px] font-bold normal-case tracking-normal text-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/50"
        >
          {targets.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>

      {target && connections ? (
        <>
          <div className="flex flex-wrap gap-1">
            {target.terms.map((term) => (
              <span key={term.id} className="rounded-full border border-white/[.08] bg-white/[.03] px-2 py-0.5 font-mono text-[8px] text-white/55">
                {term.label} · {term.id}{term.fma ? ` · ${term.fma}` : ''}
              </span>
            ))}
          </div>
          <div className="grid gap-1.5">
            <RelationGroup title="Blood supply from" edges={connections.suppliedBy} side="from" />
            <RelationGroup title="Drained by" edges={connections.drainedBy} side="from" />
            <RelationGroup title="Innervated by" edges={connections.innervatedBy} side="from" />
            {connections.supplies.length > 0 && <RelationGroup title="Supplies blood to" edges={connections.supplies} side="to" />}
            {connections.drains.length > 0 && <RelationGroup title="Drains blood from" edges={connections.drains} side="to" />}
            {connections.innervates.length > 0 && <RelationGroup title="Innervates" edges={connections.innervates} side="to" />}
            <RelationGroup title="Part of" edges={connections.partOf} side="to" />
            <RelationGroup title="Has part" edges={connections.hasPart} side="from" />
          </div>
          {target.excludedNotHumanAttested > 0 && (
            <p className="text-[8px] leading-relaxed text-white/30">
              {target.excludedNotHumanAttested} further Uberon relation{target.excludedNotHumanAttested === 1 ? '' : 's'} omitted: one end has no human attestation (FMA or Human Reference Atlas).
            </p>
          )}
        </>
      ) : (
        <p className="text-[9px] text-amber-100/70">No Uberon mapping for this structure.</p>
      )}

      <p className="text-[8px] leading-relaxed text-white/30">
        Uberon {/\d{4}-\d{2}-\d{2}/.exec(data.provenance.release)?.[0]} human view · CC BY 3.0 · blood supply asserted for {coverage.withBloodSupply}/{coverage.targets} structures, innervation for {coverage.withInnervation}/{coverage.targets}. Generic reference anatomy, not a patient-specific model.
      </p>
    </div>
  )
}
