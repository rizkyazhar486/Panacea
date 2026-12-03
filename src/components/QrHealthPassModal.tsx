import { useEffect, useMemo, useRef, useState } from 'react'
import { Portal } from './Portal'
import { deriveTokenizedEmvPass, encodeCode128Pattern, encodeQrMatrix21 } from '../domains/body-exposure/engine/localHubEngine'
import { pack128ByteFrontierFrame } from '../domains/body-exposure/engine/systemBoard'
import {
  buildOtpAuthUri,
  encodePairingQrPayload,
  enrollDevicePasskey,
  generateTotpSecret,
  getTotpEnrollment,
  isWebAuthnAvailable,
  listPasskeys,
  listRememberedAccounts,
  parsePairingQrPayload,
  removePasskey,
  removeTotpEnrollment,
  saveTotpEnrollment,
  verifyDevicePasskey,
  verifyTotpCode,
  type RememberedProfile,
} from '../domains/identity/webAuthnTotp'
import {
  adoptAllDeviceLocalBuckets,
  exportFullLocalVault,
  readUnifiedLocalVitals,
  restoreFullLocalVault,
} from '../domains/identity/localRecovery'
import {
  discoverConnectedDevices,
  type ConnectedDeviceRecord,
} from '../domains/devices/index.ts'
import { OWNER_EMAIL, useOptionalStore } from '../lib/store'
import type { Role } from '../lib/types'
import {
  getEmailError,
  isValidEmail,
  isValidOtpCode,
  isValidQrPayload,
  sanitizeEmail,
  sanitizeOtpCode,
} from '../shared/validation/formValidation'
import { tr } from '../lib/i18n'
import { useBahasa } from '../lib/useBahasa'

export type QrModalInitialTab = 'qr' | 'authenticator' | 'recovery'

interface QrHealthPassModalProps {
  readonly open: boolean
  readonly initialTab?: QrModalInitialTab
  readonly onClose: () => void
  /** Provided when invoked from Login screen (unauthenticated mode). */
  readonly onAuthenticate?: (profile: { email: string; name: string; role: Role; patientId?: string }) => void
}

function QrSvgBox({ payload, label }: { readonly payload: string; readonly label: string }) {
  const matrix = useMemo(() => encodeQrMatrix21(payload), [payload])
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 23 23"
      style={{ width: 156, height: 156, borderRadius: 12, background: '#ffffff', padding: 8, border: '1px solid rgba(15,23,42,0.12)' }}
    >
      <rect x="0" y="0" width="23" height="23" fill="#ffffff" rx="1" />
      {matrix.map((row, r) =>
        row.map((on, c) => (on ? <rect key={`${r}-${c}`} x={c + 1} y={r + 1} width="1" height="1" fill="#064e3b" /> : null)),
      )}
    </svg>
  )
}

function BarcodeSvgBox({ value }: { readonly value: string }) {
  const encoded = useMemo(() => encodeCode128Pattern(value), [value])
  return (
    <svg
      role="img"
      aria-label={`Code 128 barcode ${value}`}
      viewBox={`0 0 ${encoded.totalModules + 12} 44`}
      preserveAspectRatio="none"
      style={{ width: '100%', maxWidth: 320, height: 52, borderRadius: 8, background: '#ffffff', padding: '6px 10px', border: '1px solid rgba(15,23,42,0.12)' }}
    >
      <rect x="0" y="0" width={encoded.totalModules + 12} height="44" fill="#ffffff" />
      {encoded.bars.map((bar, idx) => (
        <rect key={idx} x={bar.x + 6} y={4} width={bar.width} height={36} fill="#04130b" />
      ))}
    </svg>
  )
}

