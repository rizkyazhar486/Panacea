// Viewer for the levels below the body: a real electron-microscopy mesh (tissue, cell, organelle) or a real
// crystal structure drawn atom by atom (molecule, atom). It satisfies the domain's ScaleViewerProps contract.
//
// It is meant to be handled, not watched: point at a part to read what it is, tap to select it (the camera flies
// to it and a ring marks it), steer from the overview map in the corner, and use the moves on hotkeys — Q isolate,
// W slice, E pull apart, R reset — with
// the rotation carrying on under its own inertia, plus D to measure between two tapped points. Every label and
// every distance it shows is read from the specimen file; the moves change only the view.

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { buatRendererAman } from '../../lib/rendererAman'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { classOfNode, classStyle } from '../../domains/body-exposure/engine/scale/regionSpecimens.ts'
import { ikatanKovalen, keterbenaman } from '../../lib/molekul/ikatan.ts'
import { residuStandar } from '../../lib/molekul/struktur.ts'
import {
  ABILITIES, abilityForKey, declaredUnit, describeAtom, explodeOffset, formatDistance, formatSize, groupResidues, partName,
  residueKey, toggleSpecimenPointerTool, type AbilityId, type AtomRecord, type LengthUnit, type SpecimenPointerTool,
} from '../../domains/body-exposure/engine/scale/specimenParts.ts'
import type { ScaleViewerProps } from '../../domains/body-exposure/engine/scale/scaleViewerContract.ts'
import { frameInStrip } from '../../domains/body-exposure/engine/scale/stageClearance.ts'

interface MoleculeFile extends AtomRecord { xyz: number[] }
interface ElementFile { elements: Record<string, { cpk: string; radiusPm: number | null; name?: string }> }

/** Distinct, colour-blind-separable hues for protein chains (A, B, C, …), reused in order. */
const CHAIN_COLOURS = ['#4e9bd6', '#e8743b', '#56b881', '#c86bc4', '#e6c34a', '#7fd0e0', '#d65a5a', '#9a8be0']
/** Atoms the element file does not list fall back to this grey and a carbon-sized radius. */
const FALLBACK = { cpk: '#b0b0b0', radiusPm: 170 }
/** Ball-and-stick at the atom level: each ball is this share of the van der Waals radius; sticks are this thick (Å). */
const BALL = 0.26
const STICK = 0.15
/**
 * How far a fully buried atom darkens, read from how many atoms surround it (a depth cue like ambient occlusion,
 * not a measurement). Strong for the space-filling molecule, where it carries the shape; light for ball-and-stick.
 */
const BURIED_FILLED = 0.6
const BURIED_STICKS = 0.3
/** Above this many atoms the spheres use a coarser mesh, so a phone keeps turning a whole protein smoothly. */
const FINE_SPHERE_LIMIT = 2500
const UP = new THREE.Vector3(0, 1, 0)
const LIVE = '#00d48a'
/** How far parts travel when pulled apart, as a share of their distance from the centre. */
const EXPLODE_MESH = 0.55
const EXPLODE_ATOMS = 0.9
/** Side of the overview map in the bottom-left corner, in CSS pixels, and its inset from the edges. */
const MINI = 104
const MINI_INSET = 12
/** Overview markers live on their own layer, so the main view never draws them and picking never hits them. */
const MAP_LAYER = 1

