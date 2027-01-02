// Interactive 3D hydrogenic atomic orbital probability-density viewer (|psi_nlm|^2) for ElementalBiophysicsPanel.
// Uses safe WebGL renderer wrapper (buatRendererAman) + guarded loop (mulaiLoopTerjaga) with clean dispose and SVG fallback.
import { useEffect, useMemo, useRef, useState } from 'react'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import * as THREE from 'three'
import { buatRendererAman } from '../../../../lib/rendererAman'
import { mulaiLoopTerjaga } from '../../../../lib/loopRenderTerjaga'
import {
  BOHR_RADIUS_ANGSTROM,
  ORBITALS,
  SYSTEM_DEFAULT_ORBITAL,
  getOrbitalMeta,
  radialProbabilityDensity,
  sampleOrbitalCloud,
  type OrbitalDensityMode,
  type OrbitalId,
} from '../../engine/scale/quantumOrbitals'
import { TONE } from './stageTokens'

function buildRadialCurvePath(id: OrbitalId, width = 280, height = 56): { path: string; peakR: number } {
  const meta = getOrbitalMeta(id)
  const samples = 96
  const xs: number[] = []
  let maxY = 0
  let peakR = 0
  for (let i = 0; i <= samples; i += 1) {
    const r = (i / samples) * meta.maxRadiusA0
    const y = radialProbabilityDensity(id, r)
    xs.push(y)
    if (y > maxY) {
      maxY = y
      peakR = r
    }
  }
  const denom = maxY > 0 ? maxY : 1
  const padX = 8
  const padY = 6
  const innerW = width - padX * 2
  const innerH = height - padY * 2
  const pts = xs.map((y, i) => {
    const px = padX + (i / samples) * innerW
    const py = height - padY - (y / denom) * innerH
    return `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`
  })
  return { path: pts.join(' '), peakR }
}