export function QrHealthPassModal({
  open,
  initialTab = 'qr',
  onClose,
  onAuthenticate,
}: QrHealthPassModalProps) {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const store = useOptionalStore()
  const account = store?.account ?? null
  const patient = store?.activePatient ?? null

  const [tab, setTab] = useState<QrModalInitialTab>(initialTab)
  const [qrMode, setQrMode] = useState<'universal' | 'emergency' | 'pairing'>('universal')
  const [epochMs, setEpochMs] = useState(() => Date.now())
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  // Authenticator & Passkey states
  const [totpCode, setTotpCode] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authEmailTouched, setAuthEmailTouched] = useState(false)
  const [draftSecret, setDraftSecret] = useState<string | null>(null)
  const [draftVerifyCode, setDraftVerifyCode] = useState('')

  // QR / Barcode scan & pairing input
  const [scanInput, setScanInput] = useState('')
  const [camActive, setCamActive] = useState(false)
  const [devices, setDevices] = useState<ConnectedDeviceRecord[]>([])
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  useEffect(() => {
    if (!open || !account) return
    void discoverConnectedDevices({ ownerEmail: account.email }).then(setDevices)
  }, [open, account, busy])

  useEffect(() => {
    if (!open) return
    setTab(initialTab)
    setStatus('')
    setAuthEmailTouched(false)
  }, [open, initialTab])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open || !account) return
    const timer = window.setInterval(() => setEpochMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [open, account])

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setCamActive(false)
  }

  useEffect(() => {
    if (!open) stopCamera()
    return () => stopCamera()
  }, [open])

  const remembered = useMemo<RememberedProfile[]>(
    () =>
      listRememberedAccounts({
        profiles: store?.state.profiles,
        patients: store?.state.patients,
        ownerEmail: OWNER_EMAIL,
      }),
    [store?.state.profiles, store?.state.patients, open],
  )

  useEffect(() => {
    if (!authEmail && remembered.length > 0) setAuthEmail(remembered[0].email)
  }, [remembered, authEmail])

  const emv = useMemo(
    () =>
      account
        ? deriveTokenizedEmvPass({
            accountId: account.id,
            accountName: account.name || patient?.name,
            mrn: patient?.mrn,
            role: account.role,
            allergies: patient?.allergies,
            chronicConditions: patient?.chronicConditions,
            epochMs,
          })
        : null,
    [account, patient, epochMs],
  )

  const frontierFrame = useMemo(() => {
    if (!account) return null
    const v = readUnifiedLocalVitals(account, { patient })
    const packed = pack128ByteFrontierFrame({
      hrBpm: (v.restingHr ?? v.heartRate) ?? null,
      hrvMs: v.hrvMs ?? null,
      spo2Pct: v.spo2Pct ?? null,
      systolicMmHg: v.systolic ?? null,
      diastolicMmHg: v.diastolic ?? null,
      epochSec: Math.floor(epochMs / 1000),
    })
    if (!packed.ok) return null
    const hex = Array.from(packed.bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    return { byteLength: packed.byteLength, txMsAt9600bps: packed.txMsAt9600bps, hex }
  }, [account, patient, epochMs])

  const pairingPayload = useMemo(
    () => (account ? encodePairingQrPayload(account) : ''),
    [account],
  )

  const boundPasskeys = useMemo(
    () => (account ? listPasskeys(account.email) : listPasskeys()),
    [account, open, busy],
  )

  const activeTotp = useMemo(
    () => (account ? getTotpEnrollment(account.email) : null),
    [account, open, busy],
  )

  if (!open) return null

  const startScanner = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setStatus('Camera scanning is unavailable on this browser. Paste a Pairing QR or Code-128 value below.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      streamRef.current = stream
      setCamActive(true)
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          void videoRef.current.play().catch(() => {})
        }
      })
      const BD = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => { detect: (src: ImageBitmapSource) => Promise<{ rawValue?: string }[]> } }).BarcodeDetector
      if (BD) {
        const detector = new BD({ formats: ['qr_code', 'code_128', 'ean_13'] })
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return
          try {
            const hits = await detector.detect(videoRef.current)
            const raw = hits[0]?.rawValue?.trim()
            if (raw) {
              setScanInput(raw)
              stopCamera()
              handleQrLogin(raw)
              return
            }
          } catch {
            /* ignore transient frame decode errors */
          }
          if (streamRef.current) window.setTimeout(() => void tick(), 450)
        }
        window.setTimeout(() => void tick(), 600)
      } else {
        setStatus('Camera opened. Point at a QR code or paste the pairing/pass code below if your browser lacks native BarcodeDetector.')
      }
    } catch {
      setStatus('Camera permission denied or unavailable. You can paste a Pairing QR / Code-128 token below.')
    }
  }

  const handleEnrollPasskey = async () => {
    if (!account) return
    setBusy(true)
    const res = await enrollDevicePasskey(account)
    setBusy(false)
    setStatus(res.ok ? 'Passkey (TouchID / FaceID) bound to this device!' : res.message)
  }

  const handleStartTotp = () => {
    if (!account) return
    setDraftSecret(generateTotpSecret())
    setDraftVerifyCode('')
    setStatus('Scan or copy the key into Google Authenticator / Apple Passwords, then verify one 6-digit code.')
  }

  const handleConfirmTotp = async () => {
    if (!account || !draftSecret) return
    setBusy(true)
    const valid = await verifyTotpCode(draftSecret, draftVerifyCode)
    setBusy(false)
    if (!valid) {
      setStatus('Invalid 6-digit code. Wait for the next 30s rotation and try again.')
      return
    }
    saveTotpEnrollment({
      email: account.email,
      name: account.name,
      role: account.role,
      secret: draftSecret,
      enabledAt: new Date().toISOString(),
    })
    setDraftSecret(null)
    setDraftVerifyCode('')
    setStatus('Authenticator (TOTP 6-digit) enabled for passwordless login!')
  }

  const handlePasskeySignIn = async () => {
    setBusy(true)
    const res = await verifyDevicePasskey(authEmail || undefined)
    setBusy(false)
    if (!res.ok) {
      setStatus(res.message)
      return
    }
    onAuthenticate?.({
      email: res.record.email,
      name: res.record.name,
      role: res.record.role,
    })
    onClose()
  }

  const handleTotpSignIn = async () => {
    const email = authEmail.trim().toLowerCase()
    const enrollment = getTotpEnrollment(email)
    if (!enrollment) {
      setStatus('No Authenticator key found on this browser for that email. Sign in first and bind one under QR/Auth.')
      return
    }
    setBusy(true)
    const ok = await verifyTotpCode(enrollment.secret, totpCode)
    setBusy(false)
    if (!ok) {
      setStatus('6-digit Authenticator code is incorrect or expired.')
      return
    }
    onAuthenticate?.({
      email: enrollment.email,
      name: enrollment.name,
      role: enrollment.role,
    })
    onClose()
  }

  const handleQrLogin = (rawValue?: string) => {
    const raw = (rawValue ?? scanInput).trim()
    if (!raw) {
      setStatus('Scan or paste a Panacea Pairing QR (PANACEA:PAIR:v1:...) or Health Pass barcode.')
      return
    }
    const parsedPairing = parsePairingQrPayload(raw)
    if (parsedPairing) {
      onAuthenticate?.({
        email: parsedPairing.email,
        name: parsedPairing.name,
        role: parsedPairing.role,
        patientId: parsedPairing.patientId,
      })
      onClose()
      return
    }
    // Match an active device Health Pass EMV QR or Code-128 wristband belonging to a remembered account
    for (const candidate of remembered) {
      const derived = deriveTokenizedEmvPass({
        accountId: `local:${encodeURIComponent(candidate.email)}`,
        accountName: candidate.name,
        role: candidate.role,
        mrn: candidate.patientId,
        epochMs: Date.now(),
      })
      if (!derived.ok) continue
      const last4 = derived.tokenizedDevicePanFull.slice(-4)
      if (
        raw === derived.payloads.universal ||
        raw === derived.payloads.emergency ||
        raw.startsWith(`PM-${last4}-`) ||
        raw.includes(`DPAN:${last4}`)
      ) {
        onAuthenticate?.({
          email: candidate.email,
          name: candidate.name,
          role: candidate.role,
          patientId: candidate.patientId,
        })
        onClose()
        return
      }
    }
    setStatus('Unrecognized QR/Barcode token. Generate a Pairing QR while signed in to pair another tab or device.')
  }

  const handleManualRecovery = () => {
    if (!account) return
    const summary = adoptAllDeviceLocalBuckets(account, {
      patient,
      patientVitals: patient ? store?.state.vitals[patient.id] : undefined,
      sleepLogs: store?.state.sleepLogs,
    })
    void discoverConnectedDevices({ ownerEmail: account.email }).then(setDevices)
    setStatus(
      `Recovered: ${summary.mergedFieldsCount} vitals field(s), ${summary.historyDaysRecovered} history day(s), ${summary.labsRecovered} lab marker(s), ${summary.workoutsRecovered} workout(s), ${summary.devicesDiscovered} connected device(s).`,
    )
  }

  const handleReconnectAllDevices = async () => {
    setBusy(true)
    const mod = await import('../domains/devices/adapters/quickConnectSession')
    await mod.triggerQuickWearableConnect((st) => setStatus(st.message))
    if (account) void discoverConnectedDevices({ ownerEmail: account.email }).then(setDevices)
    setBusy(false)
  }

  const handleDownloadBackup = () => {
    const vault = exportFullLocalVault(account)
    if (!vault) return
    const blob = new Blob([JSON.stringify(vault, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `panaceamed-vault-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    setStatus('Exported full local datas, logs, and connected devices backup (.json).')
  }

  const activeQrPayload =
    qrMode === 'pairing'
      ? pairingPayload
      : emv?.ok && qrMode === 'emergency'
      ? emv.payloads.emergency
      : emv?.ok
      ? emv.payloads.universal
      : ''

  const canVerifyTotp = !busy && isValidEmail(authEmail) && isValidOtpCode(totpCode)
  const canPairQr = !busy && isValidQrPayload(scanInput)
  const authEmailError = authEmailTouched ? getEmailError(authEmail) : null

  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="PanaceaMed Passkey, Authenticator and QR Health Pass"
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
        className="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 p-0 backdrop-blur-[6px] sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        <div
          className="pmd-surface-card w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-[28px] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:rounded-3xl sm:p-6"
          style={{ boxShadow: 'var(--shadow-sheet)' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="pmd-type-eyebrow">
                {account ? 'Identitas & EMV Pass' : 'Akses Instan Tanpa Kata Sandi'}
              </div>
              <h3 className="pmd-type-title mt-1 text-lg font-semibold">
                {account ? 'QR Pass, Passkey & Data Vault' : 'Authenticator, Passkey & QR'}
              </h3>
            </div>
            <button
              type="button"
              data-pmd-native="true"
              onClick={onClose}
              aria-label={tr('Close dialog')}
              className="pmd-btn-secondary grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full"
            >
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M3.5 3.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div
            className="mt-4 flex gap-1 rounded-2xl p-1"
            style={{ backgroundColor: 'var(--surface-secondary)', border: '1px solid var(--separator)' }}
            role="tablist"
          >
            {(account
              ? [
                  { id: 'qr', label: 'QR & Barcode' },
                  { id: 'authenticator', label: 'Passkey & 2FA' },
                  { id: 'recovery', label: 'Pulihkan Data' },
                ]
              : [
                  { id: 'authenticator', label: 'Passkey & 6-Digit' },
                  { id: 'qr', label: tr('Scan QR / barcode') },
                ]
            ).map((item) => {
              const isSelected = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  data-pmd-native="true"
                  aria-selected={isSelected}
                  onClick={() => setTab(item.id as QrModalInitialTab)}
                  className="min-h-[38px] flex-1 cursor-pointer rounded-xl px-3 text-xs font-semibold transition-colors"
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'var(--surface-primary)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--separator)',
                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--text-tertiary)',
                          border: '1px solid transparent',
                        }
                  }
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          {/* ── AUTHENTICATED MODES ── */}
          {account && tab === 'qr' && emv?.ok && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 6, width: '100%' }}>
                {([
                  { id: 'universal', label: 'EMV QR' },
                  { id: 'emergency', label: 'Emergency QR' },
                  { id: 'pairing', label: 'Pairing Login QR' },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setQrMode(m.id)}
                    style={{
                      flex: 1,
                      minHeight: 36,
                      borderRadius: 10,
                      fontSize: 11,
                      fontWeight: 700,
                      border: qrMode === m.id ? '1px solid #00BF63' : '1px solid rgba(148,163,184,0.25)',
                      background: qrMode === m.id ? '#00BF63' : 'transparent',
                      color: qrMode === m.id ? '#04130b' : 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <QrSvgBox payload={activeQrPayload} label={`${qrMode} QR Pass`} />
              <div style={{ fontSize: 11, opacity: 0.78, textAlign: 'center' }}>
                {account.name} · {emv.tokenizedDevicePanMasked} · Rotates in {emv.secondsRemaining}s
              </div>

              <BarcodeSvgBox value={emv.payloads.wristbandCode128} />
              <div className="font-astro-mono" style={{ fontSize: 11, opacity: 0.78 }}>{emv.payloads.wristbandCode128}</div>

              {frontierFrame && (
                <div className="astro-surface w-full rounded-xl p-3 text-left text-white">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-astro text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-300">
                      Sovereign Pass · 2G/Starlink Delta Frame
                    </span>
                    <span className="font-astro-mono text-[10px] font-bold text-emerald-300">
                      {frontierFrame.byteLength}B · {frontierFrame.txMsAt9600bps}ms @ 9.6kbps
                    </span>
                  </div>
                  <div className="font-astro-mono mt-1 truncate text-[10px] text-slate-300" title={frontierFrame.hex}>
                    PM2G:{frontierFrame.hex}
                  </div>
                  <div className="mt-1 text-[10px] leading-snug text-slate-300">
                    Canonical internal identity pass &amp; recorded-vitals binary frame. Institutional payer clearing (BPJS / global insurance) connects only through verified payer adapters.
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, width: '100%' }}>
                <button
                  type="button"
                  onClick={() => {
                    const txt = qrMode === 'pairing' ? pairingPayload : activeQrPayload
                    void navigator.clipboard?.writeText(txt).then(() => setStatus('QR/Pairing code copied!'))
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-black/10 py-2.5 text-xs font-bold dark:border-white/15"
                >
                  📋 Copy {qrMode === 'pairing' ? 'Pairing Token' : 'EMV Payload'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ndef = (window as unknown as { NDEFReader?: new () => { write: (msg: { records: { recordType: string; data: string }[] }) => Promise<void> } }).NDEFReader
                    if (!ndef) {
                      setStatus('Web NFC requires Android Chrome + NFC hardware. Use QR or Barcode above on desktop/iOS.')
                      return
                    }
                    const txt = qrMode === 'pairing' ? pairingPayload : activeQrPayload
                    void new ndef().write({ records: [{ recordType: 'text', data: txt }] })
                      .then(() => setStatus('Written to NFC Health Tag! Ready for tap handoff.'))
                      .catch(() => setStatus('NFC tap cancelled or tag unavailable.'))
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-black/10 py-2.5 text-xs font-bold dark:border-white/15"
                >
                  📡 NFC Tap Handoff
                </button>
              </div>
            </div>
          )}

          {account && tab === 'authenticator' && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="rounded-2xl border border-black/10 p-3 dark:border-white/15">
                <div style={{ fontSize: 12, fontWeight: 800 }}>Biometric Passkey (TouchID / FaceID / PIN)</div>
                <p style={{ margin: '4px 0 8px', fontSize: 11, opacity: 0.75 }}>
                  {isWebAuthnAvailable()
                    ? 'Bind a hardware Passkey on this Mac/phone for 1-tap sign-in.'
                    : 'WebAuthn requires HTTPS (panaceamed.id) or a supported browser.'}
                </p>
                <button
                  type="button"
                  disabled={busy || !isWebAuthnAvailable()}
                  onClick={() => void handleEnrollPasskey()}
                  style={{
                    width: '100%',
                    minHeight: 42,
                    borderRadius: 12,
                    border: 'none',
                    background: '#00BF63',
                    color: '#04130b',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {busy ? 'Waiting for TouchID / FaceID…' : '+ Register Passkey on This Device'}
                </button>
                {boundPasskeys.length > 0 && (
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {boundPasskeys.map((pk) => (
                      <div key={pk.credentialIdB64} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
                        <span>✓ Passkey · {pk.createdAt.slice(0, 10)}</span>
                        <button type="button" onClick={() => removePasskey(pk.credentialIdB64)} style={{ color: '#e11d48', fontWeight: 700, background: 'none', border: 'none', cursor: 'pointer' }}>
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-black/10 p-3 dark:border-white/15">
                <div style={{ fontSize: 12, fontWeight: 800 }}>6-Digit Authenticator App (TOTP)</div>
                {activeTotp ? (
                  <div style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
                    <span style={{ color: '#00BF63', fontWeight: 700 }}>● Active since {activeTotp.enabledAt.slice(0, 10)}</span>
                    <button
                      type="button"
                      onClick={() => {
                        removeTotpEnrollment(account.email)
                        setStatus('Authenticator removed from this device.')
                      }}
                      style={{ color: '#e11d48', fontWeight: 700, background: 'none', border: 'none', cursor: 'pointer' }}
                    >
                      Disable
                    </button>
                  </div>
                ) : draftSecret ? (
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
                    <QrSvgBox payload={buildOtpAuthUri({ email: account.email, secret: draftSecret })} label="Authenticator setup QR" />
                    <div style={{ fontSize: 11, fontFamily: 'monospace', wordBreak: 'break-all', opacity: 0.85 }}>Secret: {draftSecret}</div>
                    <input
                      value={draftVerifyCode}
                      onChange={(e) => setDraftVerifyCode(sanitizeOtpCode(e.target.value))}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="Masukkan 6 digit angka Authenticator"
                      className="pmd-surface-grouped pmd-num w-full px-3 py-2.5 text-xs tracking-[0.2em] focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                    />
                    <button
                      type="button"
                      data-pmd-native="true"
                      disabled={busy || !isValidOtpCode(draftVerifyCode)}
                      onClick={() => void handleConfirmTotp()}
                      className="pmd-btn-primary min-h-[42px] w-full cursor-pointer rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Verifikasi &amp; Aktifkan Authenticator
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartTotp}
                    className="mt-2 w-full rounded-xl border border-black/15 py-2 text-xs font-bold dark:border-white/20"
                  >
                    Configure Google / Apple Authenticator
                  </button>
                )}
              </div>
            </div>
          )}

          {account && tab === 'recovery' && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="rounded-2xl border border-black/10 p-3 dark:border-white/15">
                <div style={{ fontSize: 12, fontWeight: 800 }}>Connected &amp; Synced Devices ({devices.length})</div>
                {devices.length > 0 ? (
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {devices.slice(0, 5).map((d) => (
                      <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                        <span style={{ fontWeight: 700 }}>{d.name}</span>
                        <span style={{ opacity: 0.72 }}>
                          {d.batteryPercent != null ? `${d.batteryPercent}% · ` : ''}{d.transport}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ margin: '4px 0 0', fontSize: 11, opacity: 0.7 }}>No paired wearable detected on this browser yet.</p>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReconnectAllDevices()}
                  style={{ marginTop: 8, width: '100%', minHeight: 38, borderRadius: 10, border: '1px solid #00BF63', background: 'rgba(0,191,99,0.12)', color: '#00BF63', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                >
                  ⚡ Auto-Connect / Reconnect Paired BLE Wearable
                </button>
              </div>

              <button
                type="button"
                onClick={handleManualRecovery}
                style={{ width: '100%', minHeight: 44, borderRadius: 12, border: 'none', background: '#00BF63', color: '#04130b', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}
              >
                ♻️ Recover All Datas, Logs &amp; Devices
              </button>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="w-full rounded-xl border border-black/15 py-2 text-xs font-bold dark:border-white/20"
                >
                  💾 Export Vault JSON
                </button>
                <label className="w-full cursor-pointer rounded-xl border border-black/15 py-2 text-center text-xs font-bold dark:border-white/20">
                  📥 Restore JSON
                  <input
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      void file.text().then((txt) => {
                        const res = restoreFullLocalVault(txt, account)
                        setStatus(res.message)
                      })
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {/* ── UNAUTHENTICATED LOGIN MODES ── */}
          {!account && tab === 'authenticator' && (
            <div className="mt-4 flex flex-col gap-3">
              <div className="pmd-surface-grouped space-y-2.5 p-4">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {tr('One-tap passkey (Touch ID / Face ID)')}
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
                  {boundPasskeys.length > 0
                    ? `${boundPasskeys.length} kredensial Passkey ditemukan di perangkat ini.`
                    : 'Belum ada Passkey terdaftar di perangkat ini. Masuk dengan email atau Google terlebih dahulu untuk menautkan Touch ID / Face ID.'}
                </p>
                <button
                  type="button"
                  data-pmd-native="true"
                  disabled={busy || !isWebAuthnAvailable() || boundPasskeys.length === 0}
                  onClick={() => void handlePasskeySignIn()}
                  className="pmd-btn-primary flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="11" width="18" height="11" rx="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  <span>{busy ? 'Memverifikasi biometrik…' : 'Buka dengan Touch ID / Face ID'}</span>
                </button>
              </div>

              <div className="pmd-surface-grouped space-y-2.5 p-4">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Kode Authenticator 6 Digit (TOTP)
                </div>
                <div>
                  <input
                    value={authEmail}
                    onChange={(e) => setAuthEmail(sanitizeEmail(e.target.value))}
                    onBlur={() => setAuthEmailTouched(true)}
                    type="email"
                    autoComplete="email"
                    placeholder={tr('Account email address')}
                    aria-label={tr('Account email address')}
                    aria-invalid={Boolean(authEmailError)}
                    className={`min-h-[42px] w-full rounded-xl px-3 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                      authEmailError ? 'border border-rose-500' : ''
                    }`}
                    style={{
                      backgroundColor: 'var(--surface-primary)',
                      border: authEmailError ? undefined : '1px solid var(--separator-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  {authEmailError && (
                    <p role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {authEmailError}
                    </p>
                  )}
                </div>
                <input
                  value={totpCode}
                  onChange={(e) => setTotpCode(sanitizeOtpCode(e.target.value))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="6 digit angka Authenticator"
                  aria-label="Kode Authenticator 6 digit"
                  className="pmd-num min-h-[42px] w-full rounded-xl px-3 text-xs tracking-[0.2em] focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--separator-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  data-pmd-native="true"
                  disabled={!canVerifyTotp}
                  onClick={() => void handleTotpSignIn()}
                  className="pmd-btn-primary flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {busy
                    ? 'Memverifikasi…'
                    : !isValidEmail(authEmail)
                    ? 'Masukkan Email Akun yang Valid'
                    : !isValidOtpCode(totpCode)
                    ? 'Masukkan 6 Digit Angka Kode'
                    : 'Verifikasi 6 Digit & Masuk'}
                </button>
              </div>
            </div>
          )}

          {!account && tab === 'qr' && (
            <div className="mt-4 flex flex-col gap-3">
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => (camActive ? stopCamera() : void startScanner())}
                className="pmd-btn-primary flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                  <circle cx="12" cy="13" r="3" />
                </svg>
                <span>{camActive ? 'Hentikan Kamera' : 'Buka Kamera Pindai QR / Barcode'}</span>
              </button>

              {camActive && (
                <video ref={videoRef} playsInline muted className="max-h-[200px] w-full rounded-2xl bg-black object-cover" />
              )}

              <textarea
                rows={3}
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder={tr('Paste a Panacea QR pairing code (PANACEA:PAIR:v1:...) or a Health Pass barcode (PM-...)')}
                aria-label={tr('QR pairing code or barcode')}
                className="pmd-surface-grouped w-full p-3 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
              <button
                type="button"
                data-pmd-native="true"
                disabled={!canPairQr}
                onClick={() => handleQrLogin()}
                className="pmd-btn-secondary flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
              >
                {canPairQr ? 'Hubungkan & Masuk dengan QR / Barcode →' : 'Tempel Kode QR / Barcode untuk Lanjut'}
              </button>
            </div>
          )}

          {status && (
            <div
              role="status"
              className={`mt-3 text-xs font-medium ${
                status.includes('Invalid') || status.includes('incorrect') || status.includes('Unrecognized') || status.includes('No ')
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {status}
            </div>
          )}
        </div>
      </div>
    </Portal>
  )
}
