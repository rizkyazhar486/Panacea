// Body superpage 3D: WebGPU only when a real adapter is granted, WebGL2 otherwise, never a
// WebGPU claim from the mere presence of `navigator.gpu`.
// Pairs every positive case with a negative one. The source gates pin the claims the code makes:
// AtlasViewer3D declares itself WebGPU-compatible, so it must not use WebGL-only shader hooks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  chooseBodyRenderBackend,
  parseBodyRenderOverride,
  probeWebGl2,
  probeWebGpu,
} from '../../src/lib/render/bodyRenderBackend.ts'

const segera = (cb) => { cb(); return 0 }
const tidakPernah = () => 0

test('probeWebGpu: an adapter is required, not just navigator.gpu', async () => {
  assert.equal((await probeWebGpu(undefined, tidakPernah)).available, false)
  assert.equal((await probeWebGpu({}, tidakPernah)).available, false, 'object without requestAdapter')
  assert.equal((await probeWebGpu({ requestAdapter: async () => null }, tidakPernah)).available, false)
  const ok = await probeWebGpu({ requestAdapter: async () => ({}) }, tidakPernah)
  assert.deepEqual(ok, { available: true, reason: 'adapter granted' })
})

test('probeWebGpu: throwing, hanging and software adapters do not count', async () => {
  const lempar = await probeWebGpu({ requestAdapter: async () => { throw new Error('blocked') } }, tidakPernah)
  assert.equal(lempar.available, false)
  assert.match(lempar.reason, /threw/)

  const gantung = await probeWebGpu({ requestAdapter: () => new Promise(() => {}) }, segera, 5)
  assert.equal(gantung.available, false)
  assert.match(gantung.reason, /timed out after 5 ms/)

  assert.equal((await probeWebGpu({ requestAdapter: async () => ({ isFallbackAdapter: true }) }, tidakPernah)).available, false)
  assert.equal((await probeWebGpu({ requestAdapter: async () => ({ info: { isFallbackAdapter: true } }) }, tidakPernah)).available, false)
  assert.equal((await probeWebGpu({ requestAdapter: async () => ({ info: { isFallbackAdapter: false } }) }, tidakPernah)).available, true)
})

test('probeWebGl2: a real context is required and the probe context is released', () => {
  let dilepas = 0
  const kanvasHidup = { getContext: () => ({ getExtension: () => ({ loseContext: () => { dilepas += 1 } }) }) }
  assert.equal(probeWebGl2(() => kanvasHidup), true)
  assert.equal(dilepas, 1)
  assert.equal(probeWebGl2(() => ({ getContext: () => null })), false)
  assert.equal(probeWebGl2(() => null), false)
  assert.equal(probeWebGl2(() => { throw new Error('no DOM') }), false)
})

const adaGpu = { available: true, reason: 'adapter granted' }
const tanpaGpu = { available: false, reason: 'no WebGPU adapter' }

test('chooseBodyRenderBackend: WebGPU on a desktop with an adapter and a compatible viewer', () => {
  const desktop = { webgpu: adaGpu, webgl2: true, smallViewport: false }
  assert.equal(chooseBodyRenderBackend(desktop, { webgpuCompatible: true }).backend, 'webgpu')
  // Negatives: GLSL-only viewer, no adapter, small viewport, explicit WebGL2 override.
  assert.equal(chooseBodyRenderBackend(desktop, { webgpuCompatible: false }).backend, 'webgl2')
  assert.equal(chooseBodyRenderBackend({ ...desktop, webgpu: tanpaGpu }, { webgpuCompatible: true }).backend, 'webgl2')
  assert.equal(chooseBodyRenderBackend({ ...desktop, smallViewport: true }, { webgpuCompatible: true }).backend, 'webgl2')
  assert.equal(chooseBodyRenderBackend(desktop, { webgpuCompatible: true, override: 'webgl2' }).backend, 'webgl2')
})

test('chooseBodyRenderBackend: a WebGPU override needs a real adapter; nothing at all gives none', () => {
  const ponsel = { webgpu: adaGpu, webgl2: true, smallViewport: true }
  assert.equal(chooseBodyRenderBackend(ponsel, { webgpuCompatible: true, override: 'webgpu' }).backend, 'webgpu')
  assert.equal(chooseBodyRenderBackend({ ...ponsel, webgpu: tanpaGpu }, { webgpuCompatible: true, override: 'webgpu' }).backend, 'webgl2')
  const kosong = chooseBodyRenderBackend({ webgpu: tanpaGpu, webgl2: false, smallViewport: false }, { webgpuCompatible: true })
  assert.equal(kosong.backend, 'none')
  assert.match(kosong.reason, /WebGL2 is unavailable/)
})

