import type { Intersection, Mesh, Object3D, Plane } from 'three'

// What a click on an organ model may select: only geometry the person can see. Three's raycaster also returns
// hidden meshes, meshes under a hidden parent, lines and points, and points on the side the slice has cut away.

/** The name a node had in the source file, before three.js sanitises it. */
export function sourceNameOf(object: Object3D): string {
  return String(object.userData.originalName || object.name || '')
}

/** Hides every mesh that is not one of the named source nodes; returns the names the file does not contain. */
export function isolateSourceNodes(root: Object3D, names: ReadonlySet<string>): string[] {
  const found = new Set<string>()
  root.traverse((object) => {
    if (!(object as Mesh).isMesh) return
    const name = sourceNameOf(object)
    if (names.has(name)) found.add(name)
    else object.visible = false
  })
  return [...names].filter((name) => !found.has(name))
}

function shownInScene(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) if (!node.visible) return false
  return true
}

/** The nearest hit on a mesh that is shown and on the kept side of the slice; hits come sorted by distance. */
export function firstPickableHit<T extends Object3D>(hits: readonly Intersection<T>[], clipPlane: Plane): Intersection<T> | undefined {
  return hits.find((hit) => (hit.object as unknown as Mesh).isMesh
    && shownInScene(hit.object)
    && clipPlane.distanceToPoint(hit.point) >= 0)
}
