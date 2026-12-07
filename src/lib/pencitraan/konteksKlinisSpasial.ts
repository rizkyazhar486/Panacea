/**
 * PanaceaMed OS — Bidirectional Clinical EMR <-> Body Slice-AR Context Lifecycle.
 * Pure, dependency-injected storage contract: ZERO PHI in URLs, strict patient-scoped
 * isolation rejecting cross-patient or stale context across reloads and route changes.
 */
import type { StorageLike } from './sesiIrisan'

export const SCHEMA_KONTEKS_KLINIS_SPASIAL = 'panacea-clinical-spatial-context/v1'
export const KUNCI_KONTEKS_KLINIS_SPASIAL = 'panacea.clinical_spatial_context.v1'

const OPAQUE_ID_RE = /^[A-Za-z0-9_-]{3,128}$/
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf'])

export interface KonteksKlinisSpasial {
  readonly schema: typeof SCHEMA_KONTEKS_KLINIS_SPASIAL
  readonly findingId: string | null
  readonly patientId: string
  readonly encounterId: string | null
  readonly returnPath: '/emr'
  readonly modality: string | null
  readonly sourceVolumeKey: string | null
  readonly studyUid: string | null
  readonly seriesUid: string | null
  readonly frameOfReferenceUid: string | null
  readonly anatomicalEntity: string | null
  readonly updatedAt: string
}

export function isOpaqueSpatialId(raw: unknown): raw is string {
  return typeof raw === 'string' && OPAQUE_ID_RE.test(raw) && !RESERVED_KEYS.has(raw)
}

/** Opaque, zero-PHI navigation route from Clinical EMR directly into Body Slice-AR. */
export function buatTautanBodySliceAr(findingId: string | null): string {
  const base = '/body-explorer?tab=pencitraan-volumetrik'
  if (!isOpaqueSpatialId(findingId)) return base
  return `${base}&findingId=${encodeURIComponent(findingId)}`
}

/** Opaque, zero-PHI return route from Body Slice-AR back to originating Clinical EMR. */
export function buatTautanKembaliEmr(findingId: string | null): string {
  if (!isOpaqueSpatialId(findingId)) return '/emr'
  return `/emr?findingId=${encodeURIComponent(findingId)}`
}

export function bacaFindingIdDariQuery(search: string): string | null {
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
    const id = params.get('findingId')
    return isOpaqueSpatialId(id) ? id : null
  } catch {
    return null
  }
}

export function validasiKonteksKlinisSpasial(raw: unknown): KonteksKlinisSpasial | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  if (o.schema !== SCHEMA_KONTEKS_KLINIS_SPASIAL) return null
  if (typeof o.patientId !== 'string' || !o.patientId.trim() || o.patientId.length > 128 || RESERVED_KEYS.has(o.patientId)) {
    return null
  }
  const findingId = o.findingId === null || o.findingId === undefined
    ? null
    : isOpaqueSpatialId(o.findingId)
      ? o.findingId
      : undefined
  if (findingId === undefined) return null
  if (o.returnPath !== '/emr') return null
  if (typeof o.updatedAt !== 'string' || !o.updatedAt) return null
  const optStr = (v: unknown, max: number) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
  return {
    schema: SCHEMA_KONTEKS_KLINIS_SPASIAL,
    findingId,
    patientId: o.patientId.trim(),
    encounterId: optStr(o.encounterId, 128),
    returnPath: '/emr',
    modality: optStr(o.modality, 32),
    sourceVolumeKey: optStr(o.sourceVolumeKey, 128),
    studyUid: optStr(o.studyUid, 128),
    seriesUid: optStr(o.seriesUid, 128),
    frameOfReferenceUid: optStr(o.frameOfReferenceUid, 128),
    anatomicalEntity: optStr(o.anatomicalEntity, 120),
    updatedAt: o.updatedAt,
  }
}

export function simpanKonteksKlinisSpasial(storage: StorageLike | null, ctx: KonteksKlinisSpasial): boolean {
  if (!storage) return false
  const valid = validasiKonteksKlinisSpasial(ctx)
  if (!valid) return false
  try {
    storage.setItem(KUNCI_KONTEKS_KLINIS_SPASIAL, JSON.stringify(valid))
    return true
  } catch {
    return false
  }
}

export function hapusKonteksKlinisSpasial(storage: StorageLike | null): void {
  if (!storage) return
  try {
    if (storage.removeItem) storage.removeItem(KUNCI_KONTEKS_KLINIS_SPASIAL)
    else storage.setItem(KUNCI_KONTEKS_KLINIS_SPASIAL, '')
  } catch {
    /* ignore restricted storage */
  }
}

/**
 * Loads active spatial context ONLY if it belongs to `expectedPatientId`.
 * Rejects and clears stale/cross-patient context so Patient A never leaks into Patient B.
 */
export function muatKonteksKlinisSpasial(
  storage: StorageLike | null,
  expectedPatientId: string | null,
): KonteksKlinisSpasial | null {
  if (!storage || !expectedPatientId || expectedPatientId === 'none' || RESERVED_KEYS.has(expectedPatientId)) {
    return null
  }
  try {
    const raw = storage.getItem(KUNCI_KONTEKS_KLINIS_SPASIAL)
    if (!raw) return null
    const parsed = validasiKonteksKlinisSpasial(JSON.parse(raw))
    if (!parsed) {
      hapusKonteksKlinisSpasial(storage)
      return null
    }
    if (parsed.patientId !== expectedPatientId) {
      hapusKonteksKlinisSpasial(storage)
      return null
    }
    return parsed
  } catch {
    hapusKonteksKlinisSpasial(storage)
    return null
  }
}
