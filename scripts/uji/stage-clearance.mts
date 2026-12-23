// A specimen on the wide stage is framed between the place list and the facts card, not under them.
import assert from 'node:assert/strict'
import { frameInStrip } from '../../src/domains/body-exposure/engine/scale/stageClearance.ts'

const panels = { left: 262, right: 408 }
const wide = frameInStrip(847, 545, panels)
assert.equal(wide.shiftX, -73, 'the centre moves to the middle of the uncovered strip')
assert.equal(847 / 2 + wide.shiftX, (panels.left + (847 - panels.right)) / 2)
assert.equal(wide.zoom, 0.6, 'a narrow strip shrinks the specimen, but never below a readable size')

const collapsed = frameInStrip(1280, 545, panels)
assert.equal(collapsed.zoom, 1, 'with the side panel closed there is room for the full size')
assert.equal(collapsed.shiftX, -73)

assert.deepEqual(frameInStrip(847, 545, { left: 0, right: 0 }), { shiftX: 0, zoom: 1 }, 'nothing covered, nothing changes')
assert.deepEqual(frameInStrip(600, 545, panels), { shiftX: 0, zoom: 1 }, 'no strip left: keep the plain framing rather than push the specimen away')
assert.deepEqual(frameInStrip(0, 0, panels), { shiftX: 0, zoom: 1 }, 'an unmeasured canvas gives no NaN')
console.log('stage-clearance: OK')
