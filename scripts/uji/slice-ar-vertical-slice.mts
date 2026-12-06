import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bacaNifti4D } from '../../src/lib/pencitraan/bacaNifti.ts'
import {
  balikanRuang,
  buatRuangPasien,
  hurufArah,
  indeksKePasien,
  lpsKeRas,
  pasienKeIndeks,
  pusatVolume,
  rasKeLps,
  type V3,
} from '../../src/lib/pencitraan/ruangPasien.ts'
import { bidangDariPose, type PoseIris } from '../../src/lib/pencitraan/bidangIris.ts'
import { irisMiring } from '../../src/lib/pencitraan/irisMiring.ts'
import {
  SCHEMA_SESI_VOLUMETRIK,
  buatPengukuranIrisan,
  hapusSesiVolumetrik,
  kunciVolumeDariSha,
  muatSesiVolumetrik,
  simpanSesiVolumetrik,
  validasiSesiVolumetrik,
  type StorageLike,
} from '../../src/lib/pencitraan/sesiIrisan.ts'
import { BIDANG_AWAL } from '../../src/lib/bidangPotong.ts'
import { lapisanAwalCt } from '../../src/lib/lapisanVolume.ts'
import { bacaResep, buatResep, VERSI_RENDERER } from '../../src/lib/resepRender.ts'

function near(a: number, b: number, eps = 1e-3, msg?: string) {
  assert.ok(Math.abs(a - b) <= eps, `${msg ?? 'mismatch'}: ${a} vs ${b} (eps=${eps})`)
}

function nearV3(a: readonly number[], b: readonly number[], eps = 1e-3, msg?: string) {
  near(a[0], b[0], eps, `${msg ?? 'v3'}[0]`)
  near(a[1], b[1], eps, `${msg ?? 'v3'}[1]`)
  near(a[2], b[2], eps, `${msg ?? 'v3'}[2]`)
}

function buildNiftiWithHeader(opts: {
  nx: number
  ny: number
  nz: number
  dx: number
  dy: number
  dz: number
  pixdim0?: number
  qformCode?: number
  sformCode?: number
  quatern?: [number, number, number]
  qoffset?: [number, number, number]
  srows?: [[number, number, number, number], [number, number, number, number], [number, number, number, number]]
}): ArrayBuffer {
  const { nx, ny, nz, dx, dy, dz } = opts
  const off = 352
  const buf = new ArrayBuffer(off + nx * ny * nz * 2)
  const dv = new DataView(buf)
  dv.setInt32(0, 348, true)
  dv.setInt16(40, 3, true)
  dv.setInt16(42, nx, true)
  dv.setInt16(44, ny, true)
  dv.setInt16(46, nz, true)
  dv.setInt16(70, 4, true)
  dv.setFloat32(76, opts.pixdim0 ?? 1, true)
  dv.setFloat32(80, dx, true)
  dv.setFloat32(84, dy, true)
  dv.setFloat32(88, dz, true)
  dv.setFloat32(108, off, true)
  dv.setFloat32(112, 1, true)
  dv.setFloat32(116, 0, true)
  dv.setInt16(252, opts.qformCode ?? 0, true)
  dv.setInt16(254, opts.sformCode ?? 0, true)
  if (opts.quatern) {
    dv.setFloat32(256, opts.quatern[0], true)
    dv.setFloat32(260, opts.quatern[1], true)
    dv.setFloat32(264, opts.quatern[2], true)
  }
  if (opts.qoffset) {
    dv.setFloat32(268, opts.qoffset[0], true)
    dv.setFloat32(272, opts.qoffset[1], true)
    dv.setFloat32(276, opts.qoffset[2], true)
  }
  if (opts.srows) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        dv.setFloat32(280 + r * 16 + c * 4, opts.srows[r][c], true)
      }
    }
  }
  dv.setUint8(344, 'n'.charCodeAt(0))
  dv.setUint8(345, '+'.charCodeAt(0))
  dv.setUint8(346, '1'.charCodeAt(0))

  let p = off
  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const inside = x >= 4 && x <= 11 && y >= 4 && y <= 11 && z >= 3 && z <= 9
        dv.setInt16(p, inside ? 450 : -500, true)
        p += 2
      }
    }
  }
  return buf
}

