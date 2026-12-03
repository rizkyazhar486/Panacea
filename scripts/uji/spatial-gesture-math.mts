import assert from 'node:assert/strict'
import { boundedOrbit, pinchActive, readHand, spreadDistance } from '../../src/components/bodyhub/spatialGestureMath.ts'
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
