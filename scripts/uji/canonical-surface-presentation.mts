import assert from 'node:assert/strict'
import { canonicalSurfaceOpacity, canonicalSurfacePickable } from '../../src/domains/body-exposure/engine/canonicalSurfacePresentation.ts'

assert.equal(canonicalSurfaceOpacity('normal', false, false), 1)
assert.equal(canonicalSurfaceOpacity('normal', true, false), 1)
assert.equal(canonicalSurfaceOpacity('ghost', false, false), 0.12)
assert.equal(canonicalSurfaceOpacity('ghost', true, false), 0.12)
assert.equal(canonicalSurfaceOpacity('ghost', true, true), 1)
assert.equal(canonicalSurfaceOpacity('isolate', true, true), 1)
assert.equal(canonicalSurfacePickable(1), true)
assert.equal(canonicalSurfacePickable(0.5), true)
for (const opacity of [0, 0.12, 0.49, -1, 2, NaN, Infinity]) assert.equal(canonicalSurfacePickable(opacity), false)
console.log('canonical surface presentation: normal, ghost and picking policy checks passed')
