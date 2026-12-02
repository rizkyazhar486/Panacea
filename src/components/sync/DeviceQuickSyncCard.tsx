import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useOptionalStore } from '../../lib/store'
import { readUnifiedLocalVitals } from '../../domains/identity/localRecovery'
import { listSavedDevices, recordConnectedDevice } from '../../domains/devices'
import { parseHealthFile } from '../../lib/healthImport'
import { mergeVitals } from '../../lib/healthVitals'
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
  readonly kind: 'file' | 'ble'
}

const QUICK_DEVICES: readonly QuickDevice[] = [
  { id: 'whoop', name: 'WHOOP', glyph: 'W', kind: 'file' },
  { id: 'garmin', name: 'Garmin', glyph: 'G', kind: 'file' },
  { id: 'oura', name: 'Oura', glyph: 'O', kind: 'file' },
  { id: 'apple', name: 'Apple Health', glyph: '', kind: 'file' },
  { id: 'amazfit', name: 'Amazfit', glyph: 'Z', kind: 'file' },
  { id: 'ble_gatt', name: 'Bluetooth HR / EEG', glyph: 'ᛒ', kind: 'ble' },
]

const AUTO_EXPORT_OPTIONS: readonly { readonly id: AutoExportMode; readonly label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'local', label: 'Local Download' },
  { id: 'neon', label: 'Neon Cloud' },
  { id: 'both', label: 'Both' },
]

