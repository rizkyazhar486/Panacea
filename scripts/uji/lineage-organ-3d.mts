// Kembali dari lineage (sel/protein/DNA) ke organ di penampil 3D BodyExplorer.
// Organ ditentukan dari simpul skala 'organ' yang terimplementasi, lalu dipetakan EKSPLISIT ke ORGAN_FOCUS.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cardiovascularVerticalGraph } from '../../src/lib/biology/cardiovascularVerticalLineage.ts'
import { traceVerticalLineage, type TracedStep } from '../../src/domains/body-exposure/engine/scale/lineageTrace.ts'
import { lineageOrganStep } from '../../src/domains/body-exposure/engine/scale/lineageOrganStep.ts'
import { resolveLineageOrgan3d } from '../../src/pages/bodyhub/lineageOrgan3d.ts'

const graf = cardiovascularVerticalGraph()

// Positif: kedua lineage jantung kembali ke organ 'heart' yang ada di ORGAN_FOCUS.
for (const id of ['cardio.ryr2-calcium-handling', 'cardio.troponin-sarcomere']) {
  const t = traceVerticalLineage(graf, id)
  if (!t.ok) throw new Error(t.reason)
  const organ = lineageOrganStep(t.steps)
  assert.deepEqual(organ, { nodeId: 'heart', label: t.steps.find((s) => s.node?.id === 'heart')!.node!.label })
  const fokus = resolveLineageOrgan3d(organ!.nodeId)
  assert.equal(fokus?.key, 'heart')
  assert.equal(fokus?.layer, 'cardiovascular')
}

// Negatif: langkah organ yang berupa celah tidak menjadi tujuan.
{
  const t = traceVerticalLineage(graf, 'cardio.ryr2-calcium-handling')
  if (!t.ok) throw new Error(t.reason)
  const celah: TracedStep[] = t.steps.map((s) => (s.scale === 'organ' ? { ...s, status: 'gap', node: null, reason: 'uji' } : s))
  assert.equal(lineageOrganStep(celah), null)
  assert.equal(lineageOrganStep(t.steps.filter((s) => s.scale !== 'organ')), null)
}

// Negatif: nama simpul tidak pernah ditebak; peta yang menunjuk organ tak dikenal ditolak.
assert.equal(resolveLineageOrgan3d('left-ventricle'), null)
assert.equal(resolveLineageOrgan3d('lungs'), null, 'lungs ada di ORGAN_FOCUS tetapi tidak dipetakan dari lineage mana pun')
assert.equal(resolveLineageOrgan3d('toString'), null, 'properti prototipe bukan entri peta')
assert.equal(resolveLineageOrgan3d('heart', { heart: 'jantung-tidak-ada' }), null)

// Kabel: BodyExplorer meneruskan resolver ke panel, dan target gulir memang ada di penampil.
const be = readFileSync(new URL('../../src/pages/bodyhub/BodyExplorer.tsx', import.meta.url), 'utf8')
// organ3d must reach the panel; the only extra prop allowed is onBukaOrgan (multiscale explorer, #3293).
assert.match(be, /<VertikalMolekulerPanel organ3d=\{organ3dDariLineage\}( onBukaOrgan=\{onPickOrgan\})? \/>/)
assert.doesNotMatch(be, /<VertikalMolekulerPanel (?!organ3d=)/, 'organ3d must stay the first prop passed to the panel')
assert.match(be, /<div id="panggung-anatomi" role="region" aria-label="Reference anatomy viewer"/)
assert.match(be, /onPickOrgan\(organ\.key\)/)
const panel = readFileSync(new URL('../../src/pages/bodyhub/VertikalMolekulerPanel.tsx', import.meta.url), 'utf8')
assert.match(panel, /<VerticalLineageTraversal organ3d=\{organ3d\} \/>/)

console.log('lineage-organ-3d: RYR2 & TNNC1 -> heart (cardiovascular layer); gap/unmapped/prototype/unknown-key fail closed; wired to #panggung-anatomi')
