import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const {
  BOHR_RADIUS_ANGSTROM,
  ORBITALS,
  SYSTEM_DEFAULT_ORBITAL,
  exactMaxProbabilityDensity,
  orbitalPsi,
  radialProbabilityDensity,
  radialWavefunction,
  realSphericalHarmonic,
  sampleOrbitalCloud,
} = await import('../../src/domains/body-exposure/engine/scale/quantumOrbitals.ts')

function trapz(fn, a, b, steps = 4000) {
  const h = (b - a) / steps
  let sum = 0.5 * (fn(a) + fn(b))
  for (let i = 1; i < steps; i += 1) sum += fn(a + i * h)
  return sum * h
}

test('hydrogenic radial normalization, <r>, and 2s node are analytically exact', () => {
  for (const id of ['1s', '2s', '2pz', '3dz2']) {
    const meta = ORBITALS.find((o) => o.id === id)
    const norm = trapz((r) => radialProbabilityDensity(id, r), 0, 50, 5000)
    const meanR = trapz((r) => r * radialProbabilityDensity(id, r), 0, 50, 5000)
    assert.ok(Math.abs(norm - 1) < 1e-3, `${id} norm expected 1, got ${norm}`)
    assert.ok(Math.abs(meanR - meta.expectedRadiusA0) < 0.02, `${id} <r> expected ${meta.expectedRadiusA0}, got ${meanR}`)
  }
  assert.ok(Math.abs(radialWavefunction('2s', 2)) < 1e-12, '2s must have radial node at r = 2 a0')
})

test('real spherical harmonics obey exact nodal planes and phase sign flips', () => {
  assert.ok(Math.abs(realSphericalHarmonic('2px', 0, 1, 0)) < 1e-12)
  assert.ok(Math.abs(realSphericalHarmonic('2py', 1, 0, 0)) < 1e-12)
  assert.ok(Math.abs(realSphericalHarmonic('2pz', 1, 0, 0)) < 1e-12)
  const magic = 1 / Math.sqrt(3)
  assert.ok(Math.abs(realSphericalHarmonic('3dz2', Math.sqrt(2 / 3), 0, magic)) < 1e-12)
  assert.ok(Math.abs(realSphericalHarmonic('3dxz', 0, 0, 1)) < 1e-12)
  assert.ok(Math.abs(realSphericalHarmonic('3dx2y2', Math.SQRT1_2, Math.SQRT1_2, 0)) < 1e-12)
  assert.ok(orbitalPsi('2pz', 0, 0, 2) > 0 && orbitalPsi('2pz', 0, 0, -2) < 0)
})

test('exactMaxProbabilityDensity bounds |psi|^2 without clipping across all 8 orbitals', () => {
  for (const o of ORBITALS) {
    const peak = exactMaxProbabilityDensity(o.id)
    assert.ok(peak > 0, `${o.id} peak must be > 0`)
    for (const r of [0, 0.25, 1, 2, 4, 6, 9, 12]) {
      for (const [u, v, w] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [Math.SQRT1_2, 0, Math.SQRT1_2], [Math.SQRT1_2, Math.SQRT1_2, 0]]) {
        const p = orbitalPsi(o.id, r * u, r * v, r * w) ** 2
        assert.ok(p <= peak * (1 + 1e-10), `${o.id} exceeded exact peak at r=${r}: ${p} > ${peak}`)
      }
    }
  }
  assert.ok(Math.abs(exactMaxProbabilityDensity('2s') - 1 / (8 * Math.PI)) < 1e-12)
})

test('probability cloud sampling covers all 11 systems with phase signs and no classical orbit claims', () => {
  assert.equal(Object.keys(SYSTEM_DEFAULT_ORBITAL).length, 11)
  const s1 = sampleOrbitalCloud('1s', 400)
  assert.ok(s1.count >= 350)
  assert.ok(s1.phases.every((p) => p === 1), '1s wavefunction must be strictly positive')
  const pz = sampleOrbitalCloud('2pz', 500)
  assert.ok(pz.phases.some((p) => p === 1) && pz.phases.some((p) => p === -1), '2pz cloud must include both + and - phases')
  const s2 = sampleOrbitalCloud('2s', 600)
  assert.ok(s2.phases.some((p) => p === 1) && s2.phases.some((p) => p === -1), '2s cloud must span inside and outside r=2 a0 node')
  // Physical Born density mode (alpha=1.0) preserves phase signs and matches NIST CODATA 2022 a0
  assert.equal(BOHR_RADIUS_ANGSTROM, 0.529177210544)
  const p2z = sampleOrbitalCloud('2pz', 500, 20261229, 'physical')
  assert.ok(p2z.count >= 450 && p2z.phases.some((p) => p === 1) && p2z.phases.some((p) => p === -1))
  const s1Phys = sampleOrbitalCloud('1s', 400, 20261229, 'physical')
  assert.ok(s1Phys.count >= 300)
  const meanR = (s) => {
    let sum = 0
    for (let i = 0; i < s.count; i += 1) sum += Math.hypot(s.positions[i * 3], s.positions[i * 3 + 1], s.positions[i * 3 + 2])
    return sum / s.count
  }
  assert.ok(meanR(s1Phys) < meanR(s1), 'physical |psi|^2 must concentrate closer to nucleus than compressed |psi|^1.36')

  const src = readFileSync(resolve('src/domains/body-exposure/ui/atlas-stage/QuantumOrbital3D.tsx'), 'utf8')
  assert.match(src, /NOT a classical electron orbit/)
  assert.match(src, /data-orbital-density-chip/)
  assert.match(src, /exact \|ψ\|²/)
  assert.match(src, /buatRendererAman/)
  assert.match(src, /mulaiLoopTerjaga/)
  assert.match(src, /webglcontextlost/)
  assert.match(src, /kontekHilang/)
  assert.ok(!/host\.innerHTML\s*=/.test(src), 'QuantumOrbital3D must not clear React-owned DOM via innerHTML')
})
