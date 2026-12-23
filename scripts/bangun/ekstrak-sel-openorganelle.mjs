// Mengambil mesh segmentasi FIB-SEM nyata dari OpenOrganelle (Janelia COSEM, CC-BY-4.0) dan menulisnya sebagai GLB ringan.
// Hanya LOD paling kasar dari tiap segmen yang diunduh (HTTP Range), lalu didekode dengan dekoder Draco milik three.
// Pemakaian: node scripts/bangun/ekstrak-sel-openorganelle.mjs <dataset> <keluaran.glb> <kelas:segmen,segmen ...>...
//   contoh: node scripts/bangun/ekstrak-sel-openorganelle.mjs jrc_hela-2 public/anatomy/cell-hela.glb pm_seg:2 nucleus_seg:1 mito_seg:*12
// Kelas di sub-folder (anotasi manual "groundtruth/cropN/mito") diberi nama kelas penampil dengan "=":
//   groundtruth/crop156/mito=mito_seg:*40
// "*N" berarti N segmen terbesar dari kelas itu; akhiran "@L" memilih LOD L (bawaan: paling kasar).
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const BUCKET = 'https://janelia-cosem-datasets.s3.amazonaws.com'
const [dataset, keluaran, ...permintaan] = process.argv.slice(2)
if (!dataset || !keluaran || permintaan.length === 0) throw new Error('pemakaian: <dataset> <keluaran.glb> <kelas:segmen,...>...')

// Paket three bertipe "module", jadi pembungkus UMD-nya dimuat sebagai skrip CommonJS lewat vm.
const vm = require('node:vm')
const modul = { exports: {} }
vm.runInThisContext(`(function (module, exports, require, __dirname) {${readFileSync(new URL('../../node_modules/three/examples/jsm/libs/draco/draco_wasm_wrapper.js', import.meta.url), 'utf8')}\n})`)(modul, modul.exports, require, new URL('../../node_modules/three/examples/jsm/libs/draco/', import.meta.url).pathname)
const DracoDecoderModule = modul.exports
const draco = await DracoDecoderModule({ wasmBinary: readFileSync(new URL('../../node_modules/three/examples/jsm/libs/draco/draco_decoder.wasm', import.meta.url)) })

async function ambil(url, rentang) {
  const res = await fetch(url, rentang ? { headers: { Range: `bytes=${rentang[0]}-${rentang[1] - 1}` } } : undefined)
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return new Uint8Array(await res.arrayBuffer())
}

async function daftarSegmen(kelas) {
  const kunci = []
  let token = ''
  do {
    const xml = new TextDecoder().decode(await ambil(`${BUCKET}/?list-type=2&prefix=${dataset}/neuroglancer/mesh/${kelas}/${token ? `&continuation-token=${encodeURIComponent(token)}` : ''}`))
    for (const m of xml.matchAll(/<Key>[^<]*\/(\d+)<\/Key><LastModified>[^<]*<\/LastModified><ETag>[^<]*<\/ETag><Size>(\d+)<\/Size>/g)) kunci.push({ id: m[1], ukuran: Number(m[2]) })
    token = /<NextContinuationToken>([^<]*)/.exec(xml)?.[1] ?? ''
  } while (token)
  return kunci
}

// Format neuroglancer_multilod_draco: manifes .index, fragmen Draco berurutan LOD 0..n di berkas data.
function bacaManifes(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let o = 0
  const f32 = () => { const v = dv.getFloat32(o, true); o += 4; return v }
  const u32 = () => { const v = dv.getUint32(o, true); o += 4; return v }
  const chunk = [f32(), f32(), f32()]
  const origin = [f32(), f32(), f32()]
  const nLod = u32()
  const skala = Array.from({ length: nLod }, f32)
  const geser = Array.from({ length: nLod }, () => [f32(), f32(), f32()])
  const nFrag = Array.from({ length: nLod }, u32)
  const lod = []
  for (let l = 0; l < nLod; l += 1) {
    const n = nFrag[l]
    const pos = Array.from({ length: 3 }, () => Array.from({ length: n }, u32))
    const ukuran = Array.from({ length: n }, u32)
    lod.push({ pos, ukuran })
  }
  return { chunk, origin, skala, geser, lod }
}

