import { MeshStandardMaterial, type Material } from 'three'

export type AtlasRepresentation = 'surface' | 'cyan' | 'wireframe'

// Each viewer owns these materials. Preserve linear RGB and source alpha through
// repeated switches and highlight clones, without touching the cached glTF.
export function applyAtlasRepresentation(material: Material, view: AtlasRepresentation) {
  if (!(material instanceof MeshStandardMaterial)) return
  const source = material.userData.atlasSurface ??= {
    rgb: material.color.toArray(),
    alpha: material.userData.body3dBaseOpacity ?? material.opacity,
    wireframe: material.wireframe,
  }
  if (view === 'cyan') material.color.setHex(0x61e5fa)
  else material.color.fromArray(source.rgb)
  material.wireframe = view === 'wireframe' || source.wireframe
  const opacity = source.alpha * (view === 'cyan' ? 0.38 : 1)
  material.userData.body3dBaseOpacity = opacity
  material.opacity = opacity
  material.transparent = opacity < 0.999
  material.depthWrite = !material.transparent
  material.needsUpdate = true
}
