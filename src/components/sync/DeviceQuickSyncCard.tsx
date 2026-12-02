import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { useOptionalStore } from '../../lib/store'
import { readUnifiedLocalVitals } from '../../domains/identity/localRecovery'
import { listSavedDevices, recordConnectedDevice } from '../../domains/devices'
import { healthWebhookUrl } from '../../domains/devices/engine/healthWebhookUrl'
import { parseHealthFile } from '../../lib/healthImport'
import { mergeVitals } from '../../lib/healthVitals'
import { api, apiBaseUrl, backendEnabled, GalatApi, type SyncFinding } from '../../lib/api'
import type { AutoExportMode, CanonicalExportBundleInput, ExportFormat } from '../../lib/export/autoExportEngine'
import {
  exportArtifactNow,
  readAutoExportMode,
  runAutoExportOnSync,
  writeAutoExportMode,
} from './autoExportBrowserAdapter'
import { InfoDisclosure } from '../ui/InfoDisclosure'

interface QuickDevice {
  readonly id: string
  readonly name: string
  readonly glyph: string
  readonly kind: 'apple_webhook' | 'file' | 'ble'
}

const QUICK_DEVICES: readonly QuickDevice[] = [
  { id: 'whoop', name: 'WHOOP', glyph: 'W', kind: 'file' },
  { id: 'garmin', name: 'Garmin', glyph: 'G', kind: 'file' },
  { id: 'oura', name: 'Oura', glyph: 'O', kind: 'file' },
  { id: 'apple', name: 'Apple Health', glyph: '', kind: 'apple_webhook' },
  { id: 'amazfit', name: 'Amazfit', glyph: 'Z', kind: 'file' },
  { id: 'ble_gatt', name: 'Bluetooth HR / EEG', glyph: 'ᛒ', kind: 'ble' },
]

const AUTO_EXPORT_OPTIONS: readonly { readonly id: AutoExportMode; readonly label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'local', label: 'Local Download' },
  { id: 'neon', label: 'Neon Cloud' },
  { id: 'both', label: 'Both' },
]

function hasRealVitalsData(v: ReturnType<typeof readUnifiedLocalVitals>): boolean {
  return Boolean(
    v.heartRate || v.restingHr || v.hrvMs || v.vo2max || v.steps || v.sleepH || v.spo2Pct || v.weightKg,
  )
}

