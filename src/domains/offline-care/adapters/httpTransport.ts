// Transport HTTP ke server PanaceaMed untuk sinkron offline. Satu-satunya tempat fetch di domain ini.
// Tidak ada panggilan ke layanan AI apa pun: alur klinis offline tidak membutuhkannya.
import type { SyncTransport, TransportResponse } from './syncRunner.ts'
import type { ServerOpResult, SyncBase } from '../model/types.ts'

/** Kunci token sesi yang sama dengan src/lib/api.ts (TOKEN_KEY); diuji agar tidak menyimpang. */
export const SESSION_TOKEN_KEY = 'pmd-token'

export interface HttpTransportOptions {
  apiBase: string
  fetchImpl?: typeof fetch
  token?: () => string | null
  /** Batas waktu dasar + per operasi: jaringan 2G/EDGE di pedalaman butuh waktu lebih lama per batch. */
  baseTimeoutMs?: number
  perOpTimeoutMs?: number
}

function readToken(): string | null {
  try { return localStorage.getItem(SESSION_TOKEN_KEY) } catch { return null }
}

export function createHttpTransport(o: HttpTransportOptions): SyncTransport & {
  enroll(label: string): Promise<{ ok: true; device: { id: string; label: string; enrolledAt: string } } | { ok: false; status: number; error?: string }>
  snapshot(patientId: string): Promise<{ ok: true; records: { record: Record<string, any>; syncBase: SyncBase }[] } | { ok: false; status: number }>
} {
  const f = o.fetchImpl ?? fetch
  const token = o.token ?? readToken
  const call = async (path: string, init: RequestInit, timeoutMs: number): Promise<{ kind: 'ok'; status: number; body: any } | { kind: 'network' } | { kind: 'timeout' }> => {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const t = token()
      const res = await f(`${o.apiBase}${path}`, {
        ...init, signal: ctrl.signal, credentials: 'include',
        headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) },
      })
      const body = await res.json().catch(() => ({}))
      return { kind: 'ok', status: res.status, body }
    } catch (e) {
      return ctrl.signal.aborted ? { kind: 'timeout' } : { kind: 'network' }
    } finally {
      clearTimeout(timer)
    }
  }
  const base = o.baseTimeoutMs ?? 20_000
  const perOp = o.perOpTimeoutMs ?? 3_000
  return {
    async deviceStatus(deviceId) {
      const r = await call(`/api/offline-sync/devices/${encodeURIComponent(deviceId)}/status`, { method: 'GET' }, base)
      if (r.kind !== 'ok') return r
      if (r.status === 200) return { kind: 'ok', revoked: Boolean(r.body?.revoked) }
      // Hanya "revoked: true" dari pemilik perangkat yang boleh memicu penghapusan brankas. Perangkat milik
      // akun lain (akun berbeda masuk di peramban yang sama) atau tidak dikenal server: berhenti tanpa menghapus.
      if (r.status === 403 && r.body?.error === 'device_other_account') return { kind: 'other_account' }
      if (r.status === 404) return { kind: 'unknown' }
      return { kind: 'http', status: r.status }
    },
    async sendBatch(deviceId, ops): Promise<TransportResponse> {
      const r = await call('/api/offline-sync/batch', { method: 'POST', body: JSON.stringify({ deviceId, ops }) }, base + perOp * ops.length)
      if (r.kind !== 'ok') return r
      if (r.status === 200 && Array.isArray(r.body?.results)) return { kind: 'ok', results: r.body.results as ServerOpResult[] }
      return { kind: 'http', status: r.status, error: typeof r.body?.error === 'string' ? r.body.error : undefined }
    },
    async enroll(label) {
      const r = await call('/api/offline-sync/devices', { method: 'POST', body: JSON.stringify({ label }) }, base)
      if (r.kind !== 'ok') return { ok: false, status: 0 }
      if (r.status === 201 && r.body?.device?.id) return { ok: true, device: r.body.device }
      return { ok: false, status: r.status, error: r.body?.error }
    },
    async snapshot(patientId) {
      const r = await call(`/api/offline-sync/snapshot/${encodeURIComponent(patientId)}`, { method: 'GET' }, base)
      if (r.kind !== 'ok') return { ok: false, status: 0 }
      if (r.status === 200 && Array.isArray(r.body?.records)) return { ok: true, records: r.body.records }
      return { ok: false, status: r.status }
    },
  }
}