let elementsCache: Promise<ElementFile> | null = null
function loadElements(): Promise<ElementFile> {
  elementsCache ??= fetch('/scale/elements.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<ElementFile> })
  return elementsCache
}

/** Something the hand can grab: one segmented object, or one residue. */
interface Pick { key: string; title: string; detail: string; centre: THREE.Vector3; radius: number }
/** One end of a measurement: an atom centre, or a point on a segmented surface. */
interface Mark { point: THREE.Vector3; label: string }
/** Hits the slice has cut away are not there to touch. */
type Keep = (point: THREE.Vector3) => boolean

/** A loaded specimen with everything the moves need; built once per specimen. */
interface Specimen {
  root: THREE.Object3D
  materials: THREE.Material[]
  pickAt(raycaster: THREE.Raycaster, keep: Keep): Pick | null
  /** Where a measurement lands: snapped to the atom centre, or the exact surface point. */
  pointAt(raycaster: THREE.Raycaster, keep: Keep): Mark | null
  /** The unit the file's coordinates are in; null means the file does not say, so nothing is measured. */
  unit: LengthUnit | null
  /** Where a part is now (it moves when the specimen is pulled apart). */
  centreOf(key: string): THREE.Vector3 | null
  /** Light the hovered and selected parts. */
  highlight(hover: string | null, selected: string | null): void
  /** Hidden legend classes, isolation, pull-apart and parts moved by hand, applied together so they never fight. */
  layout(state: { hidden: ReadonlySet<string>; isolate: string | null; explode: number; moved: ReadonlyMap<string, THREE.Vector3> }): void
}

/**
 * The molecule level is space-filling: every atom at its full van der Waals radius, coloured by chain, with bound
 * groups that are not protein or DNA (haem, phosphate, sugars, ATP) in their element colours. The atom level is
 * ball-and-stick in element colours, a stick for every covalent bond in the deposited structure.
 */
function buildAtoms(molecule: MoleculeFile, table: ElementFile, atomStyle: ScaleViewerProps['atomStyle']): Specimen {
  const count = molecule.element.length
  const sticks = atomStyle === 'element'
  const buried = keterbenaman(molecule.xyz)
  const identity = molecule.atomName && molecule.resSeq
    ? { residue: molecule.residue, atomName: molecule.atomName, chain: molecule.chain, resSeq: molecule.resSeq, iCode: molecule.iCode }
    : undefined
  const bonds = sticks ? ikatanKovalen(molecule.element, molecule.xyz, identity) : new Uint32Array(0)
  const material = new THREE.MeshStandardMaterial({ roughness: sticks ? 0.32 : 0.55, metalness: 0 })
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, count > FINE_SPHERE_LIMIT ? 2 : 3), material, count)
  // One half-stick per bond end, each in the colour of the atom it leaves from.
  const stickMaterial = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0 })
  const stickMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), stickMaterial, bonds.length)
  const root = new THREE.Group().add(mesh, stickMesh)
  const chains = [...new Set(molecule.chain)]
  const radius = new Float32Array(count)
  const base = new Float32Array(count * 3)
  const colour = new THREE.Color()
  for (let i = 0; i < count; i++) {
    const info = table.elements[molecule.element[i]] ?? FALLBACK
    radius[i] = ((info.radiusPm ?? FALLBACK.radiusPm) / 100) * (sticks ? BALL : 1)
    const byElement = sticks || !residuStandar(molecule.residue[i])
    // Color.set already reads a hex as sRGB into the linear working space; converting again doubled the saturation.
    colour.set(byElement ? info.cpk : CHAIN_COLOURS[chains.indexOf(molecule.chain[i]) % CHAIN_COLOURS.length])
    colour.multiplyScalar(1 - (sticks ? BURIED_STICKS : BURIED_FILLED) * buried[i])
    colour.toArray(base, i * 3)
    mesh.setColorAt(i, colour)
  }
  const paintSticks = () => {
    if (!mesh.instanceColor) return
    for (let k = 0; k < bonds.length; k++) { colour.fromArray(mesh.instanceColor.array, bonds[k] * 3); stickMesh.setColorAt(k, colour) }
    if (stickMesh.instanceColor) stickMesh.instanceColor.needsUpdate = true
  }
  paintSticks()
  const residues = groupResidues(molecule)
  const centreOfAtoms = (indices: readonly number[]) => {
    const c = new THREE.Vector3()
    for (const i of indices) { c.x += molecule.xyz[i * 3]; c.y += molecule.xyz[i * 3 + 1]; c.z += molecule.xyz[i * 3 + 2] }
    return c.divideScalar(indices.length)
  }
  // The structure file is centred on its own centroid, so a chain's pull-apart direction is just its centroid.
  const chainCentre = new Map(chains.map((ch) => [ch, centreOfAtoms([...molecule.chain].flatMap((c, i) => (c === ch ? [i] : []))).toArray()]))
  const chainOffset = new Map(chains.map((ch) => [ch, [0, 0, 0] as [number, number, number]]))
  const matrix = new THREE.Matrix4()
  const placed = new Float32Array(count * 3)
  const shown = new Uint8Array(count)
  const [start, end, along, size] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const turn = new THREE.Quaternion()
  const keyOf = Array.from({ length: count }, (_, i) => residueKey(molecule, i))
  let moved: ReadonlyMap<string, THREE.Vector3> = new Map()

  const residueCentre = (key: string) => {
    const atoms = residues.get(key)
    if (!atoms) return null
    const [dx, dy, dz] = chainOffset.get(molecule.chain[atoms[0]])!
    const centre = centreOfAtoms(atoms).add(new THREE.Vector3(dx, dy, dz))
    const hand = moved.get(key)
    return hand ? centre.add(hand) : centre
  }

  const layout: Specimen['layout'] = ({ isolate, explode, moved: byHand }) => {
    moved = byHand
    const isolatedChain = isolate ? isolate.split(':')[0] : null
    for (const ch of chains) chainOffset.set(ch, explodeOffset(chainCentre.get(ch)!, [0, 0, 0], explode * EXPLODE_ATOMS))
    for (let i = 0; i < count; i++) {
      const ch = molecule.chain[i]
      const [dx, dy, dz] = chainOffset.get(ch)!
      const r = isolatedChain && ch !== isolatedChain ? 0 : radius[i]
      const hand = moved.get(keyOf[i])
      placed[i * 3] = molecule.xyz[i * 3] + dx + (hand?.x ?? 0)
      placed[i * 3 + 1] = molecule.xyz[i * 3 + 1] + dy + (hand?.y ?? 0)
      placed[i * 3 + 2] = molecule.xyz[i * 3 + 2] + dz + (hand?.z ?? 0)
      shown[i] = r > 0 ? 1 : 0
      matrix.makeScale(r, r, r).setPosition(placed[i * 3], placed[i * 3 + 1], placed[i * 3 + 2])
      mesh.setMatrixAt(i, matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    // Each half-stick runs from its atom to the middle of the bond, so it follows the atoms wherever they are moved.
    for (let k = 0; k < bonds.length; k++) {
      const from = bonds[k], to = bonds[k ^ 1] // the other end of the same bond pair
      start.fromArray(placed, from * 3)
      end.fromArray(placed, to * 3).add(start).multiplyScalar(0.5)
      along.subVectors(end, start)
      const length = along.length()
      const thick = shown[from] && shown[to] && length > 0 ? STICK : 0
      turn.setFromUnitVectors(UP, along.normalize())
      matrix.compose(start.lerp(end, 0.5), turn, size.set(thick, length, thick))
      stickMesh.setMatrixAt(k, matrix)
    }
    stickMesh.instanceMatrix.needsUpdate = true
    stickMesh.computeBoundingSphere()
  }
  layout({ hidden: new Set(), isolate: null, explode: 0, moved })

  const atomAt = (raycaster: THREE.Raycaster, keep: Keep) => {
    // Hidden (isolated-away) atoms are scaled to zero and never hit.
    const hit = raycaster.intersectObject(mesh, false).find((h) => h.instanceId !== undefined && keep(h.point))
    return hit?.instanceId ?? null
  }

  return {
    root,
    materials: [material, stickMaterial],
    unit: 'Å',
    pickAt(raycaster, keep) {
      const i = atomAt(raycaster, keep)
      if (i === null) return null
      const key = residueKey(molecule, i)
      const atoms = residues.get(key) ?? [i]
      const { title, detail } = describeAtom(molecule, i, table.elements[molecule.element[i]]?.name ?? molecule.element[i])
      let reach = 0
      const c = residueCentre(key)!
      for (const a of atoms) reach = Math.max(reach, Math.hypot(molecule.xyz[a * 3] - c.x, molecule.xyz[a * 3 + 1] - c.y, molecule.xyz[a * 3 + 2] - c.z))
      return { key, title, detail: `${detail} · ${atoms.length} atoms in this residue`, centre: c, radius: Math.max(reach + radius[i], 2) }
    },
    pointAt(raycaster, keep) {
      const i = atomAt(raycaster, keep)
      if (i === null) return null
      const [dx, dy, dz] = chainOffset.get(molecule.chain[i])!
      return {
        point: new THREE.Vector3(molecule.xyz[i * 3] + dx, molecule.xyz[i * 3 + 1] + dy, molecule.xyz[i * 3 + 2] + dz),
        label: `${molecule.atomName?.[i] ?? molecule.element[i]} · ${describeAtom(molecule, i, '').title}`,
      }
    },
    centreOf: residueCentre,
    highlight(hover, selected) {
      // With a residue selected the rest of the structure steps back, so the eye lands on what the hand holds.
      const dim = selected ? 0.3 : 1
      for (let i = 0; i < count; i++) { colour.fromArray(base, i * 3).multiplyScalar(dim); mesh.setColorAt(i, colour) }
      const white = new THREE.Color(1, 1, 1)
      for (const [key, amount] of [[hover, 0.35], [selected, 0.6]] as const) {
        if (!key) continue
        for (const i of residues.get(key) ?? []) { colour.fromArray(base, i * 3).lerp(white, amount); mesh.setColorAt(i, colour) }
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      paintSticks()
    },
    layout,
  }
}

/**
 * A see-through part (the plasma membrane, the ER, everything stepped back behind a selection) turns opaque where it
 * is seen edge-on, the way a membrane reads in a micrograph: a crisp outline with the inside visible through it.
 */
function membraneEdge(shader: { fragmentShader: string }) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    if (diffuseColor.a < 0.999) {
      float edgeOn = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
      diffuseColor.a = mix(diffuseColor.a, 0.85, pow(edgeOn, 3.0));
    }
    #include <opaque_fragment>`)
}

/** A file in metres is drawn in millimetres: baked into the vertices, so parts, distances and offsets share one unit. */
function toMillimetres(scene: THREE.Group): THREE.Group {
  scene.traverse((node) => {
    node.position.multiplyScalar(1000)
    if (node instanceof THREE.Mesh) node.geometry.scale(1000, 1000, 1000)
  })
  return scene
}

function buildMesh(scene: THREE.Group, unit: LengthUnit | null): Specimen {
  interface Part { node: THREE.Mesh; cls: string; base: THREE.Vector3; centre: THREE.Vector3; size: THREE.Vector3; material: THREE.MeshStandardMaterial; colour: THREE.Color; opacity: number }
  const parts = new Map<string, Part>()
  const materials: THREE.Material[] = []
  scene.updateMatrixWorld(true)
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const cls = classOfNode(node.userData)
    const style = classStyle(cls) ?? { color: '#bbbbbb', opacity: 1 }
    if (!node.geometry.getAttribute('normal')) node.geometry.computeVertexNormals()
    // Soft tissue under a studio light: a faint sheen and a thin wet coat, never plastic.
    const material = new THREE.MeshPhysicalMaterial({
      color: style.color, roughness: 0.5, metalness: 0, side: THREE.DoubleSide,
      sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color(style.color).lerp(new THREE.Color(1, 1, 1), 0.5),
      clearcoat: 0.12, clearcoatRoughness: 0.45,
      transparent: style.opacity < 1, opacity: style.opacity, depthWrite: style.opacity >= 1,
    })
    material.onBeforeCompile = membraneEdge
    node.material = material
    node.userData.scaleClass = cls
    materials.push(material)
    const box = new THREE.Box3().setFromObject(node)
    parts.set(node.uuid, {
      node, cls, material, colour: new THREE.Color(style.color), opacity: style.opacity,
      base: node.position.clone(), centre: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3()),
    })
  })
  const centre = new THREE.Box3().setFromObject(scene).getCenter(new THREE.Vector3()).toArray()
  const where = (part: Part) => part.centre.clone().add(part.node.position).sub(part.base)
  const partAt = (raycaster: THREE.Raycaster, keep: Keep) => {
    const hits = raycaster.intersectObject(scene, true).filter((h) => {
      for (let o: THREE.Object3D | null = h.object; o; o = o.parent) if (!o.visible) return false
      return keep(h.point)
    })
    // A see-through membrane wraps the whole cell; it is picked only when nothing solid lies behind it.
    const hit = hits.find((h) => !((h.object as THREE.Mesh).material as THREE.Material).transparent) ?? hits[0]
    const part = hit && parts.get(hit.object.uuid)
    return part ? { part, point: hit.point } : null
  }
  const nameOf = (part: Part) => partName(part.cls, String(part.node.userData.name ?? part.node.name))

  return {
    root: scene,
    materials,
    unit,
    pickAt(raycaster, keep) {
      const part = partAt(raycaster, keep)?.part
      if (!part) return null
      return {
        key: part.node.uuid,
        title: nameOf(part),
        detail: `${formatSize([part.size.x, part.size.y, part.size.z], unit ?? undefined)} · measured bounding box`,
        centre: where(part),
        radius: part.size.length() / 2,
      }
    },
    pointAt(raycaster, keep) {
      const found = partAt(raycaster, keep)
      return found ? { point: found.point.clone(), label: `surface of ${nameOf(found.part)}` } : null
    },
    centreOf(key) {
      const part = parts.get(key)
      return part ? where(part) : null
    },
    highlight(hover, selected) {
      for (const [key, part] of parts) {
        const amount = key === selected ? 0.6 : key === hover ? 0.3 : 0
        part.material.emissive.copy(part.colour).multiplyScalar(amount)
        // With a part selected every other part turns to glass, so the selected one reads at a glance.
        const opacity = selected && key !== selected ? Math.min(part.opacity, 0.14) : part.opacity
        const transparent = opacity < 1
        if (part.material.transparent !== transparent) part.material.needsUpdate = true
        part.material.transparent = transparent
        part.material.opacity = opacity
        part.material.depthWrite = !transparent
      }
    },
    layout({ hidden, isolate, explode, moved }) {
      for (const [key, part] of parts) {
        part.node.visible = !hidden.has(part.cls) && (!isolate || key === isolate)
        const [dx, dy, dz] = explodeOffset(part.centre.toArray(), centre, explode * EXPLODE_MESH)
        part.node.position.set(part.base.x + dx, part.base.y + dy, part.base.z + dz)
        const hand = moved.get(key)
        if (hand) part.node.position.add(hand)
      }
    },
  }
}