export function DeviceQuickSyncCard({ headerBadge }: { readonly headerBadge?: ReactNode } = {}) {
  const store = useOptionalStore()
  const account = store?.account ?? null
  const patient = store?.activePatient ?? null
  const fileRef = useRef<HTMLInputElement | null>(null)

  const [rev, setRev] = useState(0)
  const [pairedIds, setPairedIds] = useState<string[]>(() =>
    listSavedDevices(account?.email).map((d) => d.id.toLowerCase()),
  )
  const [activeDeviceName, setActiveDeviceName] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string>('')
  const [bleBusy, setBleBusy] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [autoMode, setAutoMode] = useState<AutoExportMode>(() => readAutoExportMode())

  const vitals = useMemo(() => {
    void rev
    return readUnifiedLocalVitals(account, { patient })
  }, [account, patient, rev])

  const profileKey = account?.email ? account.email.split('@')[0] : 'guest'
  const canonicalName = account?.name?.trim() || 'Guest'

  const buildExportInput = (): CanonicalExportBundleInput => {
    const nowIso = new Date().toISOString()
    return {
      exportedAtIso: nowIso,
      owner: {
        profileKey,
        fullName: canonicalName,
        username: `@${profileKey.replace(/[^a-zA-Z0-9_]/g, '') || 'rizkyazhar486'}`,
        mrn: patient?.mrn || 'PMD-000486',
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

  const isConnected = (d: QuickDevice) =>
    pairedIds.some((id) => id.includes(d.id) || id.includes(d.name.toLowerCase()))

  const markConnected = (d: QuickDevice) => {
    const id = `src:${d.id}`
    recordConnectedDevice({
      id,
      name: d.name,
      transport: d.kind === 'ble' ? 'ble_gatt' : 'health_sync',
      ownerEmail: account?.email,
    })
    setPairedIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
  }

  const onDeviceTap = async (d: QuickDevice) => {
    setActiveDeviceName(d.name)
    if (d.kind === 'ble') {
      setBleBusy(true)
      setStatusMsg('Scanning Bluetooth GATT…')
      try {
        const mod = await import('../../domains/devices/adapters/quickConnectSession')
        await mod.triggerQuickWearableConnect((next) => {
          setStatusMsg(next.message)
          if (next.status === 'connected') {
            markConnected(d)
            setRev((v) => v + 1)
            const autoRes = runAutoExportOnSync(buildExportInput(), true)
            if (autoRes.executed) setStatusMsg(`${next.message} · ${autoRes.message}`)
          }
        })
      } catch {
        setStatusMsg('Bluetooth unavailable · Use file drop below')
      } finally {
        setBleBusy(false)
      }
      return
    }
    markConnected(d)
    fileRef.current?.click()
  }

  const onFileImport = async (file?: File) => {
    if (!file) return
    try {
      const text = await file.text()
      const parsed = parseHealthFile(file.name, text)
      const count = Object.keys(parsed).filter((k) => k !== 'source').length
      if (!count) {
        setStatusMsg('No supported metrics found in file')
        return
      }
      mergeVitals({ ...parsed, source: activeDeviceName || parsed.source })
      try { window.dispatchEvent(new Event('panacea:health-updated')) } catch { /* ignore */ }
      setRev((v) => v + 1)
      const autoRes = runAutoExportOnSync(buildExportInput(), true)
      setStatusMsg(`Synced ${count} metrics${autoRes.executed ? ` · ${autoRes.message}` : ''}`)
    } catch {
      setStatusMsg('Import failed')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const handleManualExport = (format: ExportFormat) => {
    const res = exportArtifactNow(format, buildExportInput())
    setStatusMsg(res.status)
  }

  const handleAutoModeChange = (next: AutoExportMode) => {
    setAutoMode(next)
    writeAutoExportMode(next)
    setStatusMsg(`Auto-Export: ${next}`)
  }

  const handoffUrl = `https://panaceamed.id/#/sync?profile=${encodeURIComponent(profileKey)}`

  return (
    <section aria-label="Phone to Wearable Sync and Auto Export" className="pmd-surface-card p-5 text-slate-900 dark:text-white sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3.5 dark:border-white/10">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">Device Sync</h2>
          <p className="font-mono text-xs text-slate-500 dark:text-slate-300">Tap device · Import · Auto-Export</p>
        </div>

        <div className="flex items-center gap-2">
          <InfoDisclosure title="Sync & Auto-Export" badge="SHA-256">
            <p>Apple Health XML/JSON, WHOOP/Garmin/Oura CSV/JSON, and Web Bluetooth GATT.</p>
            <p>SHA-256 deduplicated exports with offline local outbox queue.</p>
          </InfoDisclosure>
          {headerBadge}
        </div>
      </header>

      {/* 6 Quick-Connect Tiles (1-word status) */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {QUICK_DEVICES.map((d) => {
          const connected = isConnected(d)
          return (
            <button
              key={d.id}
              type="button"
              data-pmd-native="true"
              disabled={d.kind === 'ble' && bleBusy}
              onClick={() => void onDeviceTap(d)}
              className={`flex min-h-[72px] items-center gap-3.5 rounded-2xl border p-3.5 text-left transition active:scale-[.99] ${
                connected
                  ? 'border-emerald-600/40 bg-emerald-50/70 dark:border-emerald-400/50 dark:bg-emerald-500/15'
                  : 'border-black/10 bg-slate-50/80 hover:border-emerald-500/40 hover:bg-white dark:border-white/12 dark:bg-white/[.04] dark:hover:bg-white/[.08]'
              }`}
            >
              <span
                className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border font-mono text-base font-black ${
                  connected
                    ? 'border-emerald-600/30 bg-emerald-600 text-white dark:border-emerald-400/40 dark:bg-emerald-500/25 dark:text-emerald-200'
                    : 'border-black/10 bg-white text-emerald-700 dark:border-white/12 dark:bg-white/10 dark:text-cyan-300'
                }`}
              >
                {d.glyph}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-extrabold text-slate-900 dark:text-white">{d.name}</span>
                <span className={`mt-0.5 block font-mono text-[11px] font-bold ${connected ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-300'}`}>
                  {connected ? 'Connected' : 'Tap to Pair'}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      {/* 1-Tap Sync from Phone Bar */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          data-pmd-native="true"
          onClick={() => fileRef.current?.click()}
          style={{ backgroundColor: '#00a857', color: '#ffffff' }}
          className="min-h-[44px] rounded-xl px-4 text-xs font-bold transition hover:opacity-95 active:scale-[.99]"
        >
          Sync from Phone (XML / CSV / JSON)
        </button>
        <button
          type="button"
          data-pmd-native="true"
          onClick={() => setQrOpen((v) => !v)}
          className="pmd-btn-secondary min-h-[44px] rounded-xl px-4 text-xs font-bold"
        >
          {qrOpen ? 'Hide Phone QR Handoff' : 'Phone QR Handoff'}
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
            <div className="font-mono text-[10px] font-bold uppercase text-emerald-700 dark:text-cyan-300">Phone Handoff Link</div>
            <div className="mt-1 break-all font-mono text-xs text-slate-800 dark:text-white">{handoffUrl}</div>
          </div>
          <button
            type="button"
            data-pmd-native="true"
            onClick={() => {
              void navigator.clipboard?.writeText(handoffUrl).catch(() => {})
              setStatusMsg('Handoff link copied')
            }}
            className="pmd-btn-secondary min-h-[40px] rounded-full px-4 font-mono text-[11px] font-bold"
          >
            Copy Link
          </button>
        </div>
      )}

      {/* Hardened Multi-Format Exporter + Auto-Export on Sync Toggle */}
      <div className="pmd-surface-grouped mt-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
            Auto-Export on Sync
          </span>
          <div className="flex flex-wrap gap-1 rounded-xl border border-black/10 bg-white/70 p-1 dark:border-white/10 dark:bg-white/[.04]" role="radiogroup" aria-label="Auto-Export on Sync mode">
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
                  style={active ? { backgroundColor: '#00a857', color: '#ffffff' } : undefined}
                  className={`min-h-[36px] rounded-lg px-3 font-mono text-[11px] font-bold transition ${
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
              { id: 'neon', label: 'Neon Cloud' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              data-pmd-native="true"
              onClick={() => handleManualExport(btn.id)}
              className="pmd-btn-secondary min-h-[42px] rounded-xl font-mono text-[11px] font-bold"
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <p role="status" className="mt-3 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {statusMsg}
        </p>
      )}
    </section>
  )
}

export default DeviceQuickSyncCard