// 1. RAS <-> LPS involution
{
  const sample: V3 = [12.5, -34.25, 88.0]
  nearV3(rasKeLps(sample), [-12.5, 34.25, 88.0], 1e-9, 'rasKeLps')
  nearV3(lpsKeRas(rasKeLps(sample)), sample, 1e-9, 'lpsKeRas involution')
}

// 2. NIfTI-1.1 sform Method 3: oblique + gantry-sheared RAS affine -> exact DICOM LPS
{
  const srows: [[number, number, number, number], [number, number, number, number], [number, number, number, number]] = [
    [2.0, 0.0, 0.25, -20.0],
    [0.0, 2.0, 0.5, -15.0],
    [0.0, 0.0, 3.0, 100.0],
  ]
  const res = bacaNifti4D(buildNiftiWithHeader({
    nx: 16, ny: 16, nz: 12, dx: 2, dy: 2, dz: 3, sformCode: 1, srows,
  }), { modalitas: 'CT', namaBerkas: 'oblique_sform.nii' })
  assert.equal(res.ok, true)
  if (!res.ok) throw new Error(res.alasan)
  assert.equal(res.sumberKoordinat, 'nifti_sform_ras_to_lps')
  assert.equal(res.rasToLpsApplied, true)

  const vol = res.bingkaiWaktu[0]
  const ruang = buatRuangPasien(vol)
  assert.equal(ruang.orientasi, 'dicom')
  assert.equal(ruang.mmSah, true)
  assert.ok(ruang.geserIrisDerajat > 5, `Expected sheared gantry tilt > 5°, got ${ruang.geserIrisDerajat}`)
  // +i in RAS is +X (Patient Right = 'R'), NOT +X_LPS (Patient Left = 'L')!
  assert.equal(hurufArah(ruang, ruang.langkahI), 'R', 'RAS +X must map to patient R in DICOM LPS')
  assert.equal(hurufArah(ruang, ruang.langkahJ), 'A', 'RAS +Y must map to patient A in DICOM LPS')

  const evalRas = (i: number, j: number, k: number): V3 => [
    srows[0][0] * i + srows[0][1] * j + srows[0][2] * k + srows[0][3],
    srows[1][0] * i + srows[1][1] * j + srows[1][2] * k + srows[1][3],
    srows[2][0] * i + srows[2][1] * j + srows[2][2] * k + srows[2][3],
  ]
  const inv = balikanRuang(ruang)
  assert.ok(inv !== null)
  for (const [i, j, k] of [[0, 0, 0], [5, 7, 3], [15, 15, 11]] as const) {
    const lps = indeksKePasien(ruang, i, j, k)
    nearV3(lps, rasKeLps(evalRas(i, j, k)), 1e-4, `sform voxel (${i},${j},${k})`)
    nearV3(pasienKeIndeks(ruang, inv!, lps), [i, j, k], 1e-4, `inverse (${i},${j},${k})`)
  }

  // Analytical 6-DoF oblique measurement on this calibrated RAS->LPS space
  const pose: PoseIris = { dasar: 'aksial', sudut: [30, -20, 10], geserMm: [0, 0, 4] }
  const slab = { mode: 'mip' as const, tebalMm: 6 }
  const b = bidangDariPose(pose, pusatVolume(ruang))
  const h = irisMiring(vol, ruang, b, { piksel: 200, fovMm: 64, slab })
  assert.ok(h.tepi.kanan.length > 0 && h.tepi.atas.length > 0, 'Oriented NIfTI must expose L/R/A/P letters')

  const mRes = buatPengukuranIrisan(ruang, b, h, [40, 80], [120, 80], pose, slab, {
    id: 'meas-1',
    label: 'Oblique span',
    createdAt: '2026-12-07T00:00:00.000Z',
  })
  assert.equal(mRes.ok, true)
  if (!mRes.ok) throw new Error(mRes.alasan)
  // 80 pixels * (64 mm / 200 px) = 25.60 mm!
  near(mRes.pengukuran.jarakMm, 25.6, 0.05, 'Analytical oblique measurement mm')
  assert.equal(mRes.pengukuran.coordinateFrame, 'dicom_lps')
  assert.equal(mRes.pengukuran.clinicallyReviewed, false)
  assert.equal(mRes.pengukuran.provenance, 'COMPUTED_FROM_VOLUME_VOXELS')

  // Reject identical endpoints & uncalibrated spaces
  assert.equal(
    buatPengukuranIrisan(ruang, b, h, [40, 80], [40, 80], pose, slab, { id: 'zero', createdAt: '2026-12-07T00:00:00.000Z' }).ok,
    false,
  )
  assert.equal(
    buatPengukuranIrisan({ ...ruang, mmSah: false }, b, h, [40, 80], [120, 80], pose, slab, { id: 'uncal', createdAt: '2026-12-07T00:00:00.000Z' }).ok,
    false,
  )

  // Persistent session save -> JSON reload -> restore round-trip
  const mem = new Map<string, string>()
  const storage: StorageLike = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => { mem.set(k, v) },
    removeItem: (k) => { mem.delete(k) },
  }
  const sha = ['a'.repeat(64)]
  const savedOk = simpanSesiVolumetrik(storage, {
    schema: SCHEMA_SESI_VOLUMETRIK,
    volumeKey: kunciVolumeDariSha(sha),
    jumlahBerkas: 1,
    modalitas: 'CT',
    coordinateFrame: 'dicom_lps',
    pose,
    slab,
    potongPose: { aktif: true, balik: false },
    irisTampil: true,
    kursor: { x: 8, y: 8, z: 6 },
    jendela: { pusat: 40, lebar: 400 },
    mode: 'volume',
    waktuIdx: 0,
    pengukuran: [mRes.pengukuran],
    disimpanPada: '2026-12-07T00:00:00.000Z',
  })
  assert.equal(savedOk, true)
  const restored = muatSesiVolumetrik(storage, sha)
  assert.ok(restored !== null)
  assert.deepEqual(restored.pose, pose)
  assert.equal(restored.potongPose.aktif, true)
  assert.equal(restored.irisTampil, true)
  assert.equal(restored.pengukuran.length, 1)
  near(restored.pengukuran[0].jarakMm, 25.6, 0.01)

  // Fail closed on tampered/corrupted stored JSON
  assert.equal(validasiSesiVolumetrik({ schema: 'wrong' }), null)
  assert.equal(validasiSesiVolumetrik({ ...restored, pengukuran: [{ ...mRes.pengukuran, clinicallyReviewed: true }] }), null)
  assert.equal(hapusSesiVolumetrik(storage, sha), true)
  assert.equal(muatSesiVolumetrik(storage, sha), null)

  // Render recipe extended round-trip + legacy backward compatibility
  const resepFull = buatResep(
    { jumlahBerkas: 1, sha256: sha, modalitas: 'CT', voxel: [16, 16, 12], fisikMm: [32, 32, 36] },
    {
      mode: 'volume', ambangBawah: -200, ambangAtas: 400, kepekatan: 0.14, pajanan: 1, potong: [1, 1, 1], halus: 1.5,
      lapisan: lapisanAwalCt(), bidang: BIDANG_AWAL, poseIris: pose, potongPose: { aktif: true, balik: false },
      slab, kursor: { x: 8, y: 8, z: 6 }, jendela: { pusat: 40, lebar: 400 }, irisTampil: true, pengukuran: [mRes.pengukuran],
    },
    new Date('2026-12-07T00:00:00.000Z'),
  )
  const backFull = bacaResep(JSON.parse(JSON.stringify(resepFull)))
  assert.equal(backFull.renderer, VERSI_RENDERER)
  assert.deepEqual(backFull.parameter.slab, slab)
  assert.equal(backFull.parameter.irisTampil, true)
  assert.equal(backFull.parameter.pengukuran?.length, 1)
}

