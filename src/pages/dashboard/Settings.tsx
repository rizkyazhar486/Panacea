import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../../lib/store'
import { readUnifiedLocalVitals } from '../../domains/identity/localRecovery'
import type { AutoExportMode, ExportFormat } from '../../lib/export/autoExportEngine'
import {
  exportArtifactNow,
  readAutoExportMode,
  writeAutoExportMode,
} from '../../components/sync/autoExportBrowserAdapter'
import { Card, SectionTitle, Button, inputClass } from '../../components/ui'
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

export function Settings() {
  const store = useStore()
  const { state, updateSettings, resetDemo } = store
  const nav = useNavigate()

  const handleLogout = () => {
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

  const s = state.settings
  const S = simple

  /* ═══════════════════════════════════════════════════════════════
     1) TIPOGRAFI AKAR. Ukuran huruf TIDAK ditulis di sini: satu-satunya penulis adalah lib/theme
        (setTextScale/setSimpleMode, dipanggil tombol di bawah dan saat boot). Dulu efek ini menulis
        angka sendiri lalu mengosongkannya saat pengguna keluar, sehingga skala pilihan hilang sampai muat ulang.
     ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    const root = document.documentElement
    root.style.lineHeight = simple ? '1.75' : ''
    
    // Menggunakan setProperty agar aman dari error TypeScript
    root.style.setProperty('-webkit-font-smoothing', 'antialiased')
    root.style.setProperty('-moz-osx-font-smoothing', 'grayscale')
    root.style.textRendering = 'optimizeLegibility'
    
    return () => {
      root.style.lineHeight = ''
      root.style.removeProperty('-webkit-font-smoothing')
      root.style.removeProperty('-moz-osx-font-smoothing')
      root.style.textRendering = ''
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
    const profileKey = state.account?.email ? state.account.email.split('@')[0] : 'rizkyazhar486'
    const fullName =
      state.account?.isOwner || profileKey.toLowerCase().includes('rizky')
        ? 'dr. Rizky Muhammad Azrissal'
        : state.account?.name || 'dr. Rizky Muhammad Azrissal'
    const res = exportArtifactNow(format, {
      exportedAtIso: nowIso,
      owner: {
        profileKey,
        fullName,
        username: `@${profileKey.replace(/[^a-zA-Z0-9_]/g, '') || 'rizkyazhar486'}`,
        mrn: store.activePatient?.mrn || 'PMD-000486',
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

  return (
    <div className={`mx-auto max-w-3xl ${S ? 'space-y-8' : 'space-y-6'}`}>
      {/* ── Install as app (PWA) ───────────────────────────────── */}
      <InstallApp />

      {/* ── Offline mode ───────────────────────────────────────── */}
      <OfflineReady pages={OFFLINE_PAGES} />

      {/* ── Appearance ─────────────────────────────────────────── */}
      <Card>
        <SectionTitle
          icon={<IconSun size={S ? 22 : 20} />}
          title={t('appearance', lang)}
          subtitle={t('appearanceSub', lang)}
        />
        <div className={S ? 'space-y-7' : 'space-y-5'}>
          {/* Theme preview cards */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-neutral-500">{t('theme', lang)}</label>
            <div className="grid grid-cols-3 gap-3">
              <ThemeCard active={themePref === 'light'} onClick={() => chooseTheme('light')} label={t('light', lang)} preview="light" icon={<IconSun size={15} />} simple={S} />
              <ThemeCard active={themePref === 'dark'} onClick={() => chooseTheme('dark')} label={t('dark', lang)} preview="dark" icon={<IconMoon size={15} />} simple={S} />
              <ThemeCard active={themePref === 'system'} onClick={() => chooseTheme('system')} label={t('system', lang)} preview="system" icon={<IconSettings size={15} />} simple={S} />
            </div>
          </div>

          {/* Text size */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-neutral-500">{t('textSize', lang)}</label>
            <div className="grid grid-cols-3 gap-2">
              <SegBtn active={scale === 'sm'} onClick={() => { setTextScale('sm'); setScaleState('sm') }} simple={S}><span className="text-xs">A</span> {t('small', lang)}</SegBtn>
              <SegBtn active={scale === 'md'} onClick={() => { setTextScale('md'); setScaleState('md') }} simple={S}><span className="text-sm">A</span> {t('normal', lang)}</SegBtn>
              <SegBtn active={scale === 'lg'} onClick={() => { setTextScale('lg'); setScaleState('lg') }} simple={S}><span className="text-base">A</span> {t('large', lang)}</SegBtn>
            </div>
          </div>

          {/* Reduced motion */}
          <ToggleRow
            title={t('reduceMotion', lang)}
            sub={t('reduceMotionSub', lang)}
            on={motion}
            onToggle={(v) => { setReducedMotion(v); setMotionState(v) }}
            simple={S}
          />

          {/* Simple mode (elderly / non-tech) */}
          <button
            onClick={() => { const v = !simple; setSimpleMode(v); setSimpleState(v) }}
            className={`flex w-full items-center justify-between gap-3 rounded-2xl border-2 p-4 text-left ${
              S ? 'p-5' : ''
            } ${
              simple ? 'border-brand bg-brand-50' : 'border-neutral-200 hover:bg-neutral-50'
            }`}
          >
            <span className="min-w-0">
              <span className={`flex items-center gap-2 font-extrabold ${S ? 'text-lg' : 'text-base'}`}>👵 Simple Mode</span>
              <span className={`mt-0.5 block text-neutral-500 ${S ? 'text-sm' : 'text-[13px]'}`}>
                Bigger text &amp; buttons, a calmer look — ideal for seniors or anyone new to the app.
              </span>
            </span>
            <span className={`relative shrink-0 rounded-full ${S ? 'h-9 w-16' : 'h-7 w-12'} ${simple ? 'bg-brand' : 'bg-neutral-300'}`}>
              <span className={`absolute top-0.5 rounded-full bg-white shadow ${S ? 'h-8 w-8' : 'h-6 w-6'} ${simple ? 'left-[30px]' : 'left-0.5'}`} />
            </span>
          </button>
        </div>
      </Card>

      {/* ── Language ───────────────────────────────────────────── */}
      <Card>
        <SectionTitle
          icon={<IconGlobe size={S ? 22 : 20} />}
          title={t('language', lang)}
          subtitle="Bahasa · Language · 语言 · اللغة"
        />
        <div className={`grid grid-cols-2 ${S ? 'gap-3' : 'gap-2'}`}>
          {LANGS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => chooseLang(l.id)}
              disabled={!l.siap}
              aria-disabled={!l.siap}
              title={l.siap ? undefined : 'Translation coming soon'}
              className={`flex items-center gap-2.5 border text-left ${
                S ? 'rounded-2xl p-4' : 'rounded-xl p-3'
              } ${
                !l.siap
                  ? 'cursor-not-allowed border-neutral-200 opacity-55'
                  : lang === l.id
                    ? 'border-brand bg-brand-50'
                    : 'border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              <span className={S ? 'text-2xl' : 'text-xl'}>{l.flag}</span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-bold ${S ? 'text-base' : 'text-sm'}`}>{l.native}</span>
                <span className={`block text-neutral-500 ${S ? 'text-xs' : 'text-[11px]'}`}>
                  {l.siap ? l.en : 'Coming soon'}
                </span>
              </span>
              {l.siap && lang === l.id && <IconCheck size={S ? 20 : 16} className="text-brand" />}
            </button>
          ))}
        </div>
      </Card>

      {/* ── Notifications ──────────────────────────────────────── */}
      <Card>
        <SectionTitle
          icon={<IconBell size={S ? 22 : 20} />}
          title={t('notifications', lang)}
          subtitle={t('notifSub', lang)}
        />
        <PushControl simple={S} />
        <div className={`mt-3 ${S ? 'space-y-4' : 'space-y-3'}`}>
          <ToggleRow title={t('notifVitals', lang)} sub={t('notifVitalsSub', lang)} on={s.notifVitals ?? true} onToggle={(v) => updateSettings({ notifVitals: v })} simple={S} />
          <ToggleRow title={t('notifEmail', lang)} sub={t('notifEmailSub', lang)} on={s.notifEmail ?? true} onToggle={(v) => updateSettings({ notifEmail: v })} simple={S} />
          <ToggleRow title={t('notifSms', lang)} sub={t('notifSmsSub', lang)} on={s.notifSms ?? false} onToggle={(v) => updateSettings({ notifSms: v })} simple={S} />
          <ToggleRow title={t('notifAi', lang)} sub={t('notifAiSub', lang)} on={s.notifAiInsights ?? true} onToggle={(v) => updateSettings({ notifAiInsights: v })} simple={S} />
          <ToggleRow title={t('notifTx', lang)} sub={t('notifTxSub', lang)} on={s.notifTransactions ?? true} onToggle={(v) => updateSettings({ notifTransactions: v })} simple={S} />
          <ToggleRow title={t('notifBroadcast', lang)} sub={t('notifBroadcastSub', lang)} on={s.notifBroadcasts ?? false} onToggle={(v) => updateSettings({ notifBroadcasts: v })} simple={S} />
        </div>
      </Card>

      {/* ── Account & Security ─────────────────────────────────── */}
      <Card>
        <SectionTitle
          icon={<IconShield size={S ? 22 : 20} />}
          title={t('security', lang)}
          subtitle={t('securitySub', lang)}
        />
        <div className={S ? 'space-y-4' : 'space-y-3'}>
          <LinkRow icon={<IconUser size={18} />} title={t('editProfile', lang)} sub={t('editProfileSub', lang)} onClick={() => nav('/')} simple={S} />
          <button
            onClick={() => setShowPwd((v) => !v)}
            className={`flex w-full items-center gap-3 border border-neutral-200 text-left hover:bg-neutral-50 ${
              S ? 'rounded-2xl p-4' : 'rounded-xl p-3'
            }`}
          >
            <span className={`grid shrink-0 place-items-center rounded-full bg-brand-50 text-brand-dark ${S ? 'h-12 w-12' : 'h-10 w-10'}`}><IconKey size={S ? 20 : 18} /></span>
            <span className="min-w-0 flex-1">
              <span className={`block font-bold ${S ? 'text-base' : 'text-sm'}`}>{t('password', lang)}</span>
              <span className={`block text-neutral-500 ${S ? 'text-xs' : 'text-[11px]'}`}>{t('passwordSub', lang)}</span>
            </span>
            <IconChevronRight size={18} className={`text-neutral-500 ${showPwd ? 'rotate-90' : ''}`} />
          </button>
          {showPwd && <PasswordForm lang={lang} onDone={() => setShowPwd(false)} simple={S} />}
          <ToggleRow title={t('twoFactor', lang)} sub={t('twoFactorSub', lang)} on={s.twoFactor ?? false} onToggle={(v) => updateSettings({ twoFactor: v })} simple={S} />
          <ToggleRow title={t('biometric', lang)} sub={t('biometricSub', lang)} on={s.biometricLock ?? false} onToggle={(v) => updateSettings({ biometricLock: v })} simple={S} />
        </div>
      </Card>

      {/* ── Pesan & Saran (feedback) ───────────────────────────── */}
      <FeedbackCard simple={S} />

      {/* ── Privacy & Data (hardened Auto-Export + local reset) ─────────── */}
      <Card>
        <SectionTitle
          icon={<IconDownload size={S ? 22 : 20} />}
          title={t('privacy', lang)}
          subtitle="Auto-Export & portable records"
        />
        <div className="mb-3 rounded-xl border border-neutral-200 p-3 dark:border-white/15">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink">Auto-Export on Sync</span>
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Auto-Export on Sync">
              {(
                [
                  { id: 'off', label: 'Off' },
                  { id: 'local', label: 'Local Download' },
                  { id: 'neon', label: 'Neon Cloud' },
                  { id: 'both', label: 'Both' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={autoExportMode === opt.id}
                  onClick={() => changeAutoExportMode(opt.id)}
                  className={`min-h-[36px] rounded-lg border px-2.5 text-[11px] font-bold transition ${
                    autoExportMode === opt.id
                      ? 'border-brand bg-brand/15 text-brand-dark'
                      : 'border-neutral-200 text-neutral-600 dark:border-white/15 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <button type="button" onClick={() => exportData('json')} className="min-h-[40px] rounded-xl border border-neutral-200 text-xs font-bold hover:border-brand dark:border-white/15">JSON</button>
            <button type="button" onClick={() => exportData('csv')} className="min-h-[40px] rounded-xl border border-neutral-200 text-xs font-bold hover:border-brand dark:border-white/15">CSV</button>
            <button type="button" onClick={() => exportData('fhir')} className="min-h-[40px] rounded-xl border border-neutral-200 text-xs font-bold hover:border-brand dark:border-white/15">FHIR R4</button>
            <button type="button" onClick={() => exportData('neon')} className="min-h-[40px] rounded-xl border border-neutral-200 text-xs font-bold hover:border-brand dark:border-white/15">Neon Cloud</button>
          </div>
          {exportNote && <p role="status" className="mt-2 font-mono text-[11px] text-emerald-600 dark:text-emerald-300">{exportNote}</p>}
        </div>
        <div className={`mt-3 flex items-center justify-between gap-3 rounded-xl border border-neutral-200 ${S ? 'p-4' : 'p-3'}`}>
          <span className="min-w-0">
            <span className={`block font-bold ${S ? 'text-base' : 'text-sm'}`}>Reset Saved App State</span>
            <span className={`block text-neutral-500 ${S ? 'text-xs' : 'text-[11px]'}`}>Cloud records stay intact</span>
          </span>
          <Button variant="ghost" onClick={resetDemo} className="shrink-0">Reset</Button>
        </div>
      </Card>

      {/* Sesi Akun & Logout */}
      <Card>
        <SectionTitle
          icon={<IconLogout size={S ? 22 : 18} />}
          title="Session"
          subtitle="Sign out on this device"
        />
        <button
          type="button"
          onClick={handleLogout}
          className={`mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50/60 font-bold text-red-600 transition hover:bg-red-100 hover:text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400 dark:hover:bg-red-950/40 ${
            S ? 'py-4 text-base' : 'py-3 text-sm'
          }`}
        >
          <IconLogout size={18} />
          <span>Log Out</span>
        </button>
      </Card>

      {/* App info */}
      <div className="pb-2 pt-2 text-center">
        <p className={`font-bold text-neutral-500 ${S ? 'text-base' : 'text-sm'}`}>Panaceamed.id · v2.4.0</p>
        <p className={`uppercase tracking-widest text-neutral-500 ${S ? 'text-xs' : 'text-[11px]'}`}>{t('appInfo', lang)}</p>
      </div>
    </div>
  )
}

// ── Sub-components ──────────────────────────────────────────────

// Pesan & Saran — user feedback straight to the founder via WhatsApp or email
// (the same contact channels published on the landing page). Message history
// is kept locally so users can see what they've sent.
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
    <Card>
      <SectionTitle
        icon={<span className={S ? 'text-2xl' : 'text-xl'}>💬</span>}
        title="Feedback & Suggestions"
        subtitle="Send feedback straight to the developer — all of it is read"
      />
      <div className={`flex flex-wrap ${S ? 'gap-2.5' : 'gap-1.5'}`}>
        {(['Suggestion', 'Problem/Bug', 'Question', 'Compliment', 'Feature Request'] as const).map((k) => (
          <button key={k} onClick={() => setKind(k)}
            className={`rounded-full font-bold ${S ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-[11px]'} ${
              kind === k ? 'bg-brand text-white' : 'bg-neutral-100 text-neutral-500'
            }`}>
            {k}
          </button>
        ))}
      </div>
      <textarea
        className={`mt-3 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 ${S ? 'text-base' : 'text-sm'}`}
        rows={4}
        placeholder="Write your message, suggestion, or problem…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {backendEnabled && (
        <button
          onClick={sendToApp}
          disabled={!canSend || busy}
          className={`mt-2 w-full rounded-xl py-3 text-center font-bold ${S ? 'text-base' : 'text-sm'} ${canSend && !busy ? 'bg-brand text-white' : 'cursor-not-allowed bg-neutral-200 text-neutral-500'}`}
        >
          {busy ? 'Sending…' : appSent ? '✓ Sent to Owner' : '📩 Send to Owner (App)'}
        </button>
      )}
      <p className="mt-2 text-[11px] text-neutral-500">Or send through another channel:</p>
      <div className="mt-1 flex gap-2">
        <a
          href={canSend ? `https://wa.me/${FEEDBACK_WA}?text=${encodeURIComponent(body)}` : undefined}
          target="_blank" rel="noreferrer"
          onClick={(e) => { if (!canSend) { e.preventDefault(); return } record() }}
          className={`flex-1 rounded-xl py-3 text-center font-bold ${S ? 'text-base' : 'text-sm'} ${canSend ? 'bg-[#25D366] text-white' : 'cursor-not-allowed bg-neutral-200 text-neutral-500'}`}
        >
          Send via WhatsApp
        </a>
        <a
          href={canSend ? `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(`[${kind}] Feedback Panaceamed.id`)}&body=${encodeURIComponent(text.trim())}` : undefined}
          onClick={(e) => { if (!canSend) { e.preventDefault(); return } record() }}
          className={`flex-1 rounded-xl border-2 py-3 text-center font-bold ${S ? 'text-base' : 'text-sm'} ${canSend ? 'border-brand text-brand-dark' : 'cursor-not-allowed border-neutral-200 text-neutral-500'}`}
        >
          ✉️ Email
        </a>
      </div>
      {!canSend && text.length > 0 && <p className="mt-1.5 text-[11px] text-neutral-500">Write at least 5 characters.</p>}
      {sent.length > 0 && (
        <details className="mt-3">
          <summary className={`cursor-pointer font-semibold text-neutral-500 ${S ? 'text-sm' : 'text-xs'}`}>Sent history ({sent.length})</summary>
          <div className="mt-2 space-y-1.5">
            {sent.map((f, i) => (
              <div key={i} className="rounded-lg bg-neutral-50 px-3 py-2">
                <div className="text-[10px] font-bold text-brand-dark">{f.kind} · {new Date(f.at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
                <div className={`text-neutral-600 ${S ? 'text-sm' : 'text-xs'}`}>{f.text}</div>
              </div>
            ))}
          </div>
        </details>
      )}
    </Card>
  )
}

function ThemeCard({ active, onClick, label, preview, icon, simple: S }: { active: boolean; onClick: () => void; label: string; preview: 'light' | 'dark' | 'system'; icon: React.ReactNode; simple: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col gap-2 border-2 ${S ? 'rounded-2xl p-4' : 'rounded-xl p-3'} ${
        active ? 'border-brand bg-brand-50' : 'border-neutral-200 hover:border-neutral-300'
      }`}
    >
      <span className={`flex w-full overflow-hidden rounded-lg border border-black/5 ${S ? 'h-20' : 'h-16'}`}>
        {preview === 'system' ? (
          <>
            <span className="flex-1 bg-white" />
            <span className="flex-1 bg-[#0c0f0f]" />
          </>
        ) : (
          <span className={`flex-1 ${preview === 'light' ? 'bg-white' : 'bg-[#0c0f0f]'}`}>
            <span className="m-1.5 block h-1.5 w-3/4 rounded-full bg-brand/60" />
            <span className="mx-1.5 block h-5 w-1/2 rounded-md bg-brand/20" />
          </span>
        )}
      </span>
      <span className={`flex items-center justify-center gap-1.5 font-bold ${S ? 'text-base' : 'text-sm'} ${active ? 'text-brand-dark' : 'text-neutral-500'}`}>
        {icon} {label}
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
      // If the browser is subscribed, make sure the backend has this device —
      // fixes "active but no registered devices" after a server restart.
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
      // No device on record — re-register this browser and retry once.
      const ok = await resyncPush()
      if (ok) r = await api.pushTest().catch(() => ({ sent: 0 }))
    }
    setMsg(r.sent > 0 ? 'Test notification sent ✅' : (r.reason && REASON_LABEL[r.reason]) || 'Couldn\'t reach a device — tap "Turn off" then "Turn on" to re-register this device.')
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
    <div className={`flex items-start gap-3 border border-brand/20 bg-brand-50 ${S ? 'rounded-2xl p-4' : 'rounded-xl p-3'}`}>
      <span className={`grid shrink-0 place-items-center rounded-full bg-white text-brand-dark ${S ? 'h-11 w-11' : 'h-9 w-9'}`}><IconBell size={S ? 20 : 18} /></span>
      <div className="min-w-0 flex-1">
        <div className={`font-bold ${S ? 'text-base' : 'text-sm'}`}>{label[status]}</div>
        <div className={`text-neutral-500 ${S ? 'text-xs' : 'text-[11px]'}`}>{note[status]}</div>
        {msg && <div className={`mt-1 font-semibold text-brand-dark ${S ? 'text-xs' : 'text-[11px]'}`}>{msg}</div>}
      </div>
      {actionable && (
        <div className="flex shrink-0 flex-col gap-1.5">
          <Button onClick={toggle} disabled={busy} variant={status === 'enabled' ? 'outline' : 'primary'} className={`!px-3 ${S ? '!py-2.5 text-sm' : '!py-1.5 text-xs'}`}>
            {busy ? '…' : status === 'enabled' ? 'Turn off' : 'Turn on'}
          </Button>
          {status === 'enabled' && (
            <button onClick={test} className={`font-semibold text-brand-dark hover:underline ${S ? 'text-xs' : 'text-[11px]'}`}>Send test</button>
          )}
        </div>
      )}
    </div>
  )
}

function SegBtn({ active, onClick, children, simple: S }: { active: boolean; onClick: () => void; children: React.ReactNode; simple: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 border font-bold ${S ? 'rounded-2xl py-3.5 text-base' : 'rounded-xl py-2.5 text-sm'} ${
        active ? 'border-brand bg-brand-50 text-brand-dark' : 'border-neutral-200 text-neutral-500 hover:bg-neutral-50'
      }`}
    >
      {children}
    </button>
  )
}

function ToggleRow({ title, sub, on, onToggle, simple: S }: { title: string; sub: string; on: boolean; onToggle: (v: boolean) => void; simple: boolean }) {
  return (
    <button onClick={() => onToggle(!on)} className={`flex w-full items-center justify-between gap-3 bg-neutral-50 text-left ${S ? 'rounded-2xl p-4' : 'rounded-xl p-3'}`}>
      <span className="min-w-0">
        <span className={`block font-bold ${S ? 'text-base' : 'text-sm'}`}>{title}</span>
        <span className={`block text-neutral-500 ${S ? 'text-xs' : 'text-[11px]'}`}>{sub}</span>
      </span>
      <span className={`relative shrink-0 rounded-full ${S ? 'h-8 w-14' : 'h-6 w-11'} ${on ? 'bg-brand' : 'bg-neutral-300'}`}>
        <span className={`absolute top-0.5 rounded-full bg-white shadow ${S ? 'h-7 w-7' : 'h-5 w-5'} ${on ? (S ? 'left-[26px]' : 'left-[22px]') : 'left-0.5'}`} />
      </span>
    </button>
  )
}

function LinkRow({ icon, title, sub, onClick, simple: S }: { icon: React.ReactNode; title: string; sub: string; onClick: () => void; simple: boolean }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-3 border border-neutral-200 text-left hover:bg-neutral-50 ${S ? 'rounded-2xl p-4' : 'rounded-xl p-3'}`}>
      <span className={`grid shrink-0 place-items-center rounded-full bg-brand-50 text-brand-dark ${S ? 'h-12 w-12' : 'h-10 w-10'}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className={`block font-bold ${S ? 'text-base' : 'text-sm'}`}>{title}</span>
        <span className={`block text-neutral-500 ${S ? 'text-xs' : 'text-[11px]'}`}>{sub}</span>
      </span>
      <IconChevronRight size={18} className="text-neutral-500" />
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
    <div className={`space-y-2 border border-neutral-200 bg-neutral-50 ${S ? 'space-y-3 rounded-2xl p-5' : 'rounded-xl p-3'}`}>
      <input className={`${inputClass} ${S ? '!py-3.5 !text-base' : ''}`} type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={lang === 'en' ? 'New password' : 'Kata sandi baru'} />
      <input className={`${inputClass} ${S ? '!py-3.5 !text-base' : ''}`} type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder={lang === 'en' ? 'Confirm password' : 'Konfirmasi kata sandi'} />
      {msg && <p className={`text-accent ${S ? 'text-sm' : 'text-xs'}`}>{msg}</p>}
      <Button onClick={submit} className={`w-full ${S ? '!py-3.5 !text-base' : ''}`}>{t('save', lang)}</Button>
    </div>
  )
}
