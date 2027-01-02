// Analytical hydrogenic atomic orbital wavefunctions & radial probability distributions (atomic units, a0 = 0.529177 A).
// Used strictly as a quantized spatial probability-density illustration (|psi_nlm|^2) — never classical trajectories.

export type OrbitalId = '1s' | '2s' | '2px' | '2py' | '2pz' | '3dz2' | '3dxz' | '3dx2y2'

export interface OrbitalMeta {
  readonly id: OrbitalId
  readonly label: string
  readonly n: number
  readonly l: number
  readonly mLabel: string
  readonly radialNodes: number
  readonly angularNodes: number
  /** Exact analytical <r> in units of a0: (3n^2 - l(l+1)) / 2 */
  readonly expectedRadiusA0: number
  readonly maxRadiusA0: number
  readonly description: string
}

export type OrbitalDensityMode = 'compressed' | 'physical'

/** NIST CODATA 2022 Bohr radius a0 = 5.291 772 105 44(82) x 10^-11 m (in angstroms). */
export const BOHR_RADIUS_ANGSTROM = 0.529177210544

export const ORBITALS: readonly OrbitalMeta[] = [
  { id: '1s', label: '1s', n: 1, l: 0, mLabel: 'm=0', radialNodes: 0, angularNodes: 0, expectedRadiusA0: 1.5, maxRadiusA0: 6, description: 'Spherical ground state; no nodes.' },
  { id: '2s', label: '2s', n: 2, l: 0, mLabel: 'm=0', radialNodes: 1, angularNodes: 0, expectedRadiusA0: 6, maxRadiusA0: 14, description: 'Spherical shell with 1 radial node at r = 2 a₀.' },
  { id: '2px', label: '2px', n: 2, l: 1, mLabel: 'x', radialNodes: 0, angularNodes: 1, expectedRadiusA0: 5, maxRadiusA0: 13, description: 'Dipole lobes along ±x; yz nodal plane.' },
  { id: '2py', label: '2py', n: 2, l: 1, mLabel: 'y', radialNodes: 0, angularNodes: 1, expectedRadiusA0: 5, maxRadiusA0: 13, description: 'Dipole lobes along ±y; xz nodal plane.' },
  { id: '2pz', label: '2pz', n: 2, l: 1, mLabel: 'z', radialNodes: 0, angularNodes: 1, expectedRadiusA0: 5, maxRadiusA0: 13, description: 'Dipole lobes along ±z; xy nodal plane.' },
  { id: '3dz2', label: '3dz²', n: 3, l: 2, mLabel: '3z²−r²', radialNodes: 0, angularNodes: 2, expectedRadiusA0: 10.5, maxRadiusA0: 24, description: 'Axial lobes along ±z with equatorial torus; conical nodes.' },
  { id: '3dxz', label: '3dxz', n: 3, l: 2, mLabel: 'xz', radialNodes: 0, angularNodes: 2, expectedRadiusA0: 10.5, maxRadiusA0: 24, description: 'Cloverleaf lobes in the xz plane; xy & yz nodal planes.' },
  { id: '3dx2y2', label: '3dx²−y²', n: 3, l: 2, mLabel: 'x²−y²', radialNodes: 0, angularNodes: 2, expectedRadiusA0: 10.5, maxRadiusA0: 24, description: 'Cloverleaf lobes along ±x and ±y; diagonal nodal planes.' },
]

export const SYSTEM_DEFAULT_ORBITAL: Readonly<Record<string, { orbital: OrbitalId; context: string }>> = {
  cardiovascular: { orbital: '3dz2', context: 'Heme Fe 3d_z² axial O₂ / His coordination symmetry (illustrative hydrogenic analog)' },
  respiratory: { orbital: '2pz', context: 'O₂ / Fe binding 2p_z orbital symmetry (illustrative hydrogenic analog)' },
  nervous: { orbital: '2py', context: 'Neurotransmitter & carbonyl 2p π orbital symmetry (illustrative hydrogenic analog)' },
  digestive: { orbital: '3dxz', context: 'Metalloprotein d-orbital ligand symmetry (illustrative hydrogenic analog)' },
  urinary: { orbital: '2px', context: 'ATP P/O valence p-orbital overlap symmetry (illustrative hydrogenic analog)' },
  endocrine: { orbital: '2pz', context: 'Thyroid hormone C–I / insulin His valence p-symmetry (illustrative hydrogenic analog)' },
  reproductive: { orbital: '2py', context: 'Estradiol aromatic A-ring 2p π symmetry (illustrative hydrogenic analog)' },
  'lymphatic-immune': { orbital: '3dx2y2', context: 'MPO heme / SOD1 Cu equatorial 3d_x²−y² symmetry (illustrative hydrogenic analog)' },
  musculoskeletal: { orbital: '2s', context: 'Spherical s-shell radial node (Ca²⁺/Mg²⁺ core analog; illustrative hydrogenic)' },
  'sensory-ent': { orbital: '2pz', context: 'Retinal conjugated polyene 2p π/π* photoisomerization analog (illustrative hydrogenic)' },
  'integumentary-surface': { orbital: '2px', context: 'Vitamin D₃ / melanin conjugated 2p π chromophore analog (illustrative hydrogenic)' },
}

export function getOrbitalMeta(id: OrbitalId): OrbitalMeta {
  return ORBITALS.find((o) => o.id === id) ?? ORBITALS[0]!
}

