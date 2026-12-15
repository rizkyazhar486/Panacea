import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { visibleOrganBounds } from './visibleOrganBounds'
import { layarBerubah, type TitikLayar } from '../../lib/layarBerubah'
import { mulaiLoopTerjaga } from '../../lib/loopRenderTerjaga'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { body3dPixelRatio } from '../../lib/body3dQuality'
import { disposeOwnedObject3DResources } from '../../lib/bodyExposure/threeOwnedResourceDisposal'
import { BP3D_DIRECT_SA_IDS, jalurModel, type OrganModel } from '../../lib/organModels'
import { namaBagianAtlas } from '../../domains/body-exposure/engine/namaBagianAtlas'
import { selubungAtlas } from '../../domains/body-exposure/engine/selubungAtlas'
import { tissueShading } from '../../domains/body-exposure/engine/tissueShading'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export interface SelectedOrganPartInfo { label: string; concept?: string; sourceId?: string }
interface PartEntry { meshes: THREE.Mesh[]; materials: THREE.MeshStandardMaterial[]; concept?: string; sourceId?: string }

const isTranslucentShell = (organId: string, rawName: string) =>
  selubungAtlas(rawName) || (organId === 'pancreas-ducts' && /parenchyma of pancreas/i.test(rawName))

function applyTissuePolish(mesh: THREE.Mesh, organId: string) {
  const rawName = String(mesh.userData.originalName || mesh.name || '')
  const sh = tissueShading(rawName), translucent = isTranslucentShell(organId, rawName)
  const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  const cloned = list.map((mat) => {
    const m = mat instanceof THREE.MeshStandardMaterial ? mat.clone() : mat
    if (m instanceof THREE.MeshStandardMaterial) {
      m.metalness = 0; m.roughness = sh.roughness; m.envMapIntensity = 0.24
      m.userData.warnaAsal = m.color.clone()
      m.userData.baseOpacity = translucent ? (organId === 'pancreas-ducts' ? 0.46 : 0.22) : m.opacity
      m.userData.baseTransparent = translucent || m.transparent
      if (translucent) { m.transparent = true; m.opacity = m.userData.baseOpacity; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1 }
      m.needsUpdate = true
    }
    return m
  })
  mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]
}

function rapikanPermukaan(mesh: THREE.Mesh, organId: string) {
  const awal = mesh.geometry
  if (!awal?.isBufferGeometry) return
  let geom = awal
  if (organId !== 'orbital-nerves') {
    try { const las = mergeVertices(awal, 1e-4); if (las !== awal) { mesh.geometry = las; awal.dispose(); geom = las } } catch { geom = awal }
  }
  geom.computeVertexNormals()
  applyTissuePolish(mesh, organId)
}

function labelStruktur(obj: THREE.Object3D | null | undefined, organId: string): string {
  if (!obj) return ''
  const { originalName, inferredSide, sourceId } = obj.userData
  const raw = String(originalName || obj.name || '')
  if (inferredSide && raw) {
    const sisi = inferredSide === 'left' ? 'Kiri' : inferredSide === 'right' ? 'Kanan' : 'Tidak diketahui'
    return `${sisi} (inferensi) · ${raw} · ${sourceId}`
  }
  if (BP3D_DIRECT_SA_IDS.has(organId) && raw) return raw
  let cur: THREE.Object3D | null = obj
  while (cur) {
    const nama = namaBagianAtlas(String(cur.userData.originalName || cur.name || ''))
    if (nama) return nama
    cur = cur.parent
  }
  return raw
}

interface Props {
  organ: OrganModel
  selected?: string | null
  onSelect?: (hotspotId: string | null) => void
  onPartChange?: (part: SelectedOrganPartInfo | null) => void
  guidedStudy?: boolean
  tinggiClass?: string
}

