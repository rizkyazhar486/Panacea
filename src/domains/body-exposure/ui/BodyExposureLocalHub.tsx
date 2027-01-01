/**
 * @file BodyExposureLocalHub.tsx
 * @description Integrated native Local Hub inside /body-exposure, Body Exposure OS, and Data:
 *  - Vitality Bio-Scrolling (smooth dark-emerald canonical telemetry cards)
 *  - 25 Wearable Hub (real Web Bluetooth GATT HR/HRV receiver + 25 canonical device profiles)
 *  - EMV Dynamic QR/Barcode (Luhn ISO/IEC 7812 rotating tokenized pass bound strictly to signed-in account)
 */

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { STAGE_ROOT_CLASS, TONE, TOUCH, eyebrow, glass, primaryButton, subtleButton } from './atlas-stage/stageTokens'
import { InstrumentPanel } from '../../../shared/ui/InstrumentPanel.tsx'
import {
  TWENTY_FIVE_WEARABLE_CATALOG,
  WEARABLE_CATEGORY_LABEL,
  buildVitalitySummary,
  deriveTokenizedEmvPass,
  encodeCode128Pattern,
  encodeQrMatrix21,
  resolveWearableHubSnapshot,
  verifyLuhnCardNumber,
  type EmvPassMode,
  type WearableCategory,
} from '../engine/localHubEngine'
import {
  discoverConnectedDevices,
  loadBluetoothWearablePanel,
  triggerQuickWearableConnect,
  type ConnectedDeviceRecord,
  type QuickConnectState,
  type WearableSavePatch,
} from '../../devices/index.ts'
import { readUnifiedLocalVitals, recoverSameUserVitalsIntoScope } from '../../identity/index.ts'
import { useOptionalStore } from '../../../lib/store'
import { useOptionalLongitudinalState } from '../../../lib/useLongitudinalState'
import { mergeVitals, type Vitals } from '../../../lib/healthVitals'
import { deretMetrik } from '../../../lib/riwayatVitals'
import { downloadClinicalFhirBundle, printClinicalReport } from '../../clinical-operations'
import { tr } from '../../../lib/i18n'
import { useBahasa } from '../../../lib/useBahasa'

const BluetoothWearablePanel = lazy(loadBluetoothWearablePanel)
const FaceCapture = lazy(() => import('./face-capture/FaceCapture.tsx').then((m) => ({ default: m.FaceCapture })))

export type HubTab = 'vitality' | 'wearables' | 'emv_pass' | 'face'
type FilterCategory = 'all' | WearableCategory

const HUB_TABS: readonly { readonly id: HubTab; readonly label: string; readonly icon: string }[] = [
  { id: 'vitality', label: 'Vitals', icon: 'M2 12h5l3-8 4 16 3-8h5' },
  { id: 'wearables', label: 'Wearables', icon: 'M9 6l1-4h4l1 4 M9 18l1 4h4l1-4 M7 6h10v12H7z' },
  { id: 'emv_pass', label: 'ID pass', icon: 'M3 5h18v14H3z M6 9h3v3H6z M13 9h5 M13 13h4' },
  { id: 'face', label: '3D face', icon: 'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10' },
]

type OpticalDetector = new (options: { formats: string[] }) => {
  detect: (image: HTMLVideoElement | ImageBitmap) => Promise<Array<{ rawValue?: string }>>
}

async function readOpticalCode(image: HTMLVideoElement | File): Promise<string> {
  const Detector = (globalThis as { BarcodeDetector?: OpticalDetector }).BarcodeDetector
  if (!Detector || (image instanceof File && typeof createImageBitmap !== 'function')) {
    return 'Dekoder QR dan barcode tidak tersedia di browser ini.'
  }
  let bitmap: ImageBitmap | undefined
  try {
    const input = image instanceof File ? (bitmap = await createImageBitmap(image)) : image
    const hits = await new Detector({ formats: ['qr_code', 'code_128'] }).detect(input)
    const raw = hits.find(hit => hit.rawValue?.trim())?.rawValue?.trim()
    if (!raw) return 'Kode belum terbaca. Posisikan seluruh kode di dalam bingkai.'
    if (/^\d{16}$/.test(raw) && verifyLuhnCardNumber(raw)) {
      return 'Barcode terbaca · checksum valid · identitas belum diverifikasi.'
    }
    return 'Kode terbaca · identitas belum diverifikasi.'
  } catch {
    return 'Gagal membaca kode. Coba lagi dengan pencahayaan yang cukup.'
  } finally {
    bitmap?.close()
  }
}