function dekode(bytes) {
  const decoder = new draco.Decoder()
  const buf = new draco.DecoderBuffer()
  buf.Init(bytes, bytes.length)
  const mesh = new draco.Mesh()
  const st = decoder.DecodeBufferToMesh(buf, mesh)
  if (!st.ok()) throw new Error(`draco: ${st.error_msg()}`)
  const nV = mesh.num_points(), nF = mesh.num_faces()
  const attr = decoder.GetAttribute(mesh, decoder.GetAttributeId(mesh, draco.POSITION))
  const arr = new draco.DracoFloat32Array()
  decoder.GetAttributeFloatForAllPoints(mesh, attr, arr)
  const pos = new Float32Array(nV * 3)
  for (let i = 0; i < nV * 3; i += 1) pos[i] = arr.GetValue(i)
  const ia = new draco.DracoInt32Array()
  const idx = new Uint32Array(nF * 3)
  for (let f = 0; f < nF; f += 1) { decoder.GetFaceFromMesh(mesh, f, ia); idx[f * 3] = ia.GetValue(0); idx[f * 3 + 1] = ia.GetValue(1); idx[f * 3 + 2] = ia.GetValue(2) }
  for (const o of [ia, arr, mesh, buf, decoder]) draco.destroy(o)
  return { pos, idx }
}

// Format neuroglancer_legacy_mesh (anotasi manual "groundtruth"): manifes "<id>:0" berisi daftar fragmen; tiap fragmen
// adalah uint32 jumlah simpul, float32 xyz (nm) per simpul, lalu indeks uint32 sampai akhir berkas. Satu resolusi saja.
async function meshLegacy(kelas, id) {
  const dasar = `${BUCKET}/${dataset}/neuroglancer/mesh/${kelas}`
  const manifes = JSON.parse(new TextDecoder().decode(await ambil(`${dasar}/${id}:0`)))
  const posAll = [], idxAll = []
  let basis = 0
  for (const frag of manifes.fragments) {
    const b = await ambil(`${dasar}/${frag.replace(/^\.\//, '')}`)
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
    const n = dv.getUint32(0, true)
    for (let i = 0; i < n * 3; i += 1) posAll.push(dv.getFloat32(4 + i * 4, true))
    for (let o = 4 + n * 12; o + 4 <= b.byteLength; o += 4) idxAll.push(dv.getUint32(o, true) + basis)
    basis += n
  }
  if (idxAll.length === 0) return null
  // Dinding potongan dibuang nanti terhadap kotak seluruh potongan, bukan kotak segmen ini: organel kecil seluruhnya
  // berada dalam 60 nm dari kotaknya sendiri dan akan hilang.
  return { pos: new Float32Array(posAll), idx: new Uint32Array(idxAll), legacy: true }
}

async function meshSegmen(kelas, id, info, lodDiminta) {
  if (info['@type'] === 'neuroglancer_legacy_mesh') return meshLegacy(kelas, id)
  const dasar = `${BUCKET}/${dataset}/neuroglancer/mesh/${kelas}/${id}`
  const m = bacaManifes(await ambil(`${dasar}.index`))
  const L = Math.min(lodDiminta ?? m.lod.length - 1, m.lod.length - 1)
  let awal = 0
  for (let l = 0; l < L; l += 1) awal += m.lod[l].ukuran.reduce((a, b) => a + b, 0)
  const total = m.lod[L].ukuran.reduce((a, b) => a + b, 0)
  if (total === 0) return null
  const data = await ambil(dasar, [awal, awal + total])
  const bit = info.vertex_quantization_bits, maks = 2 ** bit - 1
  const T = info.transform
  const posAll = [], idxAll = []
  let o = 0, basis = 0
  m.lod[L].ukuran.forEach((uk, k) => {
    if (uk === 0) return
    const { pos, idx } = dekode(data.subarray(o, o + uk)); o += uk
    const skala = 2 ** L
    for (let i = 0; i < pos.length; i += 3) {
      const p = [0, 1, 2].map((a) => m.origin[a] + m.geser[L][a] + m.chunk[a] * skala * (m.lod[L].pos[a][k] + pos[i + a] / maks))
      // transform 3x4 baris-utama: model → nm
      for (let r = 0; r < 3; r += 1) posAll.push(T[r * 4] * p[0] + T[r * 4 + 1] * p[1] + T[r * 4 + 2] * p[2] + T[r * 4 + 3])
    }
    for (const i of idx) idxAll.push(i + basis)
    basis += pos.length / 3
  })
  return buangTutupVolume({ pos: new Float32Array(posAll), idx: new Uint32Array(idxAll) })
}

