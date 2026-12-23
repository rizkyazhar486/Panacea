// Analytical phantom numerical acceptance & bidirectional encounter context isolation test (Vertical Slice B P0).
import assert from 'node:assert/strict'
import { bacaNifti4D } from '../../src/lib/pencitraan/bacaNifti.ts'
import { bidangDariPose, type PoseIris } from '../../src/lib/pencitraan/bidangIris.ts'
import { irisMiring } from '../../src/lib/pencitraan/irisMiring.ts'
import {
  balikanRuang,
  buatRuangPasien,
  indeksKePasien,
  pasienKeIndeks,
  pusatVolume,
  type V3,
} from '../../src/lib/pencitraan/ruangPasien.ts'
import { tumbuhWilayah3D } from '../../src/lib/pencitraan/segmentasiVolume.ts'
import {
  bandingkanPengukuranLongitudinal,
  buatPengukuranDariPikselIrisan,
  ukurDiameterOrtogonalMm,
  ukurJarakAntarStrukturMm,
  ukurJarakLinearMm,
  ukurLuasPoligonMm2,
  ukurPolylineMm,
  ukurSudut3dDerajat,
} from '../../src/lib/pencitraan/ukurSpasial3d.ts'
import {
  bacaFindingIdDariQuery,
  buatTautanBodySliceAr,
  buatTautanKembaliEmr,
  muatKonteksKlinisSpasial,
  SCHEMA_KONTEKS_KLINIS_SPASIAL,
  simpanKonteksKlinisSpasial,
} from '../../src/lib/pencitraan/konteksKlinisSpasial.ts'
import { buatVolumeMpr, type VolumeMpr } from '../../src/lib/dicomMpr.ts'
import type { Citra } from '../../src/lib/dicom.ts'
import type { StorageLike } from '../../src/lib/pencitraan/sesiIrisan.ts'

function near(a: number, b: number, eps: number, label: string) {
  assert.ok(Math.abs(a - b) <= eps, `${label}: expected ${b}, got ${a} (err=${Math.abs(a - b)}, eps=${eps})`)
}

// 1. Anisotropic rotated DICOM LPS phantom (0.45 x 0.45 x 3.0 mm rotated 30 deg about Z)
const deg30 = Math.PI / 6
const cos30 = Math.cos(deg30)
const sin30 = Math.sin(deg30)
const nx = 32, ny = 32, nz = 16
const dicomSlices: Citra[] = Array.from({ length: nz }, (_, k) => ({
  baris: ny,
  kolom: nx,
  bingkai: 1,
  modalitas: 'CT',
  nilai: new Float32Array(nx * ny),
  minimum: 0,
  maksimum: 1000,
  terbalik: false,
  jarakPiksel: [0.45, 0.45],
  tebalIrisMm: 3.0,
  nomorIris: k + 1,
  posisiPasien: [-25.0, 12.0, -40.0 + k * 3.0],
  orientasiPasien: [cos30, sin30, 0, -sin30, cos30, 0],
  studyInstanceUid: '1.2.840.113619.2.55.1',
  seriesInstanceUid: '1.2.840.113619.2.55.3.1',
  frameOfReferenceUid: '1.2.840.113619.2.55.9.1',
}))
const builtRot = buatVolumeMpr(dicomSlices)
assert.equal(builtRot.ok, true)
if (!builtRot.ok) throw new Error(builtRot.alasan)
const rotatedDicomVol: VolumeMpr = builtRot.volume

const ruangRot = buatRuangPasien(rotatedDicomVol)
assert.equal(ruangRot.mmSah, true)
assert.equal(ruangRot.orientasi, 'dicom')
const invRot = balikanRuang(ruangRot)!
assert.ok(invRot, 'rotated anisotropic matrix must invert cleanly')

