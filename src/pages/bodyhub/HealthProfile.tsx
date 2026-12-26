import { withDeadline } from '../../shared/kernel/withDeadline'
import { capturePersonalHealthOperation, editsOverAccount, readPersonalHealthFile, readPersonalHealthImage } from '../../domains/personal-health'
import { loadBluetoothWearablePanel, recordConnectedDevice, type WearableSavePatch } from '../../domains/devices'
import { loadBodyExposureLocalHub } from '../../domains/body-exposure'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNearViewport } from '../../shared/hooks/useNearViewport'
import { subscribeDataUpdates } from '../../lib/dataSync'
import { Fold, FoldGroup } from '../../shared/ui/Fold'
import { Prosa } from '../../components/Prosa'
import { KolomAngka } from '../../components/KolomAngka'
import { hariIni } from '../../lib/tanggal'
import { Link } from 'react-router-dom'
import { Field, inputClass, Button, Badge, SearchableSelect } from '../../components/ui'

const HealthTrendRechart = lazy(() =>
  import('./HealthTrendRechart').then((m) => ({ default: m.HealthTrendRechart })),
)
import { IconHeart, IconActivity, IconCheck, IconChevronRight } from '../../components/icons'
import { api, GalatApi, backendEnabled, apiBaseUrl, type KatalogMetrik } from '../../lib/api'
import { healthWebhookUrl } from '../../domains/devices/engine/healthWebhookUrl'
import { SyncSignIn } from './SyncSignIn'
import { useStore } from '../../lib/store'
import { mergeDemoStored } from '../../lib/profile'
import type { DayHourGrids, HourProfiles, ImportResult } from '../../lib/healthImport'
import { getVitals, mergeVitals, syncedToday } from '../../lib/healthVitals'
import { readUnifiedLocalVitals, recoverSameUserVitalsIntoScope } from '../../domains/identity/localRecovery'
import { foldsOpenForSession } from '../../shared/ui/foldsPreference'
import { catatRiwayatHarian, deretMetrik } from '../../lib/riwayatVitals'
import { mergeWorkouts, mergeHrNotifications } from '../../lib/workoutStore'
import { diagnose, type SyncDiagnosis } from '../../lib/syncDiagnostics'
import { generateInsights } from '../../lib/healthInsights'
import { benchmarkVo2max, benchmarkRestingHr, benchmarkSleep, BENCHMARK_DISCLAIMER, type BenchmarkItem } from '../../lib/benchmark'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { localDayOf } from '../../domains/personal-health/engine/glance/weekGlance.ts'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

// The analyzer (charts, every signal against the person's own record) loads after the page, not with it.
const HealthAnalyzer = lazy(() => import('../../domains/personal-health/ui/glance/HealthAnalyzer.tsx'))
const readDailySeries = (id: string) => deretMetrik(id, 120).map((d) => ({ date: d.tanggal, value: d.nilai }))

// ─────────────────────────────────────────────────────────────────────────────
// Health Profile — per-user health data saved on the SERVER (keyed by account,
// so it follows the user across devices), filled manually, imported from an
// Apple Health / WHOOP export file, or copied from any wearable. Falls back to
// localStorage when the backend is offline. Keeps a dated history so the user
// can see trends, and mirrors demographics into the shared local profile so
// every calculator prefills.
// ─────────────────────────────────────────────────────────────────────────────

type Src = 'Manual' | 'WHOOP' | 'Apple Watch' | 'Garmin' | 'Samsung Health' | 'Fitbit' | 'Oura' | 'Other'
const SOURCES: Src[] = ['Manual', 'WHOOP', 'Apple Watch', 'Garmin', 'Samsung Health', 'Fitbit', 'Oura', 'Other']

interface Snapshot {
  date: string
  vo2max?: number; restingHr?: number; hrvMs?: number; recoveryPct?: number; sleepH?: number
}
interface HealthProfile {
  source: Src
  // Demographics
  age: number; sex: 'M' | 'F'; heightCm: number; weightKg: number
  // Body composition
  bodyFatPct: number; muscleMassKg: number
  // Cardio & recovery (wearable)
  vo2max: number; restingHr: number; hrvMs: number
  recoveryPct: number; strain: number
  // Sleep & activity
  sleepH: number; remH: number; deepH: number
  steps: number; activeKcal: number
  bloodPressure: string // "120/80"
  history?: Snapshot[]
  updatedAt?: string
  lastDeviceSyncAt?: string
  deviceSyncSource?: string
}
const DEF: HealthProfile = {
  source: 'Manual', age: 0, sex: 'M', heightCm: 0, weightKg: 0,
  bodyFatPct: 0, muscleMassKg: 0, vo2max: 0, restingHr: 0, hrvMs: 0,
  recoveryPct: 0, strain: 0, sleepH: 0, remH: 0, deepH: 0, steps: 0, activeKcal: 0, bloodPressure: '',
  history: [],
}
const LKEY = 'pmd_health_profile'

// The Bluetooth panel is React plus the radio code: loaded only when this page renders it.
const BluetoothWearablePanel = lazy(loadBluetoothWearablePanel)
const BodyExposureLocalHub = lazy(loadBodyExposureLocalHub)

/** A reading from the person's own Bluetooth band joins their health data like any other sync. */
const saveBluetoothReading = (patch: WearableSavePatch) => {
  mergeVitals(patch)
  try { window.dispatchEvent(new Event('panacea:body-character-updated')) } catch { /* SSR/test */ }
}

function AppleCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`pmd-surface-card rounded-3xl p-5 sm:p-6 ${className}`.trim()}>
      {children}
    </section>
  )
}

function AppleHeading({
  icon,
  title,
  subtitle,
  right,
}: {
  icon?: ReactNode
  title: string
  subtitle?: string
  right?: ReactNode
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-black/10 bg-slate-100/80 text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-slate-200">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="pmd-type-title text-base font-bold sm:text-lg">{title}</h2>
          {subtitle && (
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{subtitle}</p>
          )}
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  )
}

