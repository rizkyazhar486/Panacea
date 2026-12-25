import test from 'node:test'
import assert from 'node:assert/strict'
import { isCameraView, viewPose, smootherstep, stepTween, slerpDir, ANATOMICAL_VIEWS } from '../../src/domains/body-exposure/engine/cameraViews.ts'

const C = [0, 0.87, 0], SZ = [0.6, 1.74, 0.3]   // tubuh dewasa: lebar 0,6, tinggi 1,74, tebal 0,3 m
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e

test('anterior_kamera_di_depan_subjek_atas_superior', () => {
  const p = viewPose('anterior', C, SZ, 30, 1)
  assert.ok(p.position[2] > 0); assert.equal(p.position[0], 0); assert.equal(p.position[1], C[1])
  assert.deepEqual(p.up, [0, 1, 0]); assert.deepEqual(p.target, C)
})

test('lateral_kiri_dari_plus_x_kanan_dari_minus_x', () => {
  assert.ok(viewPose('left', C, SZ, 30, 1).position[0] > 0)
  assert.ok(viewPose('right', C, SZ, 30, 1).position[0] < 0)
  assert.ok(viewPose('posterior', C, SZ, 30, 1).position[2] < 0)
})

test('superior_dari_atas_up_tetap_y_dan_sedikit_ke_anterior', () => {
  const p = viewPose('superior', C, SZ, 30, 1)
  assert.ok(p.position[1] > C[1]); assert.deepEqual(p.up, [0, 1, 0])
  assert.ok(p.position[2] > C[2])   // 3° dari kutub ke anterior → anterior di bawah layar
})

test('semua_tampilan_up_y_untuk_orbitcontrols', () => {
  for (const v of ANATOMICAL_VIEWS) assert.deepEqual(viewPose(v, C, SZ, 30, 1).up, [0, 1, 0], v)
})

test('seluruh_tubuh_muat_tinggi_pada_fov_30', () => {
  const p = viewPose('anterior', C, SZ, 30, 1, 1)
  const dist = p.position[2] - SZ[2] / 2  // jarak ke bidang depan kotak
  const visibleH = 2 * dist * Math.tan((15 * Math.PI) / 180)
  assert.ok(near(visibleH, SZ[1], 1e-9))   // margin 1 → tepat muat
})

test('layar_sempit_menjauhkan_kamera', () => {
  const wide = viewPose('superior', C, [1.7, 0.3, 0.3], 30, 1.5), tall = viewPose('superior', C, [1.7, 0.3, 0.3], 30, 0.4)
  assert.ok(tall.position[1] > wide.position[1])
})

test('semua_tampilan_menghasilkan_pose', () => {
  for (const v of ANATOMICAL_VIEWS) assert.ok(viewPose(v, C, SZ, 30, 0.6), v)
})

test('menolak_input_tidak_valid', () => {
  assert.equal(viewPose('anterior', [0, Number.NaN, 0], SZ, 30, 1), null)
  assert.equal(viewPose('anterior', C, [1, -1, 1], 30, 1), null)
  assert.equal(viewPose('anterior', C, SZ, 0, 1), null)
  assert.equal(viewPose('anterior', C, SZ, 30, 0), null)
  assert.equal(viewPose('oblique', C, SZ, 30, 1), null)
})

// Regresi: nama tampilan dicari sebagai properti objek, jadi nama warisan Object ('constructor', 'toString',
// '__proto__', ...) dulu lolos pemeriksaan lalu MELEMPAR TypeError — padahal kontraknya "tidak valid -> null".
// Perintah kamera 'frame' datang lewat event window, sehingga jalur ini bisa dicapai dari luar komponen.
test('menolak_nama_tampilan_warisan_objek_tanpa_melempar', () => {
  for (const nama of ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf', 'isPrototypeOf']) {
    assert.doesNotThrow(() => viewPose(nama, C, SZ, 30, 1), nama)
    assert.equal(viewPose(nama, C, SZ, 30, 1), null, nama)
  }
})

test('menolak_tampilan_dan_kotak_yang_bukan_bentuknya_tanpa_melempar', () => {
  for (const buruk of [42, null, undefined, {}, ['anterior'], true]) assert.equal(viewPose(buruk, C, SZ, 30, 1), null, `view ${String(buruk)}`)
  for (const buruk of [null, undefined, 'abc', 5, { length: 3 }, { 0: 0, 1: 1, 2: 2, length: 3 }]) {
    assert.equal(viewPose('anterior', buruk, SZ, 30, 1), null, `center ${String(buruk)}`)
    assert.equal(viewPose('anterior', C, buruk, 30, 1), null, `size ${String(buruk)}`)
  }
})

test('berpasangan_nama_sah_tetap_diterima_setelah_pemeriksaan_diperketat', () => {
  for (const v of ANATOMICAL_VIEWS) assert.ok(viewPose(v, C, SZ, 30, 1), v)
  assert.deepEqual(viewPose('anterior', C, SZ, 30, 1).target, C)
})

test('framing rejects nonfinite aspect and invalid margins before camera assignment', () => {
  for (const aspect of [NaN, Infinity, -Infinity]) {
    assert.equal(viewPose('anterior', C, SZ, 30, aspect), null)
  }
  for (const margin of [NaN, Infinity, -Infinity, 0, -1]) {
    assert.equal(viewPose('anterior', C, SZ, 30, 1, margin), null)
  }
})

