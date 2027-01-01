import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createBodyRenderer, type BodyRendererHandle } from '../../../components/bodyhub/render/createBodyRenderer'
import { mergeRigMeshes } from '../../../domains/body-exposure/adapters/mergeRigMeshes'
import { applyPose, buildRigState, type RigState } from '../../../domains/personal-health/adapters/poseRigRetarget.ts'
import type { RigPoseTarget } from '../../../domains/personal-health/engine/poseVideoKinematics.ts'

/** Existing articulated skeleton rig (rigid bone nodes, no skin). Its own ROM/RUN/WALK clips are not played here. */
export const RIG_ASSET = 'bodyexposure/adult_male.rig_rom.glb'

/**
 * The repository's articulated skeleton driven by the pose tracked in the user's video.
 * Label: retargeted estimate. Bone lengths are the rig's own; only segment directions come from the video.
 */
export default function RetargetedRig({ target, height = 360 }: { target: RigPoseTarget | null; height?: number }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const rigRef = useRef<RigState | null>(null)
  const renderRef = useRef<(() => void) | null>(null)
  const targetRef = useRef(target)
  targetRef.current = target
  const [handle, setHandle] = useState<BodyRendererHandle | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    let own: BodyRendererHandle | null = null
    createBodyRenderer({ webgpuCompatible: true, antialias: true, alpha: true }).then(
      (h) => {
        if (cancelled) { h?.dispose(); return }
        if (!h) { setState('error'); setError('This device could not start 3D graphics (WebGL2).'); return }
        own = h
        setHandle(h)
      },
      () => { if (!cancelled) { setState('error'); setError('This device could not start 3D graphics (WebGL2).') } },
    )
    return () => { cancelled = true; own?.dispose() }
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host || !handle) return
    const renderer = handle.renderer
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 50)
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.dataset.retargetedRig = 'true'
    host.appendChild(renderer.domElement)
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a1410, 1.4))
    const key = new THREE.DirectionalLight(0xfff4ea, 2.0); key.position.set(-2, 3, 3); scene.add(key)
    const fill = new THREE.DirectionalLight(0xcfe3ff, 1.0); fill.position.set(2, 2, -3); scene.add(fill)
    const controls = new OrbitControls(camera, renderer.domElement as HTMLCanvasElement)
    controls.enablePan = false
    let frameReq = 0
    const render = () => {
      if (frameReq) return
      frameReq = requestAnimationFrame(() => { frameReq = 0; renderer.render(scene, camera) })
    }
    renderRef.current = render
    controls.addEventListener('change', render)
    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight
      if (w < 2 || h < 2) return
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      render()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(host)

    let root: THREE.Object3D | null = null
    let disposed = false
    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    loader.load(
      `${import.meta.env.BASE_URL}${RIG_ASSET}`,
      (gltf) => {
        if (disposed) return
        root = gltf.scene
        const rig = buildRigState(root)
        if (!rig) { setState('error'); setError('The skeleton rig is missing the expected joints; retargeting is not shown.'); return }
        try { mergeRigMeshes(root) } catch { /* draw-call optimisation only; the unmerged rig still renders */ }
        scene.add(root)
        rigRef.current = rig
        host.dataset.rigBones = String(rig.bones.size)
        applyPose(rig, targetRef.current)
        const box = new THREE.Box3().setFromObject(root)
        const c = box.getCenter(new THREE.Vector3())
        const size = box.getSize(new THREE.Vector3())
        controls.target.copy(c)
        camera.position.set(c.x, c.y, c.z + Math.max(size.y, size.x) * 2.1)
        camera.near = 0.01
        camera.far = Math.max(10, size.y * 20)
        camera.updateProjectionMatrix()
        controls.update()
        setState('ready')
        render()
      },
      undefined,
      () => { if (!disposed) { setState('error'); setError('The skeleton rig could not be loaded.') } },
    )

    return () => {
      disposed = true
      cancelAnimationFrame(frameReq)
      ro.disconnect()
      controls.dispose()
      renderRef.current = null
      rigRef.current = null
      root?.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        m.geometry?.dispose()
        const mat = m.material as THREE.Material | THREE.Material[]
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose()
      })
      renderer.domElement.remove()
    }
  }, [handle])

  useEffect(() => {
    const rig = rigRef.current
    if (!rig) return
    applyPose(rig, target)
    renderRef.current?.()
  }, [target])

  return (
    <div className="relative w-full" style={{ height }} data-retargeted-rig-state={state}>
      <div ref={hostRef} className="absolute inset-0" />
      {state === 'loading' && <div className="absolute inset-0 flex items-center justify-center text-[10px] text-white/50">Loading skeleton rig…</div>}
      {state === 'error' && <div className="absolute inset-x-3 top-12 rounded-lg border border-amber-300/30 bg-black/70 p-2 text-[10px] text-amber-100" role="alert">{error}</div>}
    </div>
  )
}
