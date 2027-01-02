// Graf tempat di atlas tubuh (alamat ?node=<id>), seperti acuan Human Atlas.
// Menjaga: setiap struktur punya halaman bersitasi DAN mesh yang benar-benar ada di indeks atlas; sistemnya dibaca
// dengan aturan yang sama dengan klik 3D; tidak ada penjelasan yang terbuang; alamat asing jatuh ke seluruh tubuh;
// daftar terkait dibatasi delapan dan menyebut sisanya; jalur ginjal di bawah organ berurutan; pencarian bekerja.
import assert from 'node:assert/strict'
import {
  BODY_NODE_ID, RELATED_LIMIT, STRUCTURE_MESH, TARGET_MESH, atlasGraph, childrenOf, leadSentences, nextAfter, relatedTo, resolveNode,
  searchNodes, systemNodeId, trailTo,
} from '../../src/domains/body-exposure/engine/atlas-graph/atlasGraph.ts'
import { ALL_EXPLANATIONS, explanationFor } from '../../src/domains/body-exposure/data/anatomyExplanations.ts'
import { SKELETAL_EXPLANATIONS } from '../../src/domains/body-exposure/data/skeletalExplanations.ts'
import { BODY_SYSTEM_SOURCE_WAVE } from '../../src/domains/body-exposure/data/bodySystems.ts'
import { INDEKS_TUBUH } from '../../src/lib/bodyIndex.gen.ts'

const graph = atlasGraph()

// 1. Tidak ada penjelasan bersitasi yang hilang dari graf, dan setiap mesh ada di berkas atlas yang dikirim.
assert.deepEqual(graph.dropped, [], 'setiap penjelasan harus jadi tempat')
// Id, bukan hanya jumlah: peta mesh dan daftar penjelasan harus menyebut struktur yang sama, masing-masing sekali.
const ids = ALL_EXPLANATIONS.map((x) => x.id)
assert.equal(new Set(ids).size, ids.length, 'id penjelasan unik di semua gelombang')
assert.deepEqual(Object.keys(STRUCTURE_MESH).sort(), [...ids].sort(), 'satu mesh per penjelasan, tanpa sisa di kedua sisi')
const meshes = new Map(INDEKS_TUBUH.map((s) => [s.n, s.l]))
for (const [id, target] of Object.entries(STRUCTURE_MESH)) {
  assert.equal(meshes.get(target.mesh), target.layer, `${id}: mesh "${target.mesh}" harus ada di lapisan ${target.layer}`)
  assert.equal(explanationFor(target.mesh)?.id, id, `${id}: mesh "${target.mesh}" membuka halamannya sendiri`)
}

// 1b. Setiap kelompok organ dari setiap sistem punya entri; mesh-nya ada di berkas target; jumlah bagian dihitung ulang.
const targets = BODY_SYSTEM_SOURCE_WAVE.flatMap((s) => s.targets.map((t) => ({ key: `${s.id}/${t.id}`, layer: t.file.replace(/\.glb$/, ''), hints: t.hints })))
assert.deepEqual(Object.keys(TARGET_MESH).sort(), targets.map((t) => t.key).sort(), 'satu entri per kelompok organ')
for (const t of targets) {
  const entry = TARGET_MESH[t.key]!
  const parts = INDEKS_TUBUH.filter((s) => s.l === t.layer && t.hints.some((h) => s.n.toLowerCase().includes(h.toLowerCase()))).length
  assert.equal(entry.parts, parts, `${t.key}: jumlah bagian`)
  if (entry.mesh) assert.equal(meshes.get(entry.mesh), t.layer, `${t.key}: mesh "${entry.mesh}" ada di lapisan ${t.layer}`)
  else assert.equal(parts, 0, `${t.key}: tanpa mesh hanya bila berkas memang tidak memuatnya`)
}

