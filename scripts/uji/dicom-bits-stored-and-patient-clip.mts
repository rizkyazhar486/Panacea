// Uji independen PS3.5 BitsStored / HighBit / PixelRepresentation (Explicit & Implicit VR)
// dan proyeksi bidang potong 3D ruang pasien (anisotropik, IOP terputar, gantry miring).
import assert from 'node:assert/strict'
import { bacaDicom, ekstrakPikselDicom, type Citra } from '../../src/lib/dicom.ts'
import { buatVolumeMpr } from '../../src/lib/dicomMpr.ts'
import { kursorKeKotak } from '../../src/lib/sinkronMpr3d.ts'
import {
  bidangDariPose,
  bidangPotongDariPose,
  dipertahankanBidang,
  titikKotakKePasien,
  type PoseIris,
} from '../../src/lib/pencitraan/bidangIris.ts'
import { buatRuangPasien, indeksKePasien, pusatVolume, type RuangPasien, type V3 } from '../../src/lib/pencitraan/ruangPasien.ts'
import { bacaResep, buatResep } from '../../src/lib/resepRender.ts'
import { lapisanAwalCt } from '../../src/lib/lapisanVolume.ts'

const TS_IMPLISIT = '1.2.840.10008.1.2'
const TS_EKSPLISIT = '1.2.840.10008.1.2.1'
const VR_PANJANG = new Set(['OB', 'OW', 'SQ', 'UN', 'UT', 'OF'])
const ascii = (s: string) => new TextEncoder().encode(s)
const u16 = (n: number) => {
  const b = new Uint8Array(2)
  new DataView(b.buffer).setUint16(0, n, true)
  return b
}
const u32 = (n: number) => {
  const b = new Uint8Array(4)
  new DataView(b.buffer).setUint32(0, n, true)
  return b
}

function el(grup: number, elem: number, vr: string, val: Uint8Array, eksplicit: boolean): Uint8Array {
  const even = val.length % 2 === 1 ? new Uint8Array([...val, vr === 'UI' ? 0 : 0x20]) : val
  if (!eksplicit) {
    const out = new Uint8Array(8 + even.length)
    const dv = new DataView(out.buffer)
    dv.setUint16(0, grup, true)
    dv.setUint16(2, elem, true)
    dv.setUint32(4, even.length, true)
    out.set(even, 8)
    return out
  }
  const long = VR_PANJANG.has(vr)
  const out = new Uint8Array((long ? 12 : 8) + even.length)
  const dv = new DataView(out.buffer)
  dv.setUint16(0, grup, true)
  dv.setUint16(2, elem, true)
  out[4] = vr.charCodeAt(0)
  out[5] = vr.charCodeAt(1)
  if (long) dv.setUint32(8, even.length, true)
  else dv.setUint16(6, even.length, true)
  out.set(even, long ? 12 : 8)
  return out
}

interface SyntheticDicomOpts {
  eksplicit: boolean
  rows: number
  cols: number
  bitsAllocated: 8 | 16
  bitsStored: number
  highBit: number
  pixelRepresentation: number
  rescaleIntercept?: number
  rescaleSlope?: number
  rawSamples: number[]
}

function buildDicom(o: SyntheticDicomOpts): ArrayBuffer {
  const pxBytes =
    o.bitsAllocated === 8
      ? new Uint8Array(o.rawSamples.map((v) => v & 0xff))
      : (() => {
          const out = new Uint8Array(o.rawSamples.length * 2)
          const dv = new DataView(out.buffer)
          o.rawSamples.forEach((v, i) => dv.setUint16(i * 2, v & 0xffff, true))
          return out
        })()

  const dsParts: Uint8Array[] = [
    el(0x0008, 0x0018, 'UI', ascii('2.25.99901'), o.eksplicit),
    el(0x0008, 0x0060, 'CS', ascii('CT'), o.eksplicit),
    el(0x0028, 0x0002, 'US', u16(1), o.eksplicit),
    el(0x0028, 0x0004, 'CS', ascii('MONOCHROME2'), o.eksplicit),
    el(0x0028, 0x0010, 'US', u16(o.rows), o.eksplicit),
    el(0x0028, 0x0011, 'US', u16(o.cols), o.eksplicit),
    el(0x0028, 0x0100, 'US', u16(o.bitsAllocated), o.eksplicit),
    el(0x0028, 0x0101, 'US', u16(o.bitsStored), o.eksplicit),
    el(0x0028, 0x0102, 'US', u16(o.highBit), o.eksplicit),
    el(0x0028, 0x0103, 'US', u16(o.pixelRepresentation), o.eksplicit),
    ...(o.rescaleIntercept !== undefined
      ? [el(0x0028, 0x1052, 'DS', ascii(String(o.rescaleIntercept)), o.eksplicit)]
      : []),
    ...(o.rescaleSlope !== undefined
      ? [el(0x0028, 0x1053, 'DS', ascii(String(o.rescaleSlope)), o.eksplicit)]
      : []),
    el(0x7fe0, 0x0010, 'OW', pxBytes, o.eksplicit),
  ]

  const ts = o.eksplicit ? TS_EKSPLISIT : TS_IMPLISIT
  const metaBody = [el(0x0002, 0x0010, 'UI', ascii(ts), true)]
  const metaLen = metaBody.reduce((s, p) => s + p.length, 0)
  const chunks = [new Uint8Array(128), ascii('DICM'), el(0x0002, 0x0000, 'UL', u32(metaLen), true), ...metaBody, ...dsParts]
  const total = chunks.reduce((s, p) => s + p.length, 0)
  const buf = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    buf.set(c, off)
    off += c.length
  }
  return buf.buffer
}