// 3. NIfTI-1.1 qform Method 2: 90° Z rotation + qfac = -1 -> exact RAS->LPS
{
  const s = Math.SQRT1_2
  const resQ = bacaNifti4D(buildNiftiWithHeader({
    nx: 8, ny: 8, nz: 6, dx: 2, dy: 3, dz: 4, pixdim0: -1, qformCode: 1, sformCode: 0,
    quatern: [0, 0, s], qoffset: [10, -20, 30],
  }))
  assert.equal(resQ.ok, true)
  if (!resQ.ok) throw new Error(resQ.alasan)
  assert.equal(resQ.sumberKoordinat, 'nifti_qform_ras_to_lps')
  const rQ = buatRuangPasien(resQ.bingkaiWaktu[0])
  assert.equal(rQ.orientasi, 'dicom')
  // Rotation +90° around Z in RAS maps +i -> +Y_RAS (Anterior), +j -> -X_RAS (Left), +k * qfac(-1) -> -Z_RAS (Inferior)
  nearV3(rQ.langkahI, rasKeLps([0, 2, 0]), 1e-4, 'qform langkahI')
  nearV3(rQ.langkahJ, rasKeLps([-3, 0, 0]), 1e-4, 'qform langkahJ')
  nearV3(rQ.langkahK, rasKeLps([0, 0, -4]), 1e-4, 'qform langkahK with qfac=-1')
  nearV3(rQ.asal, rasKeLps([10, -20, 30]), 1e-4, 'qform origin')
  assert.equal(hurufArah(rQ, rQ.langkahI), 'A')
  assert.equal(hurufArah(rQ, rQ.langkahJ), 'L')
}

