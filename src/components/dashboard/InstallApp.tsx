import { useEffect, useState } from 'react'
import { installState, promptInstall, onInstallableChange, isBannerDismissed, dismissBanner, type InstallState } from '../../lib/pwa'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

// Compact, dismissible "install" banner for the home screen.
export function InstallBanner() {
  const [state, setState] = useState<InstallState>(installState)
  const [hidden, setHidden] = useState(isBannerDismissed)
  useEffect(() => onInstallableChange(() => setState(installState())), [])
  if (hidden || (state !== 'available' && state !== 'ios')) return null
  return (
    <div
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="mb-2.5 flex items-center gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-50/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-emerald-950/30"
    >
      <span
        aria-hidden="true"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-[#00a857] dark:text-emerald-400"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="6" y="2" width="12" height="20" rx="2.5" />
          <path d="M10 18h4" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold leading-tight text-slate-900 dark:text-white">Install the Panaceamed app</div>
        <div className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">Free — faster access from your home screen.</div>
      </div>
      {state === 'available' && (
        <button
          type="button"
          data-pmd-native="true"
          data-touch-compact="true"
          onClick={() => promptInstall()}
          className="shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:brightness-95 active:scale-[0.98]"
          style={{ backgroundColor: '#00a857' }}
        >
          Install
        </button>
      )}
      {state === 'ios' && (
        <a
          href="/settings"
          className="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:brightness-95"
          style={{ backgroundColor: '#00a857', textDecoration: 'none' }}
        >
          How
        </a>
      )}
      <button
        type="button"
        data-pmd-native="true"
        data-touch-compact="true"
        onClick={() => { dismissBanner(); setHidden(true) }}
        className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-sm leading-none text-slate-500 transition hover:bg-black/5 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
        aria-label="Close"
      >
        ×
      </button>
    </div>
  )
}

// "Pasang Aplikasi" card — installs the PWA to the home screen (free, no store).
// On iOS (which has no install prompt) it shows the manual Share-sheet steps.
export function InstallApp() {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const [state, setState] = useState<InstallState>(installState)
  const [showIos, setShowIos] = useState(false)

  useEffect(() => onInstallableChange(() => setState(installState())), [])

  if (state === 'installed') {
    return (
      <div className="flex items-center gap-3 rounded-[20px] border border-emerald-500/20 bg-emerald-50/70 p-4 dark:border-emerald-500/25 dark:bg-emerald-950/25">
        <span
          aria-hidden="true"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-[#00a857] dark:text-emerald-400"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </span>
        <div>
          <div className="text-[14px] font-semibold tracking-tight text-slate-900 dark:text-white">App already installed</div>
          <div className="text-[12px] text-slate-500 dark:text-slate-400">Panaceamed is running as an app on this device.</div>
        </div>
      </div>
    )
  }

  return (
    <div className="pmd-surface-card rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#15171b]">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/12 text-[#00a857] dark:bg-emerald-500/18 dark:text-emerald-400"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="6" y="2" width="12" height="20" rx="2.5" />
            <path d="M10 18h4" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">Install as an App (free)</div>
          <div className="mt-0.5 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
            Add Panaceamed to your home screen — it looks like an app (icon, full screen, quick access),
            with no app store fees.
          </div>
          <div className="mt-3">
            {state === 'available' ? (
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => promptInstall()}
                style={{ backgroundColor: '#00a857', color: '#ffffff' }}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold shadow-2xs transition hover:brightness-95 active:scale-[0.98]"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v12" />
                  <path d="m7 10 5 5 5-5" />
                  <path d="M5 20h14" />
                </svg>
                <span>Install Now</span>
              </button>
            ) : state === 'ios' ? (
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => setShowIos((v) => !v)}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-50/70 px-4 py-2 text-[13px] font-semibold text-[#008f49] transition hover:bg-emerald-100/70 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300"
              >
                <span>How to install on iPhone/iPad</span>
                <span aria-hidden="true">{showIos ? '▴' : '▾'}</span>
              </button>
            ) : (
              <p className="text-[12px] text-slate-500 dark:text-slate-400">
                Open in <b className="text-slate-700 dark:text-slate-200">Chrome (Android)</b> or <b className="text-slate-700 dark:text-slate-200">Safari (iOS)</b> to install. On desktop Chrome/Edge,
                click the install icon in the address bar.
              </p>
            )}
          </div>

          {showIos && state === 'ios' && (
            <ol className="mt-3 list-decimal space-y-1 rounded-xl border border-black/[0.06] bg-slate-50 p-3 pl-7 text-[12px] text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
              <li>Tap the <b className="text-slate-900 dark:text-white">Share</b> button (a box with an upward arrow) in Safari.</li>
              <li>{tr('Scroll down and choose')} <b className="text-slate-900 dark:text-white">“Add to Home Screen”</b>.</li>
              <li>Tap <b className="text-slate-900 dark:text-white">Add</b> — the Panaceamed icon appears on your home screen.</li>
            </ol>
          )}
        </div>
      </div>
    </div>
  )
}
