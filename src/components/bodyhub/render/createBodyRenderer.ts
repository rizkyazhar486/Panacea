import * as THREE from 'three'
import {
  BODY_RENDER_BACKEND_KEY,
  chooseBodyRenderBackend,
  parseBodyRenderOverride,
} from '../../../lib/render/bodyRenderBackend'
import { buatRendererAman } from '../../../lib/rendererAman'
import { probeBodyRenderSupport } from './probeBodyRenderSupport'

/** Permukaan renderer yang dipakai viewer; sengaja sempit agar WebGPURenderer three kelak bisa memenuhinya juga. */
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
  /** Selalu WebGL2 untuk saat ini; lihat createBodyRenderer. */
  readonly backend: 'webgl2'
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
 * Membuat renderer untuk viewer Body dan menandai kanvasnya dengan backend yang benar-benar dipakai.
 *
 * Renderer WebGPU belum dimuat. Mengimpor `three/webgpu`, walau secara dinamis, membuat bundler
 * menyimpan seluruh inti three di chunk bersama: +113 kB mentah / ~31 kB gzip pada SETIAP halaman
 * 3D, termasuk ponsel yang tidak pernah memakai WebGPU (diukur di PR #3320; perf-audit desktop
 * clinical-hub naik dari 695 kB ke 727 kB, melewati anggaran 720 kB). Sampai WebGPU bisa dikirim
 * sebagai build terpisah, viewer dirender di WebGL2 dan kanvas mencatat apakah perangkat itu
 * sebenarnya layak WebGPU (`data-webgpu-eligible`), agar keputusan berikutnya berbasis ukuran nyata.
 * Mengembalikan null bila WebGL2 tidak bisa dimulai.
 */
export async function createBodyRenderer(options: CreateBodyRendererOptions): Promise<BodyRendererHandle | null> {
  const probe = await probeBodyRenderSupport()
  const pilihan = chooseBodyRenderBackend(probe, { webgpuCompatible: options.webgpuCompatible, override: bacaOverride() })
  if (pilihan.backend === 'none') return null
  const alasan = pilihan.backend === 'webgpu'
    ? 'WebGPU eligible, but the WebGPU renderer is not shipped yet (bundle budget); using WebGL2'
    : pilihan.reason
  const handle = bungkusWebgl(alasan, options)
  if (handle) handle.renderer.domElement.dataset.webgpuEligible = String(pilihan.backend === 'webgpu')
  return handle
}
