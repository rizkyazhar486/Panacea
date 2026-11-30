import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

const DIRECTIONS = {
  north: { label: 'Utara', marker: 'U', x: 0, z: -1, edge: 'left-1/2 top-2 -translate-x-1/2', cue: 'left-1/2 top-[24%]' },
  east: { label: 'Timur', marker: 'T', x: 1, z: 0, edge: 'right-3 top-1/2 -translate-y-1/2', cue: 'left-[76%] top-1/2' },
  south: { label: 'Selatan', marker: 'S', x: 0, z: 1, edge: 'bottom-2 left-1/2 -translate-x-1/2', cue: 'left-1/2 top-[76%]' },
  west: { label: 'Barat', marker: 'B', x: -1, z: 0, edge: 'left-3 top-1/2 -translate-y-1/2', cue: 'left-[24%] top-1/2' },
} as const

export type SensoryDirection = keyof typeof DIRECTIONS

export function SensoryDirectionScene({ direction, reducedMotion }: {
  direction: SensoryDirection | null
  reducedMotion?: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const renderCue = useRef<((next: SensoryDirection | null, motion?: boolean) => void) | null>(null)
  const [hasWebGL, setHasWebGL] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    } catch {
      return
    }

    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera()
    camera.position.set(0, 6, 2.4)
    camera.lookAt(0, 0, 0)
    const ringGeometry = new THREE.RingGeometry(0.99, 1, 64)
    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x345366 })
    for (const radius of [0.72, 1.37, 2]) {
      const ring = new THREE.Mesh(ringGeometry, ringMaterial)
      ring.rotation.x = -Math.PI / 2
      ring.scale.setScalar(radius)
      scene.add(ring)
    }
    const markerGeometry = new THREE.CylinderGeometry(0.12, 0.18, 0.16, 16)
    const markerMaterial = new THREE.MeshBasicMaterial({ color: 0x5292a8 })
    for (const { x, z } of Object.values(DIRECTIONS)) {
      const marker = new THREE.Mesh(markerGeometry, markerMaterial)
      marker.position.set(x * 1.37, 0.08, z * 1.37)
      scene.add(marker)
    }
    const cueGeometry = new THREE.SphereGeometry(0.24, 20, 12)
    const cueMaterial = new THREE.MeshBasicMaterial({ color: 0x83f5dc })
    const cue = new THREE.Mesh(cueGeometry, cueMaterial)
    cue.visible = false
    scene.add(cue)

    let frame = 0
    let contextLost = false
    const draw = () => { if (!contextLost) renderer.render(scene, camera) }
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = canvas
      if (!width || !height) return
      const aspect = width / height
      const horizontal = 2.4 * Math.max(1, aspect)
      const vertical = 2.4 * Math.max(1, 1 / aspect)
      Object.assign(camera, { left: -horizontal, right: horizontal, top: vertical, bottom: -vertical })
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
      renderer.setSize(width, height, false)
      draw()
    }
    renderCue.current = (next, motion) => {
      cancelAnimationFrame(frame)
      cue.visible = next !== null
      cue.scale.setScalar(1)
      if (next) {
        const { x, z } = DIRECTIONS[next]
        cue.position.set(x * 1.37, 0.26, z * 1.37)
      }
      if (next && !contextLost && !(motion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        const start = performance.now()
        const tick = (time: number) => {
          const progress = Math.min(1, (time - start) / 220)
          cue.scale.setScalar(1 + 0.35 * (1 - progress) ** 3)
          draw()
          if (progress < 1) frame = requestAnimationFrame(tick)
        }
        frame = requestAnimationFrame(tick)
      } else draw()
    }
    const onLost = () => { contextLost = true; cancelAnimationFrame(frame); setHasWebGL(false) }
    const onRestored = () => { contextLost = false; resize(); setHasWebGL(true) }
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(canvas)
    if (!observer) window.addEventListener('resize', resize)
    resize()
    setHasWebGL(true)
    return () => {
      renderCue.current = null
      cancelAnimationFrame(frame)
      observer?.disconnect()
      if (!observer) window.removeEventListener('resize', resize)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      for (const geometry of [ringGeometry, markerGeometry, cueGeometry]) geometry.dispose()
      for (const material of [ringMaterial, markerMaterial, cueMaterial]) material.dispose()
      renderer.dispose()
    }
  }, [])

  useEffect(() => { renderCue.current?.(direction, reducedMotion) }, [direction, reducedMotion])

  return (
    <div role="img" aria-label={direction ? `Isyarat arah ${DIRECTIONS[direction].label}` : 'Kompas virtual siap'}
      data-sensory-direction-scene={hasWebGL ? 'webgl' : '2d'} className="pointer-events-none relative h-44 overflow-hidden rounded-2xl border border-white/10 bg-[#0b1720]">
      <canvas aria-hidden ref={canvasRef} className={`absolute inset-0 size-full ${hasWebGL ? '' : 'invisible'}`} />
      {!hasWebGL && (
        <div aria-hidden className="absolute left-1/2 top-1/2 aspect-square h-4/5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#345366]">
          <span className="absolute inset-1/4 rounded-full border border-[#345366]" />
          {direction && <span className={`absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#83f5dc] ${DIRECTIONS[direction].cue}`} />}
        </div>
      )}
      {Object.values(DIRECTIONS).map(({ marker, edge }) => (
        <span key={marker} aria-hidden className={`absolute font-mono text-xs font-semibold text-[#a6c8d5] ${edge}`}>{marker}</span>
      ))}
    </div>
  )
}
