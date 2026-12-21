import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { canonicalSurfacePickable } from '../../src/domains/body-exposure/engine/canonicalSurfacePresentation.ts'

class Mesh {}
function skin(opacity, parent = null) {
  return Object.assign(new Mesh(), {
    visible: true, parent, material: { opacity },
    userData: { canonicalSurface: true, panacea_structure_id: 'skin' },
  })
}
import { stripTypeScriptTypes } from 'node:module'

// Execute the component's actual pointer handlers with deterministic ray hits.
// This checks event admission and dispatch, not GPU rendering or hit geometry.
function harness(measuring = false, hits, clippingPlanes = []) {
  const source = readFileSync(new URL('../../src/pages/bodyhub/CanonicalBody.tsx', import.meta.url), 'utf8')
  const start = source.indexOf('    let down:')
  const end = source.indexOf("    renderer.domElement.addEventListener('pointerdown'", start)
  assert.ok(start >= 0 && end > start)
  const calls = { pick: 0, select: 0, measure: 0 }
  const structure = { visible: true, userData: { panacea_structure_id: 'fixture' }, parent: null }
  const selected = []
  const context = {
    THREE: { Mesh }, canonicalSurfacePickable,
    Math,
    renderer: { clippingPlanes, domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 600 }) } },
    ptr: { set() {} }, camera: {}, root: {}, motionRoot: {},
    ray: { setFromCamera() {}, intersectObject() { calls.pick++; return (hits ?? [structure]).map(object => ({ object, faceIndex: 0, point: { x: object.x } })) } },
    motionOnRef: { current: false }, measuringRef: { current: measuring },
    structureAtFace: object => object,
    focusOn: object => selected.push('focus:' + object.userData.panacea_structure_id), select: object => { calls.select++; selected.push(object.userData.panacea_structure_id) }, addMeasurePoint: () => { calls.measure++ },
  }
  const helper = source.match(/^function isCanonicalHitVisible\([^]*?^}/m)
  assert.ok(helper, 'the actual visibility policy must run in the handler harness')
  const code = stripTypeScriptTypes([
    helper[0], source.slice(start, end),
    'globalThis.handlers = { onDown, onUp, onDbl, cancel: onCancel }',
  ].join('\n'))
  vm.runInNewContext(code, context)
  return { ...context.handlers, calls, selected }
}
const event = (overrides = {}) => ({ button: 0, isPrimary: true, pointerId: 1, clientX: 100, clientY: 100, ...overrides })

test('primary mouse and touch taps select once, including the 6px boundary', () => {
  for (const pointerType of ['mouse', 'touch']) {
    const h = harness()
    h.onDown(event({ pointerType }))
    h.onUp(event({ pointerType, clientX: 106 }))
    assert.deepEqual(h.calls, { pick: 1, select: 1, measure: 0 })
    h.onUp(event({ pointerType, clientX: 106 }))
    assert.equal(h.calls.pick, 1, 'pointerup is consumed once')
  }
})
test('right button and secondary contacts cannot select or measure', () => {
  for (const measuring of [false, true]) {
    for (const overrides of [{ button: 2 }, { isPrimary: false }]) {
      const h = harness(measuring)
      h.onDown(event(overrides)); h.onUp(event(overrides))
      assert.deepEqual(h.calls, { pick: 0, select: 0, measure: 0 })
    }
  }
})
test('pointer cancellation and mismatched releases cannot pick', () => {
  const h = harness()
  h.onDown(event()); h.cancel(event()); h.onUp(event())
  assert.equal(h.calls.pick, 0)
  h.onDown(event()); h.onUp(event({ pointerId: 2 }))
  assert.equal(h.calls.pick, 0)
  h.onUp(event())
  assert.equal(h.calls.pick, 0, 'mismatched release consumes pending tap')
})
test('drag over threshold is consumed and a later fresh tap still works', () => {
  const h = harness(true)
  h.onDown(event()); h.onUp(event({ clientX: 107 })); h.onUp(event())
  assert.equal(h.calls.pick, 0)
  h.onDown(event()); h.onUp(event())
  assert.deepEqual(h.calls, { pick: 1, select: 0, measure: 1 })
})

test('cancellation listener is installed and removed with the viewer', () => {
  const source = readFileSync(new URL('../../src/pages/bodyhub/CanonicalBody.tsx', import.meta.url), 'utf8')
  assert.match(source, /addEventListener\('pointercancel', onCancel\)/)
  assert.match(source, /removeEventListener\('pointercancel', onCancel\)/)
})

test('opaque skin intercepts taps, faded or hidden skin exposes the next visible hit', () => {
  const organ = { visible: true, parent: null, userData: { panacea_structure_id: 'organ' } }
  for (const [surface, expected] of [
    [skin(1), 'skin'], [skin(0.5), 'skin'], [skin(0.12), 'organ'],
    [skin(1, { visible: false }), 'organ'], [skin(NaN), 'organ'],
  ]) {
    const h = harness(false, [surface, organ])
    h.onDown(event()); h.onUp(event())
    assert.deepEqual(h.selected, [expected])
  }
})

test('no selection or distance measurement through invisible ancestors', () => {
  for (const measuring of [true, false]) {
    const h = harness(measuring, [skin(1, { visible: true, parent: { visible: false } }), skin(0.12)])
    h.onDown(event()); h.onUp(event())
    assert.deepEqual(h.calls, { pick: 1, select: 0, measure: 0 })
  }
})

test('section planes exclude clipped hits from taps, focus and measurements', () => {
  const clipped = Object.assign(skin(1), { x: 2 })
  const cut = [{ distanceToPoint: point => 1 - point.x }]
  const onPlane = { x: 1, visible: true, userData: { panacea_structure_id: 'kidney' } }
  const h = harness(false, [clipped, onPlane], cut)
  h.onDown(event()); h.onUp(event()); h.onDbl(event())
  assert.deepEqual(h.selected, ['kidney', 'focus:kidney'])
  const m = harness(true, [clipped], cut)
  m.onDown(event()); m.onUp(event())
  assert.equal(m.calls.measure, 0)
})

test('normal view requires requested skin, with explicit routes to internal anatomy', () => {
  const source = readFileSync(new URL('../../src/pages/bodyhub/CanonicalBody.tsx', import.meta.url), 'utf8')
  const fn = source.match(/^  function applyVisibility\(\) \{[^]*?^  \}/m)
  assert.ok(fn)
  const code = stripTypeScriptTypes(fn[0] + '\napplyVisibility()')
  function visible({ mode = 'normal', peel = 0, loaded = false, requested = true, listed = true, selected = false } = {}) {
    const organ = { traverse() {} }
    const groups = new Map([['urinary', organ]])
    if (loaded) groups.set('surface', { traverse() {} })
    const scene = { invalidate() {}, groups, byId: new Map([['kidney', organ]]) }
    vm.runInNewContext(code, {
      sceneRef: { current: scene }, selectedRef: { current: selected ? 'kidney' : null },
      mode, peel, systems: listed ? ['urinary', 'surface'] : ['urinary'],
      enabled: new Set(requested ? ['urinary', 'surface'] : ['urinary']),
    })
    return organ.visible
  }
  assert.equal(visible(), false)
  assert.equal(visible({ mode: 'isolate' }), false)
  for (const option of [{ loaded: true }, { requested: false }, { listed: false },
    { mode: 'ghost' }, { mode: 'isolate', selected: true }, { peel: 1 }]) {
    assert.equal(visible(option), true)
  }
})