// ── 1. DICOM PS3.5 BitsStored / HighBit / PixelRepresentation ─────────────────
for (const eksplicit of [true, false]) {
  // Test 1: 12-bit unsigned CT with RescaleIntercept=-1024 + PACS overlay garbage in bits 12..15
  const targetHu1 = [-1000, 0, 40, 900]
  const raw1 = [
    24 | 0x1000,
    1024 | 0x4000,
    1064 | 0x8000,
    1924 | 0xf000,
  ]
  const r1 = bacaDicom(
    buildDicom({
      eksplicit,
      rows: 2,
      cols: 2,
      bitsAllocated: 16,
      bitsStored: 12,
      highBit: 11,
      pixelRepresentation: 0,
      rescaleIntercept: -1024,
      rescaleSlope: 1,
      rawSamples: raw1,
    }),
  )
  assert.equal(r1.ok, true, `Explicit=${eksplicit} 12-bit unsigned failed: ${r1.ok ? '' : r1.alasan}`)
  if (r1.ok) {
    assert.equal(r1.data.bitTersimpan, 12)
    assert.equal(r1.data.bitTertinggi, 11)
    targetHu1.forEach((expected, i) =>
      assert.equal(r1.data.nilai[i], expected, `Test1 idx ${i} (explicit=${eksplicit}): got ${r1.data.nilai[i]}, expected ${expected}`),
    )
    assert.equal(r1.data.minimum, -1000)
    assert.equal(r1.data.maksimum, 900)
  }

  // Test 2: 12-bit signed CT negative HU (-1000, -2048, -1, +40, +900, +2047) + upper overlay bits
  const signedVals = [-1000, -2048, -1, 40, 900, 2047]
  const masks = [0x0000, 0x5000, 0xa000, 0x3000, 0x8000, 0xf000]
  const raw2 = signedVals.map((v, i) => ((v & 0x0fff) | masks[i]))
  const r2 = bacaDicom(
    buildDicom({
      eksplicit,
      rows: 2,
      cols: 3,
      bitsAllocated: 16,
      bitsStored: 12,
      highBit: 11,
      pixelRepresentation: 1,
      rescaleIntercept: 0,
      rescaleSlope: 1,
      rawSamples: raw2,
    }),
  )
  assert.equal(r2.ok, true)
  if (r2.ok) {
    signedVals.forEach((expected, i) =>
      assert.equal(r2.data.nilai[i], expected, `Test2 idx ${i} (explicit=${eksplicit}): got ${r2.data.nilai[i]}, expected ${expected}`),
    )
  }

  // Test 3: Left-aligned 12-bit HighBit=15 with noisy lower bits 0..3
  const leftUnsigned = [0, 24, 1064, 4095]
  const raw3u = leftUnsigned.map((v, i) => ((v << 4) | (i + 5)) & 0xffff)
  const r3u = bacaDicom(
    buildDicom({
      eksplicit,
      rows: 2,
      cols: 2,
      bitsAllocated: 16,
      bitsStored: 12,
      highBit: 15,
      pixelRepresentation: 0,
      rawSamples: raw3u,
    }),
  )
  assert.equal(r3u.ok, true)
  if (r3u.ok) {
    leftUnsigned.forEach((expected, i) => assert.equal(r3u.data.nilai[i], expected))
  }

  const leftSigned = [-1024, -1, 0, 900]
  const raw3s = leftSigned.map((v) => (((v & 0x0fff) << 4) | 0x000b) & 0xffff)
  const r3s = bacaDicom(
    buildDicom({
      eksplicit,
      rows: 2,
      cols: 2,
      bitsAllocated: 16,
      bitsStored: 12,
      highBit: 15,
      pixelRepresentation: 1,
      rawSamples: raw3s,
    }),
  )
  assert.equal(r3s.ok, true)
  if (r3s.ok) {
    leftSigned.forEach((expected, i) => assert.equal(r3s.data.nilai[i], expected))
  }
}