test('finite inputs that overflow framing calculations do not return invalid coordinates', () => {
  assert.equal(viewPose('anterior', C, [Number.MAX_VALUE, Number.MAX_VALUE, Number.MAX_VALUE], 30, 1), null)
  assert.equal(viewPose('anterior', C, SZ, Number.MIN_VALUE, 1), null)
  assert.equal(viewPose('anterior', C, SZ, 30, Number.MIN_VALUE), null)
})

test('smootherstep_batas_dan_simetri', () => {
  assert.equal(smootherstep(0), 0); assert.equal(smootherstep(1), 1); assert.equal(smootherstep(0.5), 0.5)
  assert.equal(smootherstep(-3), 0); assert.equal(smootherstep(7), 1)
})

test('transisi_maju_dengan_waktu_dan_selesai_tepat', () => {
  const from = { position: [0, 0, 5], target: [0, 0, 0], up: [0, 1, 0] }, to = { position: [5, 0, 0], target: [0, 1, 0], up: [0, 1, 0] }
  let tw = { from, to, elapsedS: 0, durationS: 0.6 }
  const half = stepTween({ ...tw, elapsedS: 0.25 }, 0.05)
  assert.equal(half.done, false)
  assert.ok(near(half.pose.target[1], 0.5))   // target diinterpolasi linear
  for (let i = 0; i < 10; i++) { const r = stepTween(tw, 0.1); tw = r.tween; if (r.done) break }
  const end = stepTween(tw, 0)
  assert.equal(end.done, true)
  end.pose.position.forEach((x, i) => assert.ok(near(x, to.position[i], 1e-9)))
})

test('transisi_membatasi_lompatan_dt_dan_menolak_dt_negatif', () => {
  const tw = { from: { position: [0, 0, 0], target: [0, 0, 0], up: [0, 1, 0] }, to: { position: [10, 0, 0], target: [0, 0, 0], up: [0, 1, 0] }, elapsedS: 0, durationS: 1 }
  assert.ok(near(stepTween(tw, 5).tween.elapsedS, 0.1))
  assert.deepEqual(stepTween(tw, -1), { ok: false, error: 'dt must be a finite, non-negative number' })
  assert.deepEqual(stepTween({ ...tw, durationS: 0 }, 0.1), { ok: false, error: 'duration must be positive' })
})

const minDist = (from, to) => {
  let tw = { from, to, elapsedS: 0, durationS: 1 }, m = Infinity
  for (let i = 0; i <= 20; i++) { const r = stepTween(tw, 0.05); tw = r.tween; const p = r.pose; m = Math.min(m, Math.hypot(p.position[0] - p.target[0], p.position[1] - p.target[1], p.position[2] - p.target[2])) }
  return m
}

test('transisi_berlawanan_tidak_menembus_subjek', () => {
  for (const [a, b] of [['anterior', 'posterior'], ['left', 'right'], ['superior', 'inferior']]) {
    const pa = viewPose(a, C, SZ, 30, 1), pb = viewPose(b, C, SZ, 30, 1)
    const ra = Math.hypot(...pa.position.map((x, i) => x - pa.target[i])), rb = Math.hypot(...pb.position.map((x, i) => x - pb.target[i]))
    assert.ok(minDist(pa, pb) >= Math.min(ra, rb) - 1e-9, `${a}->${b}`)
  }
})

test('slerp_antipodal_horizontal_mengorbit_vertikal_tetap', () => {
  const mid = slerpDir([0, 0, 1], [0, 0, -1], 0.5)
  assert.ok(Math.abs(mid[1]) < 1e-9)                       // tetap horizontal (orbit mengelilingi sumbu Y)
  assert.ok(Math.abs(Math.hypot(...mid) - 1) < 1e-9)
})

test('slerp_titik_akhir_tepat', () => {
  const b = [0.6, 0.0, 0.8]
  slerpDir([1, 0, 0], b, 1).forEach((x, i) => assert.ok(near(x, b[i], 1e-9)))
  slerpDir([1, 0, 0], b, 0).forEach((x, i) => assert.ok(near(x, [1, 0, 0][i], 1e-9)))
})

const PANDANG = { position: [0, 1, 2], target: [0, 1, 0], minDistance: 0.1, maxDistance: 9 }
test('pandangan_kamera_utuh_diterima', () => assert.equal(isCameraView(PANDANG), true))
test('pandangan_kamera_cacat_ditolak_satu_per_satu', () => {
  for (const [nama, cacat] of Object.entries({
    kosong: null, teks: 'x', tanpaPosisi: { ...PANDANG, position: undefined }, duaAngka: { ...PANDANG, position: [0, 1] },
    nan: { ...PANDANG, target: [0, NaN, 0] }, takHingga: { ...PANDANG, position: [0, Infinity, 2] }, angkaTeks: { ...PANDANG, target: ['0', 1, 0] },
    berimpit: { ...PANDANG, position: [0, 1, 0] }, batasNegatif: { ...PANDANG, minDistance: -0.1 }, batasNan: { ...PANDANG, maxDistance: NaN },
    batasTerbalik: { ...PANDANG, minDistance: 9 },
  })) assert.equal(isCameraView(cacat), false, nama)
  assert.equal(isCameraView({ ...PANDANG, minDistance: 0 }), true, 'batas: nol diterima')
})