// Segmentasi yang terpotong batas volume FIB-SEM tertutup oleh dinding datar sejajar sumbu. Dinding itu bukan membran;
// segitiga yang ketiga simpulnya terletak pada bidang batas (dalam 60 nm dari min/maks sumbu) dibuang.
function buangTutupVolume(g) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < g.pos.length; i += 1) { const a = i % 3; mn[a] = Math.min(mn[a], g.pos[i]); mx[a] = Math.max(mx[a], g.pos[i]) }
  const batas = [mn, mx]
  const EPS = 60
  const padaBidang = (v, a, nilai) => Math.abs(g.pos[v * 3 + a] - nilai) < EPS
  const simpan = []
  for (let t = 0; t < g.idx.length; t += 3) {
    const [v0, v1, v2] = [g.idx[t], g.idx[t + 1], g.idx[t + 2]]
    let tutup = false
    for (let a = 0; a < 3 && !tutup; a += 1) for (const nilai of [batas[0][a], batas[1][a]]) if (padaBidang(v0, a, nilai) && padaBidang(v1, a, nilai) && padaBidang(v2, a, nilai)) { tutup = true; break }
    if (!tutup) simpan.push(v0, v1, v2)
  }
  return { pos: g.pos, idx: new Uint32Array(simpan) }
}

const simpul = []
for (const p of permintaan) {
  const [jalurKelas, sisa] = p.split(':')
  const [kelas, alias] = jalurKelas.split('=')
  const namaKelas = alias || kelas
  const [pilih, lodTeks] = sisa.split('@')
  const lod = lodTeks === undefined ? undefined : Number(lodTeks)
  const info = JSON.parse(new TextDecoder().decode(await ambil(`${BUCKET}/${dataset}/neuroglancer/mesh/${kelas}/info`)))
  let ids
  if (pilih.startsWith('*')) {
    const semua = await daftarSegmen(kelas)
    ids = semua.sort((a, b) => b.ukuran - a.ukuran).slice(0, Number(pilih.slice(1))).map((s) => s.id)
  } else ids = pilih.split(',')
  for (const id of ids) {
    const g = await meshSegmen(kelas, id, info, lod)
    if (g) { simpul.push({ nama: `${namaKelas}.${id}`, kelas: namaKelas, ...g }); console.log(`${namaKelas}.${id}: ${g.pos.length / 3} simpul, ${g.idx.length / 3} segitiga`) }
  }
}

// Anotasi manual adalah potongan kubus: segitiga yang seluruhnya terletak pada dinding kubus itu adalah tutup potongan.
const legacy = simpul.filter((s) => s.legacy)
if (legacy.length > 0) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (const s of legacy) for (let i = 0; i < s.pos.length; i += 1) { const a = i % 3; mn[a] = Math.min(mn[a], s.pos[i]); mx[a] = Math.max(mx[a], s.pos[i]) }
  for (const s of legacy) {
    const dinding = (v, a, nilai) => Math.abs(s.pos[v * 3 + a] - nilai) < 20
    const idx = []
    for (let t = 0; t < s.idx.length; t += 3) {
      const tri = [s.idx[t], s.idx[t + 1], s.idx[t + 2]]
      const tutup = [0, 1, 2].some((a) => [mn[a], mx[a]].some((nilai) => tri.every((v) => dinding(v, a, nilai))))
      if (!tutup) idx.push(...tri)
    }
    s.idx = new Uint32Array(idx)
    delete s.legacy
  }
}