test('parseBodyRenderOverride accepts only known values', () => {
  assert.equal(parseBodyRenderOverride('webgpu'), 'webgpu')
  assert.equal(parseBodyRenderOverride('webgl2'), 'webgl2')
  for (const v of [null, undefined, '', 'WEBGPU', 'webgl', 'auto', 'vulkan']) assert.equal(parseBodyRenderOverride(v), 'auto')
})

const baca = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const tanpaKomentar = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

test('AtlasViewer3D goes through createBodyRenderer and stays WebGPU-compatible', () => {
  const src = tanpaKomentar(baca('src/components/bodyhub/AtlasViewer3D.tsx'))
  assert.match(src, /createBodyRenderer\(\{\s*webgpuCompatible:\s*true/)
  assert.doesNotMatch(src, /new\s+(?:THREE\.)?WebGLRenderer\(/, 'must not build its own WebGLRenderer')
  // These hooks are GLSL-only and would break silently on the WebGPU backend.
  for (const re of [/ShaderMaterial/, /onBeforeCompile/, /RawShaderMaterial/, /EffectComposer/, /WebGLRenderTarget/]) {
    assert.doesNotMatch(src, re, `WebGPU-compatible viewer uses ${re}`)
  }
})

test('the Reality View cockpit no longer infers WebGPU from navigator.gpu presence', () => {
  const src = tanpaKomentar(baca('src/components/reality-view/RealityViewCockpit.tsx'))
  assert.doesNotMatch(src, /'gpu'\s+in\s+nav/)
  assert.doesNotMatch(src, /hasWebGL2:\s*true,\s*isMobile/, 'WebGL2 must be probed, not assumed')
  assert.match(src, /probeBodyRenderSupport\(\)/)
})

test('no app code imports three/webgpu until it ships as its own build (bundle budget)', () => {
  // Importing three/webgpu, even lazily, keeps all of three's core in the shared chunk: measured
  // +113 kB raw / ~31 kB gzip on every 3D page (PR #3320 perf-audit). Ship WebGPU as a separate build first.
  const re = /from\s+['"]three\/webgpu['"]|import\(\s*['"]three\/webgpu['"]\s*\)/
  const root = new URL('../../src', import.meta.url).pathname
  const pemakai = berkasKode(root).filter((p) => re.test(tanpaKomentar(readFileSync(p, 'utf8'))))
  assert.deepEqual(pemakai, [])
  assert.ok(re.test("const m = await import('three/webgpu')"), 'detector sees a dynamic import')
  assert.ok(re.test("import { WebGPURenderer } from 'three/webgpu'"), 'detector sees a static import')
  assert.ok(!re.test("// import('three/webgpu')".replace(/\/\/.*$/, '')), 'comments do not count')
})

test('createBodyRenderer records WebGPU eligibility instead of claiming WebGPU', () => {
  const src = tanpaKomentar(baca('src/components/bodyhub/render/createBodyRenderer.ts'))
  assert.match(src, /dataset\.webgpuEligible/)
  assert.match(src, /readonly backend: 'webgl2'/)
})

test('the capability probe module does not pull three into its importers', () => {
  const src = baca('src/components/bodyhub/render/probeBodyRenderSupport.ts')
  assert.doesNotMatch(src, /from\s+'three(?:\/[^']*)?'/)
})

// Ratchet: viewers that build their own WebGLRenderer can never use WebGPU. The count may only go down;
// lower it here when a viewer moves to createBodyRenderer.
const MAX_RAW_WEBGL_RENDERERS = 27

function berkasKode(dir, out = []) {
  for (const nama of readdirSync(dir)) {
    const p = join(dir, nama)
    if (statSync(p).isDirectory()) berkasKode(p, out)
    else if (/\.tsx?$/.test(nama) && !/\.d\.ts$/.test(nama)) out.push(p)
  }
  return out
}

test('raw WebGLRenderer constructions do not grow', () => {
  const root = new URL('../../src', import.meta.url).pathname
  const pemakai = berkasKode(root).filter((p) => /new\s+(?:THREE\.)?WebGLRenderer\(/.test(tanpaKomentar(readFileSync(p, 'utf8'))))
  assert.ok(pemakai.length <= MAX_RAW_WEBGL_RENDERERS, `${pemakai.length} files build a raw WebGLRenderer (max ${MAX_RAW_WEBGL_RENDERERS})`)
  // Negative control: the detector must see a construction when one is there.
  assert.ok(/new\s+(?:THREE\.)?WebGLRenderer\(/.test(tanpaKomentar('const r = new THREE.WebGLRenderer({})')))
  assert.ok(!/new\s+(?:THREE\.)?WebGLRenderer\(/.test(tanpaKomentar('// new THREE.WebGLRenderer({})')))
})