const easeOut = (t: number) => 1 - (1 - t) ** 3

/** What the HUD shows, mirrored from the scene. */
interface Hud {
  hover: { key: string; title: string; detail: string; x: number; y: number } | null
  selected: { key: string; title: string; detail: string } | null
  active: { isolate: boolean; slice: boolean; explode: boolean; measure: boolean; grab: boolean }
  slice: number
  /** The two ends and the distance between them, once both are placed. */
  measure: { from: string | null; to: string | null; distance: string | null }
  cast: AbilityId | 'map' | null
  notice: string | null
}

const NO_MEASURE: Hud['measure'] = { from: null, to: null, distance: null }
const EMPTY_HUD: Hud = {
  hover: null, selected: null, active: { isolate: false, slice: false, explode: false, measure: false, grab: false }, slice: 0.5,
  measure: NO_MEASURE, cast: null, notice: null,
}

interface Controller {
  cast(id: AbilityId): void
  /** Tap on the overview map, in its own normalised coordinates (-1…1): the view travels there. */
  mapTap(x: number, y: number): void
  setSlice(t: number): void
  clear(): void
}

export function ScaleViewer({ specimen, atomStyle, hiddenClasses, clearance }: ScaleViewerProps) {
  const coverLeft = clearance?.left ?? 0
  const coverRight = clearance?.right ?? 0
  const hostRef = useRef<HTMLDivElement | null>(null)
  const hiddenRef = useRef(hiddenClasses)
  const relayout = useRef<(() => void) | null>(null)
  const controller = useRef<Controller | null>(null)
  const rulerRef = useRef<SVGSVGElement | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed' | 'no-webgl'>('loading')
  const [hud, setHud] = useState<Hud>(EMPTY_HUD)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let disposed = false
    setStatus('loading')
    setHud(EMPTY_HUD)
    const renderer = buatRendererAman({ antialias: true, alpha: true })
    if (!renderer) {
      setStatus('no-webgl')
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    // Neutral tone mapping keeps the CPK and chain colours true while the highlights roll off softly.
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.localClippingEnabled = true
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.touchAction = 'none'
    renderer.domElement.style.cursor = 'grab'
    host.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    // A procedural studio room gives every surface soft image-based light and reflections, with no file to download.
    const pmrem = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    const studio = pmrem.fromScene(room, 0.04).texture
    room.dispose()
    pmrem.dispose()
    scene.environment = studio
    scene.environmentIntensity = 0.8
    scene.add(new THREE.HemisphereLight(0xffffff, 0x2a3440, 0.6))
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.7)
    scene.add(keyLight)
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 10000)
    const controls = new OrbitControls(camera, renderer.domElement)
    // Inertia: the specimen keeps turning a moment after the hand lets go.
    controls.enableDamping = true
    controls.dampingFactor = 0.075
    controls.rotateSpeed = 0.9

    // The selection ring faces the camera and breathes, the way a game marks the unit you control.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.955, 1, 96),
      new THREE.MeshBasicMaterial({ color: LIVE, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }),
    )
    ring.renderOrder = 999
    ring.visible = false
    scene.add(ring)

    // The overview map: a fixed top-down view of the whole specimen with a dot where the view is looking and a short
    // line pointing back toward the camera — the minimap of a game, drawn into a corner of the same canvas.
    const mapCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10000)
    mapCamera.layers.enable(MAP_LAYER)
    const eyeMarker = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }))
    const lookMarker = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: LIVE, depthTest: false }))
    const sightLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false }))
    for (const marker of [eyeMarker, lookMarker, sightLine]) { marker.layers.set(MAP_LAYER); marker.renderOrder = 1000; scene.add(marker) }

    const slicePlane = new THREE.Plane()
    const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let built: Specimen | null = null
    let home: { position: THREE.Vector3; target: THREE.Vector3 } | null = null
    let bounds = new THREE.Sphere()
    let hover: Pick | null = null
    let selected: Pick | null = null
    let isolate = false
    let sliceOn = false
    let sliceT = 0.5
    let explodeTarget = 0
    let explodeNow = 0
    let pointerTool: SpecimenPointerTool | null = null
    /** Parts the hand has dragged away from where the file puts them, by key. */
    const moved = new Map<string, THREE.Vector3>()
    let drag: { pointerId: number; key: string; plane: THREE.Plane; from: THREE.Vector3; start: THREE.Vector3 } | null = null
    let down: { pointerId: number; x: number; y: number; t: number } | null = null
    const canvas = renderer.domElement
    const finishDrag = (pointerId: number) => {
      if (drag?.pointerId !== pointerId) return false
      drag = null
      down = null
      controls.enabled = true
      canvas.style.cursor = hover ? 'pointer' : 'grab'
      return true
    }
    const stopDrag = () => {
      if (!drag) return
      const { pointerId } = drag
      finishDrag(pointerId)
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId)
    }
    let marks: Mark[] = []
    let dirty = true
    let pointerDirty = false
    let pointerIn = false
    let pointerClient = { x: 0, y: 0 }
    let tween: { from: [THREE.Vector3, THREE.Vector3]; to: [THREE.Vector3, THREE.Vector3]; start: number; ms: number } | null = null
    let castTimer = 0
    let noticeTimer = 0

    const sync = (patch: Partial<Hud> = {}) => {
      if (disposed) return
      setHud((h) => ({
        ...h,
        selected: selected && { key: selected.key, title: selected.title, detail: selected.detail },
        active: { isolate, slice: sliceOn, explode: explodeTarget > 0, measure: pointerTool === 'measure', grab: pointerTool === 'grab' },
        slice: sliceT,
        measure: measureNow(),
        ...patch,
      }))
    }
    const notice = (text: string) => {
      window.clearTimeout(noticeTimer)
      sync({ notice: text })
      noticeTimer = window.setTimeout(() => sync({ notice: null }), 1600)
    }
    const flash = (id: AbilityId | 'map') => {
      window.clearTimeout(castTimer)
      sync({ cast: id })
      castTimer = window.setTimeout(() => sync({ cast: null }), 420)
    }

    const measureNow = (): Hud['measure'] => {
      if (pointerTool !== 'measure') return NO_MEASURE
      const [a, b] = marks
      const unit = built?.unit
      return { from: a?.label ?? null, to: b?.label ?? null, distance: a && b && unit ? formatDistance(a.point.distanceTo(b.point), unit) : null }
    }

    const applyLayout = () => {
      built?.layout({ hidden: hiddenRef.current, isolate: isolate && selected ? selected.key : null, explode: explodeNow, moved })
      if (selected) selected.centre = built?.centreOf(selected.key) ?? selected.centre
      dirty = true
    }
    relayout.current = applyLayout

    const applySlice = () => {
      for (const m of built?.materials ?? []) { m.clippingPlanes = sliceOn ? [slicePlane] : null; m.needsUpdate = true }
      if (sliceOn) {
        // Cut across the line of sight: everything nearer the camera than the cut is removed.
        // The cut sweeps through what the camera is looking at: the selected part, or the whole specimen.
        const normal = new THREE.Vector3().subVectors(controls.target, camera.position).normalize()
        const centre = selected ? selected.centre : bounds.center
        const reach = selected ? selected.radius : bounds.radius
        slicePlane.setFromNormalAndCoplanarPoint(normal, centre.clone().addScaledVector(normal, (sliceT - 0.5) * 2 * reach))
      }
      dirty = true
    }

    const flyTo = (target: THREE.Vector3, distance: number, ms = 480) => {
      const direction = new THREE.Vector3().subVectors(camera.position, controls.target).normalize()
      tween = { from: [camera.position.clone(), controls.target.clone()], to: [target.clone().addScaledVector(direction, distance), target.clone()], start: performance.now(), ms: reduceMotion ? 1 : ms }
    }

    const select = (pick: Pick | null, fly = true) => {
      selected = pick
      if (!pick && isolate) { isolate = false; applyLayout() }
      built?.highlight(hover?.key ?? null, selected?.key ?? null)
      ring.visible = !!pick
      if (pick && fly) flyTo(pick.centre, Math.max(pick.radius * 1.5 / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)), controls.minDistance * 1.2))
      if (sliceOn) applySlice()
      dirty = true
      sync()
    }

    const cast = (id: AbilityId) => {
      if (!built) return
      flash(id)
      if (id === 'isolate') {
        if (!selected) { notice('Tap a part first, then isolate it'); return }
        isolate = !isolate
        applyLayout()
      } else if (id === 'slice') {
        sliceOn = !sliceOn
        applySlice()
      } else if (id === 'explode') {
        explodeTarget = explodeTarget > 0 ? 0 : 1
        // A pulled-apart specimen has moved parts, so a distance read from it would be false.
        if (explodeTarget > 0 && pointerTool === 'measure') { pointerTool = null; marks = []; dirty = true }
      } else if (id === 'grab' || id === 'measure') {
        const next = toggleSpecimenPointerTool(pointerTool, id)
        if (next === 'measure') {
          if (!built.unit) { notice('This file does not state its unit, so it is not measured'); return }
          // A part moved by hand is no longer where the file puts it, so a distance to it would be false.
          if (moved.size) { notice('Parts have been moved — press R to put them back, then measure'); return }
          explodeTarget = 0
          notice('Tap two points to measure between them')
        } else if (next === 'grab') {
          notice('Drag a part to move it; R puts everything back')
        }
        stopDrag()
        pointerTool = next
        marks = []
        dirty = true
      } else {
        stopDrag()
        pointerTool = null
        marks = []
        moved.clear()
        applyLayout()
        isolate = false
        sliceOn = false
        explodeTarget = 0
        applySlice()
        select(null)
        if (home) tween = { from: [camera.position.clone(), controls.target.clone()], to: [home.position.clone(), home.target.clone()], start: performance.now(), ms: 520 }
      }
      sync()
    }
    controller.current = {
      cast,
      setSlice(t) { sliceT = t; sliceOn = true; applySlice(); sync() },
      clear() { select(null) },
      mapTap(x, y) {
        if (!built) return
        raycaster.setFromCamera(new THREE.Vector2(x, y), mapCamera)
        const spot = built.pointAt(raycaster, keep)
        if (!spot) return
        flyTo(spot.point, camera.position.distanceTo(controls.target), 520)
        flash('map')
      },
    }

    const renderMap = () => {
      const w = host.clientWidth, h = host.clientHeight
      if (!home || w < MINI * 2.5 || h < MINI * 2.5) return
      const r = bounds.radius * 0.05
      const back = new THREE.Vector3().subVectors(camera.position, controls.target).setLength(bounds.radius * 0.45)
      eyeMarker.position.copy(controls.target).add(back); eyeMarker.scale.setScalar(r * 0.7)
      lookMarker.position.copy(controls.target); lookMarker.scale.setScalar(r)
      sightLine.geometry.setFromPoints([eyeMarker.position, controls.target])
      renderer.setScissorTest(true)
      renderer.setScissor(MINI_INSET, MINI_INSET, MINI, MINI)
      renderer.setViewport(MINI_INSET, MINI_INSET, MINI, MINI)
      renderer.setClearColor(0x081018, 0.92)
      // autoClear paints the map's backdrop inside the scissor before drawing.
      renderer.render(scene, mapCamera)
      renderer.setClearColor(0x000000, 0)
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, w, h)
    }
    const render = () => { keyLight.position.copy(camera.position); renderer.render(scene, camera); renderMap(); drawRuler() }
    const resize = () => {
      const w = host.clientWidth || 1, h = host.clientHeight || 1
      renderer.setSize(w, h, false)
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      camera.aspect = w / h
      const frame = frameInStrip(w, h, { left: coverLeft, right: coverRight })
      camera.zoom = frame.zoom
      if (frame.shiftX) camera.setViewOffset(w, h, -frame.shiftX, 0, w, h)
      else camera.clearViewOffset()
      camera.updateProjectionMatrix()
      dirty = true
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(host)
    resize()

    const keep: Keep = (point) => !sliceOn || slicePlane.distanceToPoint(point) >= 0
    const pickAtPointer = () => {
      if (!built) return null
      raycaster.setFromCamera(pointer, camera)
      return built.pickAt(raycaster, keep)
    }
    const placeMark = () => {
      if (!built || explodeNow !== 0 || moved.size > 0) return
      raycaster.setFromCamera(pointer, camera)
      const mark = built.pointAt(raycaster, keep)
      if (!mark) return
      // A third tap starts a new measurement.
      marks = marks.length >= 2 ? [mark] : [...marks, mark]
      dirty = true
      sync()
    }
    const projected = new THREE.Vector3()
    const toScreen = (point: THREE.Vector3) => {
      projected.copy(point).project(camera)
      const w = host.clientWidth, h = host.clientHeight
      return { x: (projected.x + 1) / 2 * w, y: (1 - projected.y) / 2 * h, front: projected.z < 1 }
    }
    // The ruler is drawn over the canvas, so its ends and line stay crisp at any zoom.
    const drawRuler = () => {
      const svg = rulerRef.current
      if (!svg) return
      const ends = pointerTool === 'measure' ? marks.map((m) => toScreen(m.point)) : []
      svg.style.display = ends.length ? 'block' : 'none'
      ends.forEach((e, i) => {
        const dot = svg.children[1 + i] as SVGCircleElement
        dot.setAttribute('cx', String(e.x)); dot.setAttribute('cy', String(e.y))
        dot.style.display = e.front ? '' : 'none'
      })
      for (let i = ends.length; i < 2; i++) (svg.children[1 + i] as SVGCircleElement).style.display = 'none'
      const line = svg.children[0] as SVGLineElement
      line.style.display = ends.length === 2 ? '' : 'none'
      if (ends.length === 2) {
        line.setAttribute('x1', String(ends[0].x)); line.setAttribute('y1', String(ends[0].y))
        line.setAttribute('x2', String(ends[1].x)); line.setAttribute('y2', String(ends[1].y))
      }
    }
    const setPointer = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
      pointerClient = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }
    // Grab: a press on a part takes it instead of the view. This listener runs in the capture phase, before the orbit
    // controls see the press, so switching them off here stops the view from turning under the drag.
    const onGrabDown = (event: PointerEvent) => {
      if (pointerTool !== 'grab' || !built || drag || !event.isPrimary || event.button !== 0) return
      setPointer(event)
      const pick = pickAtPointer()
      if (!pick) return
      controls.enabled = false
      if (pick.key !== selected?.key) select(pick, false)
      const normal = camera.getWorldDirection(new THREE.Vector3())
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, pick.centre)
      raycaster.setFromCamera(pointer, camera)
      const start = raycaster.ray.intersectPlane(plane, new THREE.Vector3()) ?? pick.centre.clone()
      drag = { pointerId: event.pointerId, key: pick.key, plane, from: (moved.get(pick.key) ?? new THREE.Vector3()).clone(), start }
      canvas.setPointerCapture(event.pointerId)
      canvas.style.cursor = 'grabbing'
    }
    const onMove = (event: PointerEvent) => {
      setPointer(event)
      if (drag) {
        if (event.pointerId !== drag.pointerId) return
        raycaster.setFromCamera(pointer, camera)
        const at = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3())
        if (at) { moved.set(drag.key, drag.from.clone().add(at.sub(drag.start))); applyLayout() }
        return
      }
      if (event.pointerType === 'mouse' && !down) { pointerIn = true; pointerDirty = true }
    }
    const onDown = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return
      down = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now() }
      canvas.style.cursor = 'grabbing'
    }
    const onUp = (event: PointerEvent) => {
      if (finishDrag(event.pointerId) || down?.pointerId !== event.pointerId) return
      canvas.style.cursor = hover ? 'pointer' : 'grab'
      const travel = Math.hypot(event.clientX - down.x, event.clientY - down.y)
      const quick = performance.now() - down.t < 450
      down = null
      if (travel > 6 || !quick) return
      setPointer(event)
      if (pointerTool === 'measure') { placeMark(); return }
      const pick = pickAtPointer()
      // Tapping empty space clears the selection; tapping the selected part again keeps it.
      if (!pick) { if (selected) select(null); return }
      if (pick.key !== selected?.key) select(pick)
    }
    const onLeave = () => { pointerIn = false; pointerDirty = true }
    const onCancel = (event: PointerEvent) => {
      if (finishDrag(event.pointerId) || down?.pointerId !== event.pointerId) return
      down = null
      canvas.style.cursor = hover ? 'pointer' : 'grab'
    }
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerdown', onGrabDown, { capture: true })
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onCancel)
    canvas.addEventListener('lostpointercapture', onCancel)
    canvas.addEventListener('pointerleave', onLeave)

    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      if (event.key === 'Escape') { if (selected) { select(null); event.preventDefault() } return }
      const ability = abilityForKey(event.key)
      if (ability) { event.preventDefault(); cast(ability.id) }
    }
    window.addEventListener('keydown', onKey)

    let raf = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (controls.update()) dirty = true
      if (tween) {
        const t = Math.min(1, (now - tween.start) / tween.ms)
        camera.position.lerpVectors(tween.from[0], tween.to[0], easeOut(t))
        controls.target.lerpVectors(tween.from[1], tween.to[1], easeOut(t))
        if (t >= 1) { tween = null; if (sliceOn) applySlice() }
        dirty = true
      }
      if (explodeNow !== explodeTarget) {
        explodeNow += (explodeTarget - explodeNow) * (reduceMotion ? 1 : 0.16)
        if (Math.abs(explodeNow - explodeTarget) <= 0.002) explodeNow = explodeTarget
        const before = selected?.centre.clone()
        applyLayout()
        // The camera rides along with the selected part, so pulling the specimen apart never loses it.
        if (selected && before && !tween) {
          const shift = new THREE.Vector3().subVectors(selected.centre, before)
          camera.position.add(shift)
          controls.target.add(shift)
          if (sliceOn) applySlice()
        }
      }
      if (pointerDirty && built) {
        pointerDirty = false
        const pick = pointerIn ? pickAtPointer() : null
        if (pick?.key !== hover?.key) {
          hover = pick
          built.highlight(hover?.key ?? null, selected?.key ?? null)
          renderer.domElement.style.cursor = hover ? 'pointer' : 'grab'
          dirty = true
        }
        sync({ hover: hover ? { key: hover.key, title: hover.title, detail: hover.detail, ...pointerClient } : null })
      }
      if (ring.visible && selected) {
        ring.position.copy(selected.centre)
        ring.quaternion.copy(camera.quaternion)
        ring.scale.setScalar(selected.radius * 1.08 * (1 + (reduceMotion ? 0 : 0.04 * Math.sin(now / 260))))
        dirty = true
      }
      if (dirty) { dirty = false; render() }
    }
    raf = requestAnimationFrame(loop)

    const build = specimen.kind === 'atoms'
      ? Promise.all([
        fetch(specimen.url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<MoleculeFile> }),
        loadElements(),
      ]).then(([molecule, table]) => buildAtoms(molecule, table, atomStyle))
      : new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(specimen.url).then((gltf) => (specimen.fileUnit === 'metre'
        ? buildMesh(toMillimetres(gltf.scene), 'mm')
        : buildMesh(gltf.scene, declaredUnit(gltf.scene.userData))))
    build.then((loaded) => {
      if (disposed) return
      built = loaded
      scene.add(loaded.root)
      applyLayout()
      bounds = new THREE.Box3().setFromObject(loaded.root).getBoundingSphere(new THREE.Sphere())
      const distance = bounds.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.05
      camera.near = distance / 200
      camera.far = distance * 10
      camera.position.copy(bounds.center).add(new THREE.Vector3(0.35, 0.45, 1).normalize().multiplyScalar(distance))
      camera.updateProjectionMatrix()
      controls.target.copy(bounds.center)
      controls.minDistance = bounds.radius * 0.08
      controls.maxDistance = distance * 4
      controls.update()
      home = { position: camera.position.clone(), target: controls.target.clone() }
      // Straight down, framing the whole specimen with a little margin.
      const half = bounds.radius * 1.0
      Object.assign(mapCamera, { left: -half, right: half, top: half, bottom: -half, near: distance / 200, far: distance * 10 })
      mapCamera.position.copy(bounds.center).add(new THREE.Vector3(0, distance, 0))
      mapCamera.up.set(0, 0, -1)
      mapCamera.lookAt(bounds.center)
      mapCamera.updateProjectionMatrix()
      dirty = true
      setStatus('ready')
    }).catch(() => { if (!disposed) setStatus('failed') })

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      window.clearTimeout(castTimer)
      window.clearTimeout(noticeTimer)
      window.removeEventListener('keydown', onKey)
      observer?.disconnect()
      controls.dispose()
      scene.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry.dispose()
          for (const m of [node.material].flat()) m.dispose()
        }
      })
      studio.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      relayout.current = null
      controller.current = null
    }
  }, [specimen.url, specimen.kind, specimen.fileUnit, atomStyle, coverLeft, coverRight])

  useEffect(() => {
    hiddenRef.current = hiddenClasses
    relayout.current?.()
  }, [hiddenClasses, status])

  return (
    <div data-scale-viewer={specimen.id} data-scale-status={status} data-scale-selected={hud.selected?.title ?? ''} style={{ position: 'absolute', inset: 0 }}>
      <style>{HUD_CSS}</style>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      <svg ref={rulerRef} aria-hidden className="sv-ruler" style={{ display: 'none' }}>
        <line className="sv-ruler-line" />
        <circle r={6} className="sv-ruler-end" />
        <circle r={6} className="sv-ruler-end" />
      </svg>
      {status !== 'ready' && (
        <div role={status === 'loading' ? 'status' : 'alert'} style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center', fontSize: 13, color: '#9fb3c8', pointerEvents: 'none' }}>
          {status === 'failed'
            ? 'This specimen could not be loaded, so nothing is drawn in its place.'
            : status === 'no-webgl'
              ? '3D view unavailable on this device (WebGL could not start). The rest of this page still works.'
              : `Loading ${specimen.label}…`}
        </div>
      )}
      {status === 'ready' && (
        <>
          {hud.hover && hud.hover.key !== hud.selected?.key && (
            <div role="tooltip" className="sv-tip" style={{ left: hud.hover.x + 16, top: hud.hover.y + 16 }}>
              <div style={{ fontWeight: 800, color: '#eef6ff' }}>{hud.hover.title}</div>
              <div style={{ color: '#9fb3c8', marginTop: 2 }}>{hud.hover.detail}</div>
            </div>
          )}
          {hud.selected && (
            <div className="sv-frame" data-scale-unit-frame>
              <span aria-hidden className="sv-portrait" />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', color: LIVE }}>SELECTED</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#eef6ff', marginTop: 2, overflowWrap: 'anywhere' }}>{hud.selected.title}</div>
                <div style={{ fontSize: 12, color: '#9fb3c8', marginTop: 2 }}>{hud.selected.detail}</div>
              </div>
              <button type="button" onClick={() => controller.current?.clear()} aria-label="Clear the selection (Esc)" className="sv-close">×</button>
            </div>
          )}
          <div role="toolbar" aria-label="Moves" aria-orientation="vertical" className="sv-bar">
            {ABILITIES.map((a) => {
              const on = a.id !== 'reset' && hud.active[a.id]
              return (
                <button key={a.id} type="button" data-ability={a.id} data-pmd-native="true" aria-pressed={a.id === 'reset' ? undefined : on}
                  aria-label={`${a.label} (${a.key}): ${a.hint}`} title={`${a.label} (${a.key}) — ${a.hint}`}
                  onClick={() => controller.current?.cast(a.id)}
                  className={`sv-ability${on ? ' sv-on' : ''}${hud.cast === a.id ? ' sv-cast' : ''}`}>
                  <span aria-hidden className="sv-glyph">{GLYPH[a.id]}</span>
                  <span aria-hidden className="sv-key">{a.key}</span>
                </button>
              )
            })}
          </div>
          {hud.active.slice && (
            <label className="sv-slice">
              <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', color: '#9fb3c8' }}>CUT</span>
              <input type="range" min={0} max={1} step={0.005} value={hud.slice} aria-label="Move the cut through the specimen"
                onChange={(e) => controller.current?.setSlice(Number(e.target.value))} />
            </label>
          )}
          {hud.active.measure && (
            <div role="status" aria-live="polite" className="sv-measure" data-scale-measure={hud.measure.distance ?? ''}
              style={{ bottom: hud.active.slice ? 68 : 12 }}>
              <div className="sv-measure-value">{hud.measure.distance ?? (hud.measure.from ? 'Tap the second point' : 'Tap the first point')}</div>
              {hud.measure.from && (
                <div className="sv-measure-ends">
                  {hud.measure.from}{hud.measure.to && <> → {hud.measure.to}</>}
                </div>
              )}
              {hud.measure.distance && (
                <div className="sv-measure-ends">
                  {specimen.kind === 'atoms' ? 'Straight line between atom centres, as deposited' : 'Straight line between the two surface points, in the file’s unit'}
                </div>
              )}
            </div>
          )}
          <div className={`sv-map${hud.cast === 'map' ? ' sv-cast' : ''}`} data-scale-map aria-hidden title="Overview map: tap a spot to move the view there"
            onPointerDown={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              controller.current?.mapTap(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1)
            }}>
            <span className="sv-map-label">MAP</span>
          </div>
          {hud.notice && <div role="status" className="sv-notice" style={hud.selected ? { top: 'auto', bottom: hud.active.slice ? 74 : 18 } : undefined}>{hud.notice}</div>}
        </>
      )}
    </div>
  )
}

