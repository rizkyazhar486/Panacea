// Klinik Lapangan PanaceaMed (Project Nusantara): satu layar, alur minimal yang tetap jalan tanpa internet dan tanpa AI.
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { WorkingDraft } from '../adapters/offlineCareRepository.ts'
import { summarize } from '../engine/outbox.ts'
import { EncounterEditor } from './EncounterEditor.tsx'
import { ConflictView } from './ConflictView.tsx'
import { PatientPanel } from './PatientPanel.tsx'
import { pickStrings, type Strings } from './strings.ts'
import { useOfflineCare } from './useOfflineCare.ts'
import './nusantara.css'

function LockScreen({ s, mode, onSubmit, error }: { s: Strings; mode: 'setup' | 'locked'; onSubmit(pin: string, confirm: string): void; error: string | null }) {
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  return (
    <main className="nu-lock">
      <div className="nu-lock__mark" aria-hidden>
        <svg viewBox="0 0 48 48" width="56" height="56"><path d="M24 4 8 10v12c0 10 7 18 16 22 9-4 16-12 16-22V10L24 4Z" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" /><path d="M24 16v14M17 23h14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
      </div>
      <h1>{mode === 'setup' ? s.setupTitle : s.unlockTitle}</h1>
      <p className="nu-muted">{mode === 'setup' ? s.setupBody : s.appSubtitle}</p>
      <form className="nu-lock__form" onSubmit={(e) => { e.preventDefault(); onSubmit(pin, confirm); setPin(''); setConfirm('') }}>
        <label className="nu-field"><span>{s.pin}</span><input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} autoFocus /></label>
        {mode === 'setup' && <label className="nu-field"><span>{s.pinConfirm}</span><input type="password" inputMode="numeric" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>}
        {error && <p className="nu-error" role="alert">{error}</p>}
        <button type="submit" className="nu-btn nu-btn--primary nu-btn--block" disabled={pin.length === 0}>{mode === 'setup' ? s.createVault : s.unlock}</button>
      </form>
      <p className="nu-ai-free">{s.noAi}</p>
    </main>
  )
}

function useOfflineShellReady(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'nusantara-cache-ready') setReady(true) }
    navigator.serviceWorker?.addEventListener('message', onMsg)
    navigator.serviceWorker?.ready.then((reg) => reg.active?.postMessage({ type: 'nusantara-check-cache' })).catch(() => {})
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg)
  }, [])
  return ready
}

