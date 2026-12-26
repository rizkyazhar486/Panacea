// Rute HTTP kejadian keselamatan: validasi bentuk, auth, pemetaan galat, audit. Tanpa aturan klinis.
import type { Express, Request, RequestHandler, Response } from 'express'
import type { Actor } from '../../labResults/domain/lifecycle.js'
import * as svc from '../service/clinicalSafetyService.js'
import type { SafetyContext, SafetyRejection } from '../service/clinicalSafetyService.js'
import type { SafetyEvent } from '../domain/safetyEvent.js'

export interface SafetyUser { id: string; role: string }

export const SAFETY_STATUS_HTTP: Record<SafetyRejection, number> = {
  'not-found': 404,
  forbidden: 403, 'role-not-permitted': 403, 'system-cannot-record': 403, 'clinician-not-authorized': 403, 'tenant-mismatch': 403, 'second-clinician-required': 403,
  'stale-status': 409, 'not-allowed-step': 409, 'time-before-last-entry': 409,
  'invalid-input': 400, 'evidence-required': 400, 'invalid-timestamp': 400, 'unknown-status': 400,
  'level-below-policy': 422, 'owner-not-in-care-team': 422,
  'trail-corrupt': 500,
}

export interface SafetyRouteDeps {
  requireAuth: RequestHandler
  /** null = peran ini tidak punya akses data klinis. */
  actor: (u: SafetyUser) => Actor | null
  context: () => SafetyContext
  audit: (u: SafetyUser, action: string, target?: string) => void
  displayName: (userId: string) => string | undefined
  /** Pemberitahuan ke klinisi; pemanggil yang mengisi teks tanpa data pasien. */
  alert: (userIds: string[], e: SafetyEvent) => void
}

export function mountClinicalSafetyRoutes(app: Express, d: SafetyRouteDeps): void {
  const ambil = (req: Request, res: Response) => {
    const u = (req as Request & { user: SafetyUser }).user, a = d.actor(u)
    // Pasien tidak memakai rute ini: yang perlu ia ketahui disampaikan klinisi, bukan lewat catatan internal.
    if (!a || a.role === 'patient') { res.status(403).json({ error: 'forbidden' }); return null }
    return { u, a, k: d.context() }
  }
  const body = (req: Request) => (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>
  const id = (req: Request) => String(req.params.id ?? '').slice(0, svc.MAX_ID)
  const tolak = (res: Response, u: SafetyUser, aksi: string, r: { reason: SafetyRejection; missing?: string[] }) => {
    d.audit(u, `${aksi}.rejected:${r.reason}`)
    res.status(SAFETY_STATUS_HTTP[r.reason]).json({ error: r.reason, ...(r.missing ? { missing: r.missing } : {}) })
  }
  const balas = (res: Response, c: { u: SafetyUser; k: SafetyContext }, aksi: string, r: svc.SafetyResult<SafetyEvent>) => {
    if (!r.ok) { tolak(res, c.u, aksi, r); return false }
    d.audit(c.u, aksi, `${r.value.patientId}:${r.value.id}->${r.value.status}`)
    res.status(200).json(svc.view(c.k, r.value))
    return true
  }

  app.post('/api/safety-events', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    const r = svc.raiseEvent(c.k, c.a, body(req))
    if (!r.ok) return tolak(res, c.u, 'safety_event.raised', r)
    const e = r.value
    // Pemilik selalu diberi tahu; tingkat 3-4 atau kejadian tanpa pemilik memanggil seluruh klinisi tim.
    const tim = svc.needsTeamAlert(e) || !e.owner ? c.k.careTeamClinicians(e.patientId) : []
    const penerima = [...new Set([...(e.owner ? [e.owner.id] : []), ...tim])].filter((x) => x !== c.u.id)
    // Pelapor harus tahu bila tidak ada klinisi yang bisa dipanggil. `alerted` = jumlah yang dikirimi, bukan yang sudah membaca.
    d.audit(c.u, `safety_event.raised${penerima.length || e.owner ? '' : ':no_clinician_to_alert'}`, `${e.patientId}:${e.id}->${e.status}`)
    d.alert(penerima, e)
    res.status(201).json({ ...svc.view(c.k, e), alerted: penerima.length })
  })
  app.get('/api/safety-events', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : undefined
    d.audit(c.u, 'safety_event.list', patientId)
    res.json({ events: svc.listEvents(c.k, c.a, { patientId, openOnly: req.query.open === '1' }) })
  })
  app.get('/api/safety-events/:id', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    balas(res, c, 'safety_event.read', svc.readEvent(c.k, c.a, id(req)))
  })
  app.post('/api/safety-events/:id/advance', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    balas(res, c, 'safety_event.advanced', svc.advanceEvent(c.k, c.a, id(req), body(req)))
  })
  app.post('/api/safety-events/:id/entries', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    balas(res, c, 'safety_event.entry', svc.addEntry(c.k, c.a, id(req), body(req)))
  })
  app.post('/api/safety-events/:id/assign', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    const r = svc.assignEvent(c.k, c.a, id(req), body(req))
    if (balas(res, c, 'safety_event.assigned', r) && r.ok && r.value.owner && r.value.owner.id !== c.u.id) d.alert([r.value.owner.id], r.value)
  })
  app.get('/api/safety-obligations', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    const r = svc.listObligations(c.k, c.a, req.query.patientId)
    if (!r.ok) return tolak(res, c.u, 'safety_obligations.read', r)
    d.audit(c.u, 'safety_obligations.read', String(req.query.patientId))
    const ids = [...new Set([...(c.a.role === 'clinician' ? [c.u.id] : []), ...c.k.careTeamClinicians(String(req.query.patientId))])]
    res.json({ obligations: r.value, clinicians: ids.map((x) => ({ id: x, name: d.displayName(x) ?? null })) })
  })
}
