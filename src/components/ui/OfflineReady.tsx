import { useState } from 'react'
import { IconDownload, IconCheck } from '../icons'

// Pure reusable UI: only page layer owns Vite lazy page imports.
export type OfflinePage = { label: string; imp: () => Promise<unknown> }
const KEY = 'pmd_offline_ready_v1'

function fmtWhen(iso: string) {
  const d = new Date(iso)
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
}

export function OfflineReady({ pages }: { pages: readonly OfflinePage[] }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(0)
  const [readyAt, setReadyAt] = useState<string | null>(() => { try { return localStorage.getItem(KEY) } catch { return null } })

  async function prepare() {
    setBusy(true); setDone(0)
    for (let i = 0; i < pages.length; i++) {
      try { await pages[i].imp() } catch { /* halaman ini dicoba lagi lain kali */ }
      setDone(i + 1)
    }
    const now = new Date().toISOString()
    try { localStorage.setItem(KEY, now) } catch { /* ignore */ }
    setReadyAt(now)
    setBusy(false)
  }

  return (
    <div className="pmd-surface-card rounded-[20px] border border-black/[0.06] bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#15171b] sm:p-5">
      <div className="mb-3.5 flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700 dark:bg-white/[0.08] dark:text-slate-200"
        >
          <IconDownload size={19} />
        </span>
        <div className="min-w-0">
          <h3 className="text-[16px] font-semibold tracking-[-0.02em] text-slate-900 dark:text-white">Offline Mode</h3>
          <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
            Save the Fitness features to your phone — they keep working offline
          </p>
        </div>
      </div>

      {busy ? (
        <div className="mt-1">
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
            <div className="h-full rounded-full bg-[#00a857] transition-all duration-300" style={{ width: `${(done / pages.length) * 100}%` }} />
          </div>
          <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">Preparing… {done}/{pages.length}</p>
        </div>
      ) : (
        <>
          <button
            type="button"
            data-pmd-native="true"
            onClick={prepare}
            style={{ backgroundColor: '#00a857', color: '#ffffff' }}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[14px] font-semibold shadow-2xs transition hover:brightness-95 active:scale-[0.99]"
          >
            <IconDownload size={16} />
            <span>{readyAt ? 'Update Offline Data' : 'Set Up Offline Mode'}</span>
          </button>
          {readyAt && (
            <p className="mt-2.5 flex items-center gap-1.5 text-[12px] font-medium text-[#008f49] dark:text-emerald-400">
              <IconCheck size={14} /> Ready to use offline — last prepared {fmtWhen(readyAt)}
            </p>
          )}
        </>
      )}

      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-emerald-500/15 bg-emerald-50/70 p-3 dark:border-emerald-500/20 dark:bg-emerald-950/20">
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#008f49] dark:text-emerald-300">
            <IconCheck size={13} />
            <span>Works without internet</span>
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">
            Athlete, Performance Lab, AI Program, Body Composition, Initial Assessment, Science &amp; KPIs, Fitness Test, Logs &amp; Stats —
            all data is stored directly on your phone.
          </p>
        </div>
        <div className="rounded-xl border border-black/[0.06] bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.04]">
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-700 dark:text-slate-200">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-slate-400 dark:bg-slate-500" />
            <span>Needs internet</span>
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
            Home (posts), Community, Messages, AI Consultation, Marketplace &amp; AI photo features — because they need a server connection.
          </p>
        </div>
      </div>
    </div>
  )
}
