import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isSpatialSurface } from '../../src/lib/superPages.ts'

// Satu navigasi superpage yang terlihat: shell sudah menampilkan Home · Body · Clinical · For You
// (header di layar lebar, bilah bawah di ponsel). Navigasi zona di dalam halaman hanya mengisi celah
// saat ponsel berada di permukaan 3D layar penuh, tempat shell menyembunyikan bilah bawahnya.

// 1. Permukaan 3D layar penuh dikenali dari satu sumber.
assert.equal(isSpatialSurface('/body-explorer', ''), true)
assert.equal(isSpatialSurface('/body-explorer/organ', ''), true)
assert.equal(isSpatialSurface('/fitness-hub', '?view=body-exposure'), true)
assert.equal(isSpatialSurface('/fitness-hub', '?view=training'), false)
assert.equal(isSpatialSurface('/fitness-hub', ''), false)
assert.equal(isSpatialSurface('/clinical-hub', ''), false)
assert.equal(isSpatialSurface('/', '?t=for-you'), false)

// 2. Shell dan navigasi zona memakai aturan yang sama, bukan salinan.
const shell = readFileSync('src/components/layout/Shell.tsx', 'utf8')
assert.match(shell, /const spatialSurface = isSpatialSurface\(loc\.pathname, loc\.search\)/, 'Shell memakai isSpatialSurface')
assert.doesNotMatch(shell, /bodyExposureView/, 'Shell tidak lagi menyalin aturan permukaan 3D')

const zona = readFileSync('src/components/ui/PanaceaZoneNav.tsx', 'utf8')
assert.match(zona, /if \(!isSpatialSurface\(pathname, location\.search\)\) return null/, 'navigasi zona diam di luar permukaan 3D')
assert.match(zona, /aria-label="Panacea super pages"/)
assert.match(zona, /md:hidden/, 'layar lebar selalu punya header superpage, jadi navigasi zona tidak tampil di sana')

console.log('navigasi-superpage-tunggal: shell + zona berbagi satu aturan; satu navigasi superpage terlihat')
