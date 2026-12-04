import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'

const AssistedMapDrawer = lazy(() => import('../ui/AssistedMapDrawer'))
import { useLocation, useNavigate } from 'react-router-dom'
import { LogoMark } from '../Logo'
import { KATALOG_AKSI, SLOT_PER_HALAMAN } from '../../lib/aksiFab'
import { PemilihAksiFab } from '../PemilihAksiFab'
import { SlidableRail, type SlidableRailHandle } from '../SlidableRail'
import { toggleTheme } from '../../lib/theme'
import { useAtlasStageInView } from '../../lib/interaction/atlasStageInView'
import { classifyReleasedGesture, DEFAULT_GESTURE_THRESHOLDS } from '../../lib/interaction/gesture'
import {
  ASSISTIVE_PREFS_EVENT,
  clampAssistivePosition,
  loadAssistivePosition,
  loadAssistivePreferences,
  registeredContextActionIds,
  saveAssistivePosition,
  snapAssistivePosition,
  type AssistivePosition,
  type AssistivePreferences,
} from '../../lib/interaction/assistive'

export interface TujuanFab {
  to: string
  label: string
  ikon: ReactNode
  end?: boolean
}

type PointerState = {
  id: number
  startX: number
  startY: number
  orbX: number
  orbY: number
  started: number
  dragging: boolean
}

function AssistiveActionGlyph({ id, fallback }: { id: string; fallback: string }) {
  const props = {
    width: 17,
    height: 17,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }
  switch (id) {
    case 'beranda':
      return <svg {...props}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" /></svg>
    case 'tanya':
      return <svg {...props}><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" /></svg>
    case 'rencana':
      return <svg {...props}><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M9 4v16" /></svg>
    case 'catat':
      return <svg {...props}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
    case 'tubuh':
    case 'atlas':
      return <svg {...props}><circle cx="12" cy="5" r="2.5" /><path d="M7 10h10M12 10v11M9 21l3-6 3 6" /></svg>
    case 'cari':
      return <svg {...props}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
    case 'kalkulator':
      return <svg {...props}><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2" /></svg>
    case 'kembali':
      return <svg {...props}><path d="m15 18-6-6 6-6" /></svg>
    case 'semuaFitur':
      return <svg {...props}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
    case 'customize':
    case 'pengaturan':
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></svg>
    case 'sos':
      return <svg {...props}><path d="M12 5v14M5 12h14" /></svg>
    default:
      return <span aria-hidden className="text-[15px] leading-none">{fallback}</span>
  }
}

const COMPACT_ACTION_LABELS: Record<string, string> = {
  tanya: 'Ask AI',
  catat: 'Log',
  kalkulator: 'Calc',
  semuaFitur: 'All',
  pengaturan: 'Settings',
  rekam: 'Records',
  beban: 'Weights',
}

const TATA = [
  'col-start-2 row-start-1',
  'col-start-1 row-start-2',
  'col-start-3 row-start-2',
  'col-start-2 row-start-3',
  'col-start-1 row-start-3',
  'col-start-3 row-start-3',
  'col-start-1 row-start-1',
  'col-start-3 row-start-1',
]

function viewport(_pathname = '') {
  const width = typeof window !== 'undefined' ? window.innerWidth : 390
  const height = typeof window !== 'undefined' ? window.innerHeight : 844
  const isMobile = width < 1024
  const hasMobileBottomBar = width < 768
  return {
    width,
    height,
    topInset: isMobile ? 84 : 76,
    bottomInset: hasMobileBottomBar ? 78 : isMobile ? 20 : 20,
  }
}

