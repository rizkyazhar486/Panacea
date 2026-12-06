import assert from 'node:assert/strict'
import { bacaNifti, bacaNifti4D } from '../../src/lib/pencitraan/bacaNifti.ts'
import { buatRuangPasien, pusatVolume } from '../../src/lib/pencitraan/ruangPasien.ts'
import { bidangDariPose } from '../../src/lib/pencitraan/bidangIris.ts'
import {
  tumbuhWilayah3D,
  RIWAYAT_SEGMENTASI_AWAL,
  catatSegmentasi,
  urungkanSegmentasi,
  ulangiSegmentasi,
  ambilMaskerIrisanMpr,
  sampelMaskerIrisMiring,
  eksporStlDariMasker,
} from '../../src/lib/pencitraan/segmentasiVolume.ts'
import {
  deteksiPerangkatSpasial,
  terimaPosePerangkatSpasial,
  petakanSumbuSpaceMouse,
  SPACEMOUSE_DEFAULT_CONFIG,
} from '../../src/lib/pencitraan/spatialDevices.ts'
import { POSE_AWAL } from '../../src/lib/pencitraan/bidangIris.ts'
import {
  publishSpatialImagingFinding,
  readSpatialImagingFindings,
  clearSpatialImagingFindings,
} from '../../src/domains/body-exposure/engine/bodyDigitalTwinEmrBus.ts'

// Build a real binary NIfTI-1 phantom: 20x20x20 grid, spacing 2x2x2 mm (8 mm³ / voxel),
// containing a centered solid cube of 5x5x5 voxels (125 voxels = exactly 1000 mm³ = 1.000 cm³,
// cross-sectional area on seed slice = 25 * 4 = 100 mm², exposed surface area = 6 * 25 * 4 = 600 mm²)
// encoded in INT16 with scl_slope = 2.0, scl_inter = -1000.0 so cube intensity = 500*2 - 1000 = 0 HU
// and background raw = 100 -> -800 HU.
function buildNiftiPhantom(): ArrayBuffer {
  const nx = 20, ny = 20, nz = 20
  const voxOffset = 352
  const buf = new ArrayBuffer(voxOffset + nx * ny * nz * 2)
  const dv = new DataView(buf)
  dv.setInt32(0, 348, true) // sizeof_hdr
  dv.setInt16(40, 3, true)  // ndim
  dv.setInt16(42, nx, true)
  dv.setInt16(44, ny, true)
  dv.setInt16(46, nz, true)
  dv.setInt16(70, 4, true)  // DT_INT16
  dv.setFloat32(80, 2.0, true) // pixdim[1]
  dv.setFloat32(84, 2.0, true) // pixdim[2]
  dv.setFloat32(88, 2.0, true) // pixdim[3]
  dv.setFloat32(108, voxOffset, true)
  dv.setFloat32(112, 2.0, true)    // scl_slope
  dv.setFloat32(116, -1000.0, true) // scl_inter
  dv.setUint8(344, 'n'.charCodeAt(0))
  dv.setUint8(345, '+'.charCodeAt(0))
  dv.setUint8(346, '1'.charCodeAt(0))
  dv.setUint8(347, 0)

  let off = voxOffset
  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const inside = x >= 8 && x <= 12 && y >= 8 && y <= 12 && z >= 8 && z <= 12
        dv.setInt16(off, inside ? 500 : 100, true)
        off += 2
      }
    }
  }
  return buf
}

// 1. NIfTI-1 decoding & malformed rejection
assert.equal(bacaNifti(new ArrayBuffer(100)).ok, false)
const badHeader = new ArrayBuffer(400)
assert.equal(bacaNifti(badHeader).ok, false)

const decoded = bacaNifti(buildNiftiPhantom(), { modalitas: 'CT', namaBerkas: 'phantom.nii' })
assert.equal(decoded.ok, true)
if (!decoded.ok) throw new Error(decoded.alasan)
assert.equal(decoded.volume.kolom, 20)
assert.equal(decoded.volume.baris, 20)
assert.equal(decoded.volume.kedalaman, 20)
assert.equal(decoded.volume.jarakKolomMm, 2)
assert.equal(decoded.volume.minimum, -800)
assert.equal(decoded.volume.maksimum, 0)

// 2. Exact analytical phantom validation of 3D region-growing segmentation + Undo/Redo
const outOfRange = tumbuhWilayah3D(decoded.volume, { x: 1, y: 1, z: 1 }, { bawah: -100, atas: 100 })
assert.equal(outOfRange.ok, false)