// 2. Jumlah tempat: tubuh + sistem + kelompok organ tanpa halaman bersitasi + struktur bersitasi + enam langkah ginjal.
const kinds = { body: 0, system: 0, organ: 0, structure: 0, scale: 0 }
for (const id of graph.order) kinds[graph.nodes.get(id)!.kind] += 1
assert.equal(kinds.body, 1); assert.equal(kinds.system, BODY_SYSTEM_SOURCE_WAVE.length)
assert.equal(kinds.structure, ALL_EXPLANATIONS.length); assert.equal(kinds.scale, 6)
const SKELETAL_NAMES = new Set(SKELETAL_EXPLANATIONS.flatMap((x) => x.names))
// Setiap kelompok organ sampai ke satu tempat: halaman bersitasinya, atau tempatnya sendiri tanpa halaman.
for (const sys of BODY_SYSTEM_SOURCE_WAVE) for (const t of sys.targets) {
  const mesh = TARGET_MESH[`${sys.id}/${t.id}`]!.mesh
  const page = mesh ? explanationFor(mesh) : undefined
  const own = childrenOf(systemNodeId(sys.id)).some((n) => n.kind === 'organ' && n.title === t.label)
  // Wilayah yang terdiri dari banyak tulang (rangka, tengkorak, bahu, panggul, lutut) tetap punya tempat sendiri.
  const reached = own || (page && !page.names.some((n) => SKELETAL_NAMES.has(n)) && graph.nodes.get(page.id)?.kind === 'structure')
  assert.ok(reached, `${sys.id}/${t.id}: tidak ada tempat`)
}
// Seluruh tubuh, bukan satu organ: setiap sistem bisa dibuka dan punya isi.
for (const s of BODY_SYSTEM_SOURCE_WAVE) assert.ok(childrenOf(systemNodeId(s.id)).length > 0, `${s.id}: punya tempat di dalamnya`)
// Kelompok organ yang punya halaman bersitasi tidak muncul dua kali.
assert.ok(!graph.nodes.has('kidneys') && !graph.nodes.has('hepatobiliary'), 'ginjal dan hati hanya lewat halaman bersitasinya')
assert.equal(resolveNode('heart').kind, 'structure'); assert.equal(resolveNode('heart').parent, systemNodeId('cardiovascular'))
assert.deepEqual(resolveNode('uterus').action, { kind: 'absent', system: 'reproductive', layer: 'visceral' })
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
assert.equal(nextAfter('kidney')?.id, 'kidney-cortex')
assert.equal(nextAfter('kidney-cortex')?.id, 'kidney-nephron')
const below = ['kidney-cortex', 'kidney-nephron', 'kidney-tissue', 'kidney-cell', 'kidney-organelle', 'kidney-molecule']
for (let i = 0; i < below.length; i += 1) {
  const node = resolveNode(below[i])
  assert.equal(node.kind, 'scale')
  assert.equal(node.parent, i === 0 ? 'kidney' : below[i - 1])
  assert.ok(node.step, `${node.id}: langkah jalur ginjal`)
}
assert.deepEqual(trailTo('kidney-molecule').map((n) => n.id), ['body', 'system-urinary', 'kidney', ...below])
assert.equal(nextAfter('kidney-molecule'), null, 'langkah terakhir tidak menunjuk ke mana pun')

// 5b. Rangka: 159 nama tulang, tulang rawan dan gigi semuanya sampai ke halamannya sendiri, dan alamat lama tetap ada.
assert.equal(SKELETAL_NAMES.size, 159, 'nama rangka yang berhalaman')
for (const name of SKELETAL_NAMES) {
  const page = explanationFor(name)
  assert.ok(page, `${name}: tidak punya halaman`)
  const place = resolveNode(page.id)
  assert.equal(place.id, page.id, `${name}: ?node=${page.id} jatuh ke tempat lain`)
  assert.equal(place.explanation, page)
  assert.equal(place.parent, systemNodeId('musculoskeletal'))
  assert.equal(searchNodes(page.title)[0]!.id, page.id, `${page.title}: pencarian menemukan tempatnya`)
}
for (const [id, title] of [['frontal-bone', 'Frontal bone'], ['skull', 'Skull'], ['skeleton', 'Skeleton'], ['hip', 'Hip'], ['knee', 'Knee'], ['shoulder', 'Shoulder']]) {
  const place = resolveNode(id)
  assert.equal(place.id, id, `?node=${id} harus tetap berfungsi`)
  assert.ok(place.title.toLowerCase().includes(title!.toLowerCase().split(' ')[0]!), `${id}: ${place.title}`)
}
assert.equal(resolveNode('skull').kind, 'organ'); assert.equal(resolveNode('frontal-bone').kind, 'structure')
assert.deepEqual(resolveNode('femur').action, { kind: 'structure', mesh: 'Femur.l', layer: 'skeletal' })

