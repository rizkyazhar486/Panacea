import {
  probeWebGl2,
  probeWebGpu,
  type BodyRenderProbe,
  type ContextProbeCanvas,
} from '../../../lib/render/bodyRenderBackend'

// Sengaja tanpa impor `three`: panel yang hanya ingin tahu kemampuan perangkat (mis. kokpit
// Reality View) tidak boleh ikut menarik pustaka 3D ke chunk-nya.

let probeCache: Promise<BodyRenderProbe> | null = null

/** Probe sekali per halaman: requestAdapter dan konteks WebGL2 percobaan tidak diulang per viewer. */
export function probeBodyRenderSupport(): Promise<BodyRenderProbe> {
  if (!probeCache) {
    probeCache = (async () => {
      const gpu = typeof navigator !== 'undefined' ? (navigator as Navigator & { gpu?: unknown }).gpu : undefined
      const webgpu = await probeWebGpu(gpu, (cb, ms) => window.setTimeout(cb, ms))
      const webgl2 = probeWebGl2(() => document.createElement('canvas') as unknown as ContextProbeCanvas)
      const smallViewport = window.matchMedia('(max-width: 640px)').matches
      return { webgpu, webgl2, smallViewport }
    })()
  }
  return probeCache
}
