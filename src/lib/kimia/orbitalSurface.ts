import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js'
import { MeshBasicMaterial, DoubleSide } from 'three'
import { evaluateHydrogenicPsi, type OrbitalSpec } from './orbitalKuantum.ts'

/** Uniform Cartesian quadrature in Bohr units. Integrate absolute probability
 * (no renormalisation of the finite box) in descending density order. */
export function densityGrid(spec: OrbitalSpec, n = 64, mass = 0.8) {
  if (
    !Number.isInteger(n) ||
    n < 32 ||
    n > 96 ||
    n % 2 ||
    !(mass >= 0.5 && mass <= 0.85)
  )
    throw RangeError('Grid or probability outside display range')
  const radius = spec.maxRadiusBohr,
    step = (2 * radius) / n,
    field = new Float32Array(n ** 3)
  let i = 0,
    total = 0,
    edge = 0
  for (let k = 0; k < n; k++)
    for (let j = 0; j < n; j++)
      for (let x = 0; x < n; x++) {
        // Proper rotation to Y up: physical (x,y,z) -> renderer (x,z,-y).
        const density =
          evaluateHydrogenicPsi(
            spec.id,
            x * step - radius,
            radius - k * step,
            j * step - radius,
          ) ** 2
        field[i++] = density
        total += density
        if (Math.min(k, j, x, n - 1 - k, n - 1 - j, n - 1 - x) <= 1)
          edge = Math.max(edge, density)
      }
  const sorted = field.slice().sort()
  let sum = 0,
    idx = sorted.length
  while (sum * step ** 3 < mass && idx > 0) sum += sorted[--idx]
  const cutoff = sorted[idx]
  if (!(cutoff > edge) || idx === 0) throw Error('Insufficient grid extent')
  while (idx > 0 && sorted[idx - 1] === cutoff) {
    sum += sorted[--idx]
  }
  // Strictly between sampled levels to avoid equality degeneracies.
  return {
    field,
    n,
    radius,
    threshold: (cutoff + sorted[idx - 1]) / 2,
    integrated: sum * step ** 3,
    total: total * step ** 3,
    step,
  }
}

export function orbitalSurface(spec: OrbitalSpec, n = 64) {
  const grid = densityGrid(spec, n)
  const material = new MeshBasicMaterial({
    color: 0x6bdaff,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: DoubleSide,
  })
  const mesh = new MarchingCubes(n, material, false, false, 50000)
  mesh.field.set(grid.field)
  mesh.isolation = grid.threshold
  mesh.scale.setScalar(grid.radius)
  mesh.update()
  const dispose = () => {
    mesh.geometry.dispose()
    material.dispose()
  }
  if (!mesh.count || mesh.count > mesh.geometry.attributes.position.count) {
    dispose()
    throw Error('Surface capacity exceeded')
  }
  return { mesh, grid, dispose }
}