// 6. Daftar terkait: anak lebih dulu, maksimal delapan, sisanya dihitung.
const fromBody = relatedTo(BODY_NODE_ID)
assert.equal(fromBody.items.length, Math.min(RELATED_LIMIT, BODY_SYSTEM_SOURCE_WAVE.length))
assert.equal(fromBody.more, Math.max(0, BODY_SYSTEM_SOURCE_WAVE.length - RELATED_LIMIT))
const digestive = relatedTo(systemNodeId('digestive'))
assert.equal(digestive.items.length, RELATED_LIMIT)
assert.ok(digestive.more > 0, 'sistem pencernaan punya lebih dari delapan struktur')
assert.ok(!relatedTo('kidney').items.some((n) => n.id === 'kidney'), 'tempat tidak menyebut dirinya sendiri')
assert.equal(relatedTo('kidney').items[0]!.id, 'kidney-cortex')
// Alamat lama yang sudah dibagikan tetap membuka korteks, dan tidak muncul sebagai tempat kedua.
assert.equal(resolveNode('kidney-cortex-nephron').id, 'kidney-cortex')
assert.ok(!graph.nodes.has('kidney-cortex-nephron'))
assert.equal(searchNodes('korteks')[0]!.id, 'kidney-cortex'); assert.equal(searchNodes('nefron')[0]!.id, 'kidney-nephron')
// Pankreas dibaca sebagai pencernaan dan endokrin oleh aturan klik 3D; ia muncul di keduanya.
assert.ok(childrenOf(systemNodeId('endocrine')).some((n) => n.id === 'pancreas'))
assert.ok(childrenOf(systemNodeId('digestive')).some((n) => n.id === 'pancreas'))
// Sistem kardiovaskular: jantung bersitasi di samping kelompok pembuluh dari atlas.
assert.ok(childrenOf(systemNodeId('cardiovascular')).some((n) => n.id === 'heart' && n.kind === 'structure'))
assert.ok(childrenOf(systemNodeId('cardiovascular')).some((n) => n.kind === 'organ'))
// Cakupan per sistem: berapa tempat bersitasi dan berapa kelompok organ tanpa halaman.
const coverage = BODY_SYSTEM_SOURCE_WAVE.map((s) => {
  const kids = childrenOf(systemNodeId(s.id))
  return `${s.id} ${kids.filter((n) => n.kind === 'structure').length}+${kids.filter((n) => n.kind === 'organ').length}`
})
console.log(`atlas-graph cakupan (bersitasi+tanpa halaman): ${coverage.join(', ')}`)

// 7. Pencarian: judul cocok lebih dulu; kueri kosong tidak mengembalikan apa pun.
assert.equal(searchNodes('kid')[0]!.id, 'kidney')
assert.equal(searchNodes('urinary')[0]!.id, systemNodeId('urinary'))
assert.ok(searchNodes('organelle').some((n) => n.id === 'kidney-organelle'))
assert.deepEqual(searchNodes('   '), [])
assert.ok(searchNodes('a', 3).length <= 3)

// 8. Kalimat pembuka: dua kalimat, tanpa memotong kata.
assert.equal(leadSentences('One. Two! Three? Four.'), 'One. Two!')
assert.equal(leadSentences('No full stop'), 'No full stop')
for (const x of ALL_EXPLANATIONS) assert.ok(x.paragraph.startsWith(leadSentences(x.paragraph)), x.id)

console.log(`atlas-graph OK: ${graph.order.length} tempat (${kinds.system} sistem, ${kinds.organ} kelompok organ, ${kinds.structure} struktur bersitasi, ${kinds.scale} langkah ginjal)`)
