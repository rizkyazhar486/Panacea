import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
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
import { SearchableSelect } from '../ui/ui'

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

const DATA_DESTINATIONS: readonly { readonly to: string; readonly label: string }[] = [
  { to: '/health-data', label: 'Health data' },
  { to: '/scan', label: 'Digital twin' },
  { to: '/fitness-hub', label: 'Body' },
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
      className="pmd-surface-card p-5 text-slate-900 dark:text-white sm:p-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3.5 dark:border-white/10">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">Device Sync</h2>
          <p className="font-mono text-xs text-slate-500 dark:text-slate-300">
            {realDataPresent
              ? `Measurements on file · source: ${vitals.source || 'Imported'}`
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

      {/* Synced numbers are used elsewhere; without these the page was a dead end. */}
      <nav aria-label="Where your synced data is used" className="mt-3 flex flex-wrap gap-2">
        {DATA_DESTINATIONS.map((d) => (
          <Link key={d.to} to={d.to} className="pmd-btn-secondary inline-flex min-h-[44px] items-center rounded-full px-4 text-xs font-semibold">
            {d.label} →
          </Link>
        ))}
      </nav>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {QUICK_DEVICES.map((d) => {
          const connected = isVerifiedConnected(d)
          return (
            <button
              key={d.id}
              type="button"
              data-pmd-native="true"
              disabled={d.kind === 'ble' && bleBusy}
              onClick={() => void onDeviceTap(d)}
              className={`group flex min-h-[72px] items-center gap-3.5 rounded-2xl border p-3.5 text-left transition active:scale-[.99] ${
                connected
                  ? 'border-emerald-600/40 bg-emerald-50/70 dark:border-emerald-400/50 dark:bg-emerald-500/15'
                  : 'border-black/10 bg-slate-50/80 hover:border-emerald-600/40 hover:bg-white dark:border-white/12 dark:bg-white/[.04] dark:hover:bg-white/[.08]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border font-mono text-base font-black ${
                  connected
                    ? 'border-emerald-700/30 bg-emerald-700 text-white dark:border-emerald-400/40 dark:bg-emerald-500/25 dark:text-emerald-200'
                    : 'border-black/10 bg-white text-[#047857] dark:border-white/12 dark:bg-white/10 dark:text-emerald-300'
                }`}
              >
                {d.glyph}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-extrabold text-slate-900 dark:text-white">{d.name}</span>
                <span className={`mt-0.5 block font-mono text-[11px] font-bold ${connected ? 'text-[#047857] dark:text-emerald-300' : 'text-slate-500 dark:text-slate-300'}`}>
                  {connected ? 'Synced' : d.kind === 'apple_webhook' ? 'Setup Auto Export' : 'Not Connected'}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      {appleDrawerOpen && (
        <div
          data-apple-health-webhook-panel="v1"
          className="pmd-surface-grouped mt-4 border border-emerald-600/25 p-4 text-xs dark:border-emerald-400/30"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#047857] dark:text-emerald-300">
                Apple Health · iPhone Health Auto Export Webhook
              </div>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                Paste your private REST URL into the iPhone Health Auto Export app (Format: JSON), then check live deliveries.
              </p>
            </div>
            <a
              href="#/health-data/tutorial"
              className="pmd-btn-secondary inline-flex min-h-[40px] items-center rounded-full px-3 font-mono text-[11px] font-bold"
            >
              Full iPhone Guide ↗
            </a>
          </div>

          {appleLoading && <p className="mt-2 font-mono text-[11px] text-[#047857] dark:text-emerald-300">Checking PanaceaMed sync server…</p>}
          {webhookError && <p role="alert" className="mt-2 font-mono text-[11px] font-semibold text-rose-700 dark:text-amber-300">{webhookError}</p>}

          {webhookUrl && (
            <div className="mt-3 rounded-xl border border-black/10 bg-white/80 p-3 dark:border-white/10 dark:bg-black/40">
              <div className="font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">Private Webhook URL (REST API · JSON)</div>
              <div className="mt-1 break-all font-mono text-[11px] text-slate-900 dark:text-white">{webhookUrl}</div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => {
                    void navigator.clipboard?.writeText(webhookUrl).catch(() => {})
                    setStatusMsg('Private Apple Health webhook URL copied')
                  }}
                  style={{ backgroundColor: '#047857', color: '#ffffff' }}
                  className="min-h-[40px] cursor-pointer rounded-xl px-3.5 font-mono text-[11px] font-bold transition hover:opacity-95"
                >
                  Copy Webhook URL
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => void loadAppleAutoExportStatus(true)}
                  className="pmd-btn-secondary min-h-[40px] cursor-pointer rounded-xl px-3.5 font-mono text-[11px] font-bold"
                >
                  Check &amp; Pull Live Data
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  disabled={appleLoading}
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
                  className="pmd-btn-secondary min-h-11 cursor-pointer rounded-xl px-3.5 font-mono text-[11px] font-bold disabled:opacity-50"
                >
                  Rotate Link
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  data-revoke-health-webhook
                  disabled={appleLoading}
                  onClick={() => {
                    setAppleLoading(true)
                    api.revokeHealthWebhookToken()
                      .then(() => {
                        setWebhookUrl(null)
                        setStatusMsg('Private sync link revoked — iPhone pushes are blocked until you generate a new link.')
                      })
                      .catch(() => setWebhookError('Could not revoke webhook token'))
                      .finally(() => setAppleLoading(false))
                  }}
                  className="pmd-btn-secondary min-h-11 cursor-pointer rounded-xl px-3.5 font-mono text-[11px] font-bold text-rose-700 disabled:opacity-50 dark:text-rose-300"
                >
                  Revoke Link
                </button>
              </div>
            </div>
          )}

          {diag && (
            <div className="mt-3 rounded-xl border border-black/10 bg-white/80 p-3 font-mono text-[11px] dark:border-white/10 dark:bg-black/40">
              <div className="text-slate-700 dark:text-slate-200">
                Server deliveries: <strong className={diag.deliveries > 0 ? 'text-[#047857] dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}>{diag.deliveries}</strong>
                {diag.lastAt ? ` · Last received: ${diag.lastAt.slice(0, 19).replace('T', ' ')} UTC` : ' · No deliveries received yet'}
              </div>
              {diag.findings.slice(0, 2).map((f, i) => (
                <div
                  key={i}
                  className={`mt-1 ${
                    f.level === 'error'
                      ? 'text-rose-700 dark:text-rose-300'
                      : f.level === 'warn'
                        ? 'text-amber-700 dark:text-amber-200'
                        : 'text-[#047857] dark:text-emerald-300'
                  }`}
                >
                  • {f.judul}: {f.detail}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          data-pmd-native="true"
          onClick={() => fileRef.current?.click()}
          style={{ backgroundColor: '#047857', color: '#ffffff' }}
          className="min-h-[44px] cursor-pointer rounded-xl px-4 text-xs font-bold transition hover:opacity-95 active:scale-[.99]"
        >
          Import Health File (XML / CSV / JSON)
        </button>
        <button
          type="button"
          data-pmd-native="true"
          onClick={() => setQrOpen((v) => !v)}
          className="pmd-btn-secondary min-h-[44px] cursor-pointer rounded-xl px-4 text-xs font-bold"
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
        <div className="pmd-surface-grouped mt-3 flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase text-[#047857] dark:text-emerald-300">Phone Handoff Link</div>
            <div className="mt-1 break-all font-mono text-xs text-slate-800 dark:text-white">{handoffUrl}</div>
          </div>
          <button
            type="button"
            data-pmd-native="true"
            onClick={() => {
              void navigator.clipboard?.writeText(handoffUrl).catch(() => {})
              setStatusMsg('Handoff link copied')
            }}
            className="pmd-btn-secondary min-h-[40px] cursor-pointer rounded-full px-4 font-mono text-[11px] font-bold"
          >
            Copy Link
          </button>
        </div>
      )}

      <div className="pmd-surface-grouped mt-4 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
            Auto-Export on Sync
          </span>
          <div className="sm:hidden">
            <SearchableSelect
              id="sync-auto-export-mobile"
              aria-label="Auto-Export on Sync mode"
              searchPlaceholder="Search export mode…"
              value={autoMode}
              onChange={(e) => handleAutoModeChange(e.target.value as AutoExportMode)}
              className="w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-[13px] font-semibold text-slate-900 dark:border-white/12 dark:bg-white/[0.06] dark:text-white"
            >
              {AUTO_EXPORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </SearchableSelect>
          </div>
          <div
            className="hidden flex-wrap gap-1 rounded-xl border border-black/10 bg-white/70 p-1 dark:border-white/10 dark:bg-white/[.04] sm:flex"
            role="radiogroup"
            aria-label="Auto-Export on Sync mode"
          >
            {AUTO_EXPORT_OPTIONS.map((opt) => {
              const active = autoMode === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-pmd-native="true"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleAutoModeChange(opt.id)}
                  style={active ? { backgroundColor: '#047857', color: '#ffffff' } : undefined}
                  className={`min-h-[36px] cursor-pointer rounded-lg px-3 font-mono text-[11px] font-bold transition ${
                    active
                      ? 'shadow-xs'
                      : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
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
              data-pmd-native="true"
              onClick={() => void handleManualExport(btn.id)}
              className="pmd-btn-secondary min-h-[44px] cursor-pointer rounded-xl font-mono text-[11px] font-bold"
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <p role="status" className="mt-3 font-mono text-xs font-semibold text-[#047857] dark:text-emerald-300">
          {statusMsg}
        </p>
      )}
    </section>
  )
}

export default DeviceQuickSyncCard
