import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { GaitBody, GaitClipName } from '../../domains/human-review/gaitReview'
import { penjagaMuatan } from '../../lib/gltfSesudahLepas'
import { createBodyRenderer, type BodyRendererHandle } from './render/createBodyRenderer'

/** Memutar klip jalan atau lari yang sama dengan yang diukur, dari samping, di atas lantai bergaris. Seret untuk memutar. */
export default function GaitClipPlayer({ body, clip, playing }: { body: GaitBody; clip: GaitClipName; playing: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const running = useRef(playing)
  running.current = playing
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    const el = host.current
    if (!el) return
    setState('loading')
    let gone = false
    const load = penjagaMuatan()
    let stop = () => {}
    void createBodyRenderer({ webgpuCompatible: true }).then((handle) => {
      if (gone) { handle?.dispose(); return }
      if (!handle) { setState('failed'); return }
      stop = play(el, handle, () => gone)
    }).catch(() => { if (!gone) setState('failed') })
    return () => { gone = true; load.lepas(); stop() }

    function play(el: HTMLDivElement, handle: BodyRendererHandle, isGone: () => boolean) {
    const { renderer } = handle
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f98, 2.2))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6)
    sun.position.set(2, 4, 3)
    scene.add(sun)

    let frame = 0
    let mixer: THREE.AnimationMixer | null = null
    const clock = new THREE.Clock()
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el
      if (!w || !h) return
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()

    const draw = () => {
      frame = requestAnimationFrame(draw)
      const delta = clock.getDelta()
      if (running.current) mixer?.update(delta)
      controls.update()
      renderer.render(scene, camera)
    }

    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${import.meta.env.BASE_URL}bodyexposure/${body}.rig_rom.glb`, (gltf) => {
      if (!load.terima(gltf.scene)) return
      const animation = THREE.AnimationClip.findByName(gltf.animations, clip)
      if (!animation) { setState('failed'); return }
      scene.add(gltf.scene)
      mixer = new THREE.AnimationMixer(gltf.scene)
      mixer.clipAction(animation).play()
      mixer.update(0)
      gltf.scene.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(gltf.scene, true)
      const size = box.getSize(new THREE.Vector3())
      const middle = box.getCenter(new THREE.Vector3())
      const floor = new THREE.GridHelper(size.y * 3, 30, 0x6b7280, 0xb6bcc6)
      floor.position.set(middle.x, box.min.y, middle.z)
      scene.add(floor)
      controls.target.copy(middle)
      camera.position.set(middle.x + size.y * 2.5, middle.y + size.y * 0.1, middle.z)
      controls.update()
      setState('ready')
    }, undefined, () => { if (!isGone()) setState('failed') })
    draw()

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      controls.dispose()
      mixer?.stopAllAction()
      scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh || node instanceof THREE.LineSegments)) return
        node.geometry.dispose()
        for (const material of [node.material].flat()) material.dispose()
      })
      handle.dispose()
      renderer.domElement.remove()
    }
    }
  }, [body, clip])

  return (
    <div className="relative h-72 overflow-hidden rounded-2xl sm:h-[340px]" style={{ backgroundColor: 'var(--surface-secondary)' }} data-gait-state={state}>
      <div ref={host} className="absolute inset-0" role="img" aria-label={`Animasi ${clip === 'RUN' ? 'lari' : 'jalan'} dilihat dari samping`} />
      {state !== 'ready' && <p role="status" className="absolute inset-0 m-0 grid place-items-center text-sm" style={{ color: 'var(--text-secondary)' }}>{state === 'loading' ? 'Memuat gerakan…' : 'Gerakan tidak bisa ditampilkan di perangkat ini.'}</p>}
    </div>
  )
}