// Test 4: 8-bit unsigned & signed (BitsStored=6, HighBit=5)
const raw8s = [(-16 & 0x3f) | 0xc0, (-1 & 0x3f) | 0x80, 0 | 0x40, 31 | 0xc0]
const r4 = bacaDicom(
  buildDicom({
    eksplicit: true,
    rows: 2,
    cols: 2,
    bitsAllocated: 8,
    bitsStored: 6,
    highBit: 5,
    pixelRepresentation: 1,
    rawSamples: raw8s,
  }),
)
assert.equal(r4.ok, true)
if (r4.ok) {
  assert.deepEqual([...r4.data.nilai], [-16, -1, 0, 31])
}

// Test 5: Full 16-bit signed parity
assert.equal(ekstrakPikselDicom(0x8000, 16, 15, true), -32768)
assert.equal(ekstrakPikselDicom(0xffff, 16, 15, true), -1)
assert.equal(ekstrakPikselDicom(0x7fff, 16, 15, true), 32767)
assert.equal(ekstrakPikselDicom(0xffff, 16, 15, false), 65535)

// Test 6: Fail-closed invalid BitsStored / HighBit / PixelRepresentation
for (const bad of [
  { bitsStored: 0, highBit: 11, rep: 0 },
  { bitsStored: 17, highBit: 15, rep: 0 },
  { bitsStored: 12, highBit: 10, rep: 0 },
  { bitsStored: 12, highBit: 16, rep: 0 },
  { bitsStored: 12, highBit: 11, rep: 2 },
]) {
  const res = bacaDicom(
    buildDicom({
      eksplicit: true,
      rows: 2,
      cols: 2,
      bitsAllocated: 16,
      bitsStored: bad.bitsStored,
      highBit: bad.highBit,
      pixelRepresentation: bad.rep,
      rawSamples: [0, 0, 0, 0],
    }),
  )
  assert.equal(res.ok, false, `Expected failure for bad header ${JSON.stringify(bad)}`)
}

// ── 2. Patient-Space 3D Clipping Plane Algebraic Equivalence ────────────────
function makeSyntheticVolume(
  dim: V3,
  jarak: V3,
  iop: [number, number, number, number, number, number],
  stepK: V3,
): { ruang: RuangPasien } {
  const [nx, ny, nz] = dim
  const slices: Citra[] = Array.from({ length: nz }, (_, k) => ({
    baris: ny,
    kolom: nx,
    bingkai: 1,
    modalitas: 'CT',
    nilai: new Float32Array(nx * ny),
    minimum: -1000,
    maksimum: 900,
    terbalik: false,
    jarakPiksel: [jarak[1], jarak[0]],
    tebalIrisMm: Math.hypot(...stepK),
    nomorIris: k + 1,
    posisiPasien: [10 + stepK[0] * k, -20 + stepK[1] * k, -50 + stepK[2] * k],
    orientasiPasien: iop,
    seriesInstanceUid: '2.25.888',
    frameOfReferenceUid: '2.25.889',
    deskripsiSeri: 'SYNTHETIC GEOMETRY TEST',
  }))
  const vol = buatVolumeMpr(slices)
  assert.equal(vol.ok, true)
  if (!vol.ok) throw new Error(vol.alasan)
  return { ruang: buatRuangPasien(vol.volume) }
}

const sq = Math.SQRT1_2
const geometries: { name: string; ruang: RuangPasien; minShearDeg: number }[] = [
  {
    name: 'anisotropic-axial',
    ruang: makeSyntheticVolume([64, 48, 24], [0.7, 0.7, 3.0], [1, 0, 0, 0, 1, 0], [0, 0, 3.0]).ruang,
    minShearDeg: 0,
  },
  {
    name: 'rotated-coronal-oblique-iop',
    ruang: makeSyntheticVolume([40, 50, 30], [1.1, 0.9, 2.5], [sq, sq, 0, 0, 0, -1], [2.5 * sq, -2.5 * sq, 0]).ruang,
    minShearDeg: 0,
  },
  {
    name: 'gantry-tilted-18deg',
    ruang: (() => {
      const th = (18 * Math.PI) / 180
      return makeSyntheticVolume([50, 50, 20], [1.0, 1.0, 3.0], [1, 0, 0, 0, 1, 0], [0, 3.0 * Math.sin(th), 3.0 * Math.cos(th)]).ruang
    })(),
    minShearDeg: 17,
  },
]

