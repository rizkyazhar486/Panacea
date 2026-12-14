import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { layarBerubah, type TitikLayar } from '../../lib/layarBerubah'
import { mulaiLoopTerjaga } from '../../lib/loopRenderTerjaga'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { body3dPixelRatio } from '../../lib/body3dQuality'
import { disposeOwnedObject3DResources } from '../../lib/bodyExposure/threeOwnedResourceDisposal'
import { jalurModel, type OrganModel } from '../../lib/organModels'
import { namaBagianAtlas } from '../../domains/body-exposure/engine/namaBagianAtlas'
import { selubungAtlas } from '../../domains/body-exposure/engine/selubungAtlas'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

function rapikanPermukaan(mesh: THREE.Mesh) {
  const awal = mesh.geometry
  if (!awal?.isBufferGeometry) return
  let geom = awal
  try {
    const las = mergeVertices(awal, 1e-4)
    if (las !== awal) {
      mesh.geometry = las
      awal.dispose()
      geom = las
    }
  } catch {
    geom = awal
  }
  geom.computeVertexNormals()
  const nama = String(mesh.userData.originalName || mesh.name || '')
  if (!selubungAtlas(nama)) return
  const daftar = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  for (const mat of daftar) {
    const m = mat as THREE.MeshStandardMaterial
    if (!m || !('opacity' in m)) continue
    m.transparent = true
    m.opacity = 0.22
    m.depthWrite = false
    m.polygonOffset = true
    m.polygonOffsetFactor = 1
    m.polygonOffsetUnits = 1
    m.needsUpdate = true
  }
}

function labelOrbita(obj?: THREE.Object3D): string {
  if (!obj) return ''
  const { originalName, inferredSide, sourceId } = obj.userData
  if (!inferredSide) return originalName
  const sisi = inferredSide === 'left' ? 'Kiri' : inferredSide === 'right' ? 'Kanan' : 'Tidak diketahui'
  return `${sisi} (inferensi) · ${originalName} · ${sourceId}`
}

function namaBagianKena(obj: THREE.Object3D | null): string {
  let cur = obj
  while (cur) {
    const nama = namaBagianAtlas(String(cur.userData.originalName || cur.name || ''))
    if (nama) return nama
    cur = cur.parent
  }
  return ''
}

// Penampil satu organ dari dekat. Nama bagian datang dari ketukan pada mesh.

interface Props {
  organ: OrganModel
  /** Hotspot yang sedang dipilih, kalau ada. */
  selected?: string | null
  onSelect?: (hotspotId: string | null) => void
  /** Tinggi wadah. Dossier memakai 300px; viewer atlas memakai tinggi panggung. */
  tinggiClass?: string
}

