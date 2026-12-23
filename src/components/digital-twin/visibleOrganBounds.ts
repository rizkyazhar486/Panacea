import { Box3, type Mesh, type Object3D } from 'three'

// Box3.setFromObject includes hidden geometry. For a source-isolated view,
// frame only what a user can actually see, preserving nested transforms.
export function visibleOrganBounds(root: Object3D): Box3 {
  root.updateWorldMatrix(true, true)
  const bounds = new Box3()
  const meshBounds = new Box3()
  root.traverseVisible((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh || !mesh.geometry) return
    if (mesh.geometry.boundingBox === null) mesh.geometry.computeBoundingBox()
    const local = mesh.geometry.boundingBox
    if (!local || local.isEmpty()) return
    bounds.union(meshBounds.copy(local).applyMatrix4(mesh.matrixWorld))
  })
  return bounds
}