// 4. NIfTI Method 1 (no qform, no sform): fail-closed local coordinates (no L/R fabrication)
{
  const resL = bacaNifti4D(buildNiftiWithHeader({
    nx: 8, ny: 8, nz: 6, dx: 2, dy: 2, dz: 2, qformCode: 0, sformCode: 0,
  }))
  assert.equal(resL.ok, true)
  if (!resL.ok) throw new Error(resL.alasan)
  assert.equal(resL.sumberKoordinat, 'nifti_voxel_local')
  assert.equal(resL.rasToLpsApplied, false)
  const rL = buatRuangPasien(resL.bingkaiWaktu[0])
  assert.equal(rL.orientasi, 'lokal')
  assert.equal(rL.mmSah, true)
  assert.equal(hurufArah(rL, rL.langkahI), '', 'Unoriented NIfTI must withhold anatomical direction letters')
}

// 5. Static shader & component wiring checks for Slice-AR Cut-Face + Persistable Session
{
  const vol3d = readFileSync('src/components/digital-twin/VolumeDicom3D.tsx', 'utf8')
  assert.match(vol3d, /uniform int uIrisTampil;/)
  assert.match(vol3d, /float tCut = \(uBidangJarak - dot\(vOrigin, uBidangNormal\)\) \/ denom;/)
  const panel = readFileSync('src/pages/bodyhub/VolumeDicomBagian.tsx', 'utf8')
  assert.match(panel, /simpanSesiVolumetrik\(/)
  assert.match(panel, /muatSesiVolumetrik\(/)
  assert.match(panel, /data-save-slice-session/)
}

console.log('slice-ar-vertical-slice: PASS (NIfTI sform/qform RAS->LPS, fail-closed local fallback, 6-DoF cut-face shader, measurement & reload session verified).')
