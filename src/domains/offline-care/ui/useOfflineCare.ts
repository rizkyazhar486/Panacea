// Hook komposisi: brankas IndexedDB + repository + transport + sinkron otomatis saat sinyal kembali.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EncryptedVault, VaultError } from '../adapters/encryptedVault.ts'
import { openIndexedDbStore, requestPersistentStorage } from '../adapters/keyValueStore.ts'
import { OfflineCareRepository, type Workspace } from '../adapters/offlineCareRepository.ts'
import { createHttpTransport } from '../adapters/httpTransport.ts'
import { runSync, type SyncReport } from '../adapters/syncRunner.ts'
import { webCryptoSha256 } from '../engine/canonical.ts'

export type Phase = 'loading' | 'unsupported' | 'setup' | 'locked' | 'ready'
const AUTO_LOCK_MS = 5 * 60_000
const AUTO_SYNC_MS = 5 * 60_000

const nowIso = () => new Date().toISOString()

export function useOfflineCare(apiBase: string) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [ws, setWs] = useState<Workspace | null>(null)
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [syncing, setSyncing] = useState(false)
  const [lastReport, setLastReport] = useState<SyncReport | null>(null)
  const [unlockError, setUnlockError] = useState<{ code: string; left?: string } | null>(null)
  const vaultRef = useRef<EncryptedVault | null>(null)
  const repoRef = useRef<OfflineCareRepository | null>(null)
  const busyRef = useRef(false)
  const againRef = useRef(false) // ada permintaan sinkron selama putaran berjalan: ulangi sekali lagi sesudahnya
  const transport = useMemo(() => createHttpTransport({ apiBase }), [apiBase])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (typeof indexedDB === 'undefined' || !crypto?.subtle) { setPhase('unsupported'); return }
      try {
        const store = await openIndexedDbStore()
        const vault = EncryptedVault.open(store)
        vaultRef.current = vault
        repoRef.current = new OfflineCareRepository(vault, () => crypto.randomUUID())
        void requestPersistentStorage()
        if (!cancelled) setPhase((await vault.isInitialized()) ? 'locked' : 'setup')
      } catch { if (!cancelled) setPhase('unsupported') }
    })()
    return () => { cancelled = true }
  }, [])

  const refresh = useCallback(async () => {
    const repo = repoRef.current
    if (!repo || !repo.vault.isUnlocked()) return
    setWs(await repo.load())
  }, [])

  const create = useCallback(async (pin: string) => {
    const vault = vaultRef.current!
    try { await vault.initialize(pin, nowIso()); setPhase('ready'); await refresh(); return null }
    catch (e) { return e instanceof VaultError ? e.code : 'error' }
  }, [refresh])

  const unlock = useCallback(async (pin: string) => {
    const vault = vaultRef.current!
    try { await vault.unlock(pin); setUnlockError(null); setPhase('ready'); await refresh() }
    catch (e) {
      if (e instanceof VaultError && e.code === 'wiped_after_failed_unlocks') { setUnlockError({ code: e.code }); setPhase('setup'); return }
      setUnlockError(e instanceof VaultError ? { code: e.code, left: e.detail } : { code: 'error' })
    }
  }, [refresh])

  const lock = useCallback(() => { vaultRef.current?.lock(); setWs(null); setPhase('locked') }, [])

  /** `segera`: petugas menekan tombol atau sinyal baru kembali, jadi tidak menunggu jeda mundur. */
  const sync = useCallback(async (segera = false) => {
    const repo = repoRef.current
    if (!repo || !repo.vault.isUnlocked()) return
    if (busyRef.current) { againRef.current = true; return }
    busyRef.current = true
    setSyncing(true)
    try {
      let r: SyncReport
      do {
        againRef.current = false
        r = await runSync(repo, transport, nowIso, webCryptoSha256, { ignoreBackoff: segera })
        setLastReport(r)
        if (r.outcome === 'device_revoked_wiped') { setWs(null); setPhase('setup'); return }
        await refresh()
      } while (againRef.current && r.outcome === 'complete')
    } catch { setLastReport({ outcome: 'offline', sent: 0, applied: 0, conflicts: 0, rejected: 0, batches: 0 }) }
    finally { busyRef.current = false; setSyncing(false) }
  }, [transport, refresh])

  // Sinkron otomatis: saat sinyal kembali dan berkala selama daring. Tidak ada polling saat offline (hemat baterai).
  useEffect(() => {
    const up = () => { setOnline(true); void sync(true) }
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    const t = window.setInterval(() => { if (navigator.onLine && phase === 'ready') void sync() }, AUTO_SYNC_MS)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); window.clearInterval(t) }
  }, [sync, phase])

  // Kunci otomatis setelah tidak ada interaksi.
  useEffect(() => {
    if (phase !== 'ready') return
    let timer = window.setTimeout(lock, AUTO_LOCK_MS)
    const reset = () => { window.clearTimeout(timer); timer = window.setTimeout(lock, AUTO_LOCK_MS) }
    const events = ['pointerdown', 'keydown'] as const
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    return () => { window.clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, reset)) }
  }, [phase, lock])

  const enroll = useCallback(async (label: string) => {
    const repo = repoRef.current
    if (!repo) return 'error'
    const r = await transport.enroll(label)
    if (!r.ok) return r.status === 401 ? 'needs_login' : r.status === 0 ? 'offline' : (r.error ?? 'error')
    await repo.bindDevice({ deviceId: r.device.id, label: r.device.label, enrolledAt: r.device.enrolledAt })
    await refresh()
    return null
  }, [transport, refresh])

  const importPatient = useCallback(async (patientId: string, name: string) => {
    const repo = repoRef.current
    if (!repo) return 'error'
    const r = await transport.snapshot(patientId)
    if (!r.ok) return r.status === 0 ? 'offline' : r.status === 403 ? 'forbidden' : 'error'
    await repo.importSnapshot({ id: patientId, name, registeredOffline: false, createdAt: nowIso() }, r.records, nowIso())
    await refresh()
    return null
  }, [transport, refresh])

  return { phase, ws, online, syncing, lastReport, unlockError, repo: repoRef, create, unlock, lock, sync, refresh, enroll, importPatient }
}
