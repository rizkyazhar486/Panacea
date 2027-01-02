import { bolehKeluar } from '../../components/clinical/konfirmasiKeluar'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../../lib/store'
import { readUnifiedLocalVitals } from '../../domains/identity/localRecovery'
import type { AutoExportMode, ExportFormat } from '../../lib/export/autoExportEngine'
import {
  exportArtifactNow,
  readAutoExportMode,
  writeAutoExportMode,
} from '../../components/sync/autoExportBrowserAdapter'
import { inputClass } from '../../components/ui'
import {
  IconSettings,
  IconShield,
  IconSun,
  IconMoon,
  IconGlobe,
  IconBell,
  IconDownload,
  IconKey,
  IconUser,
  IconCheck,
  IconChevronRight,
  IconLogout,
  IconChat,
  IconVideo,
} from '../../components/icons'
import {
  getThemePref,
  setThemePref,
  getTextScale,
  setTextScale,
  getReducedMotion,
  setReducedMotion,
  getSimpleMode,
  setSimpleMode,
  type ThemePref,
  type TextScale,
} from '../../lib/theme'
import { LANGS, getLang, setLang, t, type Lang } from '../../lib/i18n'
import { enablePush, disablePush, pushStatus, resyncPush, type PushStatus } from '../../lib/push'
import { InstallApp } from '../../components/InstallApp'
import { OfflineReady, type OfflinePage } from '../../components/OfflineReady'
import { api, backendEnabled } from '../../lib/api'
import { AccountDataCard } from '../../components/settings/AccountDataCard'
import { SearchableSelect } from '../../components/ui/SearchableSelect'

const OFFLINE_PAGES: OfflinePage[] = [
  { label: 'Athlete', imp: () => import('../Athlete') },
  { label: 'Performance Lab', imp: () => import('../fitness/PerformanceLab') },
  { label: 'AI Program', imp: () => import('../fitness/TrainingPlan') },
  { label: 'Body Composition', imp: () => import('../bodyhub/BodyComposition') },
  { label: 'Initial Assessment', imp: () => import('../clinical/InitialAssessment') },
  { label: 'Science & KPIs', imp: () => import('../fitness/SportsScience') },
  { label: 'Fitness Test', imp: () => import('../fitness/FitnessTest') },
  { label: 'Logs & Stats', imp: () => import('../medstudy/Logs') },
]

type SettingsSectionId =
  | 'general'
  | 'appearance'
  | 'tutorial'
  | 'language'
  | 'notifications'
  | 'security'
  | 'privacy'
  | 'feedback'

const LANG_BADGE: Record<string, string> = {
  id: 'ID',
  en: 'EN',
  zh: 'ZH',
  ar: 'AR',
  ja: 'JA',
  es: 'ES',
  ms: 'MS',
}