export function DeviceQuickSyncCard({ headerBadge }: { readonly headerBadge?: ReactNode } = {}) {
  const store = useOptionalStore()
  const account = store?.account ?? null
  const patient = store?.activePatient ?? null
  const fileRef = useRef<HTMLInputElement | null>(null)

  const [rev, setRev] = useState(0)
  const [verifiedIds, setVerifiedIds] = useState<string[]>(() => {
    const saved = listSavedDevices(account?.email)
    return saved.filter((d) => d.transport === 'ble_gatt').map((d) => d.id.toLowerCase())
  })
  const [activeDeviceName, setActiveDeviceName] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string>('')
  const [bleBusy, setBleBusy] = useState(false)
  const [appleDrawerOpen, setAppleDrawerOpen] = useState(false)
  const [appleLoading, setAppleLoading] = useState(false)
  const [webhookUrl, setWebhookUrl] = useState<string | null>(null)
  const [webhookError, setWebhookError] = useState<string | null>(null)
  const [diag, setDiag] = useState<{ findings: SyncFinding[]; deliveries: number; lastAt: string | null } | null>(null)
  const [qrOpen, setQrOpen] = useState(false)
  const [autoMode, setAutoMode] = useState<AutoExportMode>(() => readAutoExportMode())

  const vitals = useMemo(() => {
    void rev
    return readUnifiedLocalVitals(account, { patient })
  }, [account, patient, rev])

  const realDataPresent = hasRealVitalsData(vitals)
  const vitalsSourceLower = (vitals.source ?? '').toLowerCase()

  const profileKey = account?.email ? account.email.split('@')[0] : 'guest'
  const canonicalName = account?.name?.trim() || 'Guest'

  const buildExportInput = (): CanonicalExportBundleInput => {
    const nowIso = new Date().toISOString()
    return {
      exportedAtIso: nowIso,
      owner: {
        profileKey,
        fullName: canonicalName,
        username: `@${profileKey.replace(/[^a-zA-Z0-9_]/g, '') || 'guest'}`,
        mrn: patient?.mrn || 'UNASSIGNED',
      },
      vitals: {
        heightCm: vitals.heightCm ?? null,
        weightKg: vitals.weightKg ?? null,
        bodyFatPct: vitals.bodyFatPct ?? null,
        restingHrBpm: vitals.restingHr ?? vitals.heartRate ?? null,
        hrvMs: vitals.hrvMs ?? null,
        vo2max: vitals.vo2max ?? null,
        sleepHours: vitals.sleepH ?? null,
        steps: vitals.steps ?? null,
        spo2Pct: vitals.spo2Pct ?? null,
      },
      longitudinalRows: [
        {
          date: nowIso.slice(0, 10),
          source: activeDeviceName || vitals.source || 'PanaceaMed OS',
          vo2max: vitals.vo2max ?? null,
          restingHrBpm: vitals.restingHr ?? vitals.heartRate ?? null,
          hrvMs: vitals.hrvMs ?? null,
          sleepHours: vitals.sleepH ?? null,
          steps: vitals.steps ?? null,
          spo2Pct: vitals.spo2Pct ?? null,
          weightKg: vitals.weightKg ?? null,
          bodyFatPct: vitals.bodyFatPct ?? null,
          ahiEventsPerHour: null,
        },
      ],
      conditions: patient?.chronicConditions ?? [],
    }
  }

  // Honest connection status: NEVER report "Connected" unless real data arrived for this source.
  const isVerifiedConnected = (d: QuickDevice): boolean => {
    if (d.id === 'apple') {
      if (diag && diag.deliveries > 0) return true
      return realDataPresent && vitalsSourceLower.includes('apple')
    }
    if (d.kind === 'ble') {
      return verifiedIds.some((id) => id.includes('ble') || id.includes(d.id))
    }
    return realDataPresent && (vitalsSourceLower.includes(d.id) || vitalsSourceLower.includes(d.name.toLowerCase()))
  }

  const recordVerifiedDevice = (d: QuickDevice) => {
    const id = `src:${d.id}`
    recordConnectedDevice({
      id,
      name: d.name,
      transport: d.kind === 'ble' ? 'ble_gatt' : 'health_sync',
      ownerEmail: account?.email,
    })
    setVerifiedIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
  }

  const pushToCloudIfEnabled = async (explicitCloud = false): Promise<string | null> => {
    if (!explicitCloud && autoMode !== 'neon' && autoMode !== 'both') return null
    if (!backendEnabled || !account) return 'Sign in to sync with Neon Cloud'
    try {
      const payload = buildExportInput().vitals
      await api.saveHealthProfile({
        restingHr: payload.restingHrBpm,
        hrv: payload.hrvMs,
        vo2max: payload.vo2max,
        sleepHours: payload.sleepHours,
        steps: payload.steps,
        spo2: payload.spo2Pct,
        weightKg: payload.weightKg,
        heightCm: payload.heightCm,
        bodyFatPct: payload.bodyFatPct,
        source: activeDeviceName || vitals.source || 'Device Sync',
      })
      return 'Saved to Neon Cloud'
    } catch {
      return 'Cloud sync unavailable · kept in local outbox'
    }
  }

  const loadAppleAutoExportStatus = useCallback(async (pullProfile = false) => {
    if (!backendEnabled) {
      setWebhookError('Backend sync server is not configured in this build.')
      return
    }
    setAppleLoading(true)
    setWebhookError(null)
    try {
      const [token, diagnosis] = await Promise.all([
        api.getHealthWebhookToken(),
        api.syncDiagnosis().catch(() => null),
      ])
      const url = healthWebhookUrl(apiBaseUrl, token)
      setWebhookUrl(url)
      if (diagnosis) {
        setDiag({ findings: diagnosis.findings, deliveries: diagnosis.deliveries, lastAt: diagnosis.lastAt })
      }
      if (pullProfile) {
        const remote = await api.getHealthProfile().catch(() => null)
        if (remote && Object.keys(remote).length > 0) {
          const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined)
          mergeVitals({
            restingHr: num(remote.restingHr),
            heartRate: num(remote.heartRate ?? remote.restingHr),
            hrvMs: num(remote.hrv ?? remote.hrvMs),
            vo2max: num(remote.vo2max),
            sleepH: num(remote.sleepHours ?? remote.sleepH),
            steps: num(remote.steps),
            spo2Pct: num(remote.spo2 ?? remote.spo2Pct),
            weightKg: num(remote.weightKg),
            heightCm: num(remote.heightCm),
            bodyFatPct: num(remote.bodyFatPct),
            source: typeof remote.source === 'string' ? remote.source : 'Apple Health Auto Export',
          })
          try { window.dispatchEvent(new Event('panacea:health-updated')) } catch { /* ignore */ }
          setRev((v) => v + 1)
          setStatusMsg(
            diagnosis && diagnosis.deliveries > 0
              ? `Synced live Apple Health data (${diagnosis.deliveries} deliveries)`
              : 'Checked cloud profile · no Apple Health deliveries yet',
          )
        } else {
          setStatusMsg('No Apple Health data received on server yet — configure Health Auto Export with your private link.')
        }
      }
    } catch (err) {
      if (err instanceof GalatApi && err.status === 401) {
        setWebhookError('Sign in to get your private Apple Health Auto Export webhook link.')
      } else {
        setWebhookError('Could not reach PanaceaMed sync server. Verify connection and try again.')
      }
    } finally {
      setAppleLoading(false)
    }
  }, [])

  const onDeviceTap = async (d: QuickDevice) => {
    setActiveDeviceName(d.name)
    if (d.kind === 'apple_webhook') {
      const nextOpen = !appleDrawerOpen
      setAppleDrawerOpen(nextOpen)
      if (nextOpen) void loadAppleAutoExportStatus(false)
      return
    }
    if (d.kind === 'ble') {
      setBleBusy(true)
      setStatusMsg('Scanning Bluetooth GATT…')
      try {
        const mod = await import('../../domains/devices/adapters/quickConnectSession')
        await mod.triggerQuickWearableConnect((next) => {
          setStatusMsg(next.message)
          if (next.status === 'connected') {
            recordVerifiedDevice(d)
            setRev((v) => v + 1)
            const autoRes = runAutoExportOnSync(buildExportInput(), true)
            void pushToCloudIfEnabled(false).then((cloudMsg) => {
              const parts = [next.message, autoRes.executed ? autoRes.message : '', cloudMsg || ''].filter(Boolean)
              setStatusMsg(parts.join(' · '))
            })
          }
        })
      } catch {
        setStatusMsg('Bluetooth unavailable · Use file import below')
      } finally {
        setBleBusy(false)
      }
      return
    }
    setStatusMsg(`Select exported ${d.name} file (.xml / .csv / .json) to import real metrics`)
    fileRef.current?.click()
  }

  const onFileImport = async (file?: File) => {
    if (!file) return
    try {
      const text = await file.text()
      const parsed = parseHealthFile(file.name, text)
      const count = Object.keys(parsed).filter((k) => k !== 'source').length
      if (!count) {
        setStatusMsg('No supported metrics found in file (device remains Not Connected)')
        return
      }
      const sourceLabel = activeDeviceName || parsed.source || 'File Import'
      mergeVitals({ ...parsed, source: sourceLabel })
      const matched = QUICK_DEVICES.find((x) => x.name === sourceLabel)
      if (matched) recordVerifiedDevice(matched)
      try { window.dispatchEvent(new Event('panacea:health-updated')) } catch { /* ignore */ }
      setRev((v) => v + 1)
      const autoRes = runAutoExportOnSync(buildExportInput(), true)
      const cloudMsg = await pushToCloudIfEnabled(false)
      const summary = [`Imported ${count} real metrics from ${sourceLabel}`, autoRes.executed ? autoRes.message : '', cloudMsg || '']
        .filter(Boolean)
        .join(' · ')
      setStatusMsg(summary)
    } catch {
      setStatusMsg('Import failed — file could not be parsed')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const handleManualExport = async (format: ExportFormat) => {
    const res = exportArtifactNow(format, buildExportInput())
    if (format === 'neon') {
      const cloudMsg = await pushToCloudIfEnabled(true)
      setStatusMsg(`${res.status}${cloudMsg ? ` · ${cloudMsg}` : ''}`)
      return
    }
    setStatusMsg(res.status)
  }

  const handleAutoModeChange = (next: AutoExportMode) => {
    setAutoMode(next)
    writeAutoExportMode(next)
    setStatusMsg(`Auto-Export: ${next}`)
  }

  const handoffUrl = `https://panaceamed.id/#/sync?profile=${encodeURIComponent(profileKey)}`

  return (
    <section
      data-device-quick-sync="v2"
      aria-label="Phone to Wearable Sync and Auto Export"
      className="dark rounded-3xl border border-white/10 bg-[#05070b] p-4 text-white sm:p-5"
    >
      <header className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div>
          <h2 className="text-base font-black tracking-tight text-white">Device Sync</h2>
          <p className="font-mono text-[11px] text-slate-200">
            {realDataPresent
              ? `Active data source: ${vitals.source || 'Imported'} · Verified metrics loaded`
              : 'No wearable data synced yet · Connect Apple Health Auto Export or import file'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <InfoDisclosure title="Sync & Auto-Export" badge="Verified">
            <p>Apple Health requires iPhone Health Auto Export REST webhook or XML/JSON file export (Safari blocks direct HealthKit).</p>
            <p>A device shows Connected only after real data is received and verified.</p>
          </InfoDisclosure>
          {headerBadge}
        </div>
      </header>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {QUICK_DEVICES.map((d) => {
          const connected = isVerifiedConnected(d)
          return (
            <button
              key={d.id}
              type="button"
              disabled={d.kind === 'ble' && bleBusy}
              onClick={() => void onDeviceTap(d)}
              className={`group flex min-h-[56px] items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition ${
                connected
                  ? 'border-emerald-400/50 bg-emerald-500/10'
                  : 'border-white/10 bg-[#0b1019] hover:border-cyan-400/50'
              }`}
            >
              <span
                aria-hidden="true"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-white/15 bg-black/50 font-mono text-sm font-black text-cyan-200"
              >
                {d.glyph}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-black text-white">{d.name}</span>
                <span className={`block font-mono text-[10px] font-bold ${connected ? 'text-emerald-300' : 'text-slate-300'}`}>
                  {connected ? 'Synced' : d.kind === 'apple_webhook' ? 'Setup Auto Export' : 'Not Connected'}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      {appleDrawerOpen && (
        <div data-apple-health-webhook-panel="v1" className="mt-3 rounded-2xl border border-cyan-400/35 bg-[#09111c] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                Apple Health · iPhone Health Auto Export Webhook
              </div>
              <p className="mt-0.5 text-slate-300">
                Paste your private REST URL into the iPhone Health Auto Export app (Format: JSON), then check live deliveries.
              </p>
            </div>
            <a
              href="#/health-sync"
              className="inline-flex min-h-[36px] items-center rounded-lg border border-white/15 bg-white/5 px-2.5 font-mono text-[11px] font-bold text-cyan-200 hover:bg-white/10"
            >
              Full iPhone Guide ↗
            </a>
          </div>

          {appleLoading && <p className="mt-2 font-mono text-[11px] text-cyan-200">Checking PanaceaMed sync server…</p>}
          {webhookError && <p role="alert" className="mt-2 font-mono text-[11px] text-amber-300">{webhookError}</p>}

          {webhookUrl && (
            <div className="mt-2.5 rounded-xl border border-white/10 bg-black/60 p-2.5">
              <div className="font-mono text-[10px] uppercase text-slate-400">Private Webhook URL (REST API · JSON)</div>
              <div className="mt-1 break-all font-mono text-[11px] text-white">{webhookUrl}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(webhookUrl).catch(() => {})
                    setStatusMsg('Private Apple Health webhook URL copied')
                  }}
                  className="min-h-[36px] rounded-lg bg-emerald-500 px-3 font-mono text-[11px] font-black text-black hover:bg-emerald-400"
                >
                  Copy Webhook URL
                </button>
                <button
                  type="button"
                  onClick={() => void loadAppleAutoExportStatus(true)}
                  className="min-h-[36px] rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 font-mono text-[11px] font-bold text-cyan-100 hover:bg-cyan-500/25"
                >
                  Check &amp; Pull Live Data
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAppleLoading(true)
                    api.rotateHealthWebhookToken()
                      .then((t) => {
                        setWebhookUrl(healthWebhookUrl(apiBaseUrl, t))
                        setStatusMsg('Rotated private Apple Health webhook token — update URL in iPhone app')
                      })
                      .catch(() => setWebhookError('Could not rotate webhook token'))
                      .finally(() => setAppleLoading(false))
                  }}
                  className="min-h-[36px] rounded-lg border border-white/15 bg-white/5 px-3 font-mono text-[11px] font-bold text-slate-200 hover:bg-white/10"
                >
                  Rotate Link
                </button>
              </div>
            </div>
          )}

          {diag && (
            <div className="mt-2.5 rounded-xl border border-white/10 bg-black/40 p-2.5 font-mono text-[11px]">
              <div className="text-slate-200">
                Server deliveries: <strong className={diag.deliveries > 0 ? 'text-emerald-300' : 'text-amber-300'}>{diag.deliveries}</strong>
                {diag.lastAt ? ` · Last received: ${diag.lastAt.slice(0, 19).replace('T', ' ')} UTC` : ' · No deliveries received yet'}
              </div>
              {diag.findings.slice(0, 2).map((f, i) => (
                <div key={i} className={`mt-1 ${f.level === 'error' ? 'text-rose-300' : f.level === 'warn' ? 'text-amber-200' : 'text-emerald-300'}`}>
                  • {f.judul}: {f.detail}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="min-h-[44px] rounded-xl bg-emerald-500 px-4 text-xs font-black text-black hover:bg-emerald-400"
        >
          Import Health File (XML / CSV / JSON)
        </button>
        <button
          type="button"
          onClick={() => setQrOpen((v) => !v)}
          className="min-h-[44px] rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
        >
          {qrOpen ? 'Hide Phone Handoff Link' : 'Phone Handoff Link'}
        </button>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".xml,.csv,.json,application/json,text/csv,text/xml"
        className="hidden"
        onChange={(e) => void onFileImport(e.target.files?.[0])}
      />

      {qrOpen && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/30 bg-black/70 p-3.5">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase text-cyan-300">Phone Handoff Link</div>
            <div className="mt-1 break-all font-mono text-xs text-white">{handoffUrl}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(handoffUrl).catch(() => {})
              setStatusMsg('Handoff link copied')
            }}
            className="min-h-[44px] rounded-xl border border-white/15 bg-white/[0.06] px-3 font-mono text-[11px] font-bold text-white"
          >
            Copy Link
          </button>
        </div>
      )}

      <div className="mt-4 rounded-2xl border border-white/10 bg-[#090d14] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-slate-300">
            Auto-Export on Sync
          </span>
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Auto-Export on Sync mode">
            {AUTO_EXPORT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={autoMode === opt.id}
                onClick={() => handleAutoModeChange(opt.id)}
                className={`min-h-[44px] rounded-lg border px-2.5 font-mono text-[10px] font-bold transition ${
                  autoMode === opt.id
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                    : 'border-white/10 bg-black/50 text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              { id: 'json', label: 'Export JSON' },
              { id: 'csv', label: 'Export CSV' },
              { id: 'fhir', label: 'FHIR R4' },
              { id: 'neon', label: 'Save to Cloud' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => void handleManualExport(btn.id)}
              className="min-h-[44px] rounded-xl border border-white/15 bg-white/[0.05] font-mono text-[11px] font-bold text-white transition hover:border-cyan-400/60"
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <p role="status" className="mt-2.5 font-mono text-[11px] text-emerald-300">
          {statusMsg}
        </p>
      )}
    </section>
  )
}

export default DeviceQuickSyncCard