export function OrganModel3D({ organ, selected, onSelect, tinggiClass = 'h-[300px]' }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [loading, setLoading] = useState(true)
  const [pct, setPct] = useState(0)
  const [fatal, setFatal] = useState('')
  // Posisi layar tiap hotspot, dihitung ulang tiap frame. Titiknya digambar
  // sebagai HTML di atas kanvas, bukan sebagai objek 3D: teksnya jadi tetap
  // tajam, bisa dibaca pembaca layar, dan sasaran sentuhnya cukup besar di
  // ponsel tanpa ikut membesar saat model diperbesar.
  const [layar, setLayar] = useState<Record<string, { x: number; y: number; depan: boolean }>>({})
  const [bagian, setBagian] = useState('')
  const [saraf, setSaraf] = useState<Map<string, THREE.MeshStandardMaterial>>(new Map())
  useEffect(() => {
    saraf.forEach((material, nama) => {
      material.color.copy(material.userData.warnaAsal)
      if (nama === bagian) material.color.setHex(0xff3814)
      material.emissive.setHex(nama === bagian ? 0xab1600 : 0)
    })
  }, [bagian, saraf])
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // Ganti organ memakai ulang komponen yang sama: tanpa reset ini status
    // "selesai" organ sebelumnya bocor ke organ berikutnya.
    setLoading(true)
    setPct(0)
    setFatal('')
    setBagian('')
    setSaraf(new Map())

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100)
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      setFatal('This device could not start 3D graphics (WebGL).')
      setLoading(false)
      return
    }
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    // Penanda kanvas supaya gerbang browser bisa memeriksa TEPAT panel ini di
    // halaman yang memuat beberapa kanvas sekaligus.
    renderer.domElement.dataset.organModel3d = 'true'
    // Kanvas hanya gambar; ketergunaan ada di wadah berlabel dan titik HTML-nya.
    renderer.domElement.setAttribute('aria-hidden', 'true')
    container.appendChild(renderer.domElement)

    scene.add(new THREE.AmbientLight(0xffffff, 0.9))
    const key = new THREE.DirectionalLight(0xffffff, 1.1)
    key.position.set(2, 3, 4)
    scene.add(key)
    const rim = new THREE.DirectionalLight(0xffffff, 0.4)
    rim.position.set(-3, 1, -3)
    scene.add(rim)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    controls.enableDamping = true
    controls.autoRotate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    controls.autoRotateSpeed = 0.7

    const resize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      if (w < 2 || h < 2) return
      // Resolusi dibatasi kebijakan bersama (DPR dan anggaran piksel), bukan
      // devicePixelRatio mentah: ponsel 3x tidak perlu menggambar 9x piksel.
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
        // Berkas bisa selesai terurai SETELAH komponen dilepas; adegan yang
        // sudah tidak dipasang itu harus dibuang di sini, tak ada yang lain akan.
        if (disposed) {
          disposeOwnedObject3DResources(gltf.scene)
          return
        }
        group = gltf.scene
        const nodes = gltf.parser.json.nodes as Array<{ name?: string }> | undefined
        if (nodes) {
          gltf.scene.traverse((obj) => {
            const assoc = gltf.parser.associations.get(obj) as { nodes?: number } | undefined
            const nodeIndex = assoc?.nodes
            if (nodeIndex !== undefined && nodes[nodeIndex]?.name) {
              obj.userData.originalName = nodes[nodeIndex].name
            }
          })
        }
        const pilihan = new Map<string, THREE.MeshStandardMaterial>()
        group.traverse((obj) => {
          const mesh = obj as THREE.Mesh
          if (!mesh.isMesh) return
          if (organ.id !== 'orbital-nerves') return rapikanPermukaan(mesh)
          // Pertahankan titik cabang kecil tanpa penggabungan vertex.
          mesh.geometry.computeVertexNormals()
          if (mesh.material instanceof THREE.MeshStandardMaterial) {
            const material = mesh.material.clone()
            material.userData.warnaAsal = material.color.clone()
            mesh.material = material
            pilihan.set(labelOrbita(mesh), material)
          }
        })
        if (pilihan.size) setSaraf(pilihan)
        // Model dinormalkan ke ukuran & titik pusat yang sama, karena berkas
        // aslinya tidak sepakat soal skala — tanpa ini ginjal bisa datang
        // sebesar otak.
        const box = new THREE.Box3().setFromObject(group)
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const fit = organ.id === 'dentition' || organ.id === 'orbital-nerves' ? 2.3 * Math.min(1, camera.aspect) : 2.6
        const skala = fit / Math.max(size.x, size.y, size.z, 0.001)
        group.scale.setScalar(skala)
        group.position.set(-center.x * skala, -center.y * skala, -center.z * skala)
        scene.add(group)
        camera.position.set(0, 0.4, 4.6)
        controls.target.set(0, 0, 0)
        controls.update()
        // Jumlah mesh yang benar-benar masuk ke adegan. Inilah yang membedakan
        // "berkas terunduh" dari "model tergambar": unduhan berstatus 200 lalu
        // ditolak pemuat memberi nol di sini, tanpa satu pun galat jaringan.
        let jumlahMesh = 0
        group.traverse((o) => { if ((o as THREE.Mesh).isMesh) jumlahMesh += 1 })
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

    // Berhenti berputar begitu pengguna menyentuh — memutar sendiri itu
    // undangan, bukan sesuatu yang harus dilawan saat orang mau mengarahkan.
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let tekan: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      controls.autoRotate = false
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
      const kena = raycaster.intersectObject(group, true).find((h) => (h.object as THREE.Mesh).isMesh)
      setBagian(organ.id === 'orbital-nerves'
        ? labelOrbita(kena?.object)
        : namaBagianKena(kena?.object ?? null))
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)

    const v = new THREE.Vector3()
    let layarTerakhir: TitikLayar | null = null
    function animate() {
      controls.update()
      renderer.render(scene, camera)
      // Proyeksikan tiap hotspot ke koordinat layar.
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
            // Titik di sisi belakang organ diredupkan supaya tidak tampak
            // mengambang di depan padahal ada di baliknya.
            depan: jarakKamera < camera.position.length() + 0.4,
          }
        }
        if (layarBerubah(layarTerakhir, next)) { layarTerakhir = next; setLayar(next) }
      }
    }
    // OrbitControls' dolly helpers are not a reliable public camera-command API.
    // Move the perspective camera along its target ray, preserving OrbitControls limits.
    const zoomCamera = (factor: number) => {
      const offset = camera.position.clone().sub(controls.target)
      const previous = offset.length()
      if (!Number.isFinite(previous) || previous <= 0) return
      const next = THREE.MathUtils.clamp(previous * factor, controls.minDistance, controls.maxDistance)
      camera.position.copy(controls.target).addScaledVector(offset, next / previous)
      controls.update()
    }
    const onCameraCommand = (e: Event) => {
      const custom = e as CustomEvent<{ action?: string }>
      const action = custom.detail?.action
      if (!action || !['zoomIn', 'zoomOut', 'reset', 'front', 'back'].includes(action)) return
      controls.autoRotate = false
      if (action === 'zoomIn') {
        zoomCamera(1 / 1.2)
      } else if (action === 'zoomOut') {
        zoomCamera(1.2)
      } else if (action === 'reset') {
        camera.position.set(0, 0.4, 4.6)
        controls.target.set(0, 0, 0)
        controls.update()
      } else if (action === 'front') {
        const dist = camera.position.distanceTo(controls.target)
        camera.position.set(0, 0.2, dist)
        controls.update()
      } else if (action === 'back') {
        const dist = camera.position.distanceTo(controls.target)
        camera.position.set(0, 0.2, -dist)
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
      controls.dispose()
      // Geometri, material, dan tekstur milik adegan ini dilepas dari GPU,
      // lalu konteksnya dilepas eksplisit: tanpa itu, membuka banyak organ
      // berturut-turut menghabiskan batas konteks WebGL peramban.
      disposeOwnedObject3DResources(scene)
      renderer.renderLists.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement)
    }
  }, [organ])

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl bg-gradient-to-b from-neutral-100 to-neutral-200 dark:from-neutral-900 dark:to-neutral-950 ${tinggiClass}`}
      role="region"
      aria-label={`${organ.label} source 3D model`}
      aria-busy={loading}
    >
      <div ref={containerRef} className="h-full w-full touch-none" aria-hidden="true" />

      {organ.hotspots.map((spot) => {
        const pos = layar[spot.id]
        if (!pos || loading || fatal) return null
        const aktif = selected === spot.id
        return (
          // Sasaran sentuh 44 px; penanda yang terlihat tetap kecil di dalamnya.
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
          <p className="text-center text-xs leading-relaxed text-neutral-500">{fatal}</p>
        </div>
      )}
      {!loading && !fatal && organ.id === 'orbital-nerves' && (
        <select aria-label="Pilih struktur orbita" value={bagian} onChange={e => setBagian(e.target.value)}
          className="absolute inset-x-4 top-16 mx-auto min-h-11 w-2/3 max-w-xs rounded-lg bg-neutral-900 px-2 text-xs text-white">
          <option value="">Pilih struktur orbita</option>
          {[...saraf.keys()].map(nama => <option key={nama}>{nama}</option>)}
        </select>
      )}
      {!loading && !fatal && (
        <p className={organ.id === 'dentition' || organ.id === 'orbital-nerves'
            ? 'pointer-events-none absolute inset-x-2 bottom-20 mx-auto w-fit max-w-[92%] rounded-lg bg-black/80 px-3 py-1 text-center text-xs text-white'
            : 'pointer-events-none absolute bottom-1.5 left-0 right-0 text-center text-[10px] text-neutral-500'} aria-live="polite">
          {bagian || (organ.id === 'orbital-nerves' ? 'Pilih dari daftar atau ketuk saraf' : organ.id === 'dentition' ? 'Ketuk gigi atau gusi untuk melihat namanya' : '3D ready · drag to rotate · tap a part to name it')}
        </p>
      )}
    </div>
  )
}

export default OrganModel3D
