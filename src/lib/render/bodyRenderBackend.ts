// Pemilihan backend render 3D untuk superpage Body: WebGPU bila benar-benar ada adapter GPU,
// WebGL2 sebagai cadangan, dan "none" bila keduanya tidak bisa dimulai.
//
// Modul ini murni: semua akses perangkat (navigator.gpu, pembuatan kanvas, pengatur waktu)
// disuntikkan pemanggil, sehingga keputusan dapat diuji tanpa browser. Kehadiran
// `navigator.gpu` saja BUKAN bukti WebGPU tersedia; three sendiri baru menganggapnya tersedia
// setelah `requestAdapter()` mengembalikan adapter (three/examples/jsm/capabilities/WebGPU.js).

export type BodyRenderBackend = 'webgpu' | 'webgl2' | 'none'

/** Nilai override yang boleh ditulis QA/pengguna ke localStorage `BODY_RENDER_BACKEND_KEY`. */
export type BodyRenderBackendOverride = 'auto' | 'webgpu' | 'webgl2'

export const BODY_RENDER_BACKEND_KEY = 'panacea.render.backend'

/** Batas tunggu requestAdapter: adapter yang menggantung tidak boleh menahan render pertama. */
export const WEBGPU_ADAPTER_TIMEOUT_MS = 1500

export interface GpuAdapterLike {
  readonly isFallbackAdapter?: boolean
  readonly info?: { readonly isFallbackAdapter?: boolean }
}

export interface GpuLike {
  requestAdapter(options?: { powerPreference?: 'high-performance' | 'low-power' }): Promise<GpuAdapterLike | null>
}

export interface WebGpuProbeResult {
  readonly available: boolean
  readonly reason: string
}

type Timer = (callback: () => void, ms: number) => unknown

/**
 * Meminta adapter WebGPU sungguhan. Adapter perangkat lunak (fallback adapter) dianggap tidak
 * tersedia karena lebih lambat daripada WebGL2 yang dipercepat ANGLE.
 */
export async function probeWebGpu(
  gpu: unknown,
  setTimer: Timer,
  timeoutMs = WEBGPU_ADAPTER_TIMEOUT_MS,
): Promise<WebGpuProbeResult> {
  const kandidat = gpu as Partial<GpuLike> | undefined | null
  if (!kandidat || typeof kandidat.requestAdapter !== 'function') {
    return { available: false, reason: 'navigator.gpu is missing' }
  }
  let adapter: GpuAdapterLike | null
  try {
    const hasil: GpuAdapterLike | null | 'timeout' = await Promise.race([
      kandidat.requestAdapter({ powerPreference: 'high-performance' }),
      new Promise<'timeout'>((resolve) => { setTimer(() => resolve('timeout'), timeoutMs) }),
    ])
    if (hasil === 'timeout') return { available: false, reason: `adapter request timed out after ${timeoutMs} ms` }
    adapter = hasil
  } catch {
    return { available: false, reason: 'requestAdapter threw' }
  }
  if (!adapter) return { available: false, reason: 'no WebGPU adapter' }
  if (adapter.isFallbackAdapter === true || adapter.info?.isFallbackAdapter === true) {
    return { available: false, reason: 'only a software fallback adapter' }
  }
  return { available: true, reason: 'adapter granted' }
}

export interface ContextProbeCanvas {
  getContext(kind: 'webgl2'): { getExtension(name: string): { loseContext(): void } | null } | null
}

/** Uji WebGL2 sungguhan, lalu lepaskan konteks percobaan agar tidak memakan jatah konteks browser. */
export function probeWebGl2(makeCanvas: () => ContextProbeCanvas | null): boolean {
  try {
    const kanvas = makeCanvas()
    const gl = kanvas?.getContext('webgl2') ?? null
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

export interface BodyRenderProbe {
  readonly webgpu: WebGpuProbeResult
  readonly webgl2: boolean
  readonly smallViewport: boolean
}

export interface BodyRenderChoice {
  readonly backend: BodyRenderBackend
  readonly reason: string
}

export function parseBodyRenderOverride(raw: string | null | undefined): BodyRenderBackendOverride {
  return raw === 'webgpu' || raw === 'webgl2' ? raw : 'auto'
}

/**
 * Keputusan backend.
 *
 * - Viewer yang memakai shader GLSL mentah (ShaderMaterial, onBeforeCompile) tidak bisa berjalan di
 *   WebGPU, jadi viewer harus menyatakan `webgpuCompatible` sendiri.
 * - Layar kecil tetap WebGL2: kebijakan tier `mobile_lod` di performanceTierManager.ts.
 * - Override `webgl2` selalu dihormati; override `webgpu` hanya bila adapter memang ada.
 */
export function chooseBodyRenderBackend(
  probe: BodyRenderProbe,
  options: { webgpuCompatible: boolean; override?: BodyRenderBackendOverride },
): BodyRenderChoice {
  const override = options.override ?? 'auto'
  const cadangan = (alasan: string): BodyRenderChoice =>
    probe.webgl2 ? { backend: 'webgl2', reason: alasan } : { backend: 'none', reason: `${alasan}; WebGL2 is unavailable too` }

  if (override === 'webgl2') return cadangan('WebGL2 forced by override')
  if (!options.webgpuCompatible) return cadangan('viewer uses WebGL-only shaders')
  if (!probe.webgpu.available) return cadangan(`WebGPU unavailable: ${probe.webgpu.reason}`)
  if (override === 'webgpu') return { backend: 'webgpu', reason: 'WebGPU forced by override' }
  if (probe.smallViewport) return cadangan('small viewport keeps the mobile WebGL2 tier')
  return { backend: 'webgpu', reason: 'WebGPU adapter granted' }
}