const seg = tumbuhWilayah3D(decoded.volume, { x: 10, y: 10, z: 10 }, { bawah: -100, atas: 100, labelNama: 'Cube Phantom' })
assert.equal(seg.ok, true)
if (!seg.ok) throw new Error(seg.alasan)
assert.equal(seg.jumlahVoksel, 125)
assert.equal(seg.mmSah, true)
assert.equal(seg.volumeCm3, 1.0)
assert.equal(seg.luasIrisanSeedMm2, 100.0)
assert.equal(seg.luasPermukaanMm2, 600.0)
assert.equal(seg.rataIntensitas, 0)
assert.equal(seg.provenance, 'COMPUTED_FROM_VOLUME_VOXELS')

let hist = catatSegmentasi(RIWAYAT_SEGMENTASI_AWAL, seg)
assert.equal(hist.aktif?.jumlahVoksel, 125)
hist = urungkanSegmentasi(hist)
assert.equal(hist.aktif?.jumlahVoksel, 125) // no prior entry
const seg2 = tumbuhWilayah3D(decoded.volume, { x: 0, y: 0, z: 0 }, { bawah: -900, atas: -700, labelNama: 'Air Background' })
assert.equal(seg2.ok, true)
if (seg2.ok) {
  hist = catatSegmentasi(hist, seg2)
  assert.equal(hist.aktif?.labelNama, 'Air Background')
  hist = urungkanSegmentasi(hist)
  assert.equal(hist.aktif?.labelNama, 'Cube Phantom')
  hist = ulangiSegmentasi(hist)
  assert.equal(hist.aktif?.labelNama, 'Air Background')
}

// 3. Spatial device capability honesty, SpaceMouse axis mapping & ARKit/Illumetry pose protocol
const report = deteksiPerangkatSpasial({ hasXr: false, hasHid: false, hasGamepads: false, maxTouchPoints: 0 })
assert.equal(report.illumetryIoCompanion, 'HARDWARE_VERIFICATION_BLOCKED')
assert.equal(report.arkitIpadSliceController, 'HARDWARE_VERIFICATION_BLOCKED')

const lockedRot = petakanSumbuSpaceMouse(POSE_AWAL, [0.5, 0, 0, 1.0, 1.0, 1.0], { ...SPACEMOUSE_DEFAULT_CONFIG, lockRotation: true }, 100)
assert.deepEqual(lockedRot.sudut, [0, 0, 0])
assert.ok(lockedRot.geserMm[0] > 0)

let syncState = {
  expectedSessionTokenHash: 'sha256-session-abc',
  lastSeq: 0,
  lastPose: POSE_AWAL,
  frozen: false,
  maxLatencyMs: 250,
  maxStepJumpMm: 40,
}
// Unauthorized token denied
assert.equal(terimaPosePerangkatSpasial(syncState, {
  sessionTokenHash: 'wrong', deviceKind: 'arkit_ipad', seq: 1, poseTimestampMs: 1000, trackingState: 'tracked', trackingConfidence: 0.95, sudutDerajat: [5, 0, 0], geserMm: [1, 2, 3],
}, 1050, 100).accepted, false)
// Valid packet accepted
const p1 = terimaPosePerangkatSpasial(syncState, {
  sessionTokenHash: 'sha256-session-abc', deviceKind: 'arkit_ipad', seq: 1, poseTimestampMs: 1000, trackingState: 'tracked', trackingConfidence: 0.95, sudutDerajat: [10, -5, 0], geserMm: [2, 3, 4],
}, 1050, 100)
assert.equal(p1.accepted, true)
syncState = p1.nextState
// Stale timestamp rejected & freezes plane
const stale = terimaPosePerangkatSpasial(syncState, {
  sessionTokenHash: 'sha256-session-abc', deviceKind: 'arkit_ipad', seq: 2, poseTimestampMs: 500, trackingState: 'tracked', trackingConfidence: 0.95, sudutDerajat: [10, -5, 0], geserMm: [2, 3, 4],
}, 1500, 100)
assert.equal(stale.accepted, false)
assert.equal(stale.frozen, true)
// Tracking loss immediately freezes plane
const lost = terimaPosePerangkatSpasial(syncState, {
  sessionTokenHash: 'sha256-session-abc', deviceKind: 'arkit_ipad', seq: 3, poseTimestampMs: 1480, trackingState: 'lost', trackingConfidence: 0.1, sudutDerajat: [10, -5, 0], geserMm: [2, 3, 4],
}, 1500, 100)
assert.equal(lost.accepted, false)
assert.equal(lost.frozen, true)