const poses: PoseIris[] = [
  { dasar: 'aksial', sudut: [0, 0, 0], geserMm: [0, 0, 0] },
  { dasar: 'aksial', sudut: [24, -18, 12], geserMm: [4, -6, 11] },
  { dasar: 'koronal', sudut: [-15, 32, 40], geserMm: [0, 0, -8] },
  { dasar: 'sagital', sudut: [38, -27, -15], geserMm: [3, 5, 9] },
]

for (const g of geometries) {
  assert.equal(g.ruang.orientasi, 'dicom')
  assert.ok(g.ruang.geserIrisDerajat >= g.minShearDeg, `${g.name}: expected shear >= ${g.minShearDeg}`)

  // Verify titikKotakKePasien(r, kursorKeKotak(k, dim)) === indeksKePasien(r, k.x, k.y, k.z)
  const k = { x: 11, y: 17, z: 9 }
  const boxPt = kursorKeKotak(k, { kolom: g.ruang.dim[0], baris: g.ruang.dim[1], kedalaman: g.ruang.dim[2] })
  const fromBox = titikKotakKePasien(g.ruang, boxPt)
  const direct = indeksKePasien(g.ruang, k.x, k.y, k.z)
  for (let a = 0; a < 3; a++) {
    assert.ok(Math.abs(fromBox[a] - direct[a]) < 1e-11, `${g.name}: titikKotakKePasien mismatch on axis ${a}`)
  }

  for (const pose of poses) {
    const plane = bidangDariPose(pose, pusatVolume(g.ruang))
    for (const balik of [false, true] as const) {
      const clip = bidangPotongDariPose(g.ruang, pose, balik)
      assert.equal(clip.aktif, true)
      assert.ok(Math.abs(Math.hypot(...clip.normal) - 1) < 1e-12, `${g.name}: non-unit clip normal`)

      for (let ix = 0; ix <= 4; ix++) {
        for (let iy = 0; iy <= 4; iy++) {
          for (let iz = 0; iz <= 4; iz++) {
            const p: V3 = [-0.45 + ix * 0.225, -0.45 + iy * 0.225, -0.45 + iz * 0.225]
            const pxMm = titikKotakKePasien(g.ruang, p)
            const distMm =
              (pxMm[0] - plane.pusat[0]) * plane.n[0] +
              (pxMm[1] - plane.pusat[1]) * plane.n[1] +
              (pxMm[2] - plane.pusat[2]) * plane.n[2]
            if (Math.abs(distMm) < 1e-9) continue
            const shaderDot = p[0] * clip.normal[0] + p[1] * clip.normal[1] + p[2] * clip.normal[2]
            const shaderKeep = shaderDot <= clip.jarak
            const expectedKeep = balik ? distMm >= 0 : dipertahankanBidang(plane, pxMm)
            assert.equal(
              shaderKeep,
              expectedKeep,
              `${g.name} balik=${balik} pose=${JSON.stringify(pose)}: p=${p} dist=${distMm}`,
            )
          }
        }
      }
    }
  }
}

// ── 3. Render Recipe Round-Trip & Backward Compatibility ────────────────────
const baseData = {
  jumlahBerkas: 3,
  sha256: ['a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64)],
  modalitas: 'CT',
  voxel: [64, 64, 12] as [number, number, number],
  fisikMm: [256, 256, 48] as [number, number, number],
}
const baseParam = {
  mode: 'volume' as const,
  ambangBawah: -200,
  ambangAtas: 900,
  kepekatan: 0.14,
  pajanan: 1,
  potong: [1, 1, 1] as [number, number, number],
  halus: 1.5,
  lapisan: lapisanAwalCt(),
  poseIris: { dasar: 'sagital' as const, sudut: [12, -8, 4] as [number, number, number], geserMm: [0, 0, -5] as [number, number, number] },
  potongPose: { aktif: true, balik: true },
}
const recipe = buatResep(baseData, baseParam, new Date('2026-12-06T00:00:00Z'))
const roundTrip = bacaResep(JSON.parse(JSON.stringify(recipe)))
assert.deepEqual(roundTrip.parameter.poseIris, baseParam.poseIris)
assert.deepEqual(roundTrip.parameter.potongPose, baseParam.potongPose)

assert.throws(
  () => bacaResep({ ...recipe, parameter: { ...recipe.parameter, poseIris: { dasar: 'invalid', sudut: [0, 0, 0], geserMm: [0, 0, 0] } } }),
  /oblique pose/,
)

console.log('dicom-bits-stored-and-patient-clip: PASS (PS3.5 BitsStored/HighBit + Patient-Space 3D Clipping + Recipe round-trip verified).')