// Coordinate round-trip error < 1e-9 mm across corners and interior
for (const idx of [[0, 0, 0], [15, 22, 9], [31, 31, 15]] as const) {
  const pt = indeksKePasien(ruangRot, idx[0], idx[1], idx[2])
  const back = pasienKeIndeks(ruangRot, invRot, pt)
  near(back[0], idx[0], 1e-9, 'roundtrip.i')
  near(back[1], idx[1], 1e-9, 'roundtrip.j')
  near(back[2], idx[2], 1e-9, 'roundtrip.k')
}

// 2. NIfTI-1 sform RAS -> LPS anisotropic rotated phantom round-trip & 3D segmented volume
const buf = new ArrayBuffer(352 + 8 * 8 * 6 * 2)
const dv = new DataView(buf)
dv.setInt32(0, 348, true)
dv.setInt16(40, 3, true); dv.setInt16(42, 8, true); dv.setInt16(44, 8, true); dv.setInt16(46, 6, true)
dv.setInt16(70, 4, true); dv.setInt16(72, 16, true) // INT16
dv.setFloat32(76, 1, true); dv.setFloat32(80, 0.5, true); dv.setFloat32(84, 0.5, true); dv.setFloat32(88, 2.5, true)
dv.setFloat32(108, 352, true)
dv.setInt16(254, 1, true) // sform_code = 1
const s45 = Math.SQRT1_2
dv.setFloat32(280, 0.5 * s45, true); dv.setFloat32(284, -0.5 * s45, true); dv.setFloat32(288, 0, true); dv.setFloat32(292, 10, true)
dv.setFloat32(296, 0.5 * s45, true); dv.setFloat32(300, 0.5 * s45, true); dv.setFloat32(304, 0, true); dv.setFloat32(308, -20, true)
dv.setFloat32(312, 0, true); dv.setFloat32(316, 0, true); dv.setFloat32(320, 2.5, true); dv.setFloat32(324, 5, true)
for (let k = 1; k <= 2; k++) {
  for (let j = 2; j <= 5; j++) {
    for (let i = 2; i <= 5; i++) {
      dv.setInt16(352 + (k * 64 + j * 8 + i) * 2, 500, true)
    }
  }
}
new Uint8Array(buf, 344, 4).set(new TextEncoder().encode('n+1\0'))
const nii = bacaNifti4D(buf)
assert.equal(nii.ok, true)
if (nii.ok) {
  assert.equal(nii.sumberKoordinat, 'nifti_sform_ras_to_lps')
  assert.equal(nii.rasToLpsApplied, true)
  const vol0 = nii.bingkaiWaktu[0]!
  const rNii = buatRuangPasien(vol0)
  assert.equal(rNii.mmSah, true)
  assert.equal(rNii.orientasi, 'dicom')
  // Origin in RAS = (10, -20, 5) -> LPS = (-10, 20, 5)
  const p0 = indeksKePasien(rNii, 0, 0, 0)
  near(p0[0], -10, 1e-5, 'nifti.lps.x')
  near(p0[1], 20, 1e-5, 'nifti.lps.y')
  near(p0[2], 5, 1e-5, 'nifti.lps.z')
  // Segmented anisotropic 4x4x2 cube volume = 32 * (0.5 * 0.5 * 2.5) mm^3 = 20.0 mm^3 = 0.02 cm^3
  const seg = tumbuhWilayah3D(vol0, { x: 3, y: 3, z: 1 }, { bawah: 450, atas: 550, maksVoksel: 200, labelNama: 'Cube' })
  assert.equal(seg.ok, true)
  if (seg.ok) {
    assert.equal(seg.jumlahVoksel, 32)
    assert.ok(seg.volumeCm3 !== null)
    near(seg.volumeCm3, 0.02, 1e-5, 'anisotropic.seg.volumeCm3')
  }
}

// 3. Calibrated 3D measurements (linear, orthogonal diameters, angle, polyline, tilted polygon area, structure distance)
const meta = { id: 'm1', createdAt: '2026-12-07T00:00:00.000Z', sourceVolumeKey: 'v1:1:abc' }
const lin = ukurJarakLinearMm(ruangRot, [0, 0, 0], [3, 4, 12], meta)
assert.equal(lin.ok, true)
if (lin.ok) { near(lin.pengukuran.value, 13.0, 1e-6, 'linear.3d'); assert.equal(lin.pengukuran.clinicallyReviewed, false) }