function SettingsSectionHeader({
  icon,
  title,
  subtitle,
  iconBg = 'bg-slate-100 text-slate-700 dark:bg-white/[0.08] dark:text-slate-200',
}: {
  icon: ReactNode
  title: string
  subtitle?: string
  iconBg?: string
}) {
  return (
    <div className="mb-3.5 flex items-center gap-3">
      <span
        aria-hidden="true"
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${iconBg}`}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold leading-tight tracking-[-0.02em] text-slate-900 dark:text-white sm:text-[17px]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-[12px] leading-snug text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  )
}

// The file is about 4 MB, so only its small still loads until the person presses play.
function TutorialVideoCard() {
  const [view, setView] = useState<'still' | 'video' | 'failed'>('still')
  const video = useRef<HTMLVideoElement>(null)
  // The pressed button is replaced by the video, so the keyboard focus moves there instead of getting lost. Centred, so the
  // bottom menu on a phone does not cover the player's controls. That needs the fixed height below: until the file has
  // loaded, a video without one is 0 px high and would grow past the edge of the screen after the scroll.
  useEffect(() => {
    if (view !== 'video') return
    video.current?.focus({ preventScroll: true })
    video.current?.scrollIntoView({ block: 'center' })
  }, [view])
  const poster = `${import.meta.env.BASE_URL}media/tutorial-video-poster.webp`
  return (
    <div className="pmd-surface-card rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#15171b] sm:p-5">
      <SettingsSectionHeader
        icon={<IconVideo size={18} />}
        title="Tutorial video"
        subtitle="One minute, no sound, captions in Indonesian"
        iconBg="bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
      />
      {view === 'video' && (
        <video
          ref={video}
          src={`${import.meta.env.BASE_URL}media/tutorial-video.mp4`}
          poster={poster}
          controls
          autoPlay
          muted
          playsInline
          tabIndex={0}
          aria-label="Tutorial video: how to use PanaceaMed"
          onError={() => setView('failed')}
          style={{ height: '55vh' }}
          className="mx-auto mb-3 block aspect-[9/16] max-w-full rounded-2xl bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      )}
      {view === 'failed' && (
        <p role="alert" className="mb-3 rounded-2xl bg-slate-100 px-4 py-3 text-[13px] text-slate-700 dark:bg-white/[0.06] dark:text-slate-200">
          The video could not be loaded. Check your connection and try again, or open the written guide.
        </p>
      )}
      <div className="flex items-center gap-4">
        {view !== 'video' && (
          <button
            type="button"
            data-pmd-native="true"
            aria-label="Play the tutorial video"
            onClick={() => setView('video')}
            className="relative h-32 w-[72px] shrink-0 cursor-pointer overflow-hidden rounded-xl bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <img src={poster} alt="" width={540} height={960} loading="lazy" className="h-full w-full object-cover" />
            <span aria-hidden="true" className="absolute inset-0 grid place-items-center bg-black/25 text-white">
              <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            </span>
          </button>
        )}
        <div className="min-w-0">
          <p data-pmd-unclamped="true" className="text-[12px] leading-snug text-slate-500 dark:text-slate-400">
            All accounts and data shown are examples. The sign-in part is a demonstration.
          </p>
          <Link to="/tutorial" className="mt-1 inline-flex min-h-[44px] items-center text-[13px] font-semibold text-emerald-700 dark:text-emerald-300">
            Open the written guide
          </Link>
        </div>
      </div>
    </div>
  )
}

export function Settings() {
  const store = useStore()
  const { state, updateSettings, resetDemo } = store
  const nav = useNavigate()

  const handleLogout = () => {
    if (!bolehKeluar()) return
    if (backendEnabled) api.logout().catch(() => {})
    store.logout()
  }

  const [themePref, setThemePrefState] = useState<ThemePref>(getThemePref)
  const [lang, setLangState] = useState<Lang>(getLang)
  const [scale, setScaleState] = useState<TextScale>(getTextScale)
  const [motion, setMotionState] = useState<boolean>(getReducedMotion)
  const [simple, setSimpleState] = useState<boolean>(getSimpleMode)
  const [showPwd, setShowPwd] = useState(false)
  const [autoExportMode, setAutoExportModeState] = useState<AutoExportMode>(() => readAutoExportMode())
  const [exportNote, setExportNote] = useState('')
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('general')

  const s = state.settings
  const S = simple

  useEffect(() => {
    const root = document.documentElement
    root.style.lineHeight = simple ? '1.75' : ''
    return () => {
      root.style.lineHeight = ''
    }
  }, [simple])

  /* ═══════════════════════════════════════════════════════════════
     2) REDUCED MOTION — matikan semua transisi & animasi
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('reduce-motion', motion)
    return () => root.classList.remove('reduce-motion')
  }, [motion])

  useEffect(() => {
    const id = 'panaceamed-rm'
    if (document.getElementById(id)) return
    const el = document.createElement('style')
    el.id = id
    el.textContent = [
      '.reduce-motion,',
      '.reduce-motion *,',
      '.reduce-motion *::before,',
      '.reduce-motion *::after {',
      '  transition-duration: 0.01ms !important;',
      '  animation-duration: 0.01ms !important;',
      '  animation-iteration-count: 1 !important;',
      '  scroll-behavior: auto !important;',
      '}',
    ].join('\n')
    document.head.appendChild(el)
  }, [])

  function chooseTheme(p: ThemePref) {
    setThemePref(p)
    setThemePrefState(p)
  }
  function chooseLang(l: Lang) {
    // setLang menolak bahasa yang kamusnya belum ada; jangan pindahkan state
    // lokal kalau penolakan itu terjadi, supaya centangnya tidak berbohong.
    if (!setLang(l)) return
    setLangState(l)
  }

  function exportData(format: ExportFormat = 'json') {
    const vitals = readUnifiedLocalVitals(state.account, { patient: store.activePatient })
    const nowIso = new Date().toISOString()
    // Identitas berkas hanya dari akun yang sedang masuk; tanpa nama atau nomor rekam medis, katakan apa adanya.
    const profileKey = state.account?.email ? state.account.email.split('@')[0] : 'guest'
    const fullName = state.account?.name?.trim() || 'Guest'
    const res = exportArtifactNow(format, {
      exportedAtIso: nowIso,
      owner: {
        profileKey,
        fullName,
        username: `@${profileKey.replace(/[^a-zA-Z0-9_]/g, '') || 'guest'}`,
        mrn: store.activePatient?.mrn || 'UNASSIGNED',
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
          source: vitals.source || 'PanaceaMed OS',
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
      conditions: store.activePatient?.chronicConditions ?? [],
    })
    setExportNote(res.status)
  }

  function changeAutoExportMode(mode: AutoExportMode) {
    setAutoExportModeState(mode)
    writeAutoExportMode(mode)
    setExportNote(`Auto-Export on Sync: ${mode}`)
  }

  function jumpTo(id: SettingsSectionId) {
    setActiveSection(id)
    document.getElementById(`settings-${id}`)?.scrollIntoView({
      behavior: motion ? 'auto' : 'smooth',
      block: 'start',
    })
  }

  const navItems: { id: SettingsSectionId; label: string; icon: ReactNode }[] = [
    { id: 'general', label: 'General & Offline', icon: <IconDownload size={16} /> },
    { id: 'appearance', label: t('appearance', lang), icon: <IconSun size={16} /> },
    { id: 'tutorial', label: 'Tutorial video', icon: <IconVideo size={16} /> },
    { id: 'language', label: t('language', lang), icon: <IconGlobe size={16} /> },
    { id: 'notifications', label: t('notifications', lang), icon: <IconBell size={16} /> },
    { id: 'security', label: t('security', lang), icon: <IconShield size={16} /> },
    { id: 'privacy', label: t('privacy', lang), icon: <IconDownload size={16} /> },
    { id: 'feedback', label: 'Feedback', icon: <IconChat size={16} /> },
  ]

  const readyLangs = LANGS.filter((l) => l.siap)
  const upcomingLangs = LANGS.filter((l) => !l.siap)

  return (
    <div
      style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif' }}
      className="mx-auto w-full max-w-6xl pb-10"
    >
      {/* Mobile searchable section picker (< 1024px) */}
      <div className="mb-4 lg:hidden">
        <SearchableSelect
          id="settings-section-mobile"
          aria-label="Settings section"
          searchPlaceholder="Search settings section…"
          value={activeSection}
          onChange={(e) => jumpTo(e.target.value as SettingsSectionId)}
          className="w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-[13px] font-semibold text-slate-900 shadow-2xs dark:border-white/15 dark:bg-[#15171b] dark:text-white"
        >
          {navItems.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </SearchableSelect>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-8">
        {/* Desktop Apple System Settings Sidebar */}
        <aside className="hidden lg:sticky lg:top-20 lg:flex lg:flex-col lg:gap-3">
          <div className="pmd-surface-card rounded-[20px] border border-black/[0.06] bg-white p-2.5 shadow-2xs dark:border-white/10 dark:bg-[#15171b]">
            <div className="px-2.5 pb-2 pt-1">
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                System Settings
              </div>
              <div className="mt-0.5 truncate text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
                {state.account?.name || 'Panacea Account'}
              </div>
            </div>
            <nav aria-label="Settings sections" className="space-y-0.5">
              {navItems.map((item) => {
                const active = activeSection === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-pmd-native="true"
                    onClick={() => jumpTo(item.id)}
                    className={`flex min-h-[44px] lg:min-h-[40px] w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition ${
                      active
                        ? 'bg-emerald-700/12 font-semibold text-[#065f46] dark:bg-emerald-700/20 dark:text-emerald-300'
                        : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${
                        active
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  </button>
                )
              })}
            </nav>
          </div>

          <button
            type="button"
            data-pmd-native="true"
            onClick={handleLogout}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-[16px] border border-red-200/80 bg-red-50/70 px-4 py-2.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-100/80 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
          >
            <IconLogout size={16} />
            <span>Log Out</span>
          </button>

          <div className="px-2 text-center">
            <p className="text-[12px] font-semibold text-slate-500 dark:text-slate-400">Panaceamed.id · v2.4.0</p>
            <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">{t('appInfo', lang)}</p>
          </div>
        </aside>

        {/* Right Panel: Apple Inset Grouped Sections */}
        <div className={`min-w-0 ${S ? 'space-y-7' : 'space-y-5'}`}>
          {/* ── General & Offline ───────────────────────────────── */}
          <section id="settings-general" className="scroll-mt-24 space-y-4">
            <InstallApp />
            <OfflineReady pages={OFFLINE_PAGES} />
          </section>

          {/* ── Appearance ──────────────────────────────────────── */}
          <section
            id="settings-appearance"
            className="scroll-mt-24 pmd-surface-card rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#15171b] sm:p-5"
          >
            <SettingsSectionHeader
              icon={<IconSun size={18} />}
              title={t('appearance', lang)}
              subtitle={t('appearanceSub', lang)}
              iconBg="bg-amber-500/12 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300"
            />
            <div className={S ? 'space-y-6' : 'space-y-5'}>
              {/* Theme preview cards */}
              <div>
                <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                  {t('theme', lang)}
                </div>
                <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                  <ThemeCard active={themePref === 'light'} onClick={() => chooseTheme('light')} label={t('light', lang)} preview="light" icon={<IconSun size={14} />} simple={S} />
                  <ThemeCard active={themePref === 'dark'} onClick={() => chooseTheme('dark')} label={t('dark', lang)} preview="dark" icon={<IconMoon size={14} />} simple={S} />
                  <ThemeCard active={themePref === 'system'} onClick={() => chooseTheme('system')} label={t('system', lang)} preview="system" icon={<IconSettings size={14} />} simple={S} />
                </div>
              </div>

              {/* Text size */}
              <div>
                <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                  {t('textSize', lang)}
                </div>
                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-900/[0.05] p-1 dark:bg-white/[0.07]">
                  <SegBtn active={scale === 'sm'} onClick={() => { setTextScale('sm'); setScaleState('sm') }} simple={S}><span className="text-xs">A</span> {t('small', lang)}</SegBtn>
                  <SegBtn active={scale === 'md'} onClick={() => { setTextScale('md'); setScaleState('md') }} simple={S}><span className="text-sm">A</span> {t('normal', lang)}</SegBtn>
                  <SegBtn active={scale === 'lg'} onClick={() => { setTextScale('lg'); setScaleState('lg') }} simple={S}><span className="text-base">A</span> {t('large', lang)}</SegBtn>
                </div>
              </div>

              {/* Grouped toggles: Reduced Motion + Simple Mode */}
              <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.06] bg-slate-50/60 dark:divide-white/[0.08] dark:border-white/10 dark:bg-white/[0.03]">
                <ToggleRow
                  title={t('reduceMotion', lang)}
                  sub={t('reduceMotionSub', lang)}
                  on={motion}
                  onToggle={(v) => { setReducedMotion(v); setMotionState(v) }}
                  simple={S}
                />
                <ToggleRow
                  title="Simple Mode"
                  sub="Bigger text & buttons, a calmer look — ideal for seniors or anyone new to the app."
                  on={simple}
                  onToggle={(v) => { setSimpleMode(v); setSimpleState(v) }}
                  simple={S}
                />
              </div>
            </div>
          </section>

          {/* ── Tutorial video ──────────────────────────────────── */}
          <section id="settings-tutorial" className="scroll-mt-24">
            <TutorialVideoCard />
          </section>

          {/* ── Language ────────────────────────────────────────── */}
          <section
            id="settings-language"
            className="scroll-mt-24 pmd-surface-card rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#15171b] sm:p-5"
          >
            <SettingsSectionHeader
              icon={<IconGlobe size={18} />}
              title={t('language', lang)}
              subtitle="Choose your interface language"
              iconBg="bg-sky-500/12 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300"
            />
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {readyLangs.map((l) => {
                const active = lang === l.id
                return (
                  <button
                    key={l.id}
                    type="button"
                    data-pmd-native="true"
                    onClick={() => chooseLang(l.id)}
                    disabled={!l.siap}
                    aria-disabled={!l.siap}
                    className={`flex min-h-[54px] cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                      active
                        ? 'border-[#047857] bg-emerald-700/[0.08] dark:border-emerald-400/70 dark:bg-emerald-500/15'
                        : 'border-black/[0.08] bg-slate-50/70 hover:bg-slate-100/80 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[11px] font-bold ${
                        active
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-200'
                      }`}
                    >
                      {LANG_BADGE[l.id] ?? l.id.toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate font-semibold text-slate-900 dark:text-white ${S ? 'text-base' : 'text-[14px]'}`}>
                        {l.native}
                      </span>
                      <span className="block text-[12px] text-slate-500 dark:text-slate-400">{l.en}</span>
                    </span>
                    {active && <IconCheck size={17} className="shrink-0 text-[#047857] dark:text-emerald-400" />}
                  </button>
                )
              })}
            </div>
            {upcomingLangs.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2 dark:bg-white/[0.04]">
                <span className="mr-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Coming soon:
                </span>
                {upcomingLangs.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    data-pmd-native="true"
                                onClick={() => chooseLang(l.id)}
                    disabled={!l.siap}
                    aria-disabled={!l.siap}
                    title="Translation coming soon"
                    className="inline-flex min-h-[44px] min-w-[44px] lg:min-h-[26px] cursor-not-allowed items-center rounded-full border border-black/[0.06] bg-white px-2.5 text-[11px] font-medium text-slate-500 opacity-65 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-400"
                  >
                    {l.native}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* ── Notifications ───────────────────────────────────── */}
          <section
            id="settings-notifications"
            className="scroll-mt-24 pmd-surface-card rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#15171b] sm:p-5"
          >
            <SettingsSectionHeader
              icon={<IconBell size={18} />}
              title={t('notifications', lang)}
              subtitle={t('notifSub', lang)}
              iconBg="bg-rose-500/12 text-rose-600 dark:bg-rose-400/15 dark:text-rose-300"
            />
            <PushControl simple={S} />
            <div className="mt-3.5 divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.06] bg-slate-50/60 dark:divide-white/[0.08] dark:border-white/10 dark:bg-white/[0.03]">
              <ToggleRow title={t('notifVitals', lang)} sub={t('notifVitalsSub', lang)} on={s.notifVitals ?? true} onToggle={(v) => updateSettings({ notifVitals: v })} simple={S} />
              <ToggleRow title={t('notifEmail', lang)} sub={t('notifEmailSub', lang)} on={s.notifEmail ?? true} onToggle={(v) => updateSettings({ notifEmail: v })} simple={S} />
              <ToggleRow title={t('notifSms', lang)} sub={t('notifSmsSub', lang)} on={s.notifSms ?? false} onToggle={(v) => updateSettings({ notifSms: v })} simple={S} />
              <ToggleRow title={t('notifAi', lang)} sub={t('notifAiSub', lang)} on={s.notifAiInsights ?? true} onToggle={(v) => updateSettings({ notifAiInsights: v })} simple={S} />
              <ToggleRow title={t('notifTx', lang)} sub={t('notifTxSub', lang)} on={s.notifTransactions ?? true} onToggle={(v) => updateSettings({ notifTransactions: v })} simple={S} />
              <ToggleRow title={t('notifBroadcast', lang)} sub={t('notifBroadcastSub', lang)} on={s.notifBroadcasts ?? false} onToggle={(v) => updateSettings({ notifBroadcasts: v })} simple={S} />
            </div>
          </section>

          {/* ── Account & Security ──────────────────────────────── */}
          <section
            id="settings-security"
            className="scroll-mt-24 pmd-surface-card rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#15171b] sm:p-5"
          >
            <SettingsSectionHeader
              icon={<IconShield size={18} />}
              title={t('security', lang)}
              subtitle={t('securitySub', lang)}
              iconBg="bg-emerald-500/12 text-[#047857] dark:bg-emerald-400/15 dark:text-emerald-300"
            />
            <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.06] bg-slate-50/60 dark:divide-white/[0.08] dark:border-white/10 dark:bg-white/[0.03]">
              <LinkRow icon={<IconUser size={16} />} title={t('editProfile', lang)} sub={t('editProfileSub', lang)} onClick={() => nav('/profile')} simple={S} />
              <div>
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setShowPwd((v) => !v)}
                  className="flex min-h-[54px] w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition hover:bg-black/[0.025] dark:hover:bg-white/[0.04]"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/12 text-[#047857] dark:bg-emerald-500/18 dark:text-emerald-300">
                    <IconKey size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block font-medium text-slate-900 dark:text-white ${S ? 'text-base' : 'text-[14px]'}`}>{t('password', lang)}</span>
                    <span className="block text-[12px] text-slate-500 dark:text-slate-400">{t('passwordSub', lang)}</span>
                  </span>
                  <IconChevronRight size={17} className={`shrink-0 text-slate-400 transition-transform ${showPwd ? 'rotate-90' : ''}`} />
                </button>
                {showPwd && <PasswordForm lang={lang} onDone={() => setShowPwd(false)} simple={S} />}
              </div>
              <ToggleRow title={t('twoFactor', lang)} sub={t('twoFactorSub', lang)} on={s.twoFactor ?? false} onToggle={(v) => updateSettings({ twoFactor: v })} simple={S} />
              <ToggleRow title={t('biometric', lang)} sub={t('biometricSub', lang)} on={s.biometricLock ?? false} onToggle={(v) => updateSettings({ biometricLock: v })} simple={S} />
            </div>
          </section>

          {/* ── Privacy & Data ──────────────────────────────────── */}
          <section
            id="settings-privacy"
            className="scroll-mt-24 pmd-surface-card rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#15171b] sm:p-5"
          >
            <SettingsSectionHeader
              icon={<IconDownload size={18} />}
              title={t('privacy', lang)}
              subtitle="Auto-Export & portable records"
              iconBg="bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300"
            />
            <div className="space-y-3">
              <div className="rounded-2xl border border-black/[0.06] bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                {(() => {
                  const exportModes = [
                    { id: 'off', label: 'Off' },
                    { id: 'local', label: 'Local Download' },
                    { id: 'neon', label: 'Neon Cloud' },
                    { id: 'both', label: 'Both' },
                  ] as const
                  return (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-[14px] font-medium text-slate-900 dark:text-white">Auto-Export on Sync</span>
                      <div className="sm:hidden">
                        <SearchableSelect
                          id="settings-auto-export-mobile"
                          aria-label="Auto-Export on Sync"
                          searchPlaceholder="Search export mode…"
                          value={autoExportMode}
                          onChange={(e) => changeAutoExportMode(e.target.value as AutoExportMode)}
                          className="w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-[13px] font-semibold text-slate-900 dark:border-white/12 dark:bg-white/[0.06] dark:text-white"
                        >
                          {exportModes.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>
                      <div
                        className="hidden gap-1 rounded-xl bg-slate-900/[0.05] p-1 dark:bg-white/[0.07] sm:inline-flex"
                        role="radiogroup"
                        aria-label="Auto-Export on Sync"
                      >
                        {exportModes.map((opt) => {
                          const active = autoExportMode === opt.id
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              data-pmd-native="true"
                              onClick={() => changeAutoExportMode(opt.id)}
                              style={{
                                backgroundColor: active ? '#047857' : 'transparent',
                                color: active ? '#ffffff' : undefined,
                              }}
                              className={`min-h-[44px] lg:min-h-[34px] cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1 text-[12px] font-semibold transition ${
                                active
                                  ? 'shadow-2xs'
                                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })()}
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { id: 'json', label: 'JSON' },
                      { id: 'csv', label: 'CSV' },
                      { id: 'fhir', label: 'FHIR R4' },
                      { id: 'neon', label: 'Neon Cloud' },
                    ] as const
                  ).map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      data-pmd-native="true"
                      onClick={() => exportData(fmt.id)}
                      className="min-h-[44px] lg:min-h-[40px] cursor-pointer rounded-xl border border-black/[0.08] bg-white px-3 text-[13px] font-semibold text-slate-800 transition hover:border-emerald-500/40 hover:bg-emerald-50/50 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-100 dark:hover:border-emerald-400/40 dark:hover:bg-white/10"
                    >
                      {fmt.label}
                    </button>
                  ))}
                </div>
                {exportNote && (
                  <p role="status" className="mt-2.5 font-mono text-[12px] text-[#065f46] dark:text-emerald-300">
                    {exportNote}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-slate-50/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="min-w-0">
                  <span className={`block font-medium text-slate-900 dark:text-white ${S ? 'text-base' : 'text-[14px]'}`}>
                    Reset Saved App State
                  </span>
                  <span className="block text-[12px] text-slate-500 dark:text-slate-400">
                    Cloud records stay intact
                  </span>
                </div>
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={resetDemo}
                  className="min-h-[44px] lg:min-h-[44px] lg:min-h-[34px] shrink-0 cursor-pointer rounded-xl border border-black/[0.08] bg-white px-3.5 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/12"
                >
                  Reset
                </button>
              </div>
              <AccountDataCard lang={lang} />
            </div>
          </section>

          {/* ── Feedback & Suggestions ──────────────────────────── */}
          <section id="settings-feedback" className="scroll-mt-24">
            <FeedbackCard simple={S} />
          </section>

          {/* Mobile Log Out + App info (< 1024px) */}
          <div className="space-y-3 lg:hidden">
            <button
              type="button"
              data-pmd-native="true"
              onClick={handleLogout}
              className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-[18px] border border-red-200/80 bg-red-50/70 px-4 py-3 text-[14px] font-semibold text-red-600 transition hover:bg-red-100 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
            >
              <IconLogout size={17} />
              <span>Log Out</span>
            </button>

            <div className="pb-2 pt-1 text-center">
              <p className="text-[13px] font-semibold text-slate-500 dark:text-slate-400">Panaceamed.id · v2.4.0</p>
              <p className="text-[11px] uppercase tracking-widest text-slate-400 dark:text-slate-500">{t('appInfo', lang)}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Sub-components ──────────────────────────────────────────────

const FEEDBACK_WA = '6282261143040'
const FEEDBACK_EMAIL = 'index.meds@gmail.com'
const FB_KEY = 'pmd_feedback_history'

function FeedbackCard({ simple: S }: { simple: boolean }) {
  const [kind, setKind] = useState<'Suggestion' | 'Problem/Bug' | 'Question' | 'Compliment' | 'Feature Request'>('Suggestion')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [appSent, setAppSent] = useState(false)
  const [sent, setSent] = useState<{ kind: string; text: string; at: string }[]>(() => {
    try { return JSON.parse(localStorage.getItem(FB_KEY) || '[]') } catch { return [] }
  })

  function record() {
    const entry = { kind, text: text.trim(), at: new Date().toISOString() }
    const next = [entry, ...sent].slice(0, 10)
    setSent(next)
    try { localStorage.setItem(FB_KEY, JSON.stringify(next)) } catch { /* ignore */ }
    setText('')
  }
  const body = `[${kind}] Panaceamed.id\n\n${text.trim()}`
  const canSend = text.trim().length >= 5

  async function sendToApp() {
    if (!canSend || !backendEnabled) return
    setBusy(true)
    try {
      await api.submitFeedback(kind, text.trim())
      record()
      setAppSent(true)
      setTimeout(() => setAppSent(false), 3000)
    } catch { /* best-effort — WhatsApp/Email below still work as fallback */ }
    finally { setBusy(false) }
  }

  return (
    <div className="pmd-surface-card rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#15171b] sm:p-5">
      <SettingsSectionHeader
        icon={<IconChat size={18} />}
        title="Feedback & Suggestions"
        subtitle="Send feedback straight to the developer — all of it is read"
        iconBg="bg-teal-500/12 text-teal-600 dark:bg-teal-400/15 dark:text-teal-300"
      />
      <div className="sm:hidden">
        <SearchableSelect
          id="settings-feedback-kind-mobile"
          aria-label="Feedback category"
          searchPlaceholder="Search category…"
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
          className="w-full rounded-xl border border-black/[0.08] bg-slate-50/70 px-3.5 py-2.5 text-[13px] font-semibold text-slate-900 dark:border-white/12 dark:bg-white/[0.04] dark:text-white"
        >
          {(['Suggestion', 'Problem/Bug', 'Question', 'Compliment', 'Feature Request'] as const).map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </SearchableSelect>
      </div>

      <div className="hidden flex-wrap gap-1.5 sm:flex">
        {(['Suggestion', 'Problem/Bug', 'Question', 'Compliment', 'Feature Request'] as const).map((k) => {
          const active = kind === k
          return (
            <button
              key={k}
              type="button"
              data-pmd-native="true"
              onClick={() => setKind(k)}
              style={{
                height: 32,
                backgroundColor: active ? '#047857' : undefined,
                color: active ? '#ffffff' : undefined,
              }}
              className={`min-h-[34px] cursor-pointer rounded-full px-3 text-[12px] font-semibold transition ${
                active
                  ? 'shadow-2xs'
                  : 'border border-black/[0.06] bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300'
              }`}
            >
              {k}
            </button>
          )
        })}
      </div>
      <textarea
        className={`mt-3 w-full rounded-2xl border border-black/[0.08] bg-slate-50/70 px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#047857] focus:bg-white focus:ring-2 focus:ring-emerald-500/15 dark:border-white/12 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-slate-500 dark:focus:bg-white/[0.07] ${S ? 'text-base' : 'text-[14px]'}`}
        rows={3}
        placeholder="Write your message, suggestion, or problem…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {backendEnabled && (
        <button
          type="button"
          data-pmd-native="true"
          onClick={sendToApp}
          disabled={!canSend || busy}
          style={canSend && !busy ? { backgroundColor: '#047857', color: '#ffffff' } : undefined}
          className={`mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl py-2.5 text-[14px] font-semibold transition ${
            canSend && !busy
              ? 'cursor-pointer shadow-2xs hover:brightness-95'
              : 'cursor-not-allowed bg-slate-100 text-slate-400 dark:bg-white/[0.06] dark:text-slate-500'
          }`}
        >
          {busy ? 'Sending…' : appSent ? 'Sent to Owner' : 'Send to Owner (App)'}
        </button>
      )}
      <p className="mt-2.5 text-[12px] text-slate-500 dark:text-slate-400">Or send through another channel:</p>
      <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <a
          href={canSend ? `https://wa.me/${FEEDBACK_WA}?text=${encodeURIComponent(body)}` : undefined}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => { if (!canSend) { e.preventDefault(); return } record() }}
          className={`flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2.5 text-[13px] font-semibold no-underline transition ${
            canSend
              ? 'bg-[#25D366] text-white hover:brightness-95'
              : 'cursor-not-allowed bg-slate-100 text-slate-400 dark:bg-white/[0.06] dark:text-slate-500'
          }`}
        >
          Send via WhatsApp
        </a>
        <a
          href={canSend ? `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(`[${kind}] Feedback Panaceamed.id`)}&body=${encodeURIComponent(text.trim())}` : undefined}
          onClick={(e) => { if (!canSend) { e.preventDefault(); return } record() }}
          className={`flex min-h-[44px] items-center justify-center rounded-xl border px-4 py-2.5 text-[13px] font-semibold no-underline transition ${
            canSend
              ? 'border-[#047857]/40 bg-emerald-50/70 text-[#065f46] hover:bg-emerald-100/70 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'cursor-not-allowed border-black/[0.06] bg-slate-50 text-slate-400 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-500'
          }`}
        >
          Email
        </a>
      </div>
      {!canSend && text.length > 0 && <p className="mt-1.5 text-[12px] text-slate-500 dark:text-slate-400">Write at least 5 characters.</p>}
      {sent.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[12px] font-semibold text-slate-500 dark:text-slate-400">
            Sent history ({sent.length})
          </summary>
          <div className="mt-2 space-y-1.5">
            {sent.map((f, i) => (
              <div key={i} className="rounded-xl border border-black/[0.05] bg-slate-50 px-3 py-2 dark:border-white/[0.08] dark:bg-white/[0.04]">
                <div className="text-[11px] font-semibold text-[#065f46] dark:text-emerald-300">
                  {f.kind} · {new Date(f.at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </div>
                <div className="text-[12px] text-slate-600 dark:text-slate-300">{f.text}</div>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}

function ThemeCard({
  active,
  onClick,
  label,
  preview,
  icon,
  simple: S,
}: {
  active: boolean
  onClick: () => void
  label: string
  preview: 'light' | 'dark' | 'system'
  icon: ReactNode
  simple: boolean
}) {
  return (
    <button
      type="button"
      data-pmd-native="true"
      onClick={onClick}
      className={`flex cursor-pointer flex-col gap-2 rounded-2xl border p-2.5 transition sm:p-3 ${
        active
          ? 'border-[#047857] bg-emerald-700/[0.08] ring-1 ring-[#047857]/30 dark:border-emerald-400/70 dark:bg-emerald-500/15'
          : 'border-black/[0.08] bg-slate-50/70 hover:bg-slate-100/70 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.07]'
      }`}
    >
      <span className={`flex w-full overflow-hidden rounded-xl border border-black/10 dark:border-white/10 ${S ? 'h-16' : 'h-14'}`}>
        {preview === 'system' ? (
          <>
            <span className="flex-1 bg-white" />
            <span className="flex-1 bg-[#0c0f14]" />
          </>
        ) : (
          <span className={`flex-1 ${preview === 'light' ? 'bg-white' : 'bg-[#0c0f14]'}`}>
            <span className="m-1.5 block h-1.5 w-3/4 rounded-full bg-emerald-700/70" />
            <span className="mx-1.5 block h-4 w-1/2 rounded-md bg-emerald-700/25" />
          </span>
        )}
      </span>
      <span
        className={`flex items-center justify-center gap-1.5 text-[13px] font-semibold ${
          active ? 'text-[#065f46] dark:text-emerald-300' : 'text-slate-600 dark:text-slate-300'
        }`}
      >
        {icon}
        <span>{label}</span>
      </span>
    </button>
  )
}

function PushControl({ simple: S }: { simple: boolean }) {
  const [status, setStatus] = useState<PushStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    pushStatus().then((s) => {
      setStatus(s)
      if (s === 'enabled') resyncPush()
    })
  }, [])

  async function toggle() {
    setBusy(true)
    setMsg('')
    try {
      setStatus(status === 'enabled' ? await disablePush() : await enablePush())
    } finally {
      setBusy(false)
    }
  }
  const REASON_LABEL: Record<string, string> = {
    vapid_not_configured: 'The server isn\'t configured for push yet (ask the owner to check VAPID setup).',
    no_subscriptions_on_file: 'No device on record — tap "Turn off" then "Turn on" to re-register this device.',
    send_failed_see_server_logs: 'The server tried to send but it failed — ask the owner to check the server logs for a "[push]" error line.',
  }
  async function test() {
    setMsg('Sending…')
    let r: { sent: number; reason?: string } = await api.pushTest().catch(() => ({ sent: 0 }))
    if (r.sent === 0 && r.reason === 'no_subscriptions_on_file') {
      const ok = await resyncPush()
      if (ok) r = await api.pushTest().catch(() => ({ sent: 0 }))
    }
    setMsg(r.sent > 0 ? 'Test notification sent.' : (r.reason && REASON_LABEL[r.reason]) || 'Couldn\'t reach a device — tap "Turn off" then "Turn on" to re-register this device.')
  }

  const label: Record<PushStatus, string> = {
    enabled: 'Push notifications active',
    disabled: 'Enable push notifications',
    denied: 'Permission blocked in browser',
    unsupported: 'Browser not supported',
    unavailable: 'Not yet configured on server',
  }
  const note: Record<PushStatus, string> = {
    enabled: 'You will receive important alerts even when the app is closed.',
    disabled: 'Get vital alerts, SOS & AI insights sent straight to your device.',
    denied: 'Open your browser site settings → allow Notifications, then try again.',
    unsupported: 'Try Chrome/Edge or install the app (PWA).',
    unavailable: 'The owner needs to set up VAPID on the server to enable this.',
  }
  if (!status) return null
  const actionable = status === 'enabled' || status === 'disabled'

  return (
    <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-50/70 p-3.5 dark:border-emerald-500/25 dark:bg-emerald-950/25">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-[#047857] shadow-2xs dark:bg-white/10 dark:text-emerald-400">
        <IconBell size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <div className={`font-semibold text-slate-900 dark:text-white ${S ? 'text-base' : 'text-[14px]'}`}>{label[status]}</div>
        <div className="mt-0.5 text-[12px] leading-snug text-slate-600 dark:text-slate-300">{note[status]}</div>
        {msg && <div className="mt-1 text-[12px] font-medium text-[#065f46] dark:text-emerald-300">{msg}</div>}
      </div>
      {actionable && (
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <button
            type="button"
            data-pmd-native="true"
            onClick={toggle}
            disabled={busy}
            style={status !== 'enabled' ? { backgroundColor: '#047857', color: '#ffffff' } : undefined}
            className={`min-h-[44px] lg:min-h-[44px] lg:min-h-[34px] cursor-pointer rounded-xl px-3.5 text-[12px] font-semibold transition ${
              status === 'enabled'
                ? 'border border-black/10 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-slate-100'
                : 'shadow-2xs hover:brightness-95'
            }`}
          >
            {busy ? '…' : status === 'enabled' ? 'Turn off' : 'Turn on'}
          </button>
          {status === 'enabled' && (
            <button
              type="button"
              data-pmd-native="true"
                    onClick={test}
              className="cursor-pointer text-[12px] font-semibold text-[#065f46] hover:underline dark:text-emerald-400"
            >
              Send test
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function SegBtn({ active, onClick, children, simple: S }: { active: boolean; onClick: () => void; children: ReactNode; simple: boolean }) {
  return (
    <button
      type="button"
      data-pmd-native="true"
      onClick={onClick}
      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg font-semibold transition ${S ? 'min-h-[44px] lg:min-h-[42px] py-2 text-[14px]' : 'min-h-[44px] lg:min-h-[44px] lg:min-h-[34px] min-h-[44px] lg:min-h-[34px] py-1.5 text-[13px]'} ${
        active
          ? 'bg-white text-slate-900 shadow-2xs dark:bg-white/15 dark:text-white'
          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
      }`}
    >
      {children}
    </button>
  )
}

function ToggleRow({ title, sub, on, onToggle, simple: S }: { title: string; sub: string; on: boolean; onToggle: (v: boolean) => void; simple: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-pmd-native="true"
      onClick={() => onToggle(!on)}
      className={`flex w-full cursor-pointer items-center justify-between gap-4 whitespace-normal px-4 text-left transition hover:bg-black/[0.02] dark:hover:bg-white/[0.03] ${S ? 'min-h-[60px] py-3.5' : 'min-h-[54px] py-3'}`}
    >
      <span className="min-w-0 flex-1 whitespace-normal">
        <span className={`block whitespace-normal break-words font-medium text-slate-900 dark:text-white ${S ? 'text-base' : 'text-[14px]'}`}>{title}</span>
        <span className="mt-0.5 block whitespace-normal break-words text-[12px] leading-snug text-slate-500 dark:text-slate-400">{sub}</span>
      </span>
      <span
        aria-hidden="true"
        style={{ backgroundColor: on ? '#047857' : undefined }}
        className={`relative shrink-0 rounded-full transition-colors ${S ? 'h-8 w-14' : 'h-7 w-12'} ${on ? '' : 'bg-slate-300 dark:bg-white/20'}`}
      >
        <span
          className={`absolute top-0.5 rounded-full bg-white shadow-sm transition-all ${S ? 'h-7 w-7' : 'h-6 w-6'} ${
            on ? (S ? 'left-[26px]' : 'left-[22px]') : 'left-0.5'
          }`}
        />
      </span>
    </button>
  )
}

function LinkRow({ icon, title, sub, onClick, simple: S }: { icon: ReactNode; title: string; sub: string; onClick: () => void; simple: boolean }) {
  return (
    <button
      type="button"
      data-pmd-native="true"
      onClick={onClick}
      className={`flex w-full cursor-pointer items-center gap-3 whitespace-normal px-4 text-left transition hover:bg-black/[0.025] dark:hover:bg-white/[0.04] ${S ? 'min-h-[60px] py-3.5' : 'min-h-[54px] py-3'}`}
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/12 text-[#047857] dark:bg-emerald-500/18 dark:text-emerald-300">
        {icon}
      </span>
      <span className="min-w-0 flex-1 whitespace-normal">
        <span className={`block whitespace-normal break-words font-medium text-slate-900 dark:text-white ${S ? 'text-base' : 'text-[14px]'}`}>{title}</span>
        <span className="mt-0.5 block whitespace-normal break-words text-[12px] leading-snug text-slate-500 dark:text-slate-400">{sub}</span>
      </span>
      <IconChevronRight size={17} className="shrink-0 text-slate-400" />
    </button>
  )
}

function PasswordForm({ lang, onDone, simple: S }: { lang: Lang; onDone: () => void; simple: boolean }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [msg, setMsg] = useState('')
  function submit() {
    if (pw.length < 8) return setMsg(lang === 'en' ? 'Minimum 8 characters.' : 'Minimal 8 karakter.')
    if (pw !== pw2) return setMsg(lang === 'en' ? 'Passwords do not match.' : 'Passwords do not match.')
    setMsg('')
    onDone()
  }
  return (
    <div className="space-y-2.5 border-t border-black/[0.06] bg-white/80 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
      <input className={`${inputClass} ${S ? 'py-3 text-base' : ''}`} type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={lang === 'en' ? 'New password' : 'Kata sandi baru'} />
      <input className={`${inputClass} ${S ? 'py-3 text-base' : ''}`} type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder={lang === 'en' ? 'Confirm password' : 'Konfirmasi kata sandi'} />
      {msg && <p className="text-[12px] font-medium text-red-600 dark:text-red-400">{msg}</p>}
      <button
        type="button"
        data-pmd-native="true"
        onClick={submit}
        style={{ backgroundColor: '#047857', color: '#ffffff' }}
        className="min-h-[44px] lg:min-h-[42px] w-full cursor-pointer rounded-xl px-4 py-2 text-[14px] font-semibold transition hover:brightness-95"
      >
        {t('save', lang)}
      </button>
    </div>
  )
}
