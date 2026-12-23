// Reference-surface presentation only. Never creates or certifies geometry.
export type CanonicalSurfaceMode = 'normal' | 'ghost' | 'isolate'

export function canonicalSurfaceOpacity(mode: CanonicalSurfaceMode, hasSelection: boolean, inSelection: boolean): number {
  return mode === 'ghost' && (!hasSelection || !inSelection) ? 0.12 : 1
}

export function canonicalSurfacePickable(opacity: number): boolean {
  return Number.isFinite(opacity) && opacity >= 0.5 && opacity <= 1
}
