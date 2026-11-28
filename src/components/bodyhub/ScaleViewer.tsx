// Viewer for the levels below the body: a real electron-microscopy mesh (tissue, cell, organelle) or a real
// crystal structure drawn atom by atom (molecule, atom). It satisfies the domain's ScaleViewerProps contract and
// decides nothing: which specimen, which colours and which classes are hidden all come from the domain.

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { ORGANELLE_STYLE } from '../../domains/body-exposure/engine/scale/scaleLadder.ts'
import type { ScaleViewerProps } from '../../domains/body-exposure/engine/scale/scaleViewerContract.ts'

interface MoleculeFile { element: string[]; chain: string; xyz: number[] }
interface ElementFile { elements: Record<string, { cpk: string; radiusPm: number | null }> }

/** Distinct, colour-blind-separable hues for protein chains (A, B, C, …), reused in order. */
const CHAIN_COLOURS = ['#4e9bd6', '#e8743b', '#56b881', '#c86bc4', '#e6c34a', '#7fd0e0', '#d65a5a', '#9a8be0']
/** Atoms the element file does not list fall back to this grey and a carbon-sized radius. */
const FALLBACK = { cpk: '#b0b0b0', radiusPm: 170 }

let elementsCache: Promise<ElementFile> | null = null
function loadElements(): Promise<ElementFile> {
  elementsCache ??= fetch('/scale/elements.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<ElementFile> })
  return elementsCache
}

async function buildAtoms(url: string, atomStyle: ScaleViewerProps['atomStyle']): Promise<THREE.Object3D> {
  const [molecule, table] = await Promise.all([
    fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<MoleculeFile> }),
    loadElements(),
  ])
  const count = molecule.element.length
  const sphere = new THREE.SphereGeometry(1, 18, 12)
  const material = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.05 })
  const mesh = new THREE.InstancedMesh(sphere, material, count)
  const chains = [...new Set(molecule.chain)]
  const matrix = new THREE.Matrix4()
  const colour = new THREE.Color()
  for (let i = 0; i < count; i++) {
    const info = table.elements[molecule.element[i]] ?? FALLBACK
    // ångström: van der Waals radius in full for the atom level, a third of it so bonds read at the molecule level.
    const r = ((info.radiusPm ?? FALLBACK.radiusPm) / 100) * (atomStyle === 'element' ? 1 : 0.34)
    matrix.makeScale(r, r, r).setPosition(molecule.xyz[i * 3], molecule.xyz[i * 3 + 1], molecule.xyz[i * 3 + 2])
    mesh.setMatrixAt(i, matrix)
    colour.set(atomStyle === 'element' ? info.cpk : CHAIN_COLOURS[chains.indexOf(molecule.chain[i]) % CHAIN_COLOURS.length])
    mesh.setColorAt(i, colour.convertSRGBToLinear())
  }
  mesh.computeBoundingSphere()
  return mesh
}

async function buildMesh(url: string): Promise<THREE.Object3D> {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)
  gltf.scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const cls = String(node.userData.class ?? '')
    const style = ORGANELLE_STYLE[cls] ?? { color: '#bbbbbb', opacity: 1 }
    if (!node.geometry.getAttribute('normal')) node.geometry.computeVertexNormals()
    node.material = new THREE.MeshStandardMaterial({
      color: style.color, roughness: 0.6, metalness: 0, side: THREE.DoubleSide,
      transparent: style.opacity < 1, opacity: style.opacity, depthWrite: style.opacity >= 1,
    })
    node.userData.scaleClass = cls
  })
  return gltf.scene
}

export function ScaleViewer({ specimen, atomStyle, hiddenClasses }: ScaleViewerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const sceneRef = useRef<{ root: THREE.Object3D | null; render: () => void } | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let disposed = false
    setStatus('loading')
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.touchAction = 'none'
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.6))
    const key = new THREE.DirectionalLight(0xffffff, 1.8)
    scene.add(key)
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 10000)
    const controls = new OrbitControls(camera, renderer.domElement)
    const render = () => { key.position.copy(camera.position); renderer.render(scene, camera) }
    controls.addEventListener('change', render)
    const resize = () => {
      const w = host.clientWidth || 1, h = host.clientHeight || 1
      renderer.setSize(w, h, false)
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      render()
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(host)
    resize()
    sceneRef.current = { root: null, render }

    const build = specimen.kind === 'atoms' ? buildAtoms(specimen.url, atomStyle) : buildMesh(specimen.url)
    build.then((root) => {
      if (disposed) return
      scene.add(root)
      sceneRef.current = { root, render }
      const sphere = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere())
      const distance = sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.05
      camera.near = distance / 100
      camera.far = distance * 10
      camera.position.copy(sphere.center).add(new THREE.Vector3(0.35, 0.45, 1).normalize().multiplyScalar(distance))
      camera.updateProjectionMatrix()
      controls.target.copy(sphere.center)
      controls.minDistance = sphere.radius * 0.2
      controls.maxDistance = distance * 4
      controls.update()
      setStatus('ready')
    }).catch(() => { if (!disposed) setStatus('failed') })

    return () => {
      disposed = true
      observer?.disconnect()
      controls.dispose()
      scene.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry.dispose()
          for (const m of [node.material].flat()) m.dispose()
        }
      })
      renderer.dispose()
      renderer.domElement.remove()
      sceneRef.current = null
    }
  }, [specimen.url, specimen.kind, atomStyle])

  useEffect(() => {
    const current = sceneRef.current
    if (!current?.root || status !== 'ready') return
    current.root.traverse((node) => { if (node.userData.scaleClass) node.visible = !hiddenClasses.has(node.userData.scaleClass) })
    current.render()
  }, [hiddenClasses, status])

  return (
    <div data-scale-viewer={specimen.id} data-scale-status={status} style={{ position: 'absolute', inset: 0 }}>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      {status !== 'ready' && (
        <div role={status === 'failed' ? 'alert' : 'status'} style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center', fontSize: 13, color: '#9fb3c8', pointerEvents: 'none' }}>
          {status === 'failed' ? 'This specimen could not be loaded, so nothing is drawn in its place.' : `Loading ${specimen.label}…`}
        </div>
      )}
    </div>
  )
}