/** Normalized radial wavefunction R_nl(r) with r in units of Bohr radius a0 (Z = 1). */
export function radialWavefunction(id: OrbitalId, r: number): number {
  if (r < 0) return 0
  switch (id) {
    case '1s':
      return 2 * Math.exp(-r)
    case '2s':
      return (1 / Math.sqrt(2)) * (1 - r / 2) * Math.exp(-r / 2)
    case '2px':
    case '2py':
    case '2pz':
      return (1 / (2 * Math.sqrt(6))) * r * Math.exp(-r / 2)
    case '3dz2':
    case '3dxz':
    case '3dx2y2':
      return (4 / (81 * Math.sqrt(30))) * r * r * Math.exp(-r / 3)
  }
}

/** Radial probability density P_nl(r) = r^2 |R_nl(r)|^2 (integrates to 1 over r in [0, +inf)). */
export function radialProbabilityDensity(id: OrbitalId, r: number): number {
  const R = radialWavefunction(id, r)
  return r * r * R * R
}

/** Normalized real spherical harmonic Y_lm(x, y, z) on unit direction vector (u = x/r, v = y/r, w = z/r). */
export function realSphericalHarmonic(id: OrbitalId, u: number, v: number, w: number): number {
  const invSqrt4Pi = 1 / Math.sqrt(4 * Math.PI)
  switch (id) {
    case '1s':
    case '2s':
      return invSqrt4Pi
    case '2px':
      return Math.sqrt(3) * invSqrt4Pi * u
    case '2py':
      return Math.sqrt(3) * invSqrt4Pi * v
    case '2pz':
      return Math.sqrt(3) * invSqrt4Pi * w
    case '3dz2':
      return Math.sqrt(5 / 4) * invSqrt4Pi * (3 * w * w - 1)
    case '3dxz':
      return Math.sqrt(15) * invSqrt4Pi * u * w
    case '3dx2y2':
      return Math.sqrt(15 / 4) * invSqrt4Pi * (u * u - v * v)
  }
}

/** Full normalized hydrogenic wavefunction psi(x, y, z) in units of a0. */
export function orbitalPsi(id: OrbitalId, x: number, y: number, z: number): number {
  const r = Math.hypot(x, y, z)
  if (r === 0) return radialWavefunction(id, 0) * realSphericalHarmonic(id, 0, 0, 1)
  return radialWavefunction(id, r) * realSphericalHarmonic(id, x / r, y / r, z / r)
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface OrbitalCloudSample {
  /** Interleaved XYZ coordinates in units of a0. */
  positions: Float32Array
  /** +1 or -1 phase sign of psi(x,y,z). */
  phases: Int8Array
  count: number
}

/** Exact analytical global maximum of |psi_nlm(x, y, z)|^2 for Z = 1 (atomic units, a0 = 1). */
export function exactMaxProbabilityDensity(id: OrbitalId): number {
  const e2 = Math.exp(-2)
  const e4 = Math.exp(-4)
  switch (id) {
    case '1s':
      return 1 / Math.PI
    case '2s':
      // Global peak sits at the origin cusp r = 0: R_2s(0) = 1/sqrt(2), Y_00 = 1/sqrt(4*pi)
      return 1 / (8 * Math.PI)
    case '2px':
    case '2py':
    case '2pz':
      // Radial peak at r = 2 a0: (2 e^-1)^2 / 24 * 3/(4*pi)
      return e2 / (8 * Math.PI)
    case '3dz2':
      // Radial peak at r = 6 a0: (16/(6561*30)) * (36 e^-2)^2 * 5/(4*pi)
      return (32 * e4) / (243 * Math.PI)
    case '3dxz':
    case '3dx2y2':
      // Angular peak is 3/4 of 3dz2 (15/(16*pi) vs 5/(4*pi))
      return (8 * e4) / (81 * Math.PI)
  }
}

/**
 * Deterministic rejection-sampled probability cloud for Z=1 hydrogenic orbitals.
 * - 'compressed' (default): accept ratio = (|psi|^2 / max|psi|^2)^0.68 -> visual density ∝ |psi|^1.36 (reveals outer shells clearly).
 * - 'physical': accept ratio = |psi|^2 / max|psi|^2 -> exact Born probability density |psi|^2 (α=1.0).
 */
export function sampleOrbitalCloud(
  id: OrbitalId,
  targetCount = 2400,
  seed = 20261229,
  mode: OrbitalDensityMode = 'compressed',
): OrbitalCloudSample {
  const meta = getOrbitalMeta(id)
  const rng = mulberry32(seed + id.charCodeAt(0) * 131 + id.charCodeAt(id.length - 1) * 17)
  const R = meta.maxRadiusA0
  const bound = exactMaxProbabilityDensity(id)
  const exponent = mode === 'physical' ? 1.0 : 0.68

  const positions = new Float32Array(targetCount * 3)
  const phases = new Int8Array(targetCount)
  let count = 0
  let guard = 0
  const maxAttempts = targetCount * (mode === 'physical' ? 4000 : 1200)
  while (count < targetCount && guard < maxAttempts) {
    guard += 1
    const x = (rng() * 2 - 1) * R
    const y = (rng() * 2 - 1) * R
    const z = (rng() * 2 - 1) * R
    if (x * x + y * y + z * z > R * R) continue
    const val = orbitalPsi(id, x, y, z)
    const p = val * val
    const ratio = Math.min(1, exponent === 1.0 ? p / bound : Math.pow(p / bound, exponent))
    if (rng() < ratio) {
      positions[count * 3] = x
      positions[count * 3 + 1] = y
      positions[count * 3 + 2] = z
      phases[count] = val >= 0 ? 1 : -1
      count += 1
    }
  }
  return { positions: positions.subarray(0, count * 3), phases: phases.subarray(0, count), count }
}
