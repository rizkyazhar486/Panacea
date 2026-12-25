// Uji penelusuran lineage vertikal jantung -> DNA (engine/scale/lineageTrace.ts).
// Data lineage: src/lib/biology/cardiovascularVerticalLineage.ts. PMID 28956314, 32661902, 34745372,
// 39211905 diverifikasi ada dan sesuai topik di PubMed (2026-12-11); NCBI Gene 6262 = RYR2, 7134 = TNNC1.
import assert from 'node:assert/strict'
import { cardiovascularVerticalGraph, CARDIOVASCULAR_VERTICAL_GRAPH } from '../../src/lib/biology/cardiovascularVerticalLineage.ts'
import { evidenceHref, traceVerticalLineage } from '../../src/domains/body-exposure/engine/scale/lineageTrace.ts'
import type { VerticalBiologicalGraph } from '../../src/lib/biology/verticalBiologyGraph.ts'

const graf = cardiovascularVerticalGraph()

// --- Positif: lineage RyR2 ditelusuri utuh dari manusia sampai DNA, berurutan.
{
  const t = traceVerticalLineage(graf, 'cardio.ryr2-calcium-handling')
  assert.equal(t.ok, true)
  if (!t.ok) throw new Error('unreachable')
  assert.equal(t.steps.length, 18)
  assert.equal(t.steps[0].node?.id, 'human')
  assert.equal(t.steps.at(-1)?.node?.id, 'ryr2-dna')
  assert.deepEqual(t.steps.map((s) => s.index), Array.from({ length: 18 }, (_, i) => i))
  assert.deepEqual(
    t.steps.filter((s) => s.status === 'gap').map((s) => s.scale),
    ['cell-state', 'post-translational'],
  )
  // 16 terimplementasi dari 18 yang berlaku -> kelengkapan 16/18, tidak dibulatkan menjadi "lengkap".
  assert.equal(t.assessment.implemented, 16)
  assert.equal(t.assessment.gaps, 2)
  assert.equal(t.assessment.completeness, 16 / 18)
}

// --- Positif: relasi antar langkah diambil dari graf, termasuk melewati celah dan arah terbalik.
{
  const t = traceVerticalLineage(graf, 'cardio.ryr2-calcium-handling')
  if (!t.ok) throw new Error('trace failed')
  const ke = (id: string) => t.steps.find((s) => s.node?.id === id)!
  assert.deepEqual(ke('heart').linkFromPrevious, { fromNodeId: 'cardiovascular-system', kind: 'contains', reversed: false })
  assert.deepEqual(ke('ventricular-cardiomyocyte').linkFromPrevious, { fromNodeId: 'cardiac-dyad', kind: 'part-of', reversed: false })
  // Setelah celah cell-state, relasi tetap dihitung dari simpul terimplementasi terakhir.
  assert.deepEqual(ke('junctional-sarcoplasmic-reticulum').linkFromPrevious, { fromNodeId: 'ventricular-cardiomyocyte', kind: 'contains', reversed: false })
  assert.deepEqual(ke('ryr2-gene').linkFromPrevious, { fromNodeId: 'ryr2-transcript', kind: 'transcribed-from', reversed: false })
  assert.equal(ke('human').linkFromPrevious, null)
}

// --- Positif: relasi yang tercatat berlawanan arah dengan urutan langkah ditandai reversed, bukan dibuang.
{
  const kecil: VerticalBiologicalGraph = {
    id: 'uji.terbalik', rootNodeId: 'a', requiredScalePath: ['protein', 'rna'],
    nodes: [
      { id: 'a', label: 'A protein', scale: 'protein', status: 'implemented', truthScope: 'reference', evidence: [{ sourceId: 'PMID:1', role: 'mechanism' }] },
      { id: 'b', label: 'B transcript', scale: 'rna', status: 'implemented', truthScope: 'reference', evidence: [{ sourceId: 'PMID:2', role: 'mechanism' }] },
    ],
    relations: [{ from: 'b', to: 'a', kind: 'encoded-by' }],
    lineages: [{ id: 'l', label: 'l', steps: [{ scale: 'protein', status: 'implemented', nodeId: 'a' }, { scale: 'rna', status: 'implemented', nodeId: 'b' }] }],
  }
  const t = traceVerticalLineage(kecil, 'l')
  if (!t.ok) throw new Error('trace failed')
  assert.deepEqual(t.steps[1].linkFromPrevious, { fromNodeId: 'a', kind: 'encoded-by', reversed: true })
}

// --- Negatif: tidak ada relasi tercatat -> null, bukan relasi tebakan.
{
  const t = traceVerticalLineage(graf, 'cardio.ryr2-calcium-handling')
  if (!t.ok) throw new Error('trace failed')
  const rna = t.steps.find((s) => s.node?.id === 'ryr2-transcript')!
  assert.equal(rna.linkFromPrevious, null, 'cytosolic calcium -> RYR2 transcript has no recorded relation')
}

