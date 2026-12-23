// Penelusuran satu lineage vertikal (tubuh -> ... -> DNA) menjadi langkah yang siap ditampilkan.
//
// Murni dan deterministik: tanpa React/DOM/fetch/waktu. Gagal tertutup bila lineage atau simpul yang
// dirujuk tidak ada — tidak pernah mengembalikan sebagian langkah, karena lineage yang bolong diam-diam
// terbaca seolah lengkap.
//
// Tautan bukti hanya dibuat untuk pengenal yang formatnya pasti (PMID, NCBI Gene). Rujukan internal
// repositori ("repo:...") dan pengenal lain tidak diberi URL karangan; UI menampilkannya sebagai teks.
import {
  assessVerticalLineage,
  type BiologicalScale,
  type VerticalBiologicalGraph,
  type VerticalBiologicalNode,
  type VerticalBiologicalRelation,
  type VerticalEvidenceRole,
  type VerticalNodeStatus,
} from '../../../../lib/biology/verticalBiologyGraph.ts'

export interface TracedEvidence {
  readonly sourceId: string
  readonly role: VerticalEvidenceRole
  /** URL publik yang pasti untuk pengenal ini, atau null bila tidak ada format yang dikenal. */
  readonly href: string | null
}

export interface TracedStep {
  readonly index: number
  readonly scale: BiologicalScale
  readonly status: VerticalNodeStatus
  readonly node: VerticalBiologicalNode | null
  /** Alasan tercatat untuk langkah 'gap' / 'not-applicable'; null untuk langkah yang terimplementasi. */
  readonly reason: string | null
  readonly evidence: readonly TracedEvidence[]
  /**
   * Relasi yang tercatat antara simpul terimplementasi sebelumnya dan simpul ini (arah mana pun).
   * null bila tidak ada relasi langsung yang tercatat — tidak ditebak.
   */
  readonly linkFromPrevious: { readonly fromNodeId: string; readonly kind: VerticalBiologicalRelation['kind']; readonly reversed: boolean } | null
}

export type LineageTrace =
  | {
      readonly ok: true
      readonly lineageId: string
      readonly label: string
      readonly steps: readonly TracedStep[]
      readonly assessment: ReturnType<typeof assessVerticalLineage>
    }
  | { readonly ok: false; readonly reason: string }

const PMID = /^PMID:(\d{1,9})$/
const NCBI_GENE = /^NCBI-GENE:(\d{1,12})$/

export function evidenceHref(sourceId: string): string | null {
  const pmid = PMID.exec(sourceId)
  if (pmid) return `https://pubmed.ncbi.nlm.nih.gov/${pmid[1]}/`
  const gene = NCBI_GENE.exec(sourceId)
  if (gene) return `https://www.ncbi.nlm.nih.gov/gene/${gene[1]}`
  return null
}

function relationBetween(
  relations: readonly VerticalBiologicalRelation[],
  fromId: string,
  toId: string,
): TracedStep['linkFromPrevious'] {
  const forward = relations.find((r) => r.from === fromId && r.to === toId)
  if (forward) return { fromNodeId: fromId, kind: forward.kind, reversed: false }
  const backward = relations.find((r) => r.from === toId && r.to === fromId)
  if (backward) return { fromNodeId: fromId, kind: backward.kind, reversed: true }
  return null
}

export function traceVerticalLineage(graph: VerticalBiologicalGraph, lineageId: string): LineageTrace {
  const lineage = graph.lineages.find((l) => l.id === lineageId)
  if (!lineage) return { ok: false, reason: `Unknown lineage: ${lineageId}` }
  if (lineage.steps.length === 0) return { ok: false, reason: `Lineage ${lineageId} has no steps` }

  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const steps: TracedStep[] = []
  let previousNodeId: string | null = null

  for (const [index, step] of lineage.steps.entries()) {
    if (step.status === 'implemented') {
      const node = step.nodeId ? byId.get(step.nodeId) : undefined
      if (!node) return { ok: false, reason: `Step ${index} (${step.scale}) references a missing node: ${step.nodeId ?? '(none)'}` }
      if (node.scale !== step.scale) {
        return { ok: false, reason: `Step ${index} expects scale ${step.scale} but node ${node.id} is ${node.scale}` }
      }
      steps.push({
        index,
        scale: step.scale,
        status: 'implemented',
        node,
        reason: null,
        evidence: node.evidence.map((e) => ({ sourceId: e.sourceId, role: e.role, href: evidenceHref(e.sourceId) })),
        linkFromPrevious: previousNodeId ? relationBetween(graph.relations, previousNodeId, node.id) : null,
      })
      previousNodeId = node.id
    } else {
      if (!step.reason || !step.reason.trim()) {
        return { ok: false, reason: `Step ${index} (${step.scale}) is '${step.status}' without a recorded reason` }
      }
      steps.push({ index, scale: step.scale, status: step.status, node: null, reason: step.reason, evidence: [], linkFromPrevious: null })
    }
  }

  return { ok: true, lineageId: lineage.id, label: lineage.label, steps, assessment: assessVerticalLineage(lineage) }
}