function QrSvg({ payload }: { readonly payload: string }) {
  const matrix = useMemo(() => encodeQrMatrix21(payload), [payload])
  return (
    <svg
      role="img"
      aria-label="Token pattern preview"
      data-testid="emv-qr-svg"
      viewBox="0 0 23 23"
      style={{ width: 148, height: 148, borderRadius: 12, background: '#f8fafc', padding: 6, flex: 'none' }}
    >
      <rect x="0" y="0" width="23" height="23" fill="#f8fafc" rx="1" />
      {matrix.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c + 1} y={r + 1} width="1" height="1" fill="#04130b" /> : null,
        ),
      )}
    </svg>
  )
}

function Code128Svg({ value }: { readonly value: string }) {
  const encoded = useMemo(() => encodeCode128Pattern(value), [value])
  return (
    <svg
      role="img"
      aria-label={`Code 128 barcode ${value}`}
      data-testid="code128-barcode-svg"
      viewBox={`0 0 ${encoded.totalModules + 12} 44`}
      preserveAspectRatio="none"
      style={{ width: '100%', maxWidth: 320, height: 52, borderRadius: 8, background: '#f8fafc', padding: '6px 10px' }}
    >
      <rect x="0" y="0" width={encoded.totalModules + 12} height="44" fill="#f8fafc" />
      {encoded.bars.map((bar, idx) => (
        <rect key={idx} x={bar.x + 6} y={4} width={bar.width} height={36} fill="#04130b" />
      ))}
    </svg>
  )
}

/**
 * Aksi sekunder yang jarang dipakai (export, cetak) disembunyikan di balik satu tombol,
 * supaya hanya ada satu aksi utama yang terlihat per layar (CLAUDE.md §9).
 */
