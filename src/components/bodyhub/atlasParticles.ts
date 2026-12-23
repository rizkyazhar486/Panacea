import * as THREE from 'three'

// One bounded overlay on the existing atlas scene. Source meshes remain untouched.
// The points are sampled vertices, not a volumetric physiological solver.
export function makeAtlasParticles(roots: readonly THREE.Object3D[], include: (obj: THREE.Object3D) => boolean, budget = 18000) {
  const meshes: { mesh: THREE.Mesh; position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute }[] = []
  let total = 0
  for (const root of roots) {
    root.updateWorldMatrix(true, true)
    root.traverse(obj => {
      if (!(obj instanceof THREE.Mesh) || !include(obj)) return
      const position = obj.geometry.getAttribute('position')
      if (!position || position.count === 0) return
      meshes.push({ mesh: obj, position })
      total += position.count
    })
  }
  if (!total) return null
  const limit = Math.max(1, Math.min(18000, Math.floor(budget)))
  const stride = Math.max(1, Math.ceil(total/limit))
  const values: number[] = []
  const vertex = new THREE.Vector3()
  let offset = 0
  for (const { mesh, position } of meshes) {
    for (let i = (stride-offset%stride)%stride; i < position.count && values.length/3 < limit; i += stride) {
      vertex.set(position.getX(i),position.getY(i),position.getZ(i)).applyMatrix4(mesh.matrixWorld)
      if (Number.isFinite(vertex.x) && Number.isFinite(vertex.y) && Number.isFinite(vertex.z)) values.push(vertex.x,vertex.y,vertex.z)
    }
    offset += position.count
  }
  if (!values.length) return null
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(values,3))
  geometry.computeBoundingBox()
  const center = geometry.boundingBox!.getCenter(new THREE.Vector3())
  geometry.translate(-center.x,-center.y,-center.z)
  geometry.computeBoundingSphere()
  const material = new THREE.PointsMaterial({ color: 0x67e8f9, size: 0.006, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true })
  const points = new THREE.Points(geometry,material)
  points.position.copy(center)
  return points
}