function reducedMotion() {
  try {
    if (localStorage.getItem('pmd-reduced-motion') === 'true') return true
  } catch { /* preferensi tampilan */ }
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/**
 * Tombol bantu global Panacea.
 *
 * Satu rangkaian pointer hanya boleh menghasilkan satu makna: pindah tombol,
 * long-press, swipe, double tap, atau single tap. Ambang gesture berasal dari
 * kernel murni di `lib/interaction/gesture`, bukan angka lokal yang berbeda.
 */
export function FabNavigasi({ onCari, onKembali, tersembunyi = false }: {
  tujuan: TujuanFab[]
  onTambah?: () => void
  onCari?: () => void
  onKembali?: () => void
  /**
   * Ikut menyingkir bersama bilah perintah.
   *
   * Yang diminta adalah layar yang benar-benar bersih saat sedang dibaca:
   * bilah atas DAN tombol melayang sama-sama pergi, lalu keduanya kembali
   * bersama saat digulir ke atas atau tepi atas diketuk. Menyembunyikan
   * bilahnya saja menyisakan satu benda mengambang di atas isi halaman, dan
   * itu justru yang paling menarik perhatian.
   */
  tersembunyi?: boolean
}) {
  const lokasi = useLocation()
  const navigasi = useNavigate()
  const sembunyikanDiBodyExplorer = lokasi.pathname.startsWith('/body-explorer')
  // Atlas 3D (/body-exposure) adalah panggung spasial seperti Body Explorer: tombol melayang menutupi
  // lembar inspektur dan tab tahapnya di ponsel (terukur di 390x844), jadi ikut disembunyikan di sana.
  const sembunyikanDiBodyExposure = lokasi.pathname === '/body-exposure'
    || (lokasi.pathname === '/fitness-hub' && new URLSearchParams(lokasi.search).get('view') === 'body-exposure')
  // Halaman lain yang memuat panggung atlas (mis. /tubuh: atlas di atas, angka di bawah): di ponsel tombol hanya
  // menyingkir selama panggungnya terlihat, supaya tidak menutupi chip lapisan; di bawahnya ia kembali.
  const atlasTerlihat = useAtlasStageInView()

  const [prefs, setPrefs] = useState<AssistivePreferences>(loadAssistivePreferences)
  const [pos, setPos] = useState<AssistivePosition>(() => {
    const saved = loadAssistivePosition()
    const initialPrefs = loadAssistivePreferences()
    const vp = viewport(lokasi.pathname)
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024
    const defaultPos = { x: vp.width - initialPrefs.size - 12, y: vp.height - initialPrefs.size - 12 - (vp.bottomInset ?? 20) }
    const unsafeTop = Boolean(saved && isMobile && saved.y < (vp.topInset ?? 84) + 8)
    const raw = unsafeTop || !saved ? defaultPos : saved
    const next = initialPrefs.snap
      ? snapAssistivePosition(raw, vp, initialPrefs.size)
      : clampAssistivePosition(raw, vp, initialPrefs.size)
    if (unsafeTop || !saved || next.x !== saved.x || next.y !== saved.y) saveAssistivePosition(next)
    return next
  })
  const [buka, setBuka] = useState(false)
  const [menggeser, setMenggeser] = useState(false)
  const [aturBuka, setAturBuka] = useState(false)
  const [redup, setRedup] = useState(false)
  const [halaman, setHalaman] = useState(0)
  const [mapMode, setMapMode] = useState(false)
  const menyingkir = tersembunyi && !buka && !menggeser

  const orbRef = useRef<HTMLButtonElement>(null)
  const railRef = useRef<SlidableRailHandle>(null)
  const pointer = useRef<PointerState | null>(null)
  const jamRedup = useRef<number | null>(null)
  const longTimer = useRef<number | null>(null)
  const tapTimer = useRef<number | null>(null)
  const lastTapAt = useRef(0)
  const longFired = useRef(false)

  const bangunkan = useCallback(() => {
    setRedup(false)
    if (jamRedup.current) window.clearTimeout(jamRedup.current)
    jamRedup.current = window.setTimeout(() => setRedup(true), 2600)
  }, [])

  const vibrate = useCallback(() => {
    if (!prefs.haptics || !navigator.vibrate) return
    try { navigator.vibrate(9) } catch { /* dukungan perangkat bersifat opsional */ }
  }, [prefs.haptics])

  const jalankan = useCallback((id: string) => {
    const action = KATALOG_AKSI.find((item) => item.id === id)
    if (!action) return
    setBuka(false)
    vibrate()
    if (action.jenis === 'rute' && action.ke) navigasi(action.ke)
    else if (action.jenis === 'kembali') {
      if (onKembali) onKembali()
      else navigasi(-1)
    }
    else if (action.jenis === 'atas') window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' })
    else if (action.jenis === 'tema') toggleTheme()
    else if (action.jenis === 'cari') {
      if (onCari) onCari()
      else window.dispatchEvent(new Event('panacea:cari'))
    }
  }, [navigasi, onCari, onKembali, vibrate])

  const jalankanPemetaan = useCallback((id: string) => {
    if (id === 'menu') {
      vibrate()
      setBuka((value) => !value)
      return
    }
    if (id === 'customize') {
      vibrate()
      setBuka(false)
      setAturBuka(true)
      return
    }
    jalankan(id)
  }, [jalankan, vibrate])

  useEffect(() => {
    bangunkan()
    const onPrefs = () => setPrefs(loadAssistivePreferences())
    window.addEventListener(ASSISTIVE_PREFS_EVENT, onPrefs)
    return () => {
      if (jamRedup.current) window.clearTimeout(jamRedup.current)
      if (longTimer.current) window.clearTimeout(longTimer.current)
      if (tapTimer.current) window.clearTimeout(tapTimer.current)
      window.removeEventListener(ASSISTIVE_PREFS_EVENT, onPrefs)
    }
  }, [bangunkan])

  useEffect(() => {
    setPos((current) => {
      const vp = viewport(lokasi.pathname)
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024
      if (isMobile && current.y < (vp.topInset ?? 84) + 8) {
        const defaultPos = { x: vp.width - prefs.size - 12, y: vp.height - prefs.size - 12 - (vp.bottomInset ?? 20) }
        const parked = prefs.snap
          ? snapAssistivePosition(defaultPos, vp, prefs.size)
          : clampAssistivePosition(defaultPos, vp, prefs.size)
        saveAssistivePosition(parked)
        return parked
      }
      return prefs.snap
        ? snapAssistivePosition(current, vp, prefs.size)
        : clampAssistivePosition(current, vp, prefs.size)
    })
  }, [lokasi.pathname, prefs.size, prefs.snap])

  useEffect(() => {
    setBuka(false)
    setHalaman(0)
  }, [lokasi.pathname, lokasi.search])

  useEffect(() => {
    if (buka) {
      setRedup(false)
      setHalaman(0)
      railRef.current?.scrollToIndex(0)
    } else bangunkan()
  }, [buka, bangunkan])

  useEffect(() => {
    const resize = () => setPos((current) => {
      const vp = viewport(lokasi.pathname)
      return prefs.snap
        ? snapAssistivePosition(current, vp, prefs.size)
        : clampAssistivePosition(current, vp, prefs.size)
    })
    window.addEventListener('resize', resize)
    window.addEventListener('orientationchange', resize)
    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('orientationchange', resize)
    }
  }, [lokasi.pathname, prefs.size, prefs.snap])

  useEffect(() => {
    if (!buka) return
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setBuka(false)
        requestAnimationFrame(() => orbRef.current?.focus())
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [buka])

  const routeId = `${lokasi.pathname}${lokasi.search}`
  const suggestionIds = useMemo(() => registeredContextActionIds(routeId), [routeId])
  const commandIds = useMemo(() => {
    const merged = [...suggestionIds, ...prefs.menuActionIds]
    return merged.filter((id, index) => merged.indexOf(id) === index).slice(0, 12)
  }, [prefs.menuActionIds, suggestionIds])

  const actions = useMemo(() => [
    ...commandIds
      .map((id) => KATALOG_AKSI.find((action) => action.id === id))
      .filter((action): action is (typeof KATALOG_AKSI)[number] => Boolean(action))
      .map((action, index) => ({
        id: action.id,
        label: action.label,
        icon: action.ikon,
        primary: index === 0,
      })),
    { id: 'customize', label: 'Customize', icon: '⚙', primary: false },
  ], [commandIds])

  const pages = useMemo(() => {
    const result: typeof actions[] = []
    for (let index = 0; index < actions.length; index += SLOT_PER_HALAMAN) result.push(actions.slice(index, index + SLOT_PER_HALAMAN))
    return result
  }, [actions])

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    bangunkan()
    longFired.current = false
    pointer.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      orbX: pos.x,
      orbY: pos.y,
      started: performance.now(),
      dragging: false,
    }
    try { orbRef.current?.setPointerCapture(event.pointerId) } catch { /* progresif */ }
    if (longTimer.current) window.clearTimeout(longTimer.current)
    longTimer.current = window.setTimeout(() => {
      const current = pointer.current
      if (!current || current.dragging) return
      longFired.current = true
      jalankanPemetaan(prefs.gestures.longPress)
    }, DEFAULT_GESTURE_THRESHOLDS.longPressMs)
  }, [bangunkan, jalankanPemetaan, pos.x, pos.y, prefs.gestures.longPress])

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = pointer.current
    if (!current || current.id !== event.pointerId || longFired.current) return
    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    const distance = Math.hypot(dx, dy)
    if (distance > DEFAULT_GESTURE_THRESHOLDS.tapTolerancePx && longTimer.current) {
      window.clearTimeout(longTimer.current)
      longTimer.current = null
    }
    // Begitu pointer melewati toleransi ketuk (10 px), langsung aktifkan drag 1:1
    // agar tombol melayang selalu mudah digeser dengan cepat maupun pelan.
    if (!current.dragging && distance > DEFAULT_GESTURE_THRESHOLDS.tapTolerancePx) {
      current.dragging = true
      setMenggeser(true)
      setBuka(false)
    }
    if (!current.dragging) return
    setPos(clampAssistivePosition({ x: current.orbX + dx, y: current.orbY + dy }, viewport(lokasi.pathname), prefs.size))
  }, [lokasi.pathname, prefs.size])

  const finishDrag = useCallback(() => {
    setMenggeser(false)
    setPos((current) => {
      const vp = viewport(lokasi.pathname)
      const next = prefs.snap ? snapAssistivePosition(current, vp, prefs.size) : clampAssistivePosition(current, vp, prefs.size)
      saveAssistivePosition(next)
      return next
    })
    bangunkan()
  }, [bangunkan, lokasi.pathname, prefs.size, prefs.snap])

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    if (longTimer.current) {
      window.clearTimeout(longTimer.current)
      longTimer.current = null
    }
    const current = pointer.current
    pointer.current = null
    try { orbRef.current?.releasePointerCapture(event.pointerId) } catch { /* sudah lepas */ }
    if (!current) return
    if (current.dragging) {
      finishDrag()
      return
    }

    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    const decision = classifyReleasedGesture({
      dx,
      dy,
      elapsedMs: performance.now() - current.started,
      dragged: false,
      longPressed: longFired.current,
      cancelled: false,
    })
    if (decision === 'none') return
    if (decision.startsWith('swipe-')) {
      const map = {
        'swipe-up': prefs.gestures.swipeUp,
        'swipe-down': prefs.gestures.swipeDown,
        'swipe-left': prefs.gestures.swipeLeft,
        'swipe-right': prefs.gestures.swipeRight,
      } as const
      jalankanPemetaan(map[decision as keyof typeof map])
      return
    }

    const now = Date.now()
    if (now - lastTapAt.current <= DEFAULT_GESTURE_THRESHOLDS.doubleTapMs) {
      if (tapTimer.current) window.clearTimeout(tapTimer.current)
      tapTimer.current = null
      lastTapAt.current = 0
      jalankanPemetaan(prefs.gestures.doubleTap)
      return
    }
    lastTapAt.current = now
    if (tapTimer.current) window.clearTimeout(tapTimer.current)
    tapTimer.current = window.setTimeout(() => {
      lastTapAt.current = 0
      jalankanPemetaan(prefs.gestures.singleTap)
    }, DEFAULT_GESTURE_THRESHOLDS.doubleTapMs)
  }, [finishDrag, jalankanPemetaan, prefs.gestures])

  const onPointerCancel = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    if (longTimer.current) window.clearTimeout(longTimer.current)
    longTimer.current = null
    pointer.current = null
    longFired.current = false
    setMenggeser(false)
    try { orbRef.current?.releasePointerCapture(event.pointerId) } catch { /* sudah lepas */ }
  }, [])

  const keAtas = pos.y > window.innerHeight / 2
  const keKiri = pos.x > window.innerWidth / 2

  if (sembunyikanDiBodyExplorer) return null
  if (sembunyikanDiBodyExposure) return null
  if (atlasTerlihat && window.innerWidth < 1024) return null

  return (
    <>
      {aturBuka && <PemilihAksiFab tutup={() => setAturBuka(false)} />}

      {buka && <div className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px]" onPointerDown={() => setBuka(false)} aria-hidden="true" />}

      <div
        className="fixed z-50"
        data-pmd-unclamped="true"
        style={{
          left: pos.x,
          top: pos.y,
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          transition: menggeser || reducedMotion()
            ? 'none'
            : 'left 0.24s cubic-bezier(0.32,0.72,0,1), top 0.24s cubic-bezier(0.32,0.72,0,1)',
        }}
      >
        {buka && (
          <div
            role="menu"
            aria-label="Panacea Assistive Touch commands"
            data-panacea-assistive-orbit="true"
            data-pmd-unclamped="true"
            data-pmd-liquid="off"
            className="absolute rounded-[26px] border border-black/10 bg-white/95 p-2.5 text-slate-900 shadow-2xl backdrop-blur-2xl backdrop-saturate-150 dark:border-white/15 dark:bg-neutral-950/92 dark:text-white"
            style={{ width: mapMode ? 'min(360px, calc(100vw - 24px))' : 264, [keAtas ? 'bottom' : 'top']: prefs.size + 10, [keKiri ? 'right' : 'left']: 0 } as React.CSSProperties}
          >
            <div className="mb-2 flex items-center justify-between gap-2 px-1.5 py-0.5">
              <span className="min-w-0 truncate whitespace-nowrap text-[10px] font-bold uppercase tracking-[.12em] text-slate-400 dark:text-neutral-400">{mapMode ? 'Assisted Map' : 'Quick Actions'}</span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  data-pmd-native="true"
                  data-touch-compact="true"
                  onClick={() => setMapMode((v) => !v)}
                  aria-pressed={mapMode}
                  data-panacea-assisted-map-toggle="true"
                  style={{ height: 28, minHeight: 28 }}
                  className="shrink-0 whitespace-nowrap cursor-pointer rounded-full border border-black/10 bg-slate-100 px-2.5 text-[10px] font-semibold text-slate-700 transition hover:bg-slate-200 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/15"
                >
                  {mapMode ? 'Controls' : 'Map 360°'}
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  data-touch-compact="true"
                  onClick={() => { setBuka(false); setAturBuka(true) }}
                  style={{ height: 28, minHeight: 28 }}
                  className="shrink-0 whitespace-nowrap cursor-pointer rounded-full px-2.5 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-white"
                  aria-label="Customize Assistive Touch"
                >
                  Edit
                </button>
              </div>
            </div>

            {mapMode ? (
              <div className="max-h-[70vh] overflow-y-auto">
                <Suspense fallback={<div className="p-4 text-center text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">Loading 360° Assisted Map…</div>}>
                  <AssistedMapDrawer />
                </Suspense>
              </div>
            ) : (
            <>
            <SlidableRail
              ref={railRef}
              ariaLabel="Assistive Touch command pages"
              mandatorySnap
              edgeFade={false}
              className="w-full"
              itemClassName="w-[244px]"
              onActiveIndexChange={setHalaman}
            >
              {pages.map((page, pageIndex) => (
                <div key={pageIndex} className="grid h-[196px] w-[244px] grid-cols-3 grid-rows-3 place-items-center gap-1.5">
                  {page.map((action, index) => (
                    <button
                      key={`${pageIndex}-${action.id}`}
                      type="button"
                      role="menuitem"
                      data-pmd-native="true"
                      data-panacea-assistive-action={action.id}
                      onClick={() => action.id === 'customize' ? (setBuka(false), setAturBuka(true)) : jalankan(action.id)}
                      className={`flex h-[58px] w-[58px] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl px-1 transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${TATA[index]} ${
                        action.primary
                          ? 'bg-emerald-700 text-white shadow-sm'
                          : 'border border-black/[0.06] bg-slate-100/80 text-slate-700 hover:border-emerald-500/30 hover:bg-emerald-50/70 hover:text-emerald-800 dark:border-white/8 dark:bg-white/[0.07] dark:text-white/90 dark:hover:bg-white/[0.13]'
                      }`}
                    >
                      <AssistiveActionGlyph id={action.id} fallback={action.icon} />
                      <span className="w-full truncate text-center text-[10px] font-semibold leading-none">
                        {COMPACT_ACTION_LABELS[action.id] ?? action.label}
                      </span>
                    </button>
                  ))}
                  {!page.some((a) => a.id === 'semuaFitur') ? (
                    <button
                      type="button"
                      role="menuitem"
                      data-pmd-native="true"
                      onClick={() => jalankan('semuaFitur')}
                      className="col-start-2 row-start-2 flex h-[58px] w-[58px] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-emerald-500/20 bg-emerald-50/80 px-1 text-emerald-700 transition active:scale-95 hover:bg-emerald-100 dark:border-emerald-400/20 dark:bg-emerald-500/15 dark:text-emerald-300"
                      aria-label="Open all apps"
                    >
                      <AssistiveActionGlyph id="semuaFitur" fallback="⊞" />
                      <span className="w-full truncate text-center text-[10px] font-semibold leading-none">Apps</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      data-pmd-native="true"
                      onClick={() => { setBuka(false); setAturBuka(true) }}
                      className="col-start-2 row-start-2 flex h-[58px] w-[58px] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-black/[0.06] bg-slate-100/90 px-1 text-slate-700 transition active:scale-95 hover:bg-slate-200 dark:border-white/10 dark:bg-white/[0.09] dark:text-white/90"
                      aria-label="Customize menu"
                    >
                      <AssistiveActionGlyph id="customize" fallback="⚙" />
                      <span className="w-full truncate text-center text-[10px] font-semibold leading-none">Setup</span>
                    </button>
                  )}
                </div>
              ))}
            </SlidableRail>

            {pages.length > 1 && (
              <div className="mt-1.5 flex items-center justify-center gap-1 pb-0.5">
                {pages.map((_, index) => (
                  <button
                    key={index}
                    type="button"
                    data-pmd-native="true"
                    data-touch-compact="true"
                    aria-label={`Command page ${index + 1} of ${pages.length}`}
                    aria-current={index === halaman ? 'page' : undefined}
                    onClick={() => railRef.current?.scrollToIndex(index)}
                    style={{ width: 24, height: 24, minHeight: 24, minWidth: 24 }}
                    className="flex cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50"
                  >
                    <span
                      aria-hidden="true"
                      className={`block h-1.5 rounded-full transition-all ${
                        index === halaman ? 'w-4 bg-emerald-700' : 'w-1.5 bg-slate-300 dark:bg-white/30'
                      }`}
                    />
                  </button>
                ))}
              </div>
            )}
            </>
            )}
          </div>
        )}

        <button
          ref={orbRef}
          type="button"
          draggable={false}
          data-pmd-native="true"
          data-pmd-assistive="true"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onDragStart={(event) => event.preventDefault()}
          onContextMenu={(event) => event.preventDefault()}
          onFocus={bangunkan}
          aria-label="Panacea Assistive Touch"
          aria-haspopup="menu"
          aria-expanded={buka}
          className="grid select-none place-items-center rounded-full border border-black/15 bg-white/90 p-1 backdrop-blur-xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 focus-visible:ring-offset-2 dark:border-white/20 dark:bg-neutral-900/90"
          style={{
            width: prefs.size,
            height: prefs.size,
            touchAction: 'none',
            userSelect: 'none',
            WebkitUserSelect: 'none',
            cursor: menggeser ? 'grabbing' : 'grab',
            transition: menggeser || reducedMotion() ? 'none' : 'transform 0.2s cubic-bezier(0.32,0.72,0,1), opacity 0.35s ease',
            // Menyingkir hanya saat memang sedang tidak dipakai: menu yang
            // terbuka dan orb yang sedang digeser TIDAK boleh hilang di tengah
            // gerakan jari — itu membatalkan aksi yang sedang berlangsung.
            transform: buka ? 'scale(1.06)' : menyingkir ? 'scale(0.82)' : 'none',
            opacity: menyingkir ? 0 : redup && !buka && !menggeser ? Math.max(0.76, prefs.idleOpacity) : 1,
            pointerEvents: menyingkir ? 'none' : undefined,
          }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none grid h-full w-full select-none place-items-center rounded-full border border-emerald-500/25 bg-slate-50/90 shadow-[0_4px_14px_rgba(15,23,42,0.14)] dark:border-emerald-400/25 dark:bg-neutral-800/95"
          >
            <LogoMark size={Math.max(28, Math.round(prefs.size * 0.54))} />
          </span>
        </button>
      </div>
    </>
  )
}

export default FabNavigasi
