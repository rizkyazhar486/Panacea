// Vendors RDKit MinimalLib (RDKit compiled to WebAssembly, BSD-3-Clause,
// https://github.com/rdkit/rdkit) into public/vendor/rdkit/ so Discovery can
// analyse any compound a user types as SMILES, in the browser. The 7.5 MB
// WebAssembly file is fetched only when someone opens the compound panel.
//
// Reproducible: npm tarball pinned by version and registry SHA-512 integrity;
// the licence comes from the matching RDKit release tag. SHA-256 of every
// written file is recorded in public/vendor/rdkit/manifest.json.
// This script only downloads and copies files; it never runs RDKit.
// Run: node scripts/bangun/ambil-rdkit.mjs   (needs network + `tar`)
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const VERSION = '2026.9.3'
const RELEASE_TAG = 'Release_2026_09_3'
const INTEGRITY = 'sha512-95tRQOv/ouVdi132vuLJGiTFhBWkfCM3bTANHWd6l7cBroilbkNfrfpaKiSMuiELy2i98TF1gRnlBTaedbXXqw=='
const TARBALL = `https://registry.npmjs.org/@rdkit/rdkit/-/rdkit-${VERSION}.tgz`
const LICENCE_URL = `https://raw.githubusercontent.com/rdkit/rdkit/${RELEASE_TAG}/license.txt`
const OUT = 'public/vendor/rdkit'
const FILES = [
  ['package/dist/RDKit_minimal.js', 'RDKit_minimal.js'],
  ['package/dist/RDKit_minimal.wasm', 'RDKit_minimal.wasm'],
]

async function get(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`download failed: ${res.status} ${url}`)
  return Buffer.from(await res.arrayBuffer())
}

const buf = await get(TARBALL)
const got = 'sha512-' + createHash('sha512').update(buf).digest('base64')
if (got !== INTEGRITY) throw new Error(`integrity mismatch for @rdkit/rdkit@${VERSION}: ${got}`)
const licence = await get(LICENCE_URL)
if (!/BSD 3-Clause/.test(licence.toString('utf8'))) throw new Error('RDKit licence text is not BSD 3-Clause; stop and review')

const work = mkdtempSync(join(tmpdir(), 'rdkit-'))
try {
  const tgz = join(work, 'rdkit.tgz')
  writeFileSync(tgz, buf)
  execFileSync('tar', ['xzf', tgz, '-C', work, ...FILES.map(([from]) => from)])
  mkdirSync(OUT, { recursive: true })
  const files = {}
  for (const [from, to] of FILES) {
    copyFileSync(join(work, from), join(OUT, to))
    files[to] = createHash('sha256').update(readFileSync(join(OUT, to))).digest('hex')
  }
  writeFileSync(join(OUT, 'LICENSE'), licence)
  files.LICENSE = createHash('sha256').update(licence).digest('hex')
  const manifest = {
    package: '@rdkit/rdkit',
    version: VERSION,
    licence: 'BSD-3-Clause',
    source: 'https://github.com/rdkit/rdkit',
    licenceSource: LICENCE_URL,
    tarball: TARBALL,
    integrity: INTEGRITY,
    generatedBy: 'scripts/bangun/ambil-rdkit.mjs',
    citation: 'RDKit: Open-source cheminformatics. https://www.rdkit.org',
    files,
  }
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log(`@rdkit/rdkit ${VERSION} -> ${OUT}`, files)
} finally {
  rmSync(work, { recursive: true, force: true })
}
