// A 3D viewer must not take its whole page down when WebGL cannot start (WebGL disabled, GPU
// blocklisted, context limit reached). three's WebGLRenderer constructor THROWS in that case, so
// every construction goes through buatRendererAman (returns null) or sits inside a try block.
// Positive and negative controls for both the helper and the source detector.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { buatRendererAman } from '../../src/lib/rendererAman.ts'

const root = new URL('../..', import.meta.url).pathname

function berkasKode(dir, out = []) {
  for (const nama of readdirSync(dir)) {
    const p = join(dir, nama)
    if (statSync(p).isDirectory()) berkasKode(p, out)
    else if (/\.tsx?$/.test(nama) && !/\.d\.ts$/.test(nama)) out.push(p)
  }
  return out
}

function tanpaKomentar(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

const KONSTRUKSI = /new\s+(?:THREE\.)?WebGLRenderer\(/

/** Konstruksi mentah yang tidak didahului `try` dalam 3 baris sebelumnya. */
export function konstruksiTanpaPenjaga(src) {
  const baris = tanpaKomentar(src).split('\n')
  const temuan = []
  baris.forEach((b, i) => {
    if (!KONSTRUKSI.test(b)) return
    const konteks = baris.slice(Math.max(0, i - 3), i + 1).join('\n')
    if (!/\btry\b/.test(konteks)) temuan.push(i + 1)
  })
  return temuan
}

test('buatRendererAman returns null instead of throwing when WebGL cannot start', () => {
  // Node has no DOM or WebGL, so three's constructor throws here; the helper must swallow it.
  let hasil
  assert.doesNotThrow(() => { hasil = buatRendererAman({ antialias: true }) })
  assert.equal(hasil, null)
})

test('detector: flags an unguarded construction and accepts guarded ones', () => {
  assert.deepEqual(konstruksiTanpaPenjaga('const r = new THREE.WebGLRenderer({})'), [1])
  assert.deepEqual(konstruksiTanpaPenjaga('x()\ny()\nz()\nw()\nconst r = new WebGLRenderer({})'), [5])
  assert.deepEqual(konstruksiTanpaPenjaga('let r\ntry {\n  r = new THREE.WebGLRenderer({})\n} catch { return }'), [])
  assert.deepEqual(konstruksiTanpaPenjaga('const r = buatRendererAman({})'), [])
  assert.deepEqual(konstruksiTanpaPenjaga('// const r = new THREE.WebGLRenderer({})'), [])
})

test('no 3D viewer builds a WebGLRenderer that can throw past its own effect', () => {
  const pelanggar = []
  for (const p of berkasKode(join(root, 'src'))) {
    const baris = konstruksiTanpaPenjaga(readFileSync(p, 'utf8'))
    for (const n of baris) pelanggar.push(`${relative(root, p)}:${n}`)
  }
  assert.deepEqual(pelanggar, [], `unguarded WebGLRenderer constructions:\n${pelanggar.join('\n')}`)
})

test('viewers that fall back show a reason instead of a blank box', () => {
  const pakaiPenanda = [
    'src/components/digital-twin/BodyParts3DDeepAtlas.tsx',
    'src/components/digital-twin/HighDefinitionCellAtlas.tsx',
    'src/components/digital-twin/HraClinicalAtlas.tsx',
    'src/components/digital-twin/MicroPathologyComparator.tsx',
    'src/components/digital-twin/MicroPhysiologyExplorer.tsx',
    'src/components/frontier/MentalStateCircuit3DLab.tsx',
    'src/components/frontier/Neuropsychiatry3DLab.tsx',
    'src/components/frontier/NeuropsychiatryCircuitStudio3D.tsx',
    'src/pages/bodyhub/RadiologyReconstructionLab.tsx',
    'src/pages/bodyhub/CanonicalBody.tsx',
  ]
  for (const rel of pakaiPenanda) {
    const src = readFileSync(join(root, rel), 'utf8')
    assert.match(src, /if \(!renderer\) \{\s*return tandaiTanpaWebgl\(\w+\);?\s*\}/, `${rel} must return the no-WebGL notice`)
  }
  const scale = readFileSync(join(root, 'src/components/bodyhub/ScaleViewer.tsx'), 'utf8')
  assert.match(scale, /setStatus\('no-webgl'\)/)
  assert.match(scale, /WebGL could not start/)
})
