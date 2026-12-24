// Klik pada model organ hanya boleh memilih geometri yang terlihat. Diuji pada raycaster three.js yang sebenarnya dan
// pada dua GLB korteks ginjal yang dikirim, bukan pada teks sumbernya.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BoxGeometry, BufferGeometry, Group, Line, Mesh, Object3D, Plane, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from '../../node_modules/three/examples/jsm/loaders/GLTFLoader.js'
import { firstPickableHit, isolateSourceNodes, sourceNameOf } from '../../src/components/digital-twin/organPicking.ts'
import { visibleOrganBounds } from '../../src/components/digital-twin/visibleOrganBounds.ts'

const KEEP_ALL = new Plane(new Vector3(0, -1, 0), 1e6)

// 1. Empat kotak berderet di depan kamera: garis, mesh tersembunyi, mesh di bawah induk tersembunyi, lalu yang terlihat.
const scene = new Group()
const box = new BoxGeometry(1, 1, 1)
const at = (object: Object3D, z: number, name: string) => { object.position.z = z; object.name = name; return object }
const line = at(new Line(new BufferGeometry().setFromPoints([new Vector3(-1, 0, 0), new Vector3(1, 0, 0)])), 8, 'line')
const hidden = at(new Mesh(box), 6, 'hidden'); hidden.visible = false
const hiddenParent = new Group(); hiddenParent.visible = false
hiddenParent.add(at(new Mesh(box), 4, 'under-hidden-parent'))
const front = at(new Mesh(box), 2, 'front')
const back = at(new Mesh(box), 0, 'back')
scene.add(line, hidden, hiddenParent, front, back)
scene.updateMatrixWorld(true)
const ray = new Raycaster(new Vector3(0, 0, 20), new Vector3(0, 0, -1))
const names = (list: { object: Object3D }[]) => [...new Set(list.map((h) => h.object.name))]
const hits = ray.intersectObject(scene, true)
// Kontrol negatif: raycaster memang mengembalikan semuanya, jadi saringannya yang bekerja.
assert.deepEqual(names(hits), ['line', 'hidden', 'under-hidden-parent', 'front', 'back'])
assert.equal(firstPickableHit(hits, KEEP_ALL)?.object.name, 'front')

// 2. Irisan: bagian yang terpotong tidak menangkap klik; klik jatuh ke permukaan di belakangnya yang masih tersisa.
const cutFront = new Plane(new Vector3(0, 0, -1), 1) // menyimpan z <= 1
assert.equal(firstPickableHit(hits, cutFront)?.object.name, 'back')
assert.equal(firstPickableHit(hits, new Plane(new Vector3(0, 0, -1), -5)), undefined, 'semua terpotong: tidak ada pilihan')
assert.equal(firstPickableHit([], KEEP_ALL), undefined)
front.visible = false
assert.equal(firstPickableHit(ray.intersectObject(scene, true), KEEP_ALL)?.object.name, 'back', 'isolasi memindahkan pilihan')

// 3. Berkas korteks ginjal yang dikirim, perempuan dan laki-laki.
const load = async (sex: string) => {
  const file = readFileSync(new URL(`../../public/atlas/renal-cortex-left-${sex}.glb`, import.meta.url))
  const gltf = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, '')
  return gltf.scene as Group
}
const meshNames = (root: Object3D, shownOnly: boolean) => {
  const list: string[] = []
  const visit = (o: Object3D) => { if ((o as Mesh).isMesh) list.push(sourceNameOf(o)) }
  if (shownOnly) root.traverseVisible(visit); else root.traverse(visit)
  return list.sort()
}
const vertices: number[] = []
for (const [sex, prefix] of [['female', 'VH_F'], ['male', 'VH_M']] as const) {
  const wanted = new Set([`${prefix}_outer_cortex_of_kidney_L`, `${prefix}_renal_column_L`])
  const root = await load(sex)
  root.updateMatrixWorld(true)
  assert.ok(meshNames(root, false).length > wanted.size, `${sex}: berkas memuat struktur lain yang harus disembunyikan`)
  const full = visibleOrganBounds(root)
  const through = () => {
    const centre = full.getCenter(new Vector3()); const reach = full.getSize(new Vector3()).length()
    const out: ReturnType<Raycaster['intersectObject']>[] = []
    for (let i = 0; i < 48; i += 1) {
      const a = (i / 48) * Math.PI * 2; const y = ((i % 7) - 3) / 8
      const from = centre.clone().add(new Vector3(Math.cos(a) * reach, y * full.getSize(new Vector3()).y, Math.sin(a) * reach))
      out.push(new Raycaster(from, centre.clone().sub(from).normalize()).intersectObject(root, true))
    }
    return out
  }
  const before = new Set(through().map((h) => firstPickableHit(h, KEEP_ALL)).filter(Boolean).map((h) => sourceNameOf(h!.object)))
  assert.ok([...before].some((n) => !wanted.has(n)), `${sex}: sebelum isolasi, kapsul dapat terpilih (kontrol negatif)`)

  assert.deepEqual(isolateSourceNodes(root, wanted), [], `${sex}: kedua struktur sumber ada`)
  assert.deepEqual(meshNames(root, true), [...wanted].sort(), `${sex}: hanya korteks luar dan kolumna renalis yang tampil`)
  const picked = through().map((h) => firstPickableHit(h, KEEP_ALL)).filter(Boolean).map((h) => sourceNameOf(h!.object))
  assert.ok(picked.length > 0, `${sex}: korteks dapat diklik`)
  for (const name of picked) assert.ok(wanted.has(name), `${sex}: ${name} tersembunyi tetapi terpilih`)

  // Irisan di tengah: tidak ada titik terpilih di sisi yang terpotong.
  const shown = visibleOrganBounds(root)
  assert.ok(!shown.isEmpty())
  const mid = shown.getCenter(new Vector3()).y
  const slice = new Plane(new Vector3(0, -1, 0), mid)
  for (const h of through()) { const hit = firstPickableHit(h, slice); if (hit) assert.ok(hit.point.y <= mid + 1e-6, `${sex}: titik terpotong terpilih`) }

  // Struktur yang hilang dilaporkan dengan namanya, tidak diganti yang lain.
  const other = prefix === 'VH_F' ? 'VH_M' : 'VH_F'
  const absent = `${other}_renal_column_L`
  const fresh = await load(sex)
  assert.deepEqual(isolateSourceNodes(fresh, new Set([...wanted, absent])), [absent])
  let count = 0
  root.traverseVisible((o) => { if ((o as Mesh).isMesh) count += (o as Mesh).geometry.getAttribute('position').count })
  vertices.push(count)
}
assert.notEqual(vertices[0], vertices[1], 'rujukan perempuan dan laki-laki adalah geometri yang berbeda')
console.log(`organ-picking OK: tersembunyi, induk tersembunyi, garis dan bagian terpotong tidak terpilih; korteks ginjal ${vertices.join('/')} titik`)