export function OrganModel3D({ organ, guidedStudy = false, selected, onSelect, onPartChange, tinggiClass = 'h-[300px]' }: Props) {
  const frameSelection = useRef<((box: THREE.Box3 | null) => void) | null>(null)
  const dirty = useRef(true)
  const containerRef = useRef<HTMLDivElement>(null)
  const [loading, setLoading] = useState(true)
  const [pct, setPct] = useState(0)
  const [fatal, setFatal] = useState('')
  const [layar, setLayar] = useState<Record<string, { x: number; y: number; depan: boolean }>>({})
  const [bagian, setBagian] = useState('')
  const [isolated, setIsolated] = useState(false)
  const [showPleura, setShowPleura] = useState(true)
  const pleura = guidedStudy && organ.id === 'paru' ? 'Pleura' : null
  const [slicePct, setSlicePct] = useState(0)
  const [backdrop, setBackdrop] = useState<'studio-dark' | 'clinical-slate'>('studio-dark')
  const [parts, setParts] = useState<Map<string, PartEntry>>(new Map())
  const clipPlaneRef = useRef<THREE.Plane>(new THREE.Plane(new THREE.Vector3(0, -1, 0), 10))
  const modelBoundsYRef = useRef<{ min: number; max: number }>({ min: -1.5, max: 1.5 })
  const desiredTargetRef = useRef<THREE.Vector3 | null>(null)
  const desiredCamPosRef = useRef<THREE.Vector3 | null>(null)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const onPartChangeRef = useRef(onPartChange)
  onPartChangeRef.current = onPartChange

  useEffect(() => {
    const entry = bagian ? parts.get(bagian) : undefined
    parts.forEach((p, nama) => {
      const isSelected = nama === bagian
      for (const material of p.materials) {
        if (material.userData.warnaAsal) material.color.copy(material.userData.warnaAsal)
        if (guidedStudy && !isolated) {
          material.transparent = Boolean(material.userData.baseTransparent)
          material.opacity = material.userData.baseOpacity ?? 1
          material.depthWrite = !material.transparent
        }
        if (isSelected) {
          if (organ.id === 'orbital-nerves') { material.color.setHex(0xff3814); material.emissive.setHex(0xab1600) }
          else { material.emissive.setHex(0x1e6b4f); material.emissiveIntensity = 0.65 }
          if (isolated) { material.transparent = false; material.opacity = 1; material.depthWrite = true }
        } else {
          material.emissive.setHex(0); material.emissiveIntensity = 1
          material.transparent = Boolean(material.userData.baseTransparent)
          material.opacity = typeof material.userData.baseOpacity === 'number' ? material.userData.baseOpacity : 1
          material.depthWrite = !material.transparent
        }
        material.needsUpdate = true
      }
    })
    if (entry && entry.meshes.length > 0 && organ.id !== 'orbital-nerves') {
      const box = new THREE.Box3()
      for (const m of entry.meshes) box.expandByObject(m)
      if (!box.isEmpty()) {
        desiredTargetRef.current = box.getCenter(new THREE.Vector3())
        frameSelection.current?.(isolated ? box : null)
      }
    } else if (!bagian) desiredTargetRef.current = new THREE.Vector3(0, 0, 0)
    if (!bagian) frameSelection.current?.(null)
    onPartChangeRef.current?.(bagian ? { label: bagian, concept: entry?.concept, sourceId: entry?.sourceId } : null)
  }, [bagian, isolated, parts, organ.id])

  // Visibility changes must leave the orbit target and zoom untouched.
  useEffect(() => {
    parts.forEach((part, name) => {
      const visible = isolated && bagian ? name === bagian : name !== pleura || showPleura
      for (const mesh of part.meshes) mesh.visible = visible
    })
    dirty.current = true
  }, [parts, bagian, isolated, showPleura, pleura])

  useEffect(() => {
    dirty.current = true
    let { min, max } = modelBoundsYRef.current
    // In isolation the slider spans the visible structure, even for a thin branch.
    const entry = guidedStudy && isolated && bagian ? parts.get(bagian) : undefined
    if (entry) {
      const bounds = new THREE.Box3()
      for (const mesh of entry.meshes) bounds.expandByObject(mesh)
      if (!bounds.isEmpty()) {
        min = bounds.min.y
        max = bounds.max.y
      }
    }
    clipPlaneRef.current.constant = slicePct <= 0 ? max + 5 : max - (slicePct / 100) * Math.max(max - min, entry ? Number.EPSILON : 0.2) * 0.85
  }, [slicePct, guidedStudy, isolated, bagian, parts])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    setLoading(true)
    setPct(0)
    setFatal('')
    setBagian('')
    setIsolated(false)
    setShowPleura(true)
    setSlicePct(0)
    setParts(new Map())
    desiredTargetRef.current = null
    desiredCamPosRef.current = null

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 100)
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      setFatal('This device could not start 3D graphics (WebGL).')
      setLoading(false)
      return
    }
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.95
    renderer.localClippingEnabled = true
    renderer.domElement.dataset.organModel3d = 'true'
    renderer.domElement.setAttribute('aria-hidden', 'true')
    container.appendChild(renderer.domElement)

    let pmrem: THREE.PMREMGenerator | null = null
    let envRt: THREE.WebGLRenderTarget | null = null
    const prepareEnvironment = () => {
      let room: RoomEnvironment | undefined
      try {
        pmrem = new THREE.PMREMGenerator(renderer)
        room = new RoomEnvironment()
        envRt = pmrem.fromScene(room, 0.04)
        scene.environment = envRt.texture
      } catch {
        // Keep the direct lights when environment filtering is unavailable.
      } finally {
        room?.dispose()
      }
    }
    if (!guidedStudy) prepareEnvironment()

    scene.add(new THREE.HemisphereLight(0xdce8ff, 0x161b26, 0.32))
    const key = new THREE.DirectionalLight(0xfff4e6, 0.9)
    key.position.set(2.4, 3.6, 4.2)
    scene.add(key)
    const rim = new THREE.DirectionalLight(0x9dc7ff, 0.44)
    rim.position.set(-3.2, 1.6, -2.8)
    scene.add(rim)
    const edge = new THREE.DirectionalLight(0xffe4cc, 0.22)
    edge.position.set(0.4, -2.2, -3.5)
    scene.add(edge)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    const invalidate = () => { dirty.current = true }
    controls.addEventListener('change', invalidate)
    controls.enableDamping = !guidedStudy || !reducedMotion
    controls.dampingFactor = 0.08
    // Fit a bounding sphere without altering the source transforms or orbit direction.
    let previousOffset: THREE.Vector3 | null = null
    if (guidedStudy) frameSelection.current = (box) => {
      const target = desiredTargetRef.current ?? controls.target
      if (box) {
        previousOffset ??= camera.position.clone().sub(controls.target)
        const halfFov = THREE.MathUtils.degToRad(camera.fov / 2)
        const limit = Math.atan(Math.tan(halfFov) * Math.min(1, camera.aspect))
        const distance = box.getBoundingSphere(new THREE.Sphere()).radius * 1.1 / Math.sin(limit)
        const offset = camera.position.clone().sub(controls.target).setLength(Math.max(distance, controls.minDistance))
        desiredCamPosRef.current = target.clone().add(offset)
      } else if (previousOffset) {
        desiredCamPosRef.current = target.clone().add(previousOffset)
        previousOffset = null
      }
    }
    controls.minDistance = guidedStudy ? 0.15 : 1.1
    controls.maxDistance = 10
    controls.autoRotate = !guidedStudy && !reducedMotion
    controls.autoRotateSpeed = 0.65

    const resize = () => {
      invalidate()
      const w = container.clientWidth
      const h = container.clientHeight
      if (w < 2 || h < 2) return
      const mobile = window.matchMedia('(max-width: 640px)').matches
      renderer.setPixelRatio(body3dPixelRatio(w, h, window.devicePixelRatio || 1, mobile))
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(container)

    let group: THREE.Group | null = null
    let disposed = false
    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    loader.load(
      `${import.meta.env.BASE_URL}${jalurModel(organ)}`,
      (gltf) => {
        if (disposed) {
          disposeOwnedObject3DResources(gltf.scene)
          return
        }
        // Filter the room only for a live study. Cancelled mounts and failed
        // GLBs never display a mesh and must not pay for the environment pass.
        if (guidedStudy) prepareEnvironment()
        group = gltf.scene
        const nodes = gltf.parser.json.nodes as Array<{ name?: string; extras?: Record<string, unknown> }> | undefined
        if (nodes) {
          gltf.scene.traverse((obj) => {
            const assoc = gltf.parser.associations.get(obj) as { nodes?: number } | undefined
            const nodeIndex = assoc?.nodes
            if (nodeIndex !== undefined && nodes[nodeIndex]) {
              if (nodes[nodeIndex].name) obj.userData.originalName = nodes[nodeIndex].name
              const ex = nodes[nodeIndex].extras
              if (ex) {
                if (typeof ex.concept === 'string') obj.userData.concept = ex.concept
                if (typeof ex.sourceId === 'string') obj.userData.sourceId = ex.sourceId
                if (typeof ex.inferredSide === 'string') obj.userData.inferredSide = ex.inferredSide
              }
            }
          })
        }
        const sourceNodes = organ.visibleSourceNodes ? new Set(organ.visibleSourceNodes) : null
        const matched = new Set<string>()
        const pilihan = new Map<string, PartEntry>()
        group.traverse((obj) => {
          const mesh = obj as THREE.Mesh
          if (!mesh.isMesh) return
          const sourceName = String(obj.userData.originalName || obj.name || '')
          if (sourceNodes && !sourceNodes.has(sourceName)) {
            obj.visible = false
            return
          }
          matched.add(sourceName)
          rapikanPermukaan(mesh, organ.id)
          const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).filter(
            (m): m is THREE.MeshStandardMaterial => m instanceof THREE.MeshStandardMaterial,
          )
          for (const m of mats) m.clippingPlanes = [clipPlaneRef.current]
          const label = labelStruktur(mesh, organ.id)
          if (label && mats.length) {
            const cur = pilihan.get(label) ?? {
              meshes: [],
              materials: [],
              concept: typeof mesh.userData.concept === 'string' ? mesh.userData.concept : undefined,
              sourceId: typeof mesh.userData.sourceId === 'string' ? mesh.userData.sourceId : undefined,
            }
            cur.meshes.push(mesh)
            cur.materials.push(...mats)
            pilihan.set(label, cur)
          }
        })
        if (sourceNodes && matched.size !== sourceNodes.size) {
          disposeOwnedObject3DResources(group)
          group = null
          setFatal('One or more reference structures are missing from this model.')
          setLoading(false)
          return
        }
        if (pilihan.size) setParts(pilihan)
        // Model dinormalkan ke ukuran & titik pusat yang sama, karena berkas
        // aslinya tidak sepakat soal skala — tanpa ini ginjal bisa datang
        // sebesar otak.
        if (sourceNodes) {
          // Keep the source scene transform intact; normalize a separate display group.
          group = new THREE.Group().add(group)
        }
        const box = sourceNodes ? visibleOrganBounds(group) : new THREE.Box3().setFromObject(group)
        if (sourceNodes && box.isEmpty()) {
          disposeOwnedObject3DResources(group)
          group = null
          setFatal('The selected structures contain no visible geometry.')
          setLoading(false)
          return
        }
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const fit = guidedStudy
          ? 2.3 * Math.min(1, camera.aspect * Math.max(size.x, size.y, size.z) / Math.max(size.x, 0.001))
          : BP3D_DIRECT_SA_IDS.has(organ.id) ? 2.35 * Math.min(1, camera.aspect) : 2.6
        const skala = fit / Math.max(size.x, size.y, size.z, 0.001)
        group.scale.setScalar(skala)
        group.position.set(-center.x * skala, -center.y * skala, -center.z * skala)
        scene.add(group)

        const normBox = new THREE.Box3().setFromObject(group)
        modelBoundsYRef.current = { min: normBox.min.y, max: normBox.max.y }
        clipPlaneRef.current.constant = normBox.max.y + 5

        camera.position.set(0, 0.4, 4.6)
        controls.target.set(0, 0, 0)
        controls.update()
        let jumlahMesh = 0
        group.traverse((o) => { if (o.visible && (o as THREE.Mesh).isMesh) jumlahMesh += 1 })
        invalidate()
        renderer.domElement.dataset.organMesh = String(jumlahMesh)
        setLoading(false)
      },
      (ev) => { if (!disposed && ev.total > 0) setPct(ev.loaded / ev.total) },
      () => {
        if (disposed) return
        setFatal('Could not load this organ model.')
        setLoading(false)
      },
    )

    const onContextLost = (e: Event) => {
      e.preventDefault()
      setFatal('The browser dropped the 3D context, usually because memory ran low.')
      setLoading(false)
    }
    renderer.domElement.addEventListener('webglcontextlost', onContextLost)

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let tekan: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      controls.autoRotate = false
      desiredCamPosRef.current = null
      tekan = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      if (!tekan || !group) return
      const dx = e.clientX - tekan.x
      const dy = e.clientY - tekan.y
      tekan = null
      if (dx * dx + dy * dy > 64) return
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width < 2 || rect.height < 2) return
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const kena = raycaster.intersectObject(group, true).find((h) => {
        const m = h.object as THREE.Mesh
        return m.isMesh && m.visible && clipPlaneRef.current.distanceToPoint(h.point) >= 0
      })
      const picked = labelStruktur(kena?.object ?? null, organ.id)
      if (guidedStudy && !picked) setIsolated(false)
      setBagian(picked)
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)

    const v = new THREE.Vector3()
    let layarTerakhir: TitikLayar | null = null
    function animate() {
      if (desiredTargetRef.current) {
        if (reducedMotion || controls.target.distanceTo(desiredTargetRef.current) < 0.008) {
          controls.target.copy(desiredTargetRef.current)
          desiredTargetRef.current = null
        } else {
          controls.target.lerp(desiredTargetRef.current, 0.16)
        }
      }
      if (desiredCamPosRef.current) {
        if (reducedMotion || camera.position.distanceTo(desiredCamPosRef.current) < 0.015) {
          camera.position.copy(desiredCamPosRef.current)
          desiredCamPosRef.current = null
        } else {
          camera.position.lerp(desiredCamPosRef.current, 0.16)
        }
      }
      controls.update()
      // Keep the shared visibility loop and damping, skip stationary GPU submissions.
      if (guidedStudy && !dirty.current) return
      dirty.current = false
      renderer.render(scene, camera)
      if (group) {
        const w = container!.clientWidth
        const h = container!.clientHeight
        const next: Record<string, { x: number; y: number; depan: boolean }> = {}
        for (const spot of organ.hotspots) {
          v.set(spot.position[0], spot.position[1], spot.position[2])
          group.localToWorld(v)
          const jarakKamera = v.distanceTo(camera.position)
          v.project(camera)
          next[spot.id] = {
            x: ((v.x + 1) / 2) * w,
            y: ((1 - v.y) / 2) * h,
            depan: jarakKamera < camera.position.length() + 0.4,
          }
        }
        if (layarBerubah(layarTerakhir, next)) { layarTerakhir = next; setLayar(next) }
      }
    }

    const zoomCamera = (factor: number) => {
      desiredCamPosRef.current = null
      const offset = camera.position.clone().sub(controls.target)
      const previous = offset.length()
      if (!Number.isFinite(previous) || previous <= 0) return
      const next = THREE.MathUtils.clamp(previous * factor, controls.minDistance, controls.maxDistance)
      camera.position.copy(controls.target).addScaledVector(offset, next / previous)
      controls.update()
    }
    const onCameraCommand = (e: Event) => {
      const custom = e as CustomEvent<{ action?: string; backdrop?: 'studio-dark' | 'clinical-slate' }>
      const action = custom.detail?.action
      if (action === 'backdrop' && (custom.detail?.backdrop === 'studio-dark' || custom.detail?.backdrop === 'clinical-slate')) {
        setBackdrop(custom.detail.backdrop)
        return
      }
      if (!action || !['zoomIn', 'zoomOut', 'reset', 'front', 'back'].includes(action)) return
      controls.autoRotate = false
      if (action === 'zoomIn') {
        zoomCamera(1 / 1.2)
      } else if (action === 'zoomOut') {
        zoomCamera(1.2)
      } else if (action === 'reset') {
        previousOffset = null
        if (guidedStudy) {
          setBagian('')
          setShowPleura(true)
        }
        setIsolated(false)
        setSlicePct(0)
        desiredTargetRef.current = null
        desiredCamPosRef.current = null
        camera.position.set(0, 0.4, 4.6)
        controls.target.set(0, 0, 0)
        controls.update()
      } else if (action === 'front' || action === 'back') {
        const dist = camera.position.distanceTo(controls.target)
        const z = action === 'front' ? dist : -dist
        desiredCamPosRef.current = null
        if (guidedStudy) {
          // Direction commands orbit the selected structure, even off the world origin.
          if (desiredTargetRef.current) controls.target.copy(desiredTargetRef.current)
          desiredTargetRef.current = null
          camera.position.copy(controls.target)
          camera.position.z += z
        } else {
          camera.position.set(0, 0.2, z)
        }
        controls.update()
      }
    }
    window.addEventListener('panacea:body3d-camera', onCameraCommand)
    const loopTerjaga = mulaiLoopTerjaga(renderer.domElement.parentElement ?? renderer.domElement, animate)

    return () => {
      disposed = true
      window.removeEventListener('panacea:body3d-camera', onCameraCommand)
      loopTerjaga.hentikan()
      ro.disconnect()
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost)
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointerup', onUp)
      controls.removeEventListener('change', invalidate)
      frameSelection.current = null
      controls.dispose()
      envRt?.dispose()
      pmrem?.dispose()
      scene.environment = null
      disposeOwnedObject3DResources(scene)
      renderer.renderLists.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement)
    }
  }, [organ.id, guidedStudy])

  const partNames = [...parts.keys()]
  const showPartControls = !loading && !fatal && partNames.length > 1
  const pickerLabel = organ.id === 'orbital-nerves' ? 'Pilih struktur orbita' : `Pilih struktur ${organ.label}`

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl ${
        backdrop === 'clinical-slate'
          ? 'bg-gradient-to-b from-[#1e293b] via-[#273449] to-[#172030]'
          : 'bg-gradient-to-b from-[#0d121a] via-[#131b27] to-[#0b0f17]'
      } ${tinggiClass}`}
      role="region"
      aria-label={`${organ.label} source 3D model`}
      aria-busy={loading}
    >
      <div ref={containerRef} className={guidedStudy ? 'absolute inset-x-0 top-36 bottom-24 touch-none' : 'h-full w-full touch-none'} aria-hidden="true" />

      {organ.hotspots.map((spot) => {
        const pos = layar[spot.id]
        if (!pos || loading || fatal) return null
        const aktif = selected === spot.id
        return (
          <button
            key={spot.id}
            type="button"
            onClick={() => onSelectRef.current?.(aktif ? null : spot.id)}
            style={{ left: pos.x, top: pos.y, opacity: pos.depan ? 1 : 0.35 }}
            className="absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            aria-label={spot.ta}
            aria-pressed={aktif}
          >
            <span
              aria-hidden="true"
              className={`block rounded-full border-2 border-white transition ${aktif ? 'h-5 w-5 bg-brand' : 'h-3.5 w-3.5'}`}
              style={!aktif ? { background: spot.color } : undefined}
            />
          </button>
        )
      })}

      {loading && !fatal && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" role="status" aria-live="polite">
          <div className="rounded-xl bg-black/60 px-3 py-2 text-center">
            <span className="text-xs font-semibold text-white">Loading {organ.label.toLowerCase()}…</span>
            <div className="mt-1 h-1 w-32 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
              <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round(pct * 100)}%` }} />
            </div>
          </div>
        </div>
      )}
      {fatal && (
        <div className="absolute inset-0 flex items-center justify-center p-5" role="alert">
          <p className="text-center text-xs leading-relaxed text-neutral-500">{guidedStudy ? 'Model 3D tidak tersedia. Penjelasan dan rujukan tetap tersedia di atas gambar.' : fatal}</p>
        </div>
      )}
      {showPartControls && (
        <div data-organ-part-controls="true" className={guidedStudy
          ? 'absolute inset-x-3 top-14 z-10 flex flex-wrap items-center justify-center gap-1.5 text-white'
          : organ.id === 'orbital-nerves'
          ? 'absolute inset-x-4 top-16 z-10 mx-auto flex w-2/3 max-w-xs flex-wrap items-center justify-center gap-1.5'
          : 'absolute left-3 top-14 z-10 flex max-w-[66%] flex-wrap items-center gap-1.5 rounded-xl border border-white/15 bg-black/65 p-1.5 text-white shadow-lg backdrop-blur-md'}>
          <select aria-label={pickerLabel} value={bagian} onChange={(e) => {
            setBagian(e.target.value)
            if (e.target.value === pleura) setShowPleura(true)
            if (!e.target.value) setIsolated(false)
          }} style={guidedStudy ? { width: "100%", maxWidth: 300 } : undefined} className="min-h-9 max-w-[200px] rounded-lg bg-neutral-900 px-2 text-xs text-white">
            <option value="">{pickerLabel}</option>
            {partNames.map((nama) => <option key={nama}>{nama}</option>)}
          </select>
          {bagian && (
            <button type="button" aria-pressed={isolated} onClick={() => {
                if (isolated) setShowPleura(true)
                setIsolated((v) => !v)
              }}
              className={`min-h-9 rounded-lg border px-2.5 text-[11px] font-bold transition ${isolated ? 'border-emerald-400 bg-emerald-500 text-neutral-950' : 'border-white/25 bg-white/10 text-white hover:bg-white/20'}`}>
              {isolated ? 'Tampilkan semua' : 'Isolasi'}
            </button>
          )}
          {pleura && parts.has(pleura) && !isolated && bagian !== pleura && (
            <label className="flex min-h-9 cursor-pointer items-center gap-1 text-xs">
              <input type="checkbox" checked={showPleura} className="accent-emerald-400"
                onChange={(e) => setShowPleura(e.target.checked)} />
              Pleura
            </label>
          )}
          {organ.id !== 'orbital-nerves' && (
            <label className="flex items-center gap-1.5 px-1 text-[10px] font-semibold text-white/90">
              <span>Potong</span>
              <input type="range" min={0} max={100} step={5} value={slicePct} aria-label="Potongan melintang" onChange={(e) => setSlicePct(Number(e.target.value))} className="h-2 w-16 accent-emerald-400" />
            </label>
          )}
        </div>
      )}
      {!loading && !fatal && (
        <p className={guidedStudy
          ? 'pointer-events-none absolute inset-x-1 bottom-[70px] text-center text-xs text-white'
          : BP3D_DIRECT_SA_IDS.has(organ.id)
          ? 'pointer-events-none absolute inset-x-2 bottom-20 mx-auto w-fit max-w-[92%] rounded-lg bg-black/80 px-3 py-1 text-center text-xs text-white'
          : 'pointer-events-none absolute bottom-1.5 left-0 right-0 text-center text-[10px] text-white/70'} aria-live="polite">
          {bagian || (guidedStudy ? 'Geser untuk memutar · Ketuk untuk memilih' : organ.id === 'orbital-nerves' ? 'Pilih dari daftar atau ketuk saraf' : organ.id === 'dentition' ? 'Ketuk gigi atau gusi untuk melihat namanya' : '3D ready · drag to rotate · tap a part to name it')}
        </p>
      )}
    </div>
  )
}

export default OrganModel3D