// 4. Spatial imaging clinical finding handoff to AI-EMR bus
clearSpatialImagingFindings()
publishSpatialImagingFinding({
  id: 'spatial-phantom-1',
  createdAt: '2026-12-06T09:30:00.000Z',
  origin: 'body-spatial-volume-engine',
  clinicallyReviewed: false,
  requiresClinicianVerification: true,
  modality: 'CT',
  seriesUid: '1.2.3.4',
  volumeSha256Prefix: 'abcdef0123456789',
  coordinateFrame: 'dicom_lps',
  voxelCoord: [10, 10, 10],
  patientCoordMm: [20, 20, 20],
  slicePlaneSummary: 'aksial tilt=[0°,0°,0°] shift=[0,0,0 mm]',
  labelNama: 'Cube Phantom',
  voxelCount: 125,
  volumeCm3: 1.0,
  crossSectionalAreaMm2: 100.0,
  surfaceAreaMm2: 600.0,
  meanIntensity: 0,
})
assert.equal(readSpatialImagingFindings().length, 1)
assert.equal(readSpatialImagingFindings()[0].requiresClinicianVerification, true)
clearSpatialImagingFindings()

// 5. 2D MPR mask extraction, 6-DoF oblique mask resampling & watertight STL surface export on 5x5x5 cube phantom
{
  const mAx = ambilMaskerIrisanMpr(seg.mask, decoded.volume, 'source', { x: 10, y: 10, z: 10 })
  const mCor = ambilMaskerIrisanMpr(seg.mask, decoded.volume, 'cross-row', { x: 10, y: 10, z: 10 })
  const mSag = ambilMaskerIrisanMpr(seg.mask, decoded.volume, 'cross-column', { x: 10, y: 10, z: 10 })
  assert.equal(mAx.reduce((a, b) => a + b, 0), 25)
  assert.equal(mCor.reduce((a, b) => a + b, 0), 25)
  assert.equal(mSag.reduce((a, b) => a + b, 0), 25)

  const ruang = buatRuangPasien(decoded.volume)
  const bObl = bidangDariPose({ dasar: 'aksial', sudut: [25, -15, 0], geserMm: [0, 0, 0] }, pusatVolume(ruang))
  const mObl = sampelMaskerIrisMiring(seg.mask, decoded.volume, ruang, bObl, { lebar: 64, tinggi: 64, mmPerPiksel: 0.75 })
  assert.ok(mObl.reduce((a, b) => a + b, 0) > 50, 'Oblique 6-DoF slice through cube center must intersect segmented labelmap')

  // 5x5x5 voxel cube has 6 faces * 25 unit squares * 2 triangles = EXACTLY 300 triangles!
  const stl = eksporStlDariMasker(seg, decoded.volume)
  assert.equal(stl.jumlahSegitiga, 300)
  assert.equal(stl.terpotongSegitiga, false)
  assert.equal(stl.mmSah, true)
  assert.ok(stl.stlText.startsWith('solid Cube_Phantom') && stl.stlText.endsWith('endsolid Cube_Phantom'))
}

// 6. 4D time-resolved NIfTI-1 V(x,y,z,t) phantom (6x6x6 x 4 frames, dt=0.25s)
{
  const nx = 6, ny = 6, nz = 6, nt = 4, off0 = 352
  const buf4d = new ArrayBuffer(off0 + nx * ny * nz * nt * 2)
  const dv = new DataView(buf4d)
  dv.setInt32(0, 348, true)
  dv.setInt16(40, 4, true)
  dv.setInt16(42, nx, true); dv.setInt16(44, ny, true); dv.setInt16(46, nz, true); dv.setInt16(48, nt, true)
  dv.setInt16(70, 4, true)
  dv.setFloat32(80, 1.5, true); dv.setFloat32(84, 1.5, true); dv.setFloat32(88, 1.5, true); dv.setFloat32(92, 0.25, true)
  dv.setFloat32(108, off0, true); dv.setFloat32(112, 1.0, true); dv.setFloat32(116, 0, true)
  dv.setUint8(344, 'n'.charCodeAt(0)); dv.setUint8(345, '+'.charCodeAt(0)); dv.setUint8(346, '1'.charCodeAt(0))
  let ptr = off0
  for (let t = 0; t < nt; t++) {
    for (let i = 0; i < nx * ny * nz; i++) {
      dv.setInt16(ptr, (t + 1) * 100, true)
      ptr += 2
    }
  }
  const res4d = bacaNifti4D(buf4d, { namaBerkas: 'cardiac_cine.nii' })
  assert.equal(res4d.ok, true)
  if (res4d.ok) {
    assert.equal(res4d.jumlahWaktu, 4)
    assert.equal(res4d.selangWaktuDetik, 0.25)
    assert.equal(res4d.bingkaiWaktu[0].maksimum, 100)
    assert.equal(res4d.bingkaiWaktu[3].maksimum, 400)
  }
}

console.log('spatial-reality-nifti-segmentation-devices: PASS (NIfTI-1 phantom, 3D region-grow exact volume/area, SpaceMouse/ARKit/Illumetry protocol & EMR handoff).')