const GLYPH: Record<AbilityId, string> = { isolate: '◎', slice: '⟋', explode: '✥', reset: '↺', measure: '⟷', grab: '✋\uFE0E' }

const HUD_CSS = `
.sv-tip{position:absolute;pointer-events:none;max-width:260px;padding:8px 10px;border-radius:10px;font-size:12px;
  background:rgba(8,14,22,.92);border:1px solid rgba(255,255,255,.14);box-shadow:0 10px 24px rgba(0,0,0,.45);z-index:3}
/* The tools keep to the right edge: the stage puts its place list, Explore and Back on the left, and nothing may cover those. */
.sv-bar{position:absolute;right:24px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:6px;z-index:2}
.sv-ability{position:relative;width:48px;height:48px;border-radius:14px;cursor:pointer;display:grid;place-items:center;
  background:linear-gradient(180deg,rgba(32,42,56,.92),rgba(12,18,26,.92));border:1px solid rgba(255,255,255,.16);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 6px 16px rgba(0,0,0,.4);color:#dfe9f5;overflow:hidden;
  transition:transform .12s ease,border-color .15s ease,box-shadow .15s ease}
.sv-ability:hover{transform:translateY(-1px);border-color:rgba(255,255,255,.32)}
.sv-ability:active{transform:scale(.94)}
.sv-ability:focus-visible{outline:2px solid ${LIVE};outline-offset:2px}
.sv-ability.sv-on{border-color:${LIVE}!important;box-shadow:0 0 0 1px ${LIVE},0 0 18px rgba(0,212,138,.45)!important}
.sv-ability.sv-cast::after{content:"";position:absolute;inset:0;border-radius:inherit;
  background:conic-gradient(rgba(0,212,138,.55) var(--sv-sweep),transparent 0);animation:sv-sweep .42s linear forwards}
@property --sv-sweep{syntax:'<angle>';inherits:false;initial-value:0turn}
@keyframes sv-sweep{from{--sv-sweep:1turn}to{--sv-sweep:0turn}}
.sv-glyph{font-size:20px;line-height:1}
.sv-key{position:absolute;right:4px;bottom:3px;font-size:10px;font-weight:900;color:#9fb3c8;padding:0 4px;border-radius:5px;background:rgba(0,0,0,.45)}
.sv-slice{position:absolute;left:${MINI + MINI_INSET * 2}px;right:12px;bottom:${MINI_INSET}px;max-width:420px;display:flex;align-items:center;gap:10px;
  padding:6px 14px;min-height:44px;border-radius:9999px;background:rgba(8,14,22,.86);border:1px solid rgba(255,255,255,.16);z-index:2}
.sv-slice input{flex:1;accent-color:${LIVE};min-height:32px}
.sv-frame{position:absolute;left:74px;right:12px;top:64px;max-width:320px;display:flex;align-items:flex-start;gap:10px;
  padding:10px 4px 10px 12px;border-radius:14px;background:rgba(8,14,22,.9);border:1px solid rgba(0,212,138,.45);
  box-shadow:0 0 0 1px rgba(0,212,138,.15),0 12px 28px rgba(0,0,0,.5);z-index:2;animation:sv-in .18s ease-out}
.sv-portrait{flex:none;width:12px;height:12px;margin-top:4px;border-radius:50%;background:${LIVE};box-shadow:0 0 10px ${LIVE}}
.sv-close{flex:none;width:44px;height:44px;margin-top:-6px;border:none;background:transparent;color:#9fb3c8;font-size:22px;cursor:pointer;border-radius:10px}
.sv-close:focus-visible{outline:2px solid ${LIVE}}
.sv-notice{position:absolute;left:50%;top:64px;transform:translateX(-50%);max-width:calc(100% - 24px);padding:8px 14px;border-radius:16px;font-size:12px;font-weight:700;text-align:center;
  color:#eef6ff;background:rgba(8,14,22,.92);border:1px solid rgba(255,255,255,.2);z-index:3;white-space:normal}
.sv-ruler{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;overflow:visible}
.sv-ruler-line{stroke:#ffd34d;stroke-width:2.5;stroke-dasharray:7 5;filter:drop-shadow(0 0 3px rgba(0,0,0,.8))}
.sv-ruler-end{fill:#ffd34d;stroke:#081018;stroke-width:2}
.sv-measure{position:absolute;right:84px;bottom:12px;max-width:min(320px,calc(100% - 96px));padding:10px 14px;border-radius:14px;
  background:rgba(8,14,22,.92);border:1px solid rgba(255,211,77,.55);box-shadow:0 12px 28px rgba(0,0,0,.5);z-index:2}
.sv-measure-value{font-size:20px;font-weight:900;color:#ffd34d;font-variant-numeric:tabular-nums}
.sv-measure-ends{font-size:11px;color:#9fb3c8;margin-top:3px;overflow-wrap:anywhere}
.sv-map{position:absolute;left:${MINI_INSET}px;bottom:${MINI_INSET}px;width:${MINI}px;height:${MINI}px;border-radius:12px;cursor:crosshair;
  border:1px solid rgba(255,255,255,.22);box-shadow:inset 0 0 0 1px rgba(0,0,0,.4),0 8px 20px rgba(0,0,0,.45);z-index:2;overflow:hidden;touch-action:none}
.sv-map.sv-cast{border-color:${LIVE};box-shadow:0 0 0 1px ${LIVE},0 0 16px rgba(0,212,138,.45)}
.sv-map-label{position:absolute;left:6px;top:4px;font-size:9px;font-weight:900;letter-spacing:.12em;color:#9fb3c8;pointer-events:none}
@keyframes sv-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
/* A phone stage is short: the tools start under the level picker in two columns, so they end above the half-open sheet, and
   the selection card starts under Explore and Back, where the map gives way to it. The shortest phones have no map. */
@media (max-width:600px){.sv-bar{right:10px;top:64px;transform:none;display:grid;grid-template-columns:48px 48px}
  .sv-frame{left:12px;right:124px;top:160px}.sv-frame~.sv-map{display:none}.sv-measure{right:12px}}
@media (max-width:600px) and (max-height:760px){.sv-map{display:none}.sv-slice{left:12px}}
@media (prefers-reduced-motion: reduce){.sv-ability,.sv-frame{transition:none;animation:none}.sv-ability.sv-cast::after{animation:none}}
`