export function QuantumOrbital3D({ systemId }: { systemId: string }) {
  const sysDefault = SYSTEM_DEFAULT_ORBITAL[systemId] ?? { orbital: '2pz' as OrbitalId, context: 'Hydrogenic 2p_z probability density analog' }
  const [orbitalId, setOrbitalId] = useState<OrbitalId>(sysDefault.orbital)
  const [densityMode, setDensityMode] = useState<OrbitalDensityMode>('compressed')
  const [webglFailed, setWebglFailed] = useState(false)
  const mountRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setOrbitalId((SYSTEM_DEFAULT_ORBITAL[systemId]?.orbital) ?? '2pz')
  }, [systemId])

  const meta = getOrbitalMeta(orbitalId)
  const cloud = useMemo(() => sampleOrbitalCloud(orbitalId, 2400, 20261229, densityMode), [orbitalId, densityMode])
  const radial = useMemo(() => buildRadialCurvePath(orbitalId), [orbitalId])

  useEffect(() => {
    const host = mountRef.current
    if (!host) return
    setWebglFailed(false)
    const width = Math.max(200, host.clientWidth || 280)
    const height = 190
    const renderer = buatRendererAman({ alpha: true, antialias: true })
    if (!renderer) {
      setWebglFailed(true)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height, false)
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = `${height}px`
    renderer.domElement.setAttribute('aria-label', `${meta.label} atomic orbital probability density cloud`)
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200)
    const dist = meta.maxRadiusA0 * 2.15
    camera.position.set(dist * 0.72, dist * 0.45, dist * 0.85)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.enablePan = false
    controls.minDistance = meta.maxRadiusA0 * 0.9
    controls.maxDistance = meta.maxRadiusA0 * 4

    // Subtle axes (x/y/z) and origin nucleus marker (not to scale)
    const axes = new THREE.AxesHelper(meta.maxRadiusA0 * 0.85)
    const defaultAxesMat = axes.material
    axes.material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35 })
    if (Array.isArray(defaultAxesMat)) defaultAxesMat.forEach((m) => m.dispose())
    else defaultAxesMat.dispose()
    scene.add(axes)
    const nucGeo = new THREE.SphereGeometry(meta.maxRadiusA0 * 0.025, 12, 12)
    const nucMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
    scene.add(new THREE.Mesh(nucGeo, nucMat))

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(cloud.positions, 3))
    const colors = new Float32Array(cloud.count * 3)
    const posColor = new THREE.Color('#38bdf8') // + phase
    const negColor = new THREE.Color('#fb7185') // - phase
    for (let i = 0; i < cloud.count; i += 1) {
      const c = cloud.phases[i] >= 0 ? posColor : negColor
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const mat = new THREE.PointsMaterial({
      size: meta.maxRadiusA0 * 0.042,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const points = new THREE.Points(geo, mat)
    // Rotate Z-axis up visually so p_z / d_z2 stand vertically
    points.rotation.x = -Math.PI / 2
    axes.rotation.x = -Math.PI / 2
    scene.add(points)

    const onResize = () => {
      const w = Math.max(200, host.clientWidth || width)
      camera.aspect = w / height
      camera.updateProjectionMatrix()
      renderer.setSize(w, height, false)
    }
    window.addEventListener('resize', onResize)

    const loop = mulaiLoopTerjaga(host, () => {
      points.rotation.z += 0.0028
      axes.rotation.z = points.rotation.z
      controls.update()
      renderer.render(scene, camera)
    })
    const onContextLost = (e: Event) => {
      e.preventDefault()
      loop.kontekHilang()
      setWebglFailed(true)
    }
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false)

    return () => {
      loop.hentikan()
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false)
      window.removeEventListener('resize', onResize)
      controls.dispose()
      geo.dispose()
      mat.dispose()
      nucGeo.dispose()
      nucMat.dispose()
      axes.geometry.dispose()
      if (Array.isArray(axes.material)) axes.material.forEach((m) => m.dispose())
      else axes.material.dispose()
      renderer.dispose()
      renderer.forceContextLoss?.()
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement)
    }
  }, [cloud, meta])

  return (
    <section
      data-quantum-orbital-3d={orbitalId}
      data-orbital-density-mode={densityMode}
      data-quantum-orbital-status={webglFailed ? 'svg-fallback' : 'ready'}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        borderTop: `1px solid ${TONE.line}`,
        paddingTop: 10,
      }}
      aria-label="Quantum atomic orbital probability density"
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: TONE.text }}>
          3D Orbital |ψₙₗₘ|² — {meta.label}
        </div>
        <span style={{ fontSize: 10, color: TONE.faint, fontFamily: 'ui-monospace, monospace' }}>
          n={meta.n} l={meta.l} ({meta.mLabel}) · ⟨r⟩={meta.expectedRadiusA0} a₀ ({(meta.expectedRadiusA0 * BOHR_RADIUS_ANGSTROM).toFixed(2)} Å)
        </span>
      </div>

      <div style={{ fontSize: 11, color: TONE.dim }}>{sysDefault.context}</div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }} role="group" aria-label="Choose atomic orbital">
        {ORBITALS.map((o) => (
          <button
            key={o.id}
            type="button"
            data-orbital-chip={o.id}
            aria-pressed={orbitalId === o.id}
            onClick={() => setOrbitalId(o.id)}
            style={{
              minHeight: 30,
              padding: '2px 8px',
              borderRadius: 9999,
              border: `1px solid ${orbitalId === o.id ? '#38bdf8' : TONE.line}`,
              background: orbitalId === o.id ? 'rgba(56,189,248,0.18)' : TONE.raised,
              color: orbitalId === o.id ? TONE.text : TONE.dim,
              fontSize: 10,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {o.label}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }} role="group" aria-label="Probability density scaling">
        {([
          ['compressed', 'α=0.68 (|ψ|^1.36)'],
          ['physical', 'α=1.00 (exact |ψ|²)'],
        ] as const).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            data-orbital-density-chip={mode}
            aria-pressed={densityMode === mode}
            onClick={() => setDensityMode(mode)}
            style={{
              minHeight: 28,
              padding: '2px 8px',
              borderRadius: 9999,
              border: `1px solid ${densityMode === mode ? '#a78bfa' : TONE.line}`,
              background: densityMode === mode ? 'rgba(167,139,250,0.20)' : TONE.raised,
              color: densityMode === mode ? TONE.text : TONE.dim,
              fontSize: 10,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        style={{
          width: '100%',
          height: 190,
          borderRadius: 10,
          border: `1px solid ${TONE.line}`,
          background: 'radial-gradient(circle at 50% 50%, rgba(56,189,248,0.10), rgba(2,6,23,0.92) 72%)',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
        {webglFailed && (
          <div style={{ position: 'absolute', inset: 0, padding: 12, fontSize: 11, color: TONE.dim, display: 'flex', alignItems: 'center' }}>
            WebGL unavailable — showing analytical radial density P(r) = r²|Rₙₗ(r)|² below.
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 10, color: TONE.faint, flexWrap: 'wrap' }}>
        <span><strong style={{ color: '#38bdf8' }}>●</strong> ψ &gt; 0</span>
        <span><strong style={{ color: '#fb7185' }}>●</strong> ψ &lt; 0</span>
        <span>Radial nodes: {meta.radialNodes} · Angular nodes: {meta.angularNodes}</span>
        <span>Peak r = {radial.peakR.toFixed(2)} a₀</span>
      </div>

      <svg
        role="img"
        aria-label={`${meta.label} radial probability density r^2 |R(r)|^2`}
        viewBox="0 0 280 56"
        style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: `1px solid ${TONE.line}` }}
      >
        <path d={radial.path} fill="none" stroke="#38bdf8" strokeWidth={1.6} />
        <text x={8} y={11} fill={TONE.faint} fontSize={7.5}>r²|Rₙₗ(r)|² (0 → {meta.maxRadiusA0} a₀)</text>
        <text x={272} y={11} fill={TONE.faint} fontSize={7.5} textAnchor="end">a₀ = 0.529 Å</text>
      </svg>

      <div style={{ fontSize: 10, color: TONE.sim, lineHeight: 1.35 }}>
        Quantized hydrogenic probability density |ψₙₗₘ(r,θ,φ)|² (Z=1 analytical analog; NIST CODATA 2022 a₀={BOHR_RADIUS_ANGSTROM.toFixed(6)} Å; {cloud.count} rejection-sampled points, {densityMode === 'physical' ? 'exact Born density ∝ |ψ|² (α=1.00)' : 'density ∝ |ψ|^1.36 via α=0.68 visual compression'}) — NOT a classical electron orbit, multi-electron DFT calculation, or patient measurement.
      </div>
    </section>
  )
}
