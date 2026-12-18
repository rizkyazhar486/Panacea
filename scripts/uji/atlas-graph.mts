// Graf tempat di atlas tubuh (alamat ?node=<id>), seperti acuan Human Atlas.
// Menjaga: setiap struktur punya halaman bersitasi DAN mesh yang benar-benar ada di indeks atlas; sistemnya dibaca
// dengan aturan yang sama dengan klik 3D; tidak ada penjelasan yang terbuang; alamat asing jatuh ke seluruh tubuh;
// daftar terkait dibatasi delapan dan menyebut sisanya; jalur ginjal di bawah organ berurutan; pencarian bekerja.
import assert from 'node:assert/strict'
import {
  BODY_NODE_ID, RELATED_LIMIT, STRUCTURE_MESH, atlasGraph, childrenOf, leadSentences, nextAfter, relatedTo, resolveNode,
  searchNodes, systemNodeId, trailTo,
} from '../../src/domains/body-exposure/engine/atlas-graph/atlasGraph.ts'
import { ANATOMY_EXPLANATIONS } from '../../src/domains/body-exposure/data/anatomyExplanations.ts'
import { BODY_SYSTEM_SOURCE_WAVE } from '../../src/domains/body-exposure/data/bodySystems.ts'
import { INDEKS_TUBUH } from '../../src/lib/bodyIndex.gen.ts'

const graph = atlasGraph()

// 1. Tidak ada penjelasan bersitasi yang hilang dari graf, dan setiap mesh ada di berkas atlas yang dikirim.
assert.deepEqual(graph.dropped, [], 'setiap penjelasan harus jadi tempat')
assert.equal(Object.keys(STRUCTURE_MESH).length, ANATOMY_EXPLANATIONS.length)
const meshes = new Map(INDEKS_TUBUH.map((s) => [s.n, s.l]))
for (const [id, target] of Object.entries(STRUCTURE_MESH)) {
  assert.equal(meshes.get(target.mesh), target.layer, `${id}: mesh "${target.mesh}" harus ada di lapisan ${target.layer}`)
}

// 2. Jumlah tempat: tubuh + sistem + struktur + lima langkah ginjal di bawah organ.
const kinds = { body: 0, system: 0, structure: 0, scale: 0 }
for (const id of graph.order) kinds[graph.nodes.get(id)!.kind] += 1
assert.deepEqual(kinds, { body: 1, system: BODY_SYSTEM_SOURCE_WAVE.length, structure: ANATOMY_EXPLANATIONS.length, scale: 5 })
assert.equal(new Set(graph.order).size, graph.order.length, 'alamat unik')
for (const id of graph.order) assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `alamat ${id}`)

// 3. Setiap tempat punya induk yang ada, dan jejaknya berakhir di seluruh tubuh.
for (const id of graph.order) {
  const trail = trailTo(id)
  assert.equal(trail[0]!.id, BODY_NODE_ID, `${id}: jejak mulai dari tubuh`)
  assert.equal(trail.at(-1)!.id, id)
}

// 4. Alamat asing atau rusak jatuh ke seluruh tubuh, tidak ke tempat lain.
for (const bad of [undefined, null, '', 'xyz', '../kidney', 'KIDNEY ', 'kidney<script>', 42]) {
  const node = resolveNode(bad)
  if (bad === 'KIDNEY ') assert.equal(node.id, 'kidney', 'huruf besar dan spasi dirapikan')
  else assert.equal(node.id, BODY_NODE_ID, String(bad))
}

// 5. Ginjal: di sistem urinaria, membuka mesh ginjal, dan berlanjut ke jalur di bawah organ.
const kidney = resolveNode('kidney')
assert.equal(kidney.parent, systemNodeId('urinary'))
assert.deepEqual(kidney.action, { kind: 'structure', mesh: 'Kidney.l', layer: 'visceral' })
assert.equal(nextAfter('kidney')?.id, 'kidney-cortex-nephron')
const below = ['kidney-cortex-nephron', 'kidney-tissue', 'kidney-cell', 'kidney-organelle', 'kidney-molecule']
for (let i = 0; i < below.length; i += 1) {
  const node = resolveNode(below[i])
  assert.equal(node.kind, 'scale')
  assert.equal(node.parent, i === 0 ? 'kidney' : below[i - 1])
  assert.ok(node.step, `${node.id}: langkah jalur ginjal`)
}
assert.deepEqual(trailTo('kidney-molecule').map((n) => n.id), ['body', 'system-urinary', 'kidney', ...below])
assert.equal(nextAfter('kidney-molecule'), null, 'langkah terakhir tidak menunjuk ke mana pun')

// 6. Daftar terkait: anak lebih dulu, maksimal delapan, sisanya dihitung.
const fromBody = relatedTo(BODY_NODE_ID)
assert.equal(fromBody.items.length, Math.min(RELATED_LIMIT, BODY_SYSTEM_SOURCE_WAVE.length))
assert.equal(fromBody.more, Math.max(0, BODY_SYSTEM_SOURCE_WAVE.length - RELATED_LIMIT))
const digestive = relatedTo(systemNodeId('digestive'))
assert.equal(digestive.items.length, RELATED_LIMIT)
assert.ok(digestive.more > 0, 'sistem pencernaan punya lebih dari delapan struktur')
assert.ok(!relatedTo('kidney').items.some((n) => n.id === 'kidney'), 'tempat tidak menyebut dirinya sendiri')
assert.equal(relatedTo('kidney').items[0]!.id, 'kidney-cortex-nephron')
// Pankreas dibaca sebagai pencernaan dan endokrin oleh aturan klik 3D; ia muncul di keduanya.
assert.ok(childrenOf(systemNodeId('endocrine')).some((n) => n.id === 'pancreas'))
assert.ok(childrenOf(systemNodeId('digestive')).some((n) => n.id === 'pancreas'))
// Sistem tanpa struktur bersitasi punya daftar kosong yang jujur, bukan isian.
assert.deepEqual(childrenOf(systemNodeId('cardiovascular')), [])

// 7. Pencarian: judul cocok lebih dulu; kueri kosong tidak mengembalikan apa pun.
assert.equal(searchNodes('kid')[0]!.id, 'kidney')
assert.equal(searchNodes('urinary')[0]!.id, systemNodeId('urinary'))
assert.ok(searchNodes('organelle').some((n) => n.id === 'kidney-organelle'))
assert.deepEqual(searchNodes('   '), [])
assert.ok(searchNodes('a', 3).length <= 3)

// 8. Kalimat pembuka: dua kalimat, tanpa memotong kata.
assert.equal(leadSentences('One. Two! Three? Four.'), 'One. Two!')
assert.equal(leadSentences('No full stop'), 'No full stop')
for (const x of ANATOMY_EXPLANATIONS) assert.ok(x.paragraph.startsWith(leadSentences(x.paragraph)), x.id)

console.log(`atlas-graph OK: ${graph.order.length} tempat (${kinds.system} sistem, ${kinds.structure} struktur, ${kinds.scale} langkah ginjal)`)