const ortho = ukurDiameterOrtogonalMm(ruangRot, [-10, 0, 0], [10, 0, 0], [0, -5, 0], [0, 5, 0], meta)
assert.equal(ortho.ok, true)
if (ortho.ok) {
  near(ortho.pengukuran.value, 20.0, 1e-6, 'ortho.major')
  near(ortho.pengukuran.secondaryValues?.minorDiameterMm ?? -1, 10.0, 1e-6, 'ortho.minor')
  near(ortho.pengukuran.secondaryValues?.orthogonalityDeg ?? -1, 90.0, 1e-6, 'ortho.angle')
  near(ortho.pengukuran.secondaryValues?.ellipticalAreaMm2 ?? -1, (Math.PI / 4) * 200, 0.01, 'ortho.area')
}

const ang90 = ukurSudut3dDerajat(ruangRot, [10, 0, 0], [0, 0, 0], [0, 10, 0], meta)
const ang45 = ukurSudut3dDerajat(ruangRot, [10, 0, 0], [0, 0, 0], [10, 10, 0], meta)
assert.equal(ang90.ok, true); assert.equal(ang45.ok, true)
if (ang90.ok && ang45.ok) { near(ang90.pengukuran.value, 90.0, 1e-6, 'angle.90'); near(ang45.pengukuran.value, 45.0, 1e-6, 'angle.45') }

const poly = ukurPolylineMm(ruangRot, [[0, 0, 0], [10, 0, 0], [10, 20, 0], [10, 20, 15]], meta)
assert.equal(poly.ok, true)
if (poly.ok) near(poly.pengukuran.value, 45.0, 1e-6, 'polyline.len')

// 10mm x 10mm square tilted 35 deg about X axis -> exact area MUST stay 100.0 mm^2
const t35 = (35 * Math.PI) / 180
const sqPts: V3[] = [
  [0, 0, 0],
  [10, 0, 0],
  [10, 10 * Math.cos(t35), 10 * Math.sin(t35)],
  [0, 10 * Math.cos(t35), 10 * Math.sin(t35)],
]
const area = ukurLuasPoligonMm2(ruangRot, sqPts, meta)
assert.equal(area.ok, true)
if (area.ok) { near(area.pengukuran.value, 100.0, 1e-6, 'tilted.square.area'); near(area.pengukuran.secondaryValues?.perimeterMm ?? -1, 40.0, 1e-6, 'tilted.square.perim') }

const sdist = ukurJarakAntarStrukturMm(ruangRot, [1, 2, 3], [4, 6, 3], 'Nodule', 'Pleura', meta)
assert.equal(sdist.ok, true)
if (sdist.ok) { near(sdist.pengukuran.value, 5.0, 1e-6, 'structure.dist'); assert.deepEqual(sdist.pengukuran.secondaryValues?.deltaLpsMm, [3, 4, 0]) }

// 4. Oblique slice pixel-to-patient measurement (30 deg tilted oblique plane)
const poseObl: PoseIris = { dasar: 'aksial', sudut: [30, -15, 10], geserMm: [0, 0, 0] }
const bidObl = bidangDariPose(poseObl, pusatVolume(ruangRot))
const resObl = irisMiring(rotatedDicomVol, ruangRot, bidObl, { piksel: 200, fovMm: 40 })
const pxDist = buatPengukuranDariPikselIrisan('linear', ruangRot, bidObl, resObl, [[50, 100], [150, 100]], poseObl, { mode: 'tunggal', tebalMm: 0 }, meta)
assert.equal(pxDist.ok, true)
if (pxDist.ok) near(pxDist.pengukuran.value, 100 * resObl.mmPerPiksel, 1e-2, 'oblique.pixel.linear')