// SEKITAR="<kelas>:<µm>" memotong semuanya ke kubus bersisi 2×µm di sekitar pusat segmen pertama kelas itu
// (mis. sel di sekitar nukleusnya), membuang tetangga dan artefak di tepi volume.
if (process.env.SEKITAR) {
  const [kelasPusat, setengah] = process.env.SEKITAR.split(':')
  const acuan = simpul.find((s) => s.kelas === kelasPusat)
  if (!acuan) throw new Error(`SEKITAR: tidak ada segmen ${kelasPusat}`)
  const c = [0, 1, 2].map((a) => { let t = 0; for (let i = a; i < acuan.pos.length; i += 3) t += acuan.pos[i]; return t / (acuan.pos.length / 3) })
  const r = Number(setengah) * 1000
  const di = (s, v) => [0, 1, 2].every((a) => Math.abs(s.pos[v * 3 + a] - c[a]) <= r)
  for (const s of simpul) {
    const idx = []
    for (let t = 0; t < s.idx.length; t += 3) if (di(s, s.idx[t]) && di(s, s.idx[t + 1]) && di(s, s.idx[t + 2])) idx.push(s.idx[t], s.idx[t + 1], s.idx[t + 2])
    s.idx = new Uint32Array(idx)
  }
}
// SEL_NM="<nm>" menyederhanakan dengan penggabungan simpul per sel kisi (vertex clustering): simpul dalam satu kubus
// sisi <nm> dirata-rata menjadi satu, segitiga yang runtuh dibuang. Bentuk di atas skala kisi itu dipertahankan.
if (process.env.SEL_NM) {
  const h = Number(process.env.SEL_NM)
  for (const s of simpul) {
    const peta = new Map(), jumlah = [], wakil = new Int32Array(s.pos.length / 3)
    for (let v = 0; v < wakil.length; v += 1) {
      const kunci = `${Math.floor(s.pos[v * 3] / h)},${Math.floor(s.pos[v * 3 + 1] / h)},${Math.floor(s.pos[v * 3 + 2] / h)}`
      let k = peta.get(kunci)
      if (k === undefined) { k = jumlah.length; peta.set(kunci, k); jumlah.push([0, 0, 0, 0]) }
      const j = jumlah[k]; j[0] += s.pos[v * 3]; j[1] += s.pos[v * 3 + 1]; j[2] += s.pos[v * 3 + 2]; j[3] += 1
      wakil[v] = k
    }
    const pos = new Float32Array(jumlah.length * 3)
    jumlah.forEach((j, k) => { pos[k * 3] = j[0] / j[3]; pos[k * 3 + 1] = j[1] / j[3]; pos[k * 3 + 2] = j[2] / j[3] })
    const idx = []
    for (let t = 0; t < s.idx.length; t += 3) {
      const a = wakil[s.idx[t]], b = wakil[s.idx[t + 1]], c = wakil[s.idx[t + 2]]
      if (a !== b && b !== c && a !== c) idx.push(a, b, c)
    }
    s.pos = pos; s.idx = new Uint32Array(idx)
  }
}
// Simpul yang tak lagi dipakai segitiga mana pun dibuang; segmen kosong ikut dibuang.
for (let k = simpul.length - 1; k >= 0; k -= 1) {
  const s = simpul[k]
  if (s.idx.length < 3) { simpul.splice(k, 1); continue }
  const peta = new Int32Array(s.pos.length / 3).fill(-1)
  const pos = []
  for (let t = 0; t < s.idx.length; t += 1) {
    const v = s.idx[t]
    if (peta[v] < 0) { peta[v] = pos.length / 3; pos.push(s.pos[v * 3], s.pos[v * 3 + 1], s.pos[v * 3 + 2]) }
    s.idx[t] = peta[v]
  }
  s.pos = new Float32Array(pos)
}

