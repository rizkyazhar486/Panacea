// Vendors the prebuilt Mol* viewer (https://github.com/molstar/molstar, MIT)
// into public/vendor/molstar/ so Discovery can open any RCSB PDB entry or
// AlphaFold DB prediction without adding Mol*'s server-side npm dependencies
// (express, swagger-ui, ...) to the app. The viewer is only fetched by the
// browser when someone opens a structure; it is not in the initial bundle.
//
// Reproducible: the npm tarball is pinned by version AND by the registry's
// SHA-512 integrity string; the run fails if either differs. The SHA-256 of
// every written file goes into public/vendor/molstar/manifest.json.
// Run: node scripts/bangun/ambil-molstar.mjs   (needs network + `tar`)
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const VERSION = '5.14.0'
const INTEGRITY = 'sha512-ApmUlkulVo7Op2ZyIqxsZyoJTvi4xhS012E8g09VnbPJ7YfGsxO9vkzkoBAxm+4jEiobgtbjrFgLTcjYqEXfYg=='
const TARBALL = `https://registry.npmjs.org/molstar/-/molstar-${VERSION}.tgz`
const OUT = 'public/vendor/molstar'
const FILES = [
  ['package/build/viewer/molstar.js', 'molstar.js'],
  ['package/build/viewer/molstar.css', 'molstar.css'],
  ['package/LICENSE', 'LICENSE'],
]

const res = await fetch(TARBALL)
if (!res.ok) throw new Error(`download failed: ${res.status} ${TARBALL}`)
const buf = Buffer.from(await res.arrayBuffer())
const got = 'sha512-' + createHash('sha512').update(buf).digest('base64')
if (got !== INTEGRITY) throw new Error(`integrity mismatch for molstar@${VERSION}: ${got}`)

const work = mkdtempSync(join(tmpdir(), 'molstar-'))
try {
  const tgz = join(work, 'molstar.tgz')
  writeFileSync(tgz, buf)
  execFileSync('tar', ['xzf', tgz, '-C', work, ...FILES.map(([from]) => from)])
  mkdirSync(OUT, { recursive: true })
  const files = {}
  for (const [from, to] of FILES) {
    copyFileSync(join(work, from), join(OUT, to))
    files[to] = createHash('sha256').update(readFileSync(join(OUT, to))).digest('hex')
  }
  const manifest = {
    package: 'molstar',
    version: VERSION,
    licence: 'MIT',
    source: 'https://github.com/molstar/molstar',
    tarball: TARBALL,
    integrity: INTEGRITY,
    generatedBy: 'scripts/bangun/ambil-molstar.mjs',
    citation: 'Sehnal D et al. Mol* Viewer: modern web app for 3D visualization and analysis of large biomolecular structures. Nucleic Acids Res 2021;49:W431-W437.',
    files,
  }
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log(`molstar ${VERSION} -> ${OUT}`, files)
} finally {
  rmSync(work, { recursive: true, force: true })
}