export function NusantaraApp({ apiBase }: { apiBase: string }) {
  const s = useMemo(() => pickStrings(typeof navigator === 'undefined' ? 'id' : navigator.language), [])
  const oc = useOfflineCare(apiBase)
  const shellReady = useOfflineShellReady()
  const [editing, setEditing] = useState<{ patientId: string; encounterId?: string; key: string; restored?: WorkingDraft } | null>(null)
  const [lockError, setLockError] = useState<string | null>(null)
  const [deviceLabel, setDeviceLabel] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const today = new Date().toISOString().slice(0, 10)

  useEffect(() => {
    if (!oc.unlockError) return
    if (oc.unlockError.code === 'wrong_pin') setLockError(`${s.wrongPin} ${oc.unlockError.left}`)
    else if (oc.unlockError.code === 'wiped_after_failed_unlocks') setLockError(s.wiped)
    else setLockError(s.invalid)
  }, [oc.unlockError, s])

  useEffect(() => {
    const r = oc.lastReport
    if (!r) return
    const map: Partial<Record<typeof r.outcome, string>> = { needs_login: s.needsLogin, device_revoked_wiped: s.revokedWiped, server_error: s.serverError, not_enrolled: s.notEnrolled, offline: s.syncInterrupted, wrong_account: s.wrongAccount, device_unknown: s.deviceUnknown }
    setNotice(map[r.outcome] ?? null)
  }, [oc.lastReport, s])

  // Terkunci: formulir ditutup. Terbuka lagi: isian yang belum disimpan dipulihkan dari brankas terenkripsi.
  useEffect(() => {
    if (oc.phase !== 'ready') { setEditing(null); return }
    let batal = false
    void oc.repo.current?.getWorkingDraft().then((w) => {
      if (!batal && w) setEditing({ patientId: w.patientId, encounterId: w.encounterId, key: `restored:${w.updatedAt}`, restored: w })
    }).catch(() => {})
    return () => { batal = true }
  }, [oc.phase, oc.repo])

  const { repo: repoRef } = oc
  const keepWorking = useCallback((w: WorkingDraft | null) => { void repoRef.current?.setWorkingDraft(w).catch(() => {}) }, [repoRef])

  if (oc.phase === 'loading') return <main className="nu-lock"><p className="nu-muted">…</p></main>
  if (oc.phase === 'unsupported') return <main className="nu-lock"><h1>{s.appTitle}</h1><p className="nu-error">IndexedDB / WebCrypto unavailable in this browser.</p></main>
  if (oc.phase === 'setup' || oc.phase === 'locked') {
    return <LockScreen s={s} mode={oc.phase} error={lockError} onSubmit={async (pin, confirm) => {
      setLockError(null)
      if (oc.phase === 'setup') {
        if (pin !== confirm) { setLockError(s.pinMismatch); return }
        const err = await oc.create(pin)
        if (err === 'weak_pin') setLockError(s.weakPin)
        else if (err) setLockError(s.invalid)
      } else await oc.unlock(pin)
    }} />
  }

  const ws = oc.ws
  const repo = oc.repo.current!
  const sum = ws ? summarize(ws.queue) : null
  const editingEncounter = editing?.encounterId ? ws?.encounters.find((e) => e.id === editing.encounterId) : undefined

  return (
    <div className="nu-app">
      <header className="nu-top">
        <div className="nu-top__title">
          <h1>{s.appTitle}</h1>
          <p className={`nu-net nu-net--${oc.online ? 'on' : 'off'}`}><span className="nu-dot" />{oc.online ? s.online : s.offline}{shellReady ? ` · ${s.offlineReady}` : ''}</p>
        </div>
        <button type="button" className="nu-btn nu-btn--ghost" onClick={oc.lock} aria-label={s.lock}>🔒 {s.lock}</button>
      </header>

      <section className="nu-sync nu-card" aria-label={s.syncNow}>
        <div className="nu-sync__stats">
          <div><strong>{sum ? sum.pending + sum.inflight : 0}</strong><small>{s.pending}</small></div>
          <div className={sum?.conflict ? 'is-warn' : ''}><strong>{sum?.conflict ?? 0}</strong><small>{s.conflicts}</small></div>
          <div className={sum?.rejected ? 'is-bad' : ''}><strong>{sum?.rejected ?? 0}</strong><small>{s.rejected}</small></div>
        </div>
        {ws?.device ? (
          <div className="nu-sync__row">
            <small className="nu-muted">{s.enrolled} {ws.device.label} · {s.lastSync}: {ws.device.lastSyncAt ? new Date(ws.device.lastSyncAt).toLocaleString() : s.never}</small>
            <button type="button" className="nu-btn nu-btn--primary" disabled={oc.syncing || !oc.online} onClick={() => void oc.sync(true)}>{oc.syncing ? s.syncing : s.syncNow}</button>
          </div>
        ) : (
          <form className="nu-sync__enroll" onSubmit={async (e) => {
            e.preventDefault(); setBusy(true)
            const err = await oc.enroll(deviceLabel.trim())
            setBusy(false)
            setNotice(err === 'needs_login' ? s.needsLogin : err ? `${s.invalid}: ${err}` : null)
          }}>
            <p><strong>{s.enrollTitle}</strong><br /><small className="nu-muted">{s.enrollBody}</small></p>
            <div className="nu-row">
              <input aria-label={s.deviceLabel} placeholder={s.deviceLabel} value={deviceLabel} onChange={(e) => setDeviceLabel(e.target.value)} />
              <button type="submit" className="nu-btn nu-btn--soft" disabled={busy || !oc.online || !deviceLabel.trim()}>{s.enroll}</button>
            </div>
          </form>
        )}
        {notice && <p className="nu-error" role="status">{notice}</p>}
        {!shellReady && <p className="nu-muted nu-small">{s.offlineNotReady} {s.installHint}</p>}
      </section>

      {ws && ws.corrupt.length > 0 && (
        <section className="nu-card nu-warn" role="alert"><strong>{s.corruptTitle}</strong><p>{s.corruptBody} ({ws.corrupt.length})</p></section>
      )}

      {ws?.encounters.filter((e) => e.status === 'conflict').map((e) => (
        <ConflictView key={e.id} s={s} encounter={e} busy={busy} onResolve={async (c) => {
          setBusy(true); await repo.resolveConflict(e.id, c, new Date().toISOString()); await oc.refresh(); setBusy(false)
        }} />
      ))}

      {editing ? (
        <EncounterEditor key={editing.key} s={s} encounter={editingEncounter} restored={editing.restored} newId={() => crypto.randomUUID()}
          onWorking={(draft, vitalText) => keepWorking({ patientId: editing.patientId, encounterId: editing.encounterId, draft, vitalText, updatedAt: new Date().toISOString() })}
          onClose={() => { keepWorking(null); setEditing(null) }}
          onSave={async (draft) => {
            const r = await repo.saveEncounter({ id: editing.encounterId, patientId: editing.patientId, draft }, new Date().toISOString())
            if (!r.ok) return r.issues
            keepWorking(null)
            setEditing({ ...editing, encounterId: r.encounter.id })
            await oc.refresh()
            if (oc.online) void oc.sync()
            return null
          }} />
      ) : (
        <PatientPanel s={s} patients={ws?.patients ?? []} encounters={ws?.encounters ?? []} today={today}
          onOpenEncounter={(patientId, encounterId) => setEditing({ patientId, encounterId, key: `${patientId}:${encounterId ?? 'new'}:${Date.now()}` })}
          onRegister={async (input) => {
            const r = await repo.registerPatient(input, new Date().toISOString())
            if ('error' in r) return r.error
            await oc.refresh()
            return null
          }} />
      )}

      <footer className="nu-foot"><p>{s.noAi}</p><p>{s.draftNote}</p></footer>
    </div>
  )
}
