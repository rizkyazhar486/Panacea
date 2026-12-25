import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buatRendererAman, tandaiTanpaWebgl } from '../../../lib/rendererAman'
import { buildReefPlot, PLOT_KINDS, PLOT_METRES } from '../engine/reefPlot.ts'
import { PLOT_COLORS } from './plotColors.ts'

const WATER = '#06283d'
export type ReefView = 'side' | 'above'
const EYE: Record<ReefView, readonly [number, number, number]> = { side: [7.4, 5.8, 9.4], above: [0, 12.5, 0.01] }

interface Stage { draw: () => void; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>; camera: THREE.PerspectiveCamera; controls: OrbitControls }

/** Draws the model plot. It renders only when something changes, so an open, still panel uses no graphics time. */
export function ReefPlotViewer({ shares, view, label }: { shares: readonly number[]; view: ReefView; label: string }) {
  const box = useRef<HTMLDivElement | null>(null)
  const stage = useRef<Stage | null>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const renderer = buatRendererAman({ antialias: true })
    if (!renderer) return tandaiTanpaWebgl(el)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(WATER)
    scene.fog = new THREE.Fog(WATER, 11, 25)
    scene.add(new THREE.HemisphereLight(0xbfe9ff, 0x12303a, 1.7))
    const sun = new THREE.DirectionalLight(0xfff3dc, 2.6)
    sun.position.set(5, 9, 3)
    scene.add(sun)
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableZoom = false
    controls.enablePan = false
    controls.maxPolarAngle = 1.35
    // A finger moving up or down scrolls the page; sideways turns the reef.
    renderer.domElement.style.touchAction = 'pan-y'

    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }))
    scene.add(mesh)
    let frame = 0
    const draw = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; renderer.render(scene, camera) }) }
    controls.addEventListener('change', draw)
    const fit = () => {
      const w = Math.max(1, el.clientWidth), h = Math.round(Math.max(260, Math.min(460, w * 0.62)))
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      draw()
    }
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    fit()
    stage.current = { draw, mesh, camera, controls }
    return () => {
      stage.current = null
      watch.disconnect()
      cancelAnimationFrame(frame)
      controls.dispose()
      mesh.geometry.dispose()
      mesh.material.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  useEffect(() => {
    const s = stage.current, el = box.current
    if (!s || !el) return
    const started = performance.now()
    const n = el.clientWidth < 640 ? 112 : 176
    const plot = buildReefPlot(shares, n)
    const position = new Float32Array(n * n * 3), color = new Float32Array(n * n * 3)
    const base = PLOT_KINDS.map((k) => new THREE.Color(PLOT_COLORS[k]))
    for (let i = 0; i < n * n; i++) {
      position[i * 3] = ((i % n) / (n - 1) - 0.5) * PLOT_METRES
      // The outer ring drops down so the plot reads as a cut block, not a floating sheet.
      const row = Math.floor(i / n), edge = row === 0 || row === n - 1 || i % n === 0 || i % n === n - 1
      position[i * 3 + 1] = edge ? -0.5 : plot.height[i]
      position[i * 3 + 2] = (row / (n - 1) - 0.5) * PLOT_METRES
      const c = base[plot.kind[i]], shade = plot.kind[i] === 0 ? 0.78 + 0.44 * plot.tint[i] : 1
      color[i * 3] = c.r * shade; color[i * 3 + 1] = c.g * shade; color[i * 3 + 2] = c.b * shade
    }
    const index = new Uint32Array((n - 1) * (n - 1) * 6)
    for (let z = 0, k = 0; z < n - 1; z++) for (let x = 0; x < n - 1; x++) {
      const a = z * n + x, b = a + n
      index.set([a, b, a + 1, b, b + 1, a + 1], k)
      k += 6
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
    geometry.setIndex(new THREE.BufferAttribute(index, 1))
    geometry.computeVertexNormals()
    s.mesh.geometry.dispose()
    s.mesh.geometry = geometry
    s.draw()
    el.dataset.reefCells = String(n)
    el.dataset.reefBuildMs = (performance.now() - started).toFixed(1)
  }, [shares])

  useEffect(() => {
    const s = stage.current
    if (!s) return
    s.camera.position.set(...EYE[view])
    s.controls.target.set(0, 0, 0)
    s.controls.update()
    s.draw()
  }, [view])

  return <div ref={box} role="img" aria-label={label} data-reef-plot className="w-full overflow-hidden rounded-2xl" style={{ minHeight: 260, background: WATER }} />
}