export function HealthProfile() {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const { account, activePatient } = useStore()
  const analyzerSlot = useNearViewport('200px 0px')
  const [typicalDays, setTypicalDays] = useState<{ source: string; hours: HourProfiles; grids: DayHourGrids } | null>(null)
  // The analyzer reads history through this function and recomputes only when its identity changes. Any health write
  // (an import, a Bluetooth save, a device sync) publishes on the data bus; a new function per write makes the card
  // show what just arrived instead of the empty state it had on first paint.
  const [historyRev, setHistoryRev] = useState(0)
  useEffect(() => subscribeDataUpdates(() => setHistoryRev((v) => v + 1)), [])
  const readSeries = useMemo(() => (id: string) => readDailySeries(id), [historyRev])
  const [p, setP] = useState<HealthProfile>(DEF)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [syncOpened, setSyncOpened] = useState(() => {
    if (typeof window === 'undefined') return false
    try {
      return foldsOpenForSession(window.location.hash, window.sessionStorage)
    } catch {
      return false
    }
  })
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [err, setErr] = useState('')
  // Whether the account copy reached this form. Until it has, a save must not replace it.
  const accountLoaded = useRef(!backendEnabled)
  const opened = useRef<Partial<HealthProfile>>({})
  const [loadFailed, setLoadFailed] = useState(false)
  const reload = useRef<() => void>(() => {})
  const [note, setNote] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const importGeneration = useRef(0)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; importGeneration.current += 1 }
  }, [account?.id, account?.patientId])

  // Load: server first (per-user), else local. Re-pull from the server on mount
  // AND whenever the tab regains focus, so data pushed from the phone (via the
  // health webhook) shows up automatically without a manual refresh.
  useEffect(() => {
    let alive = true
    async function load(initial: boolean) {
      let data: Partial<HealthProfile> = {}
      if (initial) { try { data = JSON.parse(localStorage.getItem(LKEY) || '{}') } catch { /* ignore */ } }
      const unified = readUnifiedLocalVitals(account, { patient: activePatient })
      const buildHydrated = (src: Partial<HealthProfile>) => ({
        weightKg: typeof src.weightKg === 'number' && src.weightKg > 0 ? src.weightKg : unified.weightKg,
        heightCm: typeof src.heightCm === 'number' && src.heightCm > 0 ? src.heightCm : unified.heightCm,
        bodyFatPct: typeof src.bodyFatPct === 'number' && src.bodyFatPct > 0 ? src.bodyFatPct : unified.bodyFatPct,
        muscleMassKg: typeof src.muscleMassKg === 'number' && src.muscleMassKg > 0 ? src.muscleMassKg : unified.skeletalMuscleKg,
        vo2max: typeof src.vo2max === 'number' && src.vo2max > 0 ? src.vo2max : unified.vo2max,
        restingHr: typeof src.restingHr === 'number' && src.restingHr > 0 ? src.restingHr : unified.restingHr,
        hrvMs: typeof src.hrvMs === 'number' && src.hrvMs > 0 ? src.hrvMs : unified.hrvMs,
        sleepH: typeof src.sleepH === 'number' && src.sleepH > 0 ? src.sleepH : unified.sleepH,
        steps: typeof src.steps === 'number' && src.steps > 0 ? src.steps : unified.steps,
      })

      if (initial) {
        const hydrated = buildHydrated(data)
        // Re-hydration of values this browser already held: they update the snapshot, never today's history row.
        mergeVitals({
          weightKg: hydrated.weightKg ?? data.weightKg, heightCm: hydrated.heightCm ?? data.heightCm, bodyFatPct: hydrated.bodyFatPct ?? data.bodyFatPct,
          vo2max: hydrated.vo2max ?? data.vo2max, restingHr: hydrated.restingHr ?? data.restingHr, hrvMs: hydrated.hrvMs ?? data.hrvMs,
          recoveryPct: data.recoveryPct, strain: data.strain, sleepH: hydrated.sleepH ?? data.sleepH,
          steps: hydrated.steps ?? data.steps, activeKcal: data.activeKcal,
          source: data.deviceSyncSource ?? data.source, measuredAt: data.lastDeviceSyncAt,
        }, { record: false })
        const start: HealthProfile = {
          ...DEF,
          ...data,
          ...(hydrated.weightKg ? { weightKg: hydrated.weightKg } : {}),
          ...(hydrated.heightCm ? { heightCm: hydrated.heightCm } : {}),
          ...(hydrated.bodyFatPct ? { bodyFatPct: hydrated.bodyFatPct } : {}),
          ...(hydrated.muscleMassKg ? { muscleMassKg: hydrated.muscleMassKg } : {}),
          ...(hydrated.vo2max ? { vo2max: hydrated.vo2max } : {}),
          ...(hydrated.restingHr ? { restingHr: hydrated.restingHr } : {}),
          ...(hydrated.hrvMs ? { hrvMs: hydrated.hrvMs } : {}),
          ...(hydrated.sleepH ? { sleepH: hydrated.sleepH } : {}),
          ...(hydrated.steps ? { steps: hydrated.steps } : {}),
        }
        opened.current = start
        setP(start)
        setSavedAt((data as HealthProfile).updatedAt ?? null)
        setLoading(false)
      }

      if (backendEnabled) {
        try {
          const remote = await api.getHealthProfile()
          if (!alive) return
          accountLoaded.current = true
          setLoadFailed(false)
          if (!remote || !Object.keys(remote).length) return
          const remoteData = remote as Partial<HealthProfile>
          const merged = { ...data, ...remoteData }
          mergeVitals({
            weightKg: merged.weightKg, heightCm: merged.heightCm, bodyFatPct: merged.bodyFatPct,
            vo2max: merged.vo2max, restingHr: merged.restingHr, hrvMs: merged.hrvMs,
            recoveryPct: merged.recoveryPct, strain: merged.strain, sleepH: merged.sleepH,
            steps: merged.steps, activeKcal: merged.activeKcal,
            source: merged.deviceSyncSource ?? merged.source, measuredAt: merged.lastDeviceSyncAt,
          }, { record: syncedToday(merged.lastDeviceSyncAt) })
          // What the person has typed or imported since the form opened stays; every other field follows the account.
          const before = opened.current
          opened.current = { ...before, ...remoteData }
          setP((cur) => {
            const next = editsOverAccount(remoteData, before, cur)
            return JSON.stringify(next) === JSON.stringify(cur) ? cur : next
          })
        } catch (error) {
          // Signed out is not an outage; saving already asks for a sign-in.
          if (alive && !accountLoaded.current) setLoadFailed(!(error instanceof GalatApi && error.status === 401))
        }
      }
    }
    load(true)
    reload.current = () => void load(false)
    const onFocus = () => load(false)
    window.addEventListener('focus', onFocus)
    return () => { alive = false; window.removeEventListener('focus', onFocus) }
  }, [])

  const u = (patch: Partial<HealthProfile>) => setP((x) => ({ ...x, ...patch }))

  // Append/replace today's snapshot for the trend chart.
  function withSnapshot(cur: HealthProfile): Snapshot[] {
    const today = hariIni()
    const snap: Snapshot = {
      // A device may already have filed more than these five numbers for today.
      ...cur.history?.find((s) => s.date === today),
      date: today,
      vo2max: cur.vo2max || undefined, restingHr: cur.restingHr || undefined,
      hrvMs: cur.hrvMs || undefined, recoveryPct: cur.recoveryPct || undefined, sleepH: cur.sleepH || undefined,
    }
    const prev = (cur.history ?? []).filter((s) => s.date !== today)
    return [...prev, snap].slice(-90)
  }

  async function save() {
    setSaving(true); setErr('')
    const now = new Date().toISOString()
    let form = p
    let accountError: unknown
    if (!accountLoaded.current) {
      try {
        form = editsOverAccount(((await api.getHealthProfile()) ?? {}) as Partial<HealthProfile>, opened.current, p)
        accountLoaded.current = true
        setLoadFailed(false)
      } catch (error) { accountError = error }
    }
    const history = withSnapshot(form)
    const payload = { ...form, history, updatedAt: now }
    // Reading the account takes a moment: what was typed meanwhile stays in the form.
    setP((cur) => editsOverAccount(payload, p, cur))
    let savedLocally = false
    try { localStorage.setItem(LKEY, JSON.stringify(payload)); savedLocally = true } catch { /* report below */ }
    // Keep the shared local demographics & live vitals in sync across every surface without inventing zeroed defaults.
    mergeDemoStored({
      age: form.age || undefined,
      sex: form.sex,
      weightKg: form.weightKg || undefined,
      heightCm: form.heightCm || undefined,
      vo2max: form.vo2max || undefined,
      restingHr: form.restingHr || undefined,
      hrvMs: form.hrvMs || undefined,
    }, 'health-profile-save')
    mergeVitals({
      source: form.source,
      measuredAt: now,
      weightKg: form.weightKg || undefined,
      heightCm: form.heightCm || undefined,
      bodyFatPct: form.bodyFatPct || undefined,
      skeletalMuscleKg: form.muscleMassKg || undefined,
      vo2max: form.vo2max || undefined,
      restingHr: form.restingHr || undefined,
      hrvMs: form.hrvMs || undefined,
      recoveryPct: form.recoveryPct || undefined,
      strain: form.strain || undefined,
      sleepH: form.sleepH || undefined,
      steps: form.steps || undefined,
      activeKcal: form.activeKcal || undefined,
    })
    try { window.dispatchEvent(new Event('panacea:body-character-updated')) } catch { /* SSR/test */ }
    if (form.source && form.source !== 'Manual') {
      recordConnectedDevice({
        id: `src:${form.source.toLowerCase()}`,
        name: form.source,
        transport: 'health_sync',
        ownerEmail: account?.email,
      })
    }
    let savedOnServer = false
    if (backendEnabled) {
      try {
        if (accountError) throw accountError
        await api.saveHealthProfile(payload as unknown as Record<string, unknown>)
        savedOnServer = true
        opened.current = payload
      }
      catch (error) {
        const reason = error instanceof GalatApi && error.status === 401
          ? 'Sign in with Google or a verified email code, then save again.'
          : accountError
            ? 'Your account copy could not be read, so it was not changed. Keep this page open and save again.'
            : 'Server sync failed. Try saving again.'
        setErr((savedLocally ? 'Saved on this device. ' : 'Unable to save on this device. ') + reason)
      }
    }
    if (!backendEnabled && !savedLocally) setErr('Unable to save on this device.')
    setSavedAt(savedLocally || savedOnServer ? now : null); setSaving(false)
  }

  const MAX_IMPORT_BYTES = 60 * 1024 * 1024 // 60 MB — big Apple Health exports can freeze the tab if loaded whole
  /**
   * Baca tangkapan layar laporan timbangan.
   *
   * Pembacaan hurufnya dikerjakan model penglihatan di server; pencocokan label
   * dan pemeriksaan satuan dikerjakan `bacaTeksBia`, yang bisa diuji tanpa
   * jaringan. Galatnya dilempar apa adanya agar pemanggil bisa membedakan
   * "AI belum aktif" dari "gambar tidak terbaca" — dua hal yang butuh saran
   * berbeda bagi pengguna.
   */
  async function bacaGambarBia(file: File, current: () => boolean): Promise<ImportResult> {
    setNote('Reading image…')
    const { bacaTeksBia, PERINTAH_BACA } = await import('../../lib/biaGambar')
    const teks = await readPersonalHealthImage(file, current, async (dataUrl) => {
      try {
        const r = await api.aiVision(dataUrl, PERINTAH_BACA)
        return r.text ?? ''
      } catch (e) {
        const msg = String((e as Error)?.message ?? '')
        throw new Error(/503|not_configured/.test(msg) ? 'ai_not_configured' : 'ai_failed')
      }
    })
    if (teks === null) throw new Error('stale_import')
    return bacaTeksBia(teks)
  }

  async function onImport(file?: File) {
    if (!file) return
    const generation = ++importGeneration.current
    const current = capturePersonalHealthOperation(account ?? null, () => mounted.current && importGeneration.current === generation)
    if (!current()) return
    if (file.size > MAX_IMPORT_BYTES) {
      setNote(''); setErr(`File too large (${(file.size / 1048576).toFixed(0)} MB, max 60 MB). For large Apple Health exports, enter the key values manually.`)
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    setNote('Reading file…'); setErr('')
    try {
      const [{ latestOfDays, parseHealthFile, parseHealthFileSeries }, { parseWorkouts, parseHrNotifications }] = await Promise.all([
        import('../../lib/healthImport'),
        import('../../lib/workoutImport'),
      ])
      if (!current()) return
      // Gambar ditangani jalur tersendiri: aplikasi timbangan seperti Moving
      // Life sering tidak punya tombol ekspor sama sekali, jadi tangkapan layar
      // adalah SATU-SATUNYA bentuk data yang bisa dibawa keluar penggunanya.
      // Menolak gambar berarti menyuruh mereka mengetik ulang delapan belas
      // angka dari layar yang sudah ada di tangan.
      const prepared = await readPersonalHealthFile(file, current, parseHealthFile, bacaGambarBia)
      if (!prepared || !current()) return
      const { text, image: gambar } = prepared
      const series = gambar ? null : await parseHealthFileSeries(file.name, text, -new Date().getTimezoneOffset())
      if (!current()) return
      // A named-app parser (Apple, WHOOP, InBody, Garmin…) wins. When none recognised the file but it is a plain
      // timestamped device export, the device-series reader's own days fill the form and the history instead.
      const named = Object.keys(prepared.values).some((k) => k !== 'source')
      const fallback = !named && series && series.read.length > 0
      const r: ImportResult = fallback ? { source: 'Other', ...latestOfDays(series.read) } : prepared.values
      const keys = Object.keys(r).filter((k) => k !== 'source')
      if (!keys.length) {
        setNote('')
        setErr(gambar
          ? 'No numbers could be read from that image. Make sure the whole list is visible and not cut off, then try again.'
          : 'No recognizable data found in that file. Try export.xml (Apple Health), physiological_cycles.csv (WHOOP), a JSON export from WHOOP/Garmin Connect, or a CSV with a time column.')
        return
      }
      // A dated export writes one history row per day it covers, so the analyzer gets real past days instead of
      // every value being filed under today. A file without dates (or an image) records the latest values as today.
      const days = fallback ? series.read : series?.days ?? []
      // The typical day needs each reading's time, which daily history does not keep: shown for this import only.
      setTypicalDays(series && Object.keys(series.hours).length ? { source: file.name, hours: series.hours, grids: series.grids } : null)
      // Read before any state is written, so leaving the page mid-read changes nothing.
      setP((x) => ({
        ...x,
        source: (r.source as Src) ?? x.source,
        vo2max: r.vo2max ?? x.vo2max, restingHr: r.restingHr ?? x.restingHr, hrvMs: r.hrvMs ?? x.hrvMs,
        recoveryPct: r.recoveryPct ?? x.recoveryPct, strain: r.strain ?? x.strain, sleepH: r.sleepH ?? x.sleepH,
        weightKg: r.weightKg ?? x.weightKg, bodyFatPct: r.bodyFatPct ?? x.bodyFatPct,
      }))
      // Publish to the shared store so every other page (Vita Pulse, the
      // calculators, dashboards) prefills from this import immediately —
      // previously the data stopped here and the rest of the app kept its
      // hardcoded defaults.
      // Spread rather than listing fields one by one: every field on
      // ImportResult is a Vitals field, and the hand-written list silently
      // dropped each newly-parsed metric until someone remembered to add it
      // here too — which is how gait, running form and sleep stages stayed
      // invisible after they were already being parsed correctly.
      const daysRecorded = catatRiwayatHarian(days)
      mergeVitals({ ...r, source: r.source, measuredAt: r.measuredAt }, { record: days.length === 0 })

      // Workouts and heart-rate notifications live in the same file but are not
      // "latest value of a metric", so they go to their own store instead of
      // being flattened away.
      // Tangkapan layar tidak memuat sesi latihan; lewati saja.
      const w = parseWorkouts(text)
      const n = parseHrNotifications(text)
      if (!current()) return
      const wBaru = mergeWorkouts(w)
      if (!current()) return
      const nBaru = mergeHrNotifications(n)
      if (!current()) return
      const extra = [
        wBaru ? `${wBaru} new workouts` : '',
        nBaru ? `${nBaru} heart-rate alerts` : '',
        daysRecorded ? `${daysRecorded} days of history` : '',
      ].filter(Boolean).join(', ')

      setNote(`Filled from ${r.source}: ${keys.length} values — now shared across the app.${extra ? ` Plus ${extra}.` : ''} Review, then press Save.`)
    } catch (e) {
      if (!current()) return
      setNote('')
      const m = (e as Error)?.message
      setErr(m === 'ai_not_configured'
        ? 'Reading an image needs AI, which is not enabled on this server. In the meantime, enter the numbers by hand below.'
        : m === 'ai_failed' ? 'Could not read that image. Try again, or enter the numbers by hand below.'
        : 'Failed to read the file.')
    } finally {
      if (current() && fileRef.current) fileRef.current.value = ''
    }
  }

  async function download(name: string, text: string, type: string) {
    const { simpanTeks } = await import('../../lib/unduh')
    void simpanTeks(text, name, type, 'Panaceamed.id')
  }
  function exportJson() {
    download(`health-data-${hariIni()}.json`, JSON.stringify(p, null, 2), 'application/json')
  }
  function mergedExportVitals() {
    const currentVitals = getVitals(account)
    return {
      ...currentVitals,
      ...(p.weightKg > 0 ? { weightKg: p.weightKg } : {}),
      ...(p.heightCm > 0 ? { heightCm: p.heightCm } : {}),
      ...(p.bodyFatPct > 0 ? { bodyFatPct: p.bodyFatPct } : {}),
      ...(p.vo2max > 0 ? { vo2max: p.vo2max } : {}),
      ...(p.restingHr > 0 ? { restingHr: p.restingHr } : {}),
      ...(p.hrvMs > 0 ? { hrvMs: p.hrvMs } : {}),
      ...(p.sleepH > 0 ? { sleepH: p.sleepH } : {}),
      ...(p.steps > 0 ? { steps: p.steps } : {}),
    }
  }
  async function exportFhir() {
    const { downloadClinicalFhirBundle } = await import('../../domains/clinical-operations')
    downloadClinicalFhirBundle({ vitals: mergedExportVitals(), patient: activePatient, account })
    setNote('Exported HL7 FHIR R4 SATUSEHAT bundle.')
  }
  async function exportSoapSbar() {
    const { downloadSoapSbarReport } = await import('../../domains/clinical-operations')
    downloadSoapSbarReport({ vitals: mergedExportVitals(), patient: activePatient, account })
    setNote('Exported patient health summary (SOAP/SBAR draft).')
  }
  function exportCsv() {
    const rows = p.history ?? []
    if (!rows.length) { setErr('No history to export yet — save your data first.'); return }
    const cols: (keyof Snapshot)[] = ['date', 'vo2max', 'restingHr', 'hrvMs', 'recoveryPct', 'sleepH']
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => r[c] ?? '').join(','))].join('\n')
    download(`health-history-${hariIni()}.csv`, csv, 'text/csv')
  }

  const num = (label: string, key: keyof HealthProfile, step = 1, ph = '') => {
    const raw = p[key]
    const displayVal = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : undefined
    return (
      <Field label={label}>
        <KolomAngka step={step} placeholder={ph}
          nilai={displayVal} onNilai={(n) => u({ [key]: n ?? 0 } as Partial<HealthProfile>)} ariaLabel={label} />
      </Field>
    )
  }

  const hasBenchmarks = p.age > 0 && Boolean(p.sex) && (p.vo2max > 0 || p.restingHr > 0 || p.sleepH > 0)

  if (loading) return <div className="mx-auto max-w-5xl py-16 text-center text-sm text-slate-500 dark:text-slate-400">Loading health data…</div>

  return (
    <div className="pmd-health-profile-page mx-auto w-full max-w-6xl space-y-5 pb-20">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        <div className="lg:col-span-5">
          <AppleCard className="flex h-full flex-col justify-between">
            <div>
              <AppleHeading
                icon={<IconHeart size={18} />}
                title="My Health Data"
                subtitle={backendEnabled ? 'Synced per account' : 'Saved on this device'}
                right={<BatasKlaimKesehatan permukaan="wellness.health-profile" />}
              />
              <Prosa kelas="text-xs text-slate-500 dark:text-slate-400">Sync wearables or enter metrics below.</Prosa>
              {loadFailed && (
                <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                  <span>Your account data could not be loaded. This form shows what is saved on this device.</span>
                  <button type="button" onClick={() => reload.current()} className="min-h-11 font-bold underline">Try again</button>
                </div>
              )}
              <div className="mt-3.5">
                <label htmlFor="hp-data-source" className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Data Source
                </label>
                <SearchableSelect
                  id="hp-data-source"
                  value={p.source}
                  onChange={(e) => u({ source: e.target.value as Src })}
                  aria-label="Data Source"
                  className={inputClass + ' mt-1.5'}
                >
                  {SOURCES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </SearchableSelect>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-3 dark:border-white/10">
              {account ? (
                <div className="min-w-0 truncate text-[11px] text-slate-500 dark:text-slate-400">Account: {account.email}</div>
              ) : (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Local profile</div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => {
                    const res = recoverSameUserVitalsIntoScope(account, { patient: activePatient })
                    const latest = readUnifiedLocalVitals(account, { patient: activePatient })
                    setP((cur) => ({
                      ...cur,
                      ...(latest.weightKg ? { weightKg: latest.weightKg } : {}),
                      ...(latest.heightCm ? { heightCm: latest.heightCm } : {}),
                      ...(latest.bodyFatPct ? { bodyFatPct: latest.bodyFatPct } : {}),
                      ...(latest.skeletalMuscleKg ? { muscleMassKg: latest.skeletalMuscleKg } : {}),
                      ...(latest.vo2max ? { vo2max: latest.vo2max } : {}),
                      ...(latest.restingHr ? { restingHr: latest.restingHr } : {}),
                      ...(latest.hrvMs ? { hrvMs: latest.hrvMs } : {}),
                      ...(latest.sleepH ? { sleepH: latest.sleepH } : {}),
                      ...(latest.steps ? { steps: latest.steps } : {}),
                    }))
                    setNote(
                      `Recovery complete: ${res.mergedFieldsCount} vitals, ${res.historyDaysRecovered} history day(s), ${res.labsRecovered} lab(s), ${res.workoutsRecovered} workout(s), ${res.devicesDiscovered} connected device(s).`,
                    )
                  }}
                  className="pmd-btn-secondary min-h-11 cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold"
                >
                  Recover logs
                </button>
                <Link
                  to="/sync"
                  data-pmd-native="true"
                  style={{ backgroundColor: '#047857', color: '#ffffff' }}
                  className="inline-flex min-h-11 items-center rounded-xl px-3 py-1.5 text-xs font-bold no-underline transition hover:opacity-95"
                >
                  Device Sync Hub →
                </Link>
              </div>
            </div>
          </AppleCard>
        </div>

        <div className="lg:col-span-7">
          <AppleCard className="h-full">
            <AppleHeading icon={<IconActivity size={18} />} title="Analyzer" subtitle="Every signal against your own record" />
            {/* The analyzer and its charts load only when the reader scrolls near them, not on first paint. */}
            <div className="mt-2 min-h-40" ref={analyzerSlot.ref}>
              {analyzerSlot.ready && (
                <Suspense fallback={<div className="h-40" aria-hidden />}>
                  <HealthAnalyzer readSeries={readSeries} today={localDayOf(new Date())} typicalDays={typicalDays} />
                </Suspense>
              )}
            </div>
          </AppleCard>
        </div>
      </div>

      <div className="space-y-2.5">
        <FoldGroup name="health-data-sections">
          <div id="hd-import">
            <Fold label="Import">
              {/* Import from / export to a file */}
              <AppleCard>
                <AppleHeading
                  icon={<IconActivity size={18} />}
                  title="Import & Export"
                  subtitle="Apple Health .xml · Health Auto Export .json · InBody .csv · WHOOP/Garmin .csv/.json · scale screenshot .jpg/.png"
                  right={
                    <Link to="/sync" data-pmd-native="true" className="text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-300">
                      Open Device Sync →
                    </Link>
                  }
                />
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <b>Apple Watch</b> can auto-sync in Sync below. <b>Garmin and WHOOP offer no direct sync connection</b>,
                  so export your data from Garmin Connect or WHOOP and upload the file here — the
                  fields fill in automatically before saving.
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <b>Smart scales (Moving Life, Xiaomi and the like)</b> often have no export button — upload a <b>screenshot</b> of the report to read the numbers.
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-amber-700 dark:text-amber-400">
                  .xml/.csv/.json files stay on this device. <b>Screenshots</b> are sent to the server vision reader — crop out personal identifiers first if preferred.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <input ref={fileRef} type="file" accept=".xml,.csv,.json,.jpg,.jpeg,.png,.webp,text/xml,text/csv,application/json,image/*" className="hidden" onChange={(e) => onImport(e.target.files?.[0])} />
                  <Button onClick={() => {
                    const input = fileRef.current
                    if (!input) return
                    // Clear only on the user's new picker action. Stale async cleanup stays
                    // guarded below so it cannot clear a newer selection.
                    input.value = ''
                    input.click()
                  }} className="!px-4">Choose export file…</Button>
                  <button onClick={exportJson} className="pmd-btn-secondary min-h-11 cursor-pointer rounded-xl px-4 py-2 text-xs font-bold">Download JSON</button>
                  <button onClick={exportFhir} className="pmd-btn-secondary min-h-11 cursor-pointer rounded-xl px-4 py-2 text-xs font-bold">Download FHIR R4</button>
                  <button onClick={exportSoapSbar} className="pmd-btn-secondary min-h-11 cursor-pointer rounded-xl px-4 py-2 text-xs font-bold">Download Summary</button>
                  <button onClick={exportCsv} className="pmd-btn-secondary min-h-11 cursor-pointer rounded-xl px-4 py-2 text-xs font-bold">Download history CSV</button>
                  {note && <span className="w-full text-xs font-semibold text-emerald-700 dark:text-emerald-300">{note}</span>}
                </div>
              </AppleCard>
            </Fold>
          </div>

          <div id="hd-sync">
            <Fold label="Sync">
              <div className="space-y-4">
                <div className="pmd-surface-grouped flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                  <span>Daily wearable pairing, file import &amp; auto-export are centralized in Device Sync Hub.</span>
                  <Link to="/sync" data-pmd-native="true" className="inline-flex min-h-[44px] items-center font-bold text-emerald-700 hover:underline dark:text-emerald-300">
                    Go to Sync Hub →
                  </Link>
                </div>
                <div id="hd-bluetooth">
                  <AppleCard>
                    <AppleHeading icon={<IconHeart size={18} />} title="Bluetooth heart rate" subtitle="From your own strap or band" />
                    <div className="mt-2">
                      <Suspense fallback={null}>
                        <BluetoothWearablePanel onSave={saveBluetoothReading}
                          previousRmssd={deretMetrik('hrvRmssdMs', 90).map((t) => t.nilai)} />
                      </Suspense>
                    </div>
                  </AppleCard>
                </div>
                {backendEnabled && <AutoSyncCard />}
                <SyncDiagnosticsCard />
                {syncOpened ? (
                  <Suspense fallback={null}>
                    <BodyExposureLocalHub initialTab="emv_pass" compact />
                  </Suspense>
                ) : (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      data-pmd-native="true"
                      onClick={() => setSyncOpened(true)}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-emerald-600/30 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                    >
                      <span>Open 25 Wearable Hub &amp; Health Pass</span>
                    </button>
                  </div>
                )}

                {p.lastDeviceSyncAt && <DeviceSyncSummary profile={p} />}
              </div>
            </Fold>
          </div>

          <Fold label="Metrics">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <AppleCard>
                <AppleHeading icon={<IconActivity size={18} />} title="Demographics" subtitle="Baseline for all calculations" />
                <div className="mt-2 grid grid-cols-2 gap-3">
                  {num('Age', 'age', 1, 'e.g. 26')}
                  <Field label="Sex">
                    <SearchableSelect className={inputClass} value={p.sex} onChange={(e) => u({ sex: e.target.value as 'M' | 'F' })}>
                      <option value="M">Male</option><option value="F">Female</option>
                    </SearchableSelect>
                  </Field>
                  {num('Height (cm)', 'heightCm', 1, 'e.g. 170')}
                  {num('Weight (kg)', 'weightKg', 0.1, 'e.g. 68')}
                </div>
              </AppleCard>

              <AppleCard>
                <AppleHeading icon={<IconHeart size={18} />} title="Cardio, Recovery & HRV" subtitle="From a watch or ring, or from a test" />
                <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {num('VO₂max (ml/kg/min)', 'vo2max', 0.1, 'e.g. 42')}
                  {num('Resting HR (bpm)', 'restingHr', 1, 'e.g. 58')}
                  {num('HRV (ms)', 'hrvMs', 1, 'e.g. 65')}
                  {num('Recovery (%) — WHOOP', 'recoveryPct', 1, '0-100')}
                  {num('Strain (0-21) — WHOOP', 'strain', 0.1, '0-21')}
                  <Field label="Blood Pressure"><input className={inputClass} placeholder="120/80" value={p.bloodPressure} onChange={(e) => u({ bloodPressure: e.target.value })} /></Field>
                </div>
              </AppleCard>

              <AppleCard>
                <AppleHeading icon={<IconActivity size={18} />} title="Sleep & Activity" subtitle="Daily snapshot" />
                <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {num('Total sleep (hours)', 'sleepH', 0.1, 'e.g. 7.5')}
                  {num('REM (hours)', 'remH', 0.1)}
                  {num('Deep/N3 (hours)', 'deepH', 0.1)}
                  {num('Steps', 'steps', 1, 'e.g. 8000')}
                  {num('Active calories', 'activeKcal', 1)}
                </div>
              </AppleCard>

              <AppleCard>
                <AppleHeading icon={<IconActivity size={18} />} title="Body Composition" subtitle="From a smart scale or InBody" />
                <div className="mt-2 grid grid-cols-2 gap-3">
                  {num('Body fat (%)', 'bodyFatPct', 0.1, 'e.g. 18')}
                  {num('Muscle mass (kg)', 'muscleMassKg', 0.1)}
                </div>
              </AppleCard>
            </div>
          </Fold>

          <Fold label="Insights">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className={hasBenchmarks ? '' : 'lg:col-span-2'}>
                <InsightCard history={p.history ?? []} />
              </div>
              {hasBenchmarks && <BenchmarkCard profile={p} />}
              <div className="lg:col-span-2">
                <TrendChart history={p.history ?? []} />
              </div>
            </div>
          </Fold>
        </FoldGroup>
      </div>

      <div className="sticky bottom-4 z-10">
        <AppleCard className="!p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 text-xs text-slate-600 dark:text-slate-300">
            {savedAt ? (
              <span className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                <IconCheck size={14} /> Saved {new Date(savedAt).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </span>
            ) : (
              <span>Not saved yet</span>
            )}
            {err && <span className="mt-0.5 block text-amber-600 dark:text-amber-400">{err}</span>}
          </div>
          <button
            type="button"
            data-pmd-native="true"
            onClick={save}
            disabled={saving}
            style={{ backgroundColor: '#047857', color: '#ffffff' }}
            className="min-h-[44px] shrink-0 cursor-pointer rounded-xl px-6 text-xs font-bold transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </AppleCard>
      </div>

      <div className="pmd-surface-grouped flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        <span>
          {backendEnabled
            ? 'Your data is stored securely on the server per account — log in on another device and it follows you. Not diagnostic medical data; for education & personal tracking.'
            : 'Saved privately on this device. Cross-device sync turns on automatically when connected to an active server.'}
        </span>
        <Badge tone="brand">Source: {p.source}</Badge>
      </div>
    </div>
  )
}

// Rule-based coaching nudges from the user's own history — no AI/LLM call, so
// it's free and instant. See lib/healthInsights.ts for the rules.
function InsightCard({ history }: { history: Snapshot[] }) {
  const insights = generateInsights(history)
  const toneClass: Record<string, string> = {
    brand: 'border-brand/20 bg-brand-50/60 text-brand-dark',
    critical: 'border-rose-200 bg-rose-50 text-rose-700',
    low: 'border-amber-200 bg-amber-50 text-amber-700',
    neutral: 'border-neutral-200 bg-neutral-50 text-neutral-600',
  }
  return (
    <AppleCard>
      <AppleHeading icon={<IconActivity size={18} />} title="Automatic Insights" subtitle={tr('From your own data trends — free, no AI')} />
      <div className="mt-3 space-y-2">
        {insights.map((ins) => (
          <div key={ins.id} className={`rounded-xl border p-3 ${toneClass[ins.tone]}`}>
            <div className="flex items-start gap-2">
              <span className="text-base leading-none">{ins.icon}</span>
              <div className="min-w-0">
                <div className="text-sm font-bold">{ins.title}</div>
                <p className="mt-0.5 text-[12px] leading-relaxed">{ins.body}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </AppleCard>
  )
}

// "See how you compare" — percentile/category estimate against published
// population norms (ACSM/Cooper), same evidence basis already used elsewhere
// in the app. Only renders for metrics the user has actually filled in.
function BenchmarkCard({ profile }: { profile: HealthProfile }) {
  if (!profile.age || !profile.sex) return null
  const items: BenchmarkItem[] = []
  if (profile.vo2max > 0) items.push(benchmarkVo2max(profile.vo2max, profile.age, profile.sex))
  if (profile.restingHr > 0) items.push(benchmarkRestingHr(profile.restingHr))
  if (profile.sleepH > 0) items.push(benchmarkSleep(profile.sleepH))
  if (!items.length) return null

  const barPct: Record<string, number> = {}
  items.forEach((it) => {
    const m = it.percentileLabel.match(/P(\d+)/)
    barPct[it.key] = m ? +m[1] : it.tone === 'brand' ? 85 : it.tone === 'low' ? 60 : it.tone === 'critical' ? 15 : 40
  })

  return (
    <AppleCard>
      <AppleHeading icon={<IconHeart size={18} />} title="Compare With the General Population" subtitle="Estimate based on age & sex norms" />
      <div className="mt-3 space-y-4">
        {items.map((it) => (
          <div key={it.key}>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-bold text-slate-900 dark:text-white">{it.label}: {it.value}{it.unit === 'jam' ? ' hours' : ` ${it.unit}`}</span>
              <span className="font-semibold text-slate-500 dark:text-slate-400">{it.categoryLabel}</span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
              <div className={`h-full rounded-full ${it.tone === 'brand' ? 'bg-brand' : it.tone === 'critical' ? 'bg-rose-400' : it.tone === 'low' ? 'bg-amber-400' : 'bg-neutral-400'}`}
                style={{ width: `${Math.max(4, Math.min(100, barPct[it.key]))}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{it.percentileLabel} · {it.note}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">{BENCHMARK_DISCLAIMER}</p>
    </AppleCard>
  )
}

// Trend of the key longevity/fitness metrics across saved snapshots.
function TrendChart({ history }: { history: Snapshot[] }) {
  if (history.length < 2) {
    return (
      <AppleCard>
        <AppleHeading icon={<IconActivity size={18} />} title="Trends" subtitle="The chart appears after ≥2 saves" />
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Save your data regularly (e.g. every morning) to track your VO₂max, HRV, and resting HR over time.</p>
      </AppleCard>
    )
  }
  const data = history.map((s) => ({ ...s, label: new Date(s.date).toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) }))
  const series = [
    { key: 'vo2max', name: 'VO₂max', color: '#00BF63' },
    { key: 'hrvMs', name: 'HRV (ms)', color: '#6366f1' },
    { key: 'restingHr', name: 'Resting HR', color: '#f59e0b' },
  ] as const
  const active = series.filter((s) => data.some((d) => (d as unknown as Record<string, number>)[s.key]))
  return (
    <AppleCard>
      <AppleHeading icon={<IconActivity size={18} />} title="Trends" subtitle={`${history.length} records saved`} />
      <Suspense fallback={<div className="mt-3 h-56 w-full rounded-xl bg-slate-100/60 dark:bg-white/5" />}>
        <HealthTrendRechart data={data as unknown as ReadonlyArray<Record<string, unknown>>} active={active} />
      </Suspense>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        {active.map((s) => (
          <span key={s.key} className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}
          </span>
        ))}
      </div>
    </AppleCard>
  )
}

// Sync Apple Watch/iPhone health data automatically via the "Health Auto
// Export" app (HealthyApps) — a third-party app that reads HealthKit and POSTs
// a JSON export to a URL on a schedule. A website can't read HealthKit
// directly (Apple restricts it to native apps), so this webhook is the closest
// thing to "auto-sync" without building a companion iOS app.
// Shows the data that arrived automatically from the user's device (via the
// health webhook) — a confirmation that the sync worked and a live readout of
// every processed metric, so device data is visibly "displayed & processed
// automatically" the moment it's pushed, no manual entry.
function DeviceSyncSummary({ profile }: { profile: HealthProfile }) {
  // Dulu kartu ini menampilkan delapan angka yang ditulis tangan satu per satu,
  // sehingga metrik yang baru dikenali server tidak akan pernah muncul di sini
  // tanpa mengubah kode lagi. Sekarang isinya digerakkan oleh katalog server:
  // apa pun yang berhasil ditangkap akan tampil, lengkap dengan label, satuan
  // dan kategorinya.
  const [katalog, setKatalog] = useState<KatalogMetrik[]>([])
  const [semua, setSemua] = useState(false)

  useEffect(() => {
    if (!backendEnabled) return
    let hidup = true
    api.metricCatalog().then((r) => { if (hidup) setKatalog(r.metrics) }).catch(() => { /* offline */ })
    return () => { hidup = false }
  }, [])

  const blob = profile as unknown as Record<string, unknown>
  const terisi = katalog.filter((d) => {
    const v = blob[d.kunci]
    return typeof v === 'number' && Number.isFinite(v)
  })

  // Beberapa nilai tidak berasal dari katalog (tidur punya bentuk sampel
  // sendiri), jadi ditambahkan terpisah agar tidak hilang.
  const tambahan: KatalogMetrik[] = typeof blob.sleepH === 'number' && (blob.sleepH as number) > 0
    ? [{ kunci: 'sleepH', label: 'Sleep duration', kategori: 'Sleep', satuan: 'h' }]
    : []
  const daftar = [...terisi, ...tambahan]

  const perKategori = new Map<string, KatalogMetrik[]>()
  for (const d of daftar) {
    const arr = perKategori.get(d.kategori) ?? []
    arr.push(d)
    perKategori.set(d.kategori, arr)
  }
  const kategoriTampil = [...perKategori.entries()]
  const terlihat = semua ? kategoriTampil : kategoriTampil.slice(0, 3)

  const fmt = (v: number, satuan: string) => {
    const bulat = Math.abs(v) >= 100 || Number.isInteger(v)
    return `${bulat ? Math.round(v).toLocaleString('en-GB') : v.toFixed(1)}${satuan ? ' ' + satuan : ''}`
  }

  const when = profile.lastDeviceSyncAt ? new Date(profile.lastDeviceSyncAt) : null
  const ago = when ? timeAgoShort(when) : ''

  return (
    <AppleCard>
      <AppleHeading
        icon={<IconActivity size={18} />}
        title="Synced From Your Device"
        subtitle={`${profile.deviceSyncSource ?? 'Device'} · ${daftar.length} metrics filled in automatically`}
        right={
          <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-500 vital-dot" /> {ago}
          </span>
        }
      />

      {daftar.length > 0 ? (
        <>
          {terlihat.map(([kategori, items]) => (
            <div key={kategori} className="mt-3">
              <div className="text-[10px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">{kategori}</div>
              <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {items.map((d) => (
                  <div key={d.kunci} className="rounded-xl border border-black/10 bg-slate-50 p-2.5 text-center dark:border-white/10 dark:bg-white/5">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {fmt(blob[d.kunci] as number, d.satuan)}
                    </div>
                    <div className="text-[10px] font-semibold leading-tight text-slate-500 dark:text-slate-400">{d.label}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {kategoriTampil.length > 3 && (
            <button onClick={() => setSemua(!semua)}
              className="pmd-btn-secondary mt-3 w-full cursor-pointer rounded-xl py-2 text-[12px] font-bold">
              {semua ? 'Show fewer' : `Show ${kategoriTampil.length - 3} more categories`}
            </button>
          )}
        </>
      ) : (
        <Prosa kelas="mt-2 text-xs text-slate-500 dark:text-slate-400">The device is connected, but this sync carried no matching metrics — widen the Date Range in Health Auto Export and the numbers will fill in here.</Prosa>
      )}
    </AppleCard>
  )
}

function timeAgoShort(d: Date): string {
  const s = Math.floor((Date.now() - d.getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

const SYNC_LINK_DEADLINE_MS = 15_000

type ServerState = 'checking' | 'up' | 'down'

function serverLabel(state: ServerState): string {
  if (state === 'up') return 'Reachable'
  if (state === 'down') return 'Not responding'
  return 'Checking…'
}

function serverTone(state: ServerState): 'normal' | 'critical' | 'low' {
  if (state === 'up') return 'normal'
  if (state === 'down') return 'critical'
  return 'low'
}

function AutoSyncCard() {
  const [token, setToken] = useState<string | null>(null)
  const [tokenLoading, setTokenLoading] = useState(true)
  const [tokenError, setTokenError] = useState<'session' | 'request' | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  // Connection state. Worth surfacing because "is the server even up?" is the
  // first thing to rule out when a sync produces nothing, and until now the
  // only way to answer it was to guess a URL by hand.
  const [conn, setConn] = useState<ServerState>('checking')
  const [lastSync, setLastSync] = useState<string | null | undefined>(undefined)

  const checkConnection = useCallback(async () => {
    setConn('checking')
    const [health, profile] = await Promise.allSettled([api.health(), api.getHealthProfile()])
    const deliveredAt = profile.status === 'fulfilled' ? profile.value?.lastDeviceSyncAt : undefined
    setLastSync(profile.status === 'rejected' ? undefined : typeof deliveredAt === 'string' ? deliveredAt : null)
    setConn(health.status === 'fulfilled' ? 'up' : 'down')
  }, [])

  const loadPrivateSyncToken = useCallback(async () => {
    setTokenLoading(true)
    setTokenError(null)
    if (!backendEnabled) {
      setToken(null)
      setTokenLoading(false)
      return
    }
    try {
      // A sleeping backend must end in the retry state, never in an endless "Loading…".
      const nextToken = await withDeadline(api.getHealthWebhookToken(), SYNC_LINK_DEADLINE_MS)
      if (!healthWebhookUrl(apiBaseUrl, nextToken)) throw new Error('Invalid API origin or sync token')
      setToken(nextToken)
    } catch (error) {
      setToken(null)
      setTokenError(error instanceof GalatApi && error.status === 401 ? 'session' : 'request')
    } finally {
      setTokenLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadPrivateSyncToken()
    void checkConnection()
  }, [checkConnection, loadPrivateSyncToken])

  const url = token ? (healthWebhookUrl(apiBaseUrl, token) ?? '') : ''
  // Rotating silently swaps the token and breaks the phone until the new link is
  // pasted over the old one. That consequence has to be on screen, not implied.
  const [baruDiputar, setBaruDiputar] = useState(false)
  const [revoked, setRevoked] = useState(false)

  async function rotate() {
    if (!confirm(
      'Create a new sync link?\n\n'
      + 'The OLD link stops working immediately. Until you paste the new one into Health Auto Export, '
      + 'no data from your iPhone will arrive.\n\n'
      + 'Do this if your link was ever sent to someone else, captured in a screenshot, or pasted somewhere public.'
    )) return
    setRevoked(false)
    setBaruDiputar(false)
    setBusy(true)
    try {
      setToken(await api.rotateHealthWebhookToken())
      setBaruDiputar(true)
    } finally { setBusy(false) }
  }
  async function revoke() {
    if (!confirm(
      'Revoke private sync link?\n\n'
      + 'Your iPhone Health Auto Export webhook stops working immediately until you create a new link.'
    )) return
    setBaruDiputar(false)
    setBusy(true)
    try {
      await api.revokeHealthWebhookToken()
      setToken(null)
      setRevoked(true)
    } finally { setBusy(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
  }

  return (
    <AppleCard>
      <AppleHeading icon={<IconHeart size={18} />} title="Automatic Sync From Apple Watch" subtitle="Via the third-party app “Health Auto Export”" />
      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        A website can't read Apple Health directly — that's an Apple restriction, native apps only. The closest thing to "automatic": install the <b>Health Auto Export</b> app (App Store, one-time purchase) on your iPhone, then point it at your private link below.
      </p>

      {/* Server reachability + last push, so the two questions that actually
          matter when nothing arrives are answered without leaving the page. */}
      <div className="pmd-surface-grouped mt-3 p-3">
        {/* "Connected" belongs to the watch, and only once it has delivered data.
            A reachable server says nothing about whether Apple Health is linked. */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold text-slate-600 dark:text-slate-300">Apple Watch</span>
          <Badge tone={lastSync ? 'normal' : 'low'}>{lastSync ? 'Receiving data' : 'Not connected yet'}</Badge>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold text-slate-600 dark:text-slate-300">Last delivery from the device</span>
          <span className="text-[12px] font-black text-slate-900 dark:text-white">
            {lastSync ? timeAgoShort(new Date(lastSync)) : lastSync === null ? 'No recorded delivery' : 'Unknown'}
          </span>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold text-slate-600 dark:text-slate-300">Panaceamed server</span>
          <div className="flex items-center gap-2">
            <Badge tone={serverTone(conn)}>{serverLabel(conn)}</Badge>
            <button onClick={checkConnection} disabled={conn === 'checking'} className="text-[11px] font-bold text-emerald-700 hover:underline disabled:opacity-50 dark:text-emerald-300">Check again</button>
          </div>
        </div>
        {conn === 'down' && (
          <p className="mt-2 text-[11px] leading-relaxed text-rose-600 dark:text-rose-400">
            Server down, so iPhone data cannot arrive; check the deployment before app settings.
          </p>
        )}
        {conn === 'up' && lastSync === null && (
          <Prosa kelas="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">No device delivery is recorded for this account. Check the private link and run a manual export.</Prosa>
        )}
      </div>

      <div className="mt-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Private Sync Link</div>
        <div className="mt-1.5 flex items-center gap-2">
          <input readOnly value={url || (tokenLoading ? 'Loading…' : tokenError ? 'Unable to load Private Sync Link' : 'Link unavailable')} className={inputClass + ' flex-1 !text-[11px]'} onFocus={(e) => e.target.select()} />
          <button onClick={copy} disabled={!url} className="pmd-btn-secondary shrink-0 cursor-pointer rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-50">{copied ? 'Copied' : 'Copy'}</button>
        </div>
        {tokenError && (
          <div role="alert" className="mt-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] leading-relaxed text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {tokenError === 'session' ? <SyncSignIn /> : 'Could not retrieve the private link. The server may be waking up — try again in a few seconds.'}
            <button onClick={() => void loadPrivateSyncToken()} disabled={tokenLoading} className="ml-2 font-bold underline disabled:opacity-50">Try again</button>
          </div>
        )}
        {!backendEnabled && <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">Cloud sync server is not active on this device, so a private link cannot be generated.</p>}
        <p className="mt-1 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
          Keep this link secret — anyone who has it can push data into your account.
          When pasting it into Health Auto Export, <b>clear the URL field first</b>, then paste
          once; pasting over the old contents produces a doubled address the server will never recognise.
        </p>
      </div>

      {baruDiputar && (
        <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
          <div className="text-[12px] font-black text-amber-800 dark:text-amber-300">New link created — your sync is now OFF</div>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[12px] leading-relaxed text-amber-900 dark:text-amber-100/90">
            <li>Press <b>Copy</b> on the new link above.</li>
            <li>Open Health Auto Export → your automation → <b>clear the URL field</b>, then paste once.</li>
            <li>Press <b>Update</b> at the top right, then <b>Manual Export</b> once.</li>
            <li>Repeat for every automation that uses this link.</li>
          </ol>
        </div>
      )}

      {revoked && (
        <div data-webhook-revoked="true" className="mt-3 rounded-xl border border-rose-300 bg-rose-50 p-3 dark:border-rose-500/30 dark:bg-rose-500/10">
          <div className="text-[12px] font-black text-rose-800 dark:text-rose-200">Private sync link revoked</div>
          <p className="mt-1 text-[11px] leading-relaxed text-rose-900 dark:text-rose-100/90">
            Incoming iPhone webhook requests are now rejected until you explicitly generate a new sync link.
          </p>
        </div>
      )}

      <Link to="/health-data/tutorial"
        className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-600/20 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-200">
        <span>Open complete setup guide (8 steps, ~5 min)</span>
        <IconChevronRight size={16} className="shrink-0" />
      </Link>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={rotate}
          disabled={busy || (!token && !revoked)}
          className="min-h-11 flex-1 cursor-pointer rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {busy ? 'Working…' : revoked ? 'Create a new sync link' : 'Create a new link (if the old one leaked)'}
        </button>
        <button
          type="button"
          data-revoke-health-webhook
          onClick={revoke}
          disabled={busy || !token}
          className="min-h-11 cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-45 dark:border-white/15 dark:bg-white/5 dark:text-white"
        >
          Revoke link
        </button>
      </div>
      <p className="mt-1 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
        Rotating or revoking disables the old link immediately and requires updating Health Auto Export before data arrives again.
      </p>
    </AppleCard>
  )
}

/**
 * Lets a user find out WHY a sync produced nothing, without reading server logs.
 *
 * The four causes look identical from the outside — phone says success, website
 * shows nothing — but need opposite fixes, so guessing wastes everyone's time.
 * Paste the payload, get the actual cause named.
 */
// A real 7-day Apple Health export is megabytes of text. Holding that in React
// state and re-rendering this whole page on every keystroke of a paste is what
// made the tab die repeatedly on iPhone ("a problem repeatedly occurred") — so
// the textarea here is deliberately UNCONTROLLED: the browser owns the string,
// React only reads it once when the user presses Periksa. Better still, the
// file picker never puts the text on screen at all.
function SyncDiagnosticsCard() {
  const [open, setOpen] = useState(false)
  const taRef = useRef<HTMLTextAreaElement | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [d, setD] = useState<SyncDiagnosis | null>(null)
  const [busy, setBusy] = useState(false)
  const [fileNote, setFileNote] = useState('')

  const MAX_ROWS = 60 // never render thousands of metric rows on a phone

  const run = (raw: string) => {
    setBusy(true)
    // Yield a frame first so the button paints its busy state before a large
    // parse blocks the main thread.
    setTimeout(() => {
      try { setD(diagnose(raw)) } finally { setBusy(false) }
    }, 0)
  }

  const onPickFile = (f: File | undefined) => {
    if (!f) return
    setFileNote(`${f.name} · ${(f.size / 1e6).toFixed(2)} MB`)
    const r = new FileReader()
    r.onload = () => run(String(r.result ?? ''))
    r.onerror = () => setFileNote('That file could not be read. Try pasting its contents into the box below.')
    r.readAsText(f)
  }

  const TONE: Record<SyncDiagnosis['verdict'], 'normal' | 'high' | 'critical'> = {
    ok: 'normal', 'empty-samples': 'high', 'name-mismatch': 'critical',
    'no-payload': 'critical', 'not-json': 'critical',
  }

  return (
    <AppleCard>
      <AppleHeading icon={<IconActivity size={18} />} title="Sync Diagnostics"
        subtitle="Work out why data from your iPhone is not arriving" />
      {!open ? (
        <button onClick={() => setOpen(true)}
          className="pmd-btn-secondary mt-2 w-full cursor-pointer rounded-xl px-4 py-3 text-sm font-bold">
          Open the diagnostic tool
        </button>
      ) : (
        <>
          <p className="mt-2 text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">
            Pick any export file directly — <b>JSON</b> from Health Auto Export,
            <b> CSV</b> from InBody or WHOOP, or <b>XML</b> from Apple Health.
            Its contents are examined on your own device — nothing is sent anywhere.
          </p>

          <input ref={fileRef} type="file" accept=".json,.csv,.xml,.txt,.tsv,application/json,text/csv,text/xml,text/plain" className="hidden"
            onChange={(e) => { onPickFile(e.target.files?.[0]); e.target.value = '' }} />
          <Button className="mt-2 w-full" onClick={() => fileRef.current?.click()}>
            Choose file (.json · .csv · .xml)
          </Button>
          {fileNote && <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{fileNote}</p>}

          <Prosa kelas="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">Pasting the contents also works, but a 7-day file can run to several megabytes and strains a phone browser — choosing the file is far safer.</Prosa>
          <textarea
            ref={taRef}
            className={inputClass + ' mt-1 h-28 font-mono !text-[10px]'}
            placeholder='{"data":{"metrics":[ … ]}}'
            defaultValue=""
          />
          <div className="mt-2 flex gap-2">
            <Button className="flex-1" disabled={busy} onClick={() => run(taRef.current?.value ?? '')}>
              {busy ? 'Checking…' : 'Check'}
            </Button>
            <button onClick={() => { if (taRef.current) taRef.current.value = ''; setD(null); setFileNote('') }}
              className="pmd-btn-secondary cursor-pointer rounded-xl px-4 text-sm font-bold">Clear</button>
          </div>

          {d && (
            <div className="mt-3 space-y-3">
              <div>
                <Badge tone={TONE[d.verdict]}>{d.headline}</Badge>
                <p className="mt-2 text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">{d.explanation}</p>
              </div>

              <div className="rounded-xl bg-emerald-50 p-3 dark:bg-emerald-500/10">
                <div className="text-[11px] font-black uppercase tracking-wide text-emerald-800 dark:text-emerald-300">What to do</div>
                <ol className="mt-1 list-decimal space-y-1 pl-4 text-[12px] leading-relaxed text-slate-700 dark:text-slate-200">
                  {d.actions.map((a, i) => <li key={i}>{a}</li>)}
                </ol>
              </div>

              {d.unknownNames.length > 0 && (
                <div className="rounded-xl bg-rose-50 p-3 dark:bg-rose-500/10">
                  <div className="text-[11px] font-black uppercase tracking-wide text-rose-700 dark:text-rose-300">Names we do not recognise yet</div>
                  <p className="mt-1 break-all font-mono text-[10px] leading-relaxed text-slate-700 dark:text-slate-200">
                    {d.unknownNames.join(', ')}
                  </p>
                </div>
              )}

              {d.metrics.length > 0 && (
                <div>
                  <div className="text-[11px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Detail · {d.matchedCount} recognised · {d.emptyCount} empty · {d.metrics.length} total
                  </div>
                  <div className="mt-1.5 space-y-1">
                    {d.metrics.slice(0, MAX_ROWS).map((m, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-white/5">
                        <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-slate-600 dark:text-slate-300">{m.name}</span>
                        <span className="shrink-0 text-[10px] text-slate-500 dark:text-slate-400">{m.sampleCount} samples</span>
                        <span className={`shrink-0 text-[10px] font-bold ${
                          m.sampleCount === 0 ? 'text-amber-600'
                          : m.recognised ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {m.sampleCount === 0 ? 'empty' : m.recognised ? `→ ${m.mappedTo}` : 'unknown'}
                        </span>
                      </div>
                    ))}
                    {d.metrics.length > MAX_ROWS && (
                      <p className="pt-1 text-[10px] text-slate-500 dark:text-slate-400">
                        …and {d.metrics.length - MAX_ROWS} more metrics (hidden to keep page fast).
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </AppleCard>
  )
}

export default HealthProfile
