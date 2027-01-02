import assert from 'node:assert/strict'
import { changeOf, heightOf, highestHeld, lowerSide, parseArmDays, readArms } from '../../src/domains/personal-health/engine/armRaise.ts'
import type { PoseFrame } from '../../src/domains/personal-health/engine/poseVideoKinematics.ts'

// Seseorang berdiri 640x480, sudut lengan diketahui; gambar tidak persegi tidak boleh mengubah sudut.
function person(left: number, right: number, width = 1): PoseFrame {
  const image = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }))
  const put = (i: number, x: number, y: number) => { image[i] = { x: x / 640, y: y / 480, z: 0, visibility: 1 } }
  const rad = (d: number) => (d * Math.PI) / 180, l = 320 + 50 * width, r = 320 - 50 * width
  put(11, l, 180); put(12, r, 180); put(23, l, 320); put(24, r, 320)
  put(13, l + 70 * Math.sin(rad(left)), 180 + 70 * Math.cos(rad(left))); put(14, r - 70 * Math.sin(rad(right)), 180 + 70 * Math.cos(rad(right)))
  put(15, l + 130 * Math.sin(rad(left)), 180 + 130 * Math.cos(rad(left))); put(16, r - 130 * Math.sin(rad(right)), 180 + 130 * Math.cos(rad(right)))
  return { timestampSec: 0, image, world: null }
}
for (const [l, r] of [[10, 10], [90, 40], [150, 175]]) {
  const { look, raise } = readArms(person(l, r), 640, 480), arms = raise?.arms
  assert.equal(look, 'ready'); assert.ok(Math.abs(arms!.left - l) < 0.2 && Math.abs(arms!.right - r) < 0.2)
}
assert.equal(readArms({ timestampSec: 0, image: null, world: null }, 640, 480).look, 'nobody')
assert.equal(readArms(person(90, 90, 0.3), 640, 480).look, 'face-camera')
assert.equal(readArms(person(90, 90, -1), 640, 480).look, 'face-camera', 'kiri-kanan terbaca terbalik tidak boleh masuk hasil')
assert.deepEqual([170, 120, 90, 20].map((d) => heightOf(readArms(person(d, d), 640, 480).raise!.reach.left)), ['overhead', 'above-shoulder', 'shoulder', 'below-shoulder'])
const cut = person(90, 90); (cut.image as { y: number }[])[23].y = 1.2
assert.equal(readArms(cut, 640, 480).look, 'step-back')
const hidden = person(90, 90); (hidden.image as { visibility: number }[])[13].visibility = 0.1
assert.deepEqual(readArms(hidden, 640, 480), { look: 'step-back', raise: null })

// Satu gambar yang salah baca tidak menaikkan hasil; yang dihitung hanya yang ditahan setengah detik.
const at = (ms: number, left: number, right: number) => ({ ms, arms: { left, right }, reach: { left: left / 100 - 1, right: right / 100 - 1 } })
const line = Array.from({ length: 30 }, (_, i) => at(i * 100, i === 12 ? 179 : 80, i >= 15 && i <= 24 ? 140 : 60))
assert.deepEqual(highestHeld(line)!.arms, { left: 80, right: 140 }); assert.ok(highestHeld(line)!.reach.left < 0, 'tangan di bawah bahu tetap di bawah')
assert.equal(highestHeld([]), null); assert.equal(highestHeld(line.slice(0, 3)), null)
assert.equal(highestHeld([at(0, 90, 90), at(900, 90, 90)]), null, 'dua bacaan jarang bukan bukti ditahan')

assert.deepEqual([changeOf(100, 110), changeOf(100, 120), changeOf(100, 80)], ['same', 'higher', 'lower'])
assert.deepEqual([lowerSide({ left: 150, right: 158 }), lowerSide({ left: 90, right: 160 }), lowerSide({ left: 160, right: 90 })], [null, 'left', 'right'])
assert.deepEqual(parseArmDays(null), []); assert.equal(parseArmDays('{'), null); assert.equal(parseArmDays('[{"day":"2027-01-02","left":900,"right":1}]'), null)
assert.equal(parseArmDays('[{"day":"2027-01-02","left":90,"right":100}]')!.length, 1)
console.log('cermin-gerak: sudut benar, salah baca sesaat diabaikan, beda kecil disebut sama')
