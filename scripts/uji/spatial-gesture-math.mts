import assert from 'node:assert/strict'
import { readFileSync as bacaBerkas } from 'node:fs'
import { boundedOrbit, pinchActive, readHand, smoothPointer, spreadDistance } from '../../src/components/bodyhub/spatialGestureMath.ts'
const points = Array.from({length:21},()=>({x:0.5,y:0.5,z:0}))
points[0] = {x:0.5,y:0.7,z:0}
points[9] = {x:0.5,y:0.5,z:0}
points[8] = {x:0.4,y:0.4,z:0}
points[4] = {x:0.41,y:0.4,z:0}
const hand = readHand(points)!
assert.ok(hand && hand.pinch < 0.3)
assert.equal(hand.x,0.6)
assert.equal(readHand(points.slice(1)),null)
assert.equal(readHand(points.map(p=>({...p,x:NaN}))),null)
assert.equal(pinchActive(false,0.35),false)
assert.equal(pinchActive(true,0.35),true)
assert.equal(pinchActive(true,0.5),false)
assert.equal(pinchActive(false,NaN),false)
assert.equal(boundedOrbit(0.1),0.06)
assert.equal(boundedOrbit(0.001),0)
assert.equal(boundedOrbit(Infinity),0)
assert.ok(spreadDistance(hand,hand)>0)
console.log('Spatial gesture math passed')

// Same 200 px vertical palm and 56 px horizontal pinch in either orientation.
for (const [width, height] of [[640, 480], [480, 640]]) {
  const image = Array.from({length: 21}, () => ({x: 0.5, y: 0.5, z: 0}))
  image[9].y -= 200 / height
  image[4].x += 56 / width
  const sample = readHand(image, width / height)
  assert.ok(sample && Math.abs(sample.pinch - 0.28) < 1e-12)
  assert.equal(pinchActive(false, sample.pinch), true)
}
assert.equal(readHand(points, 0), null)

const moved = {x: 1, y: 0, pinch: 0.8}
const origin = {x: 0, y: 1, pinch: 0.2}
const half = smoothPointer(origin, moved, 45 * Math.LN2)
assert.ok(Math.abs(half.x - 0.5) < 1e-12 && Math.abs(half.y - 0.5) < 1e-12)
assert.equal(half.pinch, moved.pinch)
assert.deepEqual(smoothPointer(origin, moved, 351), moved)

const sumberTangan = bacaBerkas('src/components/bodyhub/SpatialHandControls.tsx', 'utf8')
assert.match(sumberTangan, /data-spatial-pointer/, 'a pinch target is visible before it picks')
assert.match(sumberTangan, /onClick=\{\(\) => setOpen\(!open\)\}/, 'collapsing the panel must not stop tracking')
assert.match(sumberTangan, /\{cameraActive && <button[^>]*onClick=\{stop\}>Stop camera<\/button>\}/, 'Stop stays visible while the panel is collapsed')
// Dua tombol Stop membuat getByRole('button', {name:'Stop camera'}) ambigu di suite siklus hidup.
assert.equal(sumberTangan.match(/Stop camera/g)?.length, 1, 'exactly one Stop control')
assert.match(sumberTangan, /<div hidden=\{!open\}/, 'the preview video stays mounted while collapsed')
assert.doesNotMatch(bacaBerkas('src/domains/body-exposure/ui/BodyExposureLocalHub.tsx', 'utf8'), /\\u2192/, 'JSX text renders \\u escapes literally')