// --- Positif: tautan bukti hanya untuk format pasti.
assert.equal(evidenceHref('PMID:28956314'), 'https://pubmed.ncbi.nlm.nih.gov/28956314/')
assert.equal(evidenceHref('NCBI-GENE:6262'), 'https://www.ncbi.nlm.nih.gov/gene/6262')
// --- Negatif: rujukan internal dan format rusak tidak diberi URL karangan.
assert.equal(evidenceHref('repo:anatomyHierarchy:cardiovascular'), null)
assert.equal(evidenceHref('PMID:'), null)
assert.equal(evidenceHref('PMID:12ab'), null)
assert.equal(evidenceHref('pmid:28956314'), null)
assert.equal(evidenceHref('NCBI-GENE:6262 '), null)
{
  const t = traceVerticalLineage(graf, 'cardio.ryr2-calcium-handling')
  if (!t.ok) throw new Error('trace failed')
  const ryr2 = t.steps.find((s) => s.node?.id === 'ryr2-protein')!
  assert.deepEqual(ryr2.evidence.map((e) => e.href), [
    'https://pubmed.ncbi.nlm.nih.gov/11805843/',
    'https://pubmed.ncbi.nlm.nih.gov/28956314/',
    'https://pubmed.ncbi.nlm.nih.gov/32661902/',
    'https://www.ncbi.nlm.nih.gov/gene/6262',
  ])
  assert.equal(t.steps[0].evidence[0].href, null)
}

// --- Batas: langkah not-applicable membawa alasannya dan tanpa simpul/bukti.
{
  const t = traceVerticalLineage(graf, 'cardio.troponin-sarcomere')
  assert.equal(t.ok, true)
  if (!t.ok) throw new Error('unreachable')
  const na = t.steps.find((s) => s.status === 'not-applicable')!
  assert.equal(na.scale, 'membrane-organelle')
  assert.equal(na.node, null)
  assert.deepEqual(na.evidence, [])
  assert.match(na.reason ?? '', /cytoskeletal contractile apparatus/)
  assert.equal(t.assessment.notApplicable, 1)
  assert.equal(t.assessment.completeness, 15 / 17)
  for (const gap of t.steps.filter((s) => s.status === 'gap')) assert.match(gap.reason ?? '', /^VERTICAL GAP — NOT YET MODELED/)
}

// --- Negatif (gagal tertutup, tanpa langkah parsial): lineage tidak dikenal.
{
  const t = traceVerticalLineage(graf, 'cardio.tidak-ada')
  assert.deepEqual(t, { ok: false, reason: 'Unknown lineage: cardio.tidak-ada' })
}

// Graf rusak dibuat tanpa createVerticalBiologicalGraph agar tracer sendiri yang harus menolaknya.
const rusak = (ubah: (g: VerticalBiologicalGraph) => VerticalBiologicalGraph) => ubah(structuredClone(CARDIOVASCULAR_VERTICAL_GRAPH) as VerticalBiologicalGraph)
const ubahLangkah = (g: VerticalBiologicalGraph, i: number, patch: object): VerticalBiologicalGraph => ({
  ...g,
  lineages: g.lineages.map((l, li) => (li === 0 ? { ...l, steps: l.steps.map((s, si) => (si === i ? { ...s, ...patch } : s)) } : l)),
})

// --- Negatif: simpul yang dirujuk hilang.
{
  const t = traceVerticalLineage(rusak((g) => ubahLangkah(g, 2, { nodeId: 'jantung-hilang' })), 'cardio.ryr2-calcium-handling')
  assert.equal(t.ok, false)
  if (!t.ok) assert.equal(t.reason, 'Step 2 (organ) references a missing node: jantung-hilang')
  assert.equal('steps' in t, false)
}
// --- Negatif: skala langkah tidak cocok dengan skala simpul.
{
  const t = traceVerticalLineage(rusak((g) => ubahLangkah(g, 2, { nodeId: 'left-ventricle' })), 'cardio.ryr2-calcium-handling')
  assert.equal(t.ok, false)
  if (!t.ok) assert.equal(t.reason, 'Step 2 expects scale organ but node left-ventricle is substructure')
}
// --- Negatif: celah tanpa alasan tercatat ditolak (pasangan: celah yang sama dengan alasan diterima di atas).
{
  const t = traceVerticalLineage(rusak((g) => ubahLangkah(g, 7, { reason: '   ' })), 'cardio.ryr2-calcium-handling')
  assert.equal(t.ok, false)
  if (!t.ok) assert.equal(t.reason, "Step 7 (cell-state) is 'gap' without a recorded reason")
}
// --- Negatif: lineage kosong.
{
  const g = rusak((x) => ({ ...x, lineages: [{ id: 'kosong', label: 'kosong', steps: [] }] }))
  assert.deepEqual(traceVerticalLineage(g, 'kosong'), { ok: false, reason: 'Lineage kosong has no steps' })
}

// --- Determinisme dan tanpa efek samping pada graf sumber.
{
  const sebelum = JSON.stringify(graf)
  assert.deepEqual(traceVerticalLineage(graf, 'cardio.troponin-sarcomere'), traceVerticalLineage(graf, 'cardio.troponin-sarcomere'))
  assert.equal(JSON.stringify(graf), sebelum)
}

console.log('vertical-lineage-trace: PASS (heart -> DNA traversal, recorded relations only, exact evidence links, fail-closed on broken lineages)')