// 5. Uncalibrated volume REFUSES physical mm measurement
const uncalSlices: Citra[] = Array.from({ length: 6 }, (_, k) => ({
  baris: 8, kolom: 8, bingkai: 1, modalitas: 'MR', nilai: new Float32Array(64),
  minimum: 0, maksimum: 100, terbalik: false, nomorIris: k + 1,
}))
const builtUncal = buatVolumeMpr(uncalSlices)
assert.equal(builtUncal.ok, true)
if (!builtUncal.ok) throw new Error(builtUncal.alasan)
const rUncal = buatRuangPasien(builtUncal.volume)
assert.equal(rUncal.mmSah, false)
const blocked = ukurJarakLinearMm(rUncal, [0, 0, 0], [10, 0, 0], meta)
assert.equal(blocked.ok, false)
if (!blocked.ok) assert.equal(blocked.calibrationStatus, 'uncalibrated')

// 6. Longitudinal comparison guard: same study succeeds, unregistered different study fails closed
if (lin.ok) {
  const followUp = { ...lin.pengukuran, value: 16.25 }
  const sameStudyCmp = bandingkanPengukuranLongitudinal(lin.pengukuran, followUp)
  assert.equal(sameStudyCmp.ok, true)
  if (sameStudyCmp.ok) {
    near(sameStudyCmp.delta, 3.25, 1e-6, 'long.delta')
    near(sameStudyCmp.percentChange ?? -1, 25.0, 0.1, 'long.pct')
    assert.equal(sameStudyCmp.registrationStatus, 'same_study')
    assert.equal(sameStudyCmp.clinicallyReviewed, false)
  }
  const diffUnreg = bandingkanPengukuranLongitudinal(lin.pengukuran, { ...followUp, sourceVolumeKey: 'v1:1:other' })
  assert.equal(diffUnreg.ok, false)
  const diffReg = bandingkanPengukuranLongitudinal(lin.pengukuran, { ...followUp, sourceVolumeKey: 'v1:1:other' }, { registeredExternal: true })
  assert.equal(diffReg.ok, true)
}

// 7. Bidirectional context URL hygiene (ZERO PHI) & strict cross-patient isolation
const urlBody = buatTautanBodySliceAr('spf_12345_abc')
assert.equal(urlBody, '/body-explorer?tab=pencitraan-volumetrik&findingId=spf_12345_abc')
assert.equal(bacaFindingIdDariQuery(urlBody.split('?')[1]!), 'spf_12345_abc')
assert.equal(buatTautanBodySliceAr('not_opaque_id@example.test'), '/body-explorer?tab=pencitraan-volumetrik')
assert.equal(buatTautanBodySliceAr('patient name with spaces'), '/body-explorer?tab=pencitraan-volumetrik')
assert.equal(buatTautanKembaliEmr('spf_12345_abc'), '/emr?findingId=spf_12345_abc')

const mem = new Map<string, string>()
const storage: StorageLike = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => { mem.set(k, v) },
  removeItem: (k) => { mem.delete(k) },
}
assert.equal(simpanKonteksKlinisSpasial(storage, {
  schema: SCHEMA_KONTEKS_KLINIS_SPASIAL,
  findingId: 'spf_pat_a',
  patientId: 'pat_A',
  encounterId: 'enc_A',
  returnPath: '/emr',
  modality: 'CT',
  sourceVolumeKey: 'v1:1:aaa',
  studyUid: '1.2.3',
  seriesUid: '1.2.3.4',
  frameOfReferenceUid: '1.2.3.9',
  anatomicalEntity: 'Right lung',
  updatedAt: '2026-12-07T00:00:00.000Z',
}), true)
assert.equal(muatKonteksKlinisSpasial(storage, 'pat_A')?.findingId, 'spf_pat_a')
assert.equal(muatKonteksKlinisSpasial(storage, 'pat_B'), null)
assert.equal(muatKonteksKlinisSpasial(storage, 'pat_A'), null, 'stale context must be purged after mismatch')

console.log('bidirectional-spatial-encounter: ALL anisotropic/rotated LPS, NIfTI RAS->LPS, 6 measurement types, uncalibrated refusal, longitudinal guard & cross-patient isolation checks PASSED')