function OverflowMenu({
  items,
}: {
  readonly items: readonly { readonly key: string; readonly label: string; readonly title?: string; readonly onSelect: () => void }[]
}) {
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    const onDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [open])

  return (
    <div ref={boxRef} style={{ position: 'relative' }}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More actions"
        data-testid="hub-overflow-toggle"
        onClick={() => setOpen((value) => !value)}
        className="as-focus as-fade"
        style={{
          ...subtleButton,
          minHeight: TOUCH,
          minWidth: TOUCH,
          padding: '0 10px',
          borderRadius: 12,
          fontSize: 16,
          fontWeight: 800,
          borderColor: TONE.lineStrong,
          color: TONE.text,
        }}
      >
        ⋯
      </button>
      {open && (
        <div
          role="menu"
          data-testid="hub-overflow-menu"
          style={{
            ...glass,
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            zIndex: 20,
            minWidth: 210,
            padding: 6,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            background: TONE.panelSolid,
          }}
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              title={item.title}
              onClick={() => { setOpen(false); item.onSelect() }}
              className="as-focus as-fade"
              style={{
                minHeight: TOUCH,
                padding: '0 12px',
                borderRadius: 10,
                border: '1px solid transparent',
                background: 'transparent',
                color: TONE.text,
                fontSize: 12,
                fontWeight: 700,
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function BodyExposureLocalHub({
  initialTab = 'vitality',
  compact = false,
}: {
  readonly initialTab?: HubTab
  readonly compact?: boolean
} = {}) {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const store = useOptionalStore()
  const longitudinal = useOptionalLongitudinalState()
  const account = store?.account ?? null
  const patient = store?.activePatient ?? null

  const [tab, setTab] = useState<HubTab>(initialTab)
  const [category, setCategory] = useState<FilterCategory>('all')
  const [showBluetoothPanel, setShowBluetoothPanel] = useState(false)
  const [showCatalog, setShowCatalog] = useState(false)
  const [emvMode, setEmvMode] = useState<EmvPassMode>('wristband')
  const [epochMs, setEpochMs] = useState<number>(() => Date.now())
  const [subtleHex, setSubtleHex] = useState<string | null>(null)
  const [vitals, setVitals] = useState<Vitals>(() =>
    readUnifiedLocalVitals(account, {
      patient,
      patientVitals: patient ? store?.state.vitals[patient.id] : undefined,
      sleepLogs: store?.state.sleepLogs,
    }),
  )
  const [bleQuick, setBleQuick] = useState<QuickConnectState | null>(null)
  const [connectedDevices, setConnectedDevices] = useState<ConnectedDeviceRecord[]>([])
  const [recoveryNotice, setRecoveryNotice] = useState('')

  const [scannerActive, setScannerActive] = useState(false)
  const [scannerStatus, setScannerStatus] = useState<'idle' | 'requesting' | 'active' | 'denied' | 'unsupported'>('idle')
  const [scannedResult, setScannedResult] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const cameraRequest = useRef(0)

  const scanVersion = useRef(0)
  const [readingCode, setReadingCode] = useState(false)
  const scan = async (source: HTMLVideoElement | File) => {
    const version = ++scanVersion.current
    setReadingCode(true)
    const message = await readOpticalCode(source)
    if (version === scanVersion.current) {
      setScannedResult(message)
      setReadingCode(false)
    }
  }

  const stopScanner = () => {
    scanVersion.current++
    setReadingCode(false)
    setScannedResult(null)
    cameraRequest.current++
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setScannerActive(false)
    setScannerStatus('idle')
  }

  const startScanner = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setScannerStatus('unsupported')
      return
    }
    const request = ++cameraRequest.current
    setScannerStatus('requesting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      if (request !== cameraRequest.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      streamRef.current = stream
      setScannerStatus('active')
      setScannerActive(true)
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.play().catch(() => {})
      }
    } catch {
      if (request === cameraRequest.current) setScannerStatus('denied')
    }
  }

  useEffect(() => {
    if (scannerActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      videoRef.current.play().catch(() => {})
    }
  }, [scannerActive])

  useEffect(() => {
    return () => {
      cameraRequest.current++
      scanVersion.current++
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
      }
    }
  }, [])

  const handleExportFhir = () => {
    downloadClinicalFhirBundle({ vitals, patient, account })
  }

  useEffect(() => {
    const refresh = () =>
      setVitals(
        readUnifiedLocalVitals(account, {
          patient,
          patientVitals: patient ? store?.state.vitals[patient.id] : undefined,
          sleepLogs: store?.state.sleepLogs,
        }),
      )
    refresh()
    const refreshDevices = () => {
      void discoverConnectedDevices({
        ownerEmail: account?.email,
        vitalsSource: typeof vitals.source === 'string' ? vitals.source : undefined,
      }).then(setConnectedDevices)
    }
    refreshDevices()
    window.addEventListener('panacea:devices-updated', refreshDevices)
    window.addEventListener('panacea:health-updated', refresh)
    window.addEventListener('panacea:health-updated', refreshDevices)
    window.addEventListener('panacea:body-character-updated', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('panacea:devices-updated', refreshDevices)
      window.removeEventListener('panacea:health-updated', refresh)
      window.removeEventListener('panacea:health-updated', refreshDevices)
      window.removeEventListener('panacea:body-character-updated', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [account, patient, store?.state.vitals, store?.state.sleepLogs, vitals.source])

  useEffect(() => {
    const timer = window.setInterval(() => setEpochMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const rotationWindow = Math.floor(epochMs / 15000)
  useEffect(() => {
    let active = true
    if (!account?.id || typeof crypto === 'undefined' || !crypto.subtle) {
      setSubtleHex(null)
      return () => { active = false }
    }
    const seed = `${account.id}|${patient?.mrn ?? ''}|${rotationWindow}`
    crypto.subtle
      .digest('SHA-256', new TextEncoder().encode(seed))
      .then((buf) => {
        if (!active) return
        setSubtleHex(Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join(''))
      })
      .catch(() => { if (active) setSubtleHex(null) })
    return () => { active = false }
  }, [account?.id, patient?.mrn, rotationWindow])

  const wearableSnapshot = useMemo(
    () => resolveWearableHubSnapshot(vitals, longitudinal),
    [vitals, longitudinal],
  )

  const emvPass = useMemo(
    () =>
      deriveTokenizedEmvPass({
        accountId: account?.id,
        accountName: account?.name || patient?.name,
        mrn: patient?.mrn,
        role: account?.role,
        allergies: patient?.allergies,
        chronicConditions: patient?.chronicConditions,
        epochMs,
        subtleSha256Hex: subtleHex,
      }),
    [account?.id, account?.name, account?.role, patient?.name, patient?.mrn, patient?.allergies, patient?.chronicConditions, epochMs, subtleHex],
  )

  const vitality = useMemo(
    () => buildVitalitySummary({ wearableSnapshot, longitudinal }),
    [wearableSnapshot, longitudinal],
  )

  const filteredDevices = useMemo(
    () => category === 'all' ? wearableSnapshot.devices : wearableSnapshot.devices.filter((d) => d.device.category === category),
    [category, wearableSnapshot.devices],
  )

  const previousRmssd = useMemo(() => deretMetrik('hrvRmssdMs', 90).map((t) => t.nilai), [vitals])

  const saveBluetoothReading = (patch: WearableSavePatch) => {
    setVitals(mergeVitals(patch))
  }

  const toneBadgeColor = (tone: 'live' | 'warn' | 'muted') =>
    tone === 'live' ? TONE.liveText : tone === 'warn' ? TONE.sim : TONE.dim

  return (
    <section
      id="body-exposure-local-hub"
      data-testid="body-exposure-local-hub"
      aria-label="Body Exposure Local Hub"
      className={STAGE_ROOT_CLASS}
      style={{
        marginTop: compact ? 8 : 16,
        borderRadius: 24,
        border: `1px solid ${TONE.line}`,
        background: TONE.bg,
        color: TONE.text,
        padding: compact ? 14 : 16,
        overflowX: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          paddingBottom: 12,
          borderBottom: `1px solid ${TONE.line}`,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: compact ? 16 : 18, color: TONE.text }}>Body Exposure</h3>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Local Hub views">
            {HUB_TABS.map((item) => {
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={active}
                  onClick={() => {
                    if (tab === 'emv_pass' && item.id !== tab) stopScanner()
                    setTab(item.id)
                  }}
                  className="as-focus as-hover as-fade"
                  style={{
                    minHeight: TOUCH,
                    padding: '0 14px',
                    borderRadius: 12,
                    border: `1px solid ${active ? 'rgba(34, 211, 238, 0.55)' : TONE.line}`,
                    background: active ? 'rgba(6, 182, 212, 0.2)' : TONE.raised,
                    color: active ? '#a5f3fc' : TONE.text,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" style={{ verticalAlign: 'middle', marginRight: 6 }}>
                    <path d={item.icon} />
                  </svg>
                  {item.label}
                </button>
              )
            })}
          </div>

          <div className="pmd-print-hide" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              data-pmd-native="true"
              onClick={() => void triggerQuickWearableConnect(setBleQuick)}
              disabled={bleQuick?.status === 'connecting'}
              data-testid="hub-auto-connect-wearable"
              style={{
                ...primaryButton,
                width: 'auto',
                minHeight: TOUCH,
                padding: '0 14px',
                borderRadius: 12,
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              {bleQuick?.status === 'connecting'
                ? '\u231b Connecting\u2026'
                : bleQuick?.status === 'connected'
                ? `\u25cf ${bleQuick.bpm ? `${bleQuick.bpm} bpm Live` : 'Wearable Connected'}`
                : '\u26a1 Connect'}
            </button>
            <OverflowMenu
              items={[
                {
                  key: 'fhir',
                  label: `\ud83d\udce5 ${tr('Export FHIR R4')}`,
                  title: tr('Download data in the HL7 FHIR R4 SATUSEHAT standard format'),
                  onSelect: handleExportFhir,
                },
                {
                  key: 'pdf',
                  label: '\ud83d\udda8\ufe0f Cetak PDF',
                  title: tr('Print the card or clinical report as a PDF'),
                  onSelect: () => printClinicalReport(),
                },
              ]}
            />
          </div>
        </div>
      </div>

      {bleQuick && (
        <div style={{ marginTop: 8, fontSize: 11.5, fontWeight: 600, color: bleQuick.status === 'connected' ? TONE.liveText : TONE.dim }}>
          {bleQuick.message}
        </div>
      )}

      {tab === 'vitality' && (
        <div style={{ marginTop: 14 }}>
          <InstrumentPanel
            markers={{ 'data-testid': 'vitality-instrument-panel' }}
            ariaLabel="Recorded vitals beside this body view"
            style={{ border: 'none', padding: 0, background: 'transparent' }}
            eyebrow={
              <span style={{ ...eyebrow, color: toneBadgeColor(vitality.statusTone) }}>{vitality.badge}</span>
            }
            primary={vitality.primary}
            secondary={vitality.secondary}
            ringMeta={`${vitality.availableCount}/${vitality.totalCount} signals`}
            trailing={
              <a
                href={vitality.depthHref}
                className="panacea-instrument-checkin h-full"
                title={vitality.depthLabel}
                aria-label={vitality.depthLabel}
              >
                <span>Longevity</span>
              </a>
            }
            footer={
              <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <p style={{ margin: 0, fontSize: 12, lineHeight: 1.45, color: TONE.dim, flex: '1 1 280px' }}>{vitality.summary}</p>
                <a
                  href={vitality.actionHref}
                  data-testid="vitality-primary-action"
                  data-pmd-native="true"
                  className="pmd-print-hide"
                  style={{
                    ...subtleButton,
                    width: 'auto',
                    minHeight: 38,
                    padding: '0 14px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textDecoration: 'none',
                    borderColor: TONE.lineStrong,
                    color: TONE.liveText,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {vitality.actionLabel} →
                </a>
              </div>
            }
          />
        </div>
      )}

      {tab === 'wearables' && (
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ ...glass, padding: 14 }} data-testid="connected-devices-vault">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ ...eyebrow, color: TONE.liveText }}>Connected Wearables ({connectedDevices.length})</div>
                <div style={{ marginTop: 3, fontSize: 12, color: TONE.dim }}>
                  Pair watches, rings, or import Apple Health/WHOOP/Garmin files in Device Sync Hub.
                </div>
              </div>
              <a
                href="#/sync"
                data-pmd-native="true"
                className="pmd-print-hide"
                style={{
                  ...primaryButton,
                  width: 'auto',
                  flexShrink: 0,
                  minHeight: 40,
                  display: 'inline-flex',
                  alignItems: 'center',
                  textDecoration: 'none',
                  padding: '0 16px',
                  fontSize: 13,
                  whiteSpace: 'nowrap',
                }}
              >
                Open Device Sync Hub →
              </a>
            </div>
            {recoveryNotice && (
              <div style={{ marginTop: 8, fontSize: 11, fontWeight: 700, color: TONE.liveText }}>{recoveryNotice}</div>
            )}
            {connectedDevices.length > 0 ? (
              <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
                {connectedDevices.map((dev) => (
                  <div key={dev.id} style={{ borderRadius: 12, border: `1px solid ${TONE.live}`, background: 'rgba(0, 191, 99, 0.08)', padding: '9px 11px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 10, fontWeight: 800, color: TONE.liveText }}>
                      <span>{dev.transport.toUpperCase()}</span>
                      <span>{dev.batteryPercent != null ? `${dev.batteryPercent}%` : dev.pairedInBrowser ? 'PAIRED' : 'SYNCED'}</span>
                    </div>
                    <div style={{ marginTop: 3, fontSize: 13, fontWeight: 800, color: TONE.text }}>{dev.name}</div>
                    <div style={{ marginTop: 2, fontSize: 11, color: TONE.dim }}>
                      Last sync: {dev.lastConnectedAt.slice(0, 16).replace('T', ' ')}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ marginTop: 8, fontSize: 12, color: TONE.faint }}>
                No paired wearable or sync device recorded yet.
              </div>
            )}

            <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => setShowBluetoothPanel((v) => !v)}
                style={{ ...subtleButton, minHeight: TOUCH, fontSize: 11, fontWeight: 700, borderColor: showBluetoothPanel ? TONE.live : TONE.lineStrong, color: showBluetoothPanel ? TONE.liveText : TONE.text }}
              >
                {showBluetoothPanel ? 'Hide Bluetooth HR' : 'Direct Bluetooth HR'}
              </button>
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => setShowCatalog((v) => !v)}
                style={{ ...subtleButton, minHeight: TOUCH, fontSize: 11, fontWeight: 700, borderColor: showCatalog ? TONE.live : TONE.lineStrong, color: showCatalog ? TONE.liveText : TONE.text }}
              >
                {showCatalog ? 'Hide Supported Catalog' : `Browse ${wearableSnapshot.totalCatalogDevices} Supported Devices`}
              </button>
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => {
                  const res = recoverSameUserVitalsIntoScope(account, {
                    patient,
                    patientVitals: patient ? store?.state.vitals[patient.id] : undefined,
                    sleepLogs: store?.state.sleepLogs,
                  })
                  setVitals(
                    readUnifiedLocalVitals(account, {
                      patient,
                      patientVitals: patient ? store?.state.vitals[patient.id] : undefined,
                      sleepLogs: store?.state.sleepLogs,
                    }),
                  )
                  setRecoveryNotice(
                    `Recovered ${res.mergedFieldsCount} metric(s), ${res.historyDaysRecovered} history day(s), ${res.workoutsRecovered} workout(s), ${res.devicesDiscovered} device(s).`,
                  )
                }}
                style={{ ...subtleButton, minHeight: TOUCH, fontSize: 11, fontWeight: 700, borderColor: TONE.lineStrong, color: TONE.dim }}
              >
                Recover Device Logs
              </button>
            </div>
          </div>

          {showBluetoothPanel && (
            <div style={{ ...glass, padding: 14 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <div style={{ ...eyebrow, color: TONE.liveText }}>Direct Web Bluetooth GATT Connection</div>
                  <div style={{ marginTop: 4, fontSize: 13, fontWeight: 700, color: TONE.text }}>
                    Connect your Bluetooth chest strap, smart watch, or screenless band (0x180D Heart Rate / RR HRV)
                  </div>
                </div>
                <a href="#/sync" style={{ ...subtleButton, minHeight: TOUCH, display: 'inline-flex', alignItems: 'center', textDecoration: 'none', color: TONE.liveText }}>
                  Device Sync Hub →
                </a>
              </div>
              <div style={{ marginTop: 12 }}>
                <Suspense fallback={<div style={{ fontSize: 12, color: TONE.dim }}>Loading Bluetooth receiver…</div>}>
                  <BluetoothWearablePanel onSave={saveBluetoothReading} previousRmssd={previousRmssd} />
                </Suspense>
              </div>
            </div>
          )}

          {showCatalog && (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: TONE.dim }}>
                  Supported Catalog: <strong style={{ color: TONE.liveText }}>{wearableSnapshot.devicesWithData}</strong> of{' '}
                  <strong>{wearableSnapshot.totalCatalogDevices}</strong> device profiles have live/recorded channels ({wearableSnapshot.recordedSignalsCount} metrics)
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Filter wearable category">
                  {(['all', 'watch_strap', 'ring_audio', 'patch_biosensor', 'clinical_monitor', 'home_iot'] as const).map((cat) => {
                    const active = category === cat
                    const label = cat === 'all' ? `All (${TWENTY_FIVE_WEARABLE_CATALOG.length})` : WEARABLE_CATEGORY_LABEL[cat]
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setCategory(cat)}
                        className="as-focus as-fade"
                        style={{
                          minHeight: TOUCH,
                          padding: '0 12px',
                          borderRadius: 10,
                          border: `1px solid ${active ? TONE.live : TONE.line}`,
                          background: active ? TONE.active : TONE.raised,
                          color: active ? TONE.onActive : TONE.dim,
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div data-testid="wearables-catalog-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))', gap: 10 }}>
                {filteredDevices.map((entry) => (
                  <div key={entry.device.id} style={{ ...glass, padding: 12, border: `1px solid ${entry.hasRecordedSignal ? TONE.live : TONE.line}`, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ fontSize: 10, fontWeight: 800, color: TONE.faint }}>#{String(entry.device.slot).padStart(2, '0')} · {entry.device.transport}</span>
                      <span style={{ fontSize: 10, fontWeight: 800, color: entry.hasRecordedSignal ? TONE.liveText : TONE.dim }}>
                        {entry.hasRecordedSignal ? 'SIGNAL ACTIVE' : 'AWAITING SYNC'}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: TONE.text }}>{entry.device.name}</div>
                    <div style={{ fontSize: 11, lineHeight: 1.4, color: TONE.dim }}>{entry.device.summary}</div>
                    {entry.recordedPairs.length > 0 ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                        {entry.recordedPairs.map((pair) => (
                          <span key={pair.key} style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: 'rgba(0, 191, 99, 0.14)', border: `1px solid ${TONE.live}`, color: TONE.liveText, fontVariantNumeric: 'tabular-nums' }}>
                            {pair.label}: {pair.value}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: 11, color: TONE.faint }}>Feeds: {entry.device.metricKeys.join(', ')} (not recorded yet)</div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'face' && (
        <Suspense fallback={<div style={{ marginTop: 14, fontSize: 12, color: TONE.dim }}>Loading face capture…</div>}>
          <FaceCapture />
        </Suspense>
      )}

      {tab === 'emv_pass' && (
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!emvPass.ok ? (
            <div data-testid="emv-pass-locked" style={{ ...glass, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ ...eyebrow, color: TONE.sim }}>Identity Binding Required</div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: TONE.text }}>{emvPass.message}</p>
              <a href="#/profile" style={{ ...primaryButton, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 'auto', alignSelf: 'flex-start', textDecoration: 'none' }}>
                Sign In / Manage Account →
              </a>
            </div>
          ) : (
            <div data-testid="emv-pass-active" style={{ ...glass, padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <div style={{ ...eyebrow, color: TONE.liveText }}>
                    ISO/IEC 7812 Luhn Verified · 15s Rotating Token ({emvPass.secondsRemaining}s)
                  </div>
                  <div style={{ marginTop: 4, fontSize: 16, fontWeight: 800, color: TONE.text }}>
                    {emvPass.holderName} · MRN {emvPass.maskedMrn}
                  </div>
                  <div style={{ marginTop: 2, fontSize: 12, fontVariantNumeric: 'tabular-nums', color: TONE.dim }}>
                    Token dPAN: {emvPass.tokenizedDevicePanMasked} · ATC #{emvPass.atcCounter} · ARQC {emvPass.arqcHex} · dCVV {emvPass.dynamicDcvv}
                  </div>
                </div>

                <div className="pmd-print-hide" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Token pass variant">
                  {([
                    { id: 'universal', label: 'Universal preview' },
                    { id: 'emergency', label: 'Emergency preview' },
                    { id: 'wristband', label: 'Code-128 Band' },
                  ] as const).map((variant) => {
                    const active = emvMode === variant.id
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        data-pmd-native="true"
                        aria-pressed={active}
                        onClick={() => setEmvMode(variant.id)}
                        className="as-focus as-fade"
                        style={{
                          minHeight: 38,
                          padding: '0 12px',
                          borderRadius: 10,
                          border: `1px solid ${active ? 'rgba(34, 211, 238, 0.55)' : TONE.line}`,
                          background: active ? 'rgba(6, 182, 212, 0.2)' : TONE.raised,
                          color: active ? '#a5f3fc' : TONE.text,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {variant.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
                {emvMode !== 'wristband' && (
                  <figure style={{ margin: 0 }}>
                    <QrSvg payload={emvMode === 'emergency' ? emvPass.payloads.emergency : emvPass.payloads.universal} />
                    <figcaption style={{ fontSize: 11, color: TONE.dim }}>Visual preview · unscannable</figcaption>
                  </figure>
                )}
                <div style={{ flex: '1 1 240px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {emvMode === 'wristband' && (
                    <div style={{ display: 'inline-flex', alignSelf: 'flex-start', padding: '8px 10px', borderRadius: 10, background: '#ffffff', border: '1px solid rgba(255,255,255,0.2)' }}>
                      <Code128Svg value={emvPass.payloads.wristbandCode128} />
                    </div>
                  )}
                  <div style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums', color: TONE.dim }}>
                    Wristband Code-128: <strong style={{ color: TONE.text }}>{emvPass.payloads.wristbandCode128}</strong>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                    <div style={{ borderRadius: 10, border: `1px solid ${TONE.line}`, padding: '8px 10px' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: TONE.faint }}>Recorded Allergies</div>
                      <div style={{ marginTop: 2, fontSize: 12, fontWeight: 700, color: TONE.text }}>{emvPass.emergencyFacts.allergiesLabel}</div>
                    </div>
                    <div style={{ borderRadius: 10, border: `1px solid ${TONE.line}`, padding: '8px 10px' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: TONE.faint }}>Chronic Conditions</div>
                      <div style={{ marginTop: 2, fontSize: 12, fontWeight: 700, color: TONE.text }}>{emvPass.emergencyFacts.conditionsLabel}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* QR Scanner & Verifier UI with clear device permission states */}
              <div className="pmd-print-hide" style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${TONE.line}` }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: TONE.text }}>{tr('Medical token scanning & verification')}</span>
                    <span style={{ marginLeft: 8, fontSize: 10, color: TONE.dim }}>{tr('Live camera or image file')}</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {!scannerActive ? (
                      <button
                        type="button"
                        data-pmd-native="true"
                        onClick={startScanner}
                        disabled={scannerStatus === 'requesting'}
                        style={{ ...primaryButton, minHeight: 38, padding: '0 14px', fontSize: 11.5, width: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        📷 {tr('Open scanner camera')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-pmd-native="true"
                        onClick={stopScanner}
                        style={{ ...subtleButton, minHeight: 38, padding: '0 14px', fontSize: 11.5, borderColor: '#ef4444', color: '#ef4444' }}
                      >
                        ✕ {tr('Close camera')}
                      </button>
                    )}
                    <label style={{ ...subtleButton, minHeight: TOUCH, padding: '0 14px', fontSize: 11, display: 'inline-flex', alignItems: 'center', cursor: 'pointer', color: TONE.liveText, borderColor: TONE.lineStrong }}>
                      📁 {tr('Upload QR image')}
                      <input
                        type="file"
                        disabled={readingCode}
                        accept="image/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          if (!file) return
                          e.target.value = ''
                          await scan(file)
                        }}
                        style={{ display: 'none' }}
                      />
                    </label>
                  </div>
                </div>

                {scannerStatus === 'requesting' && (
                  <p style={{ margin: '8px 0 0', fontSize: 11, color: TONE.sim }}>
                    {tr('Requesting camera permission in your browser…')}
                  </p>
                )}

                {scannerStatus === 'denied' && (
                  <p style={{ margin: '8px 0 0', fontSize: 11, color: '#f87171' }}>
                    {tr('Camera permission is blocked in this site’s settings. You can still use the')} <strong>{tr('Upload QR image')}</strong> {tr('button above.')}
                  </p>
                )}

                {scannerStatus === 'unsupported' && (
                  <p style={{ margin: '8px 0 0', fontSize: 11, color: TONE.dim }}>
                    {tr('This browser does not support a live camera on this route. Use the')} <strong>{tr('Upload QR image')}</strong> {tr('button instead.')}
                  </p>
                )}

                {scannerActive && (
                  <div style={{ marginTop: 10, position: 'relative', maxWidth: 360, borderRadius: 14, overflow: 'hidden', border: `1px solid ${TONE.live}` }}>
                    <video ref={videoRef} playsInline autoPlay muted style={{ width: '100%', height: 220, objectFit: 'cover', background: '#000' }} />
                    <div style={{ position: 'absolute', inset: 24, border: '2px dashed #00bf63', borderRadius: 10, pointerEvents: 'none' }} />
                    <div style={{ position: 'absolute', bottom: 8, left: 8, right: 8, background: 'rgba(0,0,0,0.7)', borderRadius: 6, padding: '4px 8px', fontSize: 10, color: '#a7f3d0', textAlign: 'center' }}>
                      Arahkan kamera ke QR / Barcode kartu EMVCo
                    </div>
                  </div>
                )}

                {scannerActive && (
                  <button type="button" disabled={readingCode} style={{ ...primaryButton, minHeight: TOUCH }}
                    onClick={() => { if (videoRef.current) void scan(videoRef.current) }}>
                    {readingCode ? 'Memindai…' : 'Pindai kode'}
                  </button>
                )}

                {scannedResult && (
                  <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 10, background: 'rgba(0, 191, 99, 0.1)', border: `1px solid ${TONE.live}`, fontSize: 11, color: TONE.liveText }}>
                    {scannedResult}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div style={{ marginTop: 14, paddingTop: 10, borderTop: `1px solid ${TONE.line}`, fontSize: 11, color: TONE.dim }}>
        <strong style={{ color: TONE.gate }}>Clinical Boundary (clinicallyReviewed: false):</strong> Integrated telemetry and tokenized ID cards support personal tracking and clinical triage workflow preparation; licensed clinician review is required for diagnostic or therapeutic decisions.
      </div>
    </section>
  )
}
