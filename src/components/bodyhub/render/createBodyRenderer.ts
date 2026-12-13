import * as THREE from 'three'
import {
  BODY_RENDER_BACKEND_KEY,
  chooseBodyRenderBackend,
  parseBodyRenderOverride,
} from '../../../lib/render/bodyRenderBackend'
import { buatRendererAman } from '../../../lib/rendererAman'
import { probeBodyRenderSupport } from './probeBodyRenderSupport'

/** Permukaan renderer yang dipakai viewer; dipenuhi WebGLRenderer maupun WebGPURenderer three. */
export interface BodyRendererSurface {
  readonly domElement: HTMLCanvasElement
  outputColorSpace: string
  setClearColor(color: THREE.ColorRepresentation, alpha?: number): void
  getPixelRatio(): number
  setPixelRatio(value: number): void
  setSize(width: number, height: number, updateStyle?: boolean): void
  render(scene: THREE.Object3D, camera: THREE.Camera): void
}

export interface BodyRendererHandle {
  readonly renderer: BodyRendererSurface
  readonly backend: 'webgpu' | 'webgl2'
  /** Alasan keputusan, juga ditulis ke `data-render-backend-reason` di kanvas untuk QA. */
  readonly reason: string
  dispose(): void
}

export interface CreateBodyRendererOptions {
  /** True hanya bila viewer memakai material standar three (tanpa ShaderMaterial/onBeforeCompile). */
  webgpuCompatible: boolean
  antialias?: boolean
  alpha?: boolean
}

function bacaOverride() {
  try {
    return parseBodyRenderOverride(window.localStorage.getItem(BODY_RENDER_BACKEND_KEY))
  } catch {
    return 'auto' as const
  }
}

function tandai(canvas: HTMLCanvasElement, backend: string, reason: string) {
  canvas.dataset.renderBackend = backend
  canvas.dataset.renderBackendReason = reason
}

function bungkusWebgl(reason: string, options: CreateBodyRendererOptions): BodyRendererHandle | null {
  const renderer = buatRendererAman({ antialias: options.antialias ?? true, alpha: options.alpha ?? true })
  if (!renderer) return null
  tandai(renderer.domElement, 'webgl2', reason)
  return {
    renderer,
    backend: 'webgl2',
    reason,
    dispose() {
      renderer.renderLists.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

/**
 * Membuat renderer untuk viewer Body. WebGPU dimuat sebagai chunk terpisah hanya bila dipilih,
 * jadi perangkat WebGL2 tidak mengunduh kode WebGPU. Bila inisialisasi WebGPU gagal atau three
 * jatuh ke backend WebGL-nya sendiri, viewer tetap mendapat WebGLRenderer klasik yang sudah teruji.
 * Mengembalikan null bila tidak ada backend yang bisa dimulai.
 */
export async function createBodyRenderer(options: CreateBodyRendererOptions): Promise<BodyRendererHandle | null> {
  const probe = await probeBodyRenderSupport()
  const pilihan = chooseBodyRenderBackend(probe, { webgpuCompatible: options.webgpuCompatible, override: bacaOverride() })
  if (pilihan.backend === 'none') return null
  if (pilihan.backend === 'webgl2') return bungkusWebgl(pilihan.reason, options)

  try {
    const { WebGPURenderer } = await import('three/webgpu')
    const renderer = new WebGPURenderer({ antialias: options.antialias ?? true, alpha: options.alpha ?? true })
    await renderer.init()
    const backend = renderer.backend as { isWebGPUBackend?: boolean }
    if (!backend.isWebGPUBackend) {
      renderer.dispose()
      return bungkusWebgl('WebGPU init fell back to WebGL; using the classic WebGL2 renderer', options)
    }
    tandai(renderer.domElement, 'webgpu', pilihan.reason)
    return {
      renderer: renderer as unknown as BodyRendererSurface,
      backend: 'webgpu',
      reason: pilihan.reason,
      dispose() {
        renderer.dispose()
      },
    }
  } catch {
    return bungkusWebgl('WebGPU renderer failed to start; using WebGL2', options)
  }
}