// nm → mikrometer, dipusatkan pada pusat kotak seluruh sel
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
for (const s of simpul) for (let i = 0; i < s.pos.length; i += 1) { const a = i % 3; min[a] = Math.min(min[a], s.pos[i]); max[a] = Math.max(max[a], s.pos[i]) }
const pusat = min.map((v, a) => (v + max[a]) / 2)
for (const s of simpul) for (let i = 0; i < s.pos.length; i += 1) s.pos[i] = (s.pos[i] - pusat[i % 3]) / 1000

// GLB: satu mesh per segmen, posisi uint16 ternormalisasi (KHR_mesh_quantization; simpul membawa skala dan geseran),
// indeks uint16/uint32, tanpa material (penampil yang mewarnai per kelas).
const bin = [], views = [], accessors = [], meshes = [], nodes = []
let off = 0
const tambah = (arr, stride) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); const pad = (4 - (b.length % 4)) % 4; bin.push(b, Buffer.alloc(pad)); views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(stride ? { byteStride: stride } : {}) }); off += b.length + pad; return views.length - 1 }
for (const s of simpul) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < s.pos.length; i += 1) { const a = i % 3; mn[a] = Math.min(mn[a], s.pos[i]); mx[a] = Math.max(mx[a], s.pos[i]) }
  const rentang = mx.map((v, a) => Math.max(v - mn[a], 1e-6))
  const n = s.pos.length / 3
  const q = new Uint16Array(n * 4) // langkah 8 byte: atribut simpul harus selaras 4 byte
  for (let i = 0; i < n; i += 1) for (let a = 0; a < 3; a += 1) q[i * 4 + a] = Math.round(((s.pos[i * 3 + a] - mn[a]) / rentang[a]) * 65535)
  const vp = tambah(q, 8)
  const vi = tambah(n < 65536 ? Uint16Array.from(s.idx) : s.idx)
  accessors.push({ bufferView: vp, componentType: 5123, normalized: true, count: n, type: 'VEC3', min: [0, 0, 0], max: [65535, 65535, 65535] })
  accessors.push({ bufferView: vi, componentType: n < 65536 ? 5123 : 5125, count: s.idx.length, type: 'SCALAR' })
  meshes.push({ name: s.nama, primitives: [{ attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1 }] })
  nodes.push({ name: s.nama, mesh: meshes.length - 1, translation: mn, scale: rentang, extras: { class: s.kelas } })
}
const gltf = {
  extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
  asset: { version: '2.0', generator: 'ekstrak-sel-openorganelle', copyright: `OpenOrganelle / Janelia COSEM ${dataset}, CC-BY-4.0` },
  scene: 0, scenes: [{ nodes: nodes.map((_, i) => i), extras: { dataset, unit: 'micrometre', source: `${BUCKET}/${dataset}/neuroglancer/mesh/` } }],
  nodes, meshes, accessors, bufferViews: views, buffers: [{ byteLength: off }],
}
const json = Buffer.from(JSON.stringify(gltf)); const jpad = Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)
const binB = Buffer.concat(bin)
const hdr = Buffer.alloc(12); hdr.writeUInt32LE(0x46546c67, 0); hdr.writeUInt32LE(2, 4); hdr.writeUInt32LE(12 + 8 + json.length + jpad.length + 8 + binB.length, 8)
const c0 = Buffer.alloc(8); c0.writeUInt32LE(json.length + jpad.length, 0); c0.writeUInt32LE(0x4e4f534a, 4)
const c1 = Buffer.alloc(8); c1.writeUInt32LE(binB.length, 0); c1.writeUInt32LE(0x004e4942, 4)
writeFileSync(keluaran, Buffer.concat([hdr, c0, json, jpad, c1, binB]))
console.log(`${keluaran}: ${simpul.length} segmen, ${(12 + 16 + json.length + binB.length).toLocaleString()} byte, kotak ${max.map((v, a) => ((v - min[a]) / 1000).toFixed(1)).join(' × ')} µm`)
