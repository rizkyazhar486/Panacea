// Rute HTTP rencana pemantauan. Pengamatan perawat masuk lewat sini, pengamatan dokter dan pasien lewat
// POST /api/clinical/vital; keduanya tersimpan di tempat yang sama dan dinilai oleh fungsi yang sama.
import type { Express, Request, RequestHandler, Response } from 'express'
import type { Actor } from '../../labResults/domain/lifecycle.js'
import { MAX_ID } from '../service/clinicalSafetyService.js'
import type { SafetyRejection, SafetyResult } from '../service/clinicalSafetyService.js'
import * as svc from '../service/surveillanceService.js'
import type { MonitoringPlan } from '../domain/surveillance.js'
import { SAFETY_STATUS_HTTP } from './routes.js'
import type { SafetyUser } from './routes.js'

/** Jadwal diperiksa tiap menit; lewat lima menit tanpa pemeriksaan berarti pemantau macet. */
const STALE_MS = 5 * 60_000

export interface SurveillanceRouteDeps {
  requireAuth: RequestHandler
  actor: (u: SafetyUser) => Actor | null
  context: () => svc.SurveillanceContext
  enabled: () => boolean
  /** Kapan jadwal terakhir diperiksa; null = belum pernah sejak server hidup. */
  lastSweepAt: () => string | null
  /** Menyimpan tanda vital ke rekam pasien lalu menilainya. null = tidak dinilai (kiriman ulang). */
  record: (patientId: string, vital: Record<string, unknown>, by: { id: string }) => svc.ObserveResult | null
  audit: (u: SafetyUser, action: string, target?: string) => void
}

export function mountSurveillanceRoutes(app: Express, d: SurveillanceRouteDeps): void {
  const ambil = (req: Request, res: Response) => {
    const u = (req as Request & { user: SafetyUser }).user, a = d.actor(u)
    if (!a || a.role === 'patient') { res.status(403).json({ error: 'forbidden' }); return null }
    return { u, a, k: d.context() }
  }
  const body = (req: Request) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}) as Record<string, unknown>
  const balas = (res: Response, c: { u: SafetyUser; k: svc.SurveillanceContext }, aksi: string, r: SafetyResult<MonitoringPlan>, sukses = 200) => {
    if (!r.ok) {
      d.audit(c.u, `${aksi}.rejected:${r.reason}`)
      return res.status(SAFETY_STATUS_HTTP[r.reason as SafetyRejection]).json({ error: r.reason, ...(r.missing ? { missing: r.missing } : {}) })
    }
    d.audit(c.u, aksi, `${r.value.patientId}:${r.value.id}`)
    return res.status(sukses).json(svc.planView(c.k, r.value))
  }

  app.post('/api/monitoring-plans', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    // Rencana yang tidak dijaga siapa pun lebih berbahaya daripada tidak ada rencana.
    if (!d.enabled()) return res.status(503).json({ error: 'surveillance-off' })
    return balas(res, c, 'monitoring_plan.started', svc.startPlan(c.k, c.a, body(req)), 201)
  })
  app.get('/api/monitoring-plans', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : undefined
    d.audit(c.u, 'monitoring_plan.list', patientId)
    const at = d.lastSweepAt()
    // Jam server yang menilai, supaya jam perangkat yang salah tidak memberi rasa aman palsu.
    const watching = d.enabled() && at !== null && Date.now() - Date.parse(at) < STALE_MS
    return res.json({ on: d.enabled(), watching, lastSweepAt: at, plans: svc.listPlans(c.k, c.a, patientId) })
  })
  app.post('/api/monitoring-plans/:id/observations', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    if (!d.enabled()) return res.status(503).json({ error: 'surveillance-off' })
    const v = svc.staffObservation(c.k, c.a, String(req.params.id ?? '').slice(0, MAX_ID), body(req))
    if (!v.ok) {
      d.audit(c.u, `monitoring_plan.observation.rejected:${v.reason}`)
      return res.status(SAFETY_STATUS_HTTP[v.reason]).json({ error: v.reason, ...(v.missing ? { missing: v.missing } : {}) })
    }
    const h = d.record(v.value.patientId, v.value.vital, { id: c.u.id })
    d.audit(c.u, 'monitoring_plan.observation', `${v.value.patientId}:${v.value.vital.id}`)
    return res.status(h ? 201 : 200).json(h ? { assessment: h.assessment, countsAsMonitoring: h.countsAsMonitoring, eventId: h.event?.id ?? null } : { duplicate: true })
  })
  app.post('/api/monitoring-plans/:id/end', d.requireAuth, (req, res) => {
    const c = ambil(req, res); if (!c) return
    return balas(res, c, 'monitoring_plan.ended', svc.endPlan(c.k, c.a, String(req.params.id ?? '').slice(0, MAX_ID), body(req)))
  })
}
