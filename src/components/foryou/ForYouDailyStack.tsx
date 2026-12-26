import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FOR_YOU_WIDGET_CATALOG, type ForYouWidgetDefinition } from '../../lib/forYouWidgetCatalog'
import { type Vitals } from '../../lib/healthVitals'
import { readUnifiedLocalVitals } from '../../domains/identity/bootVitals'
import { useOptionalStore } from '../../lib/store'

function sourceLabel(widget: ForYouWidgetDefinition) {
  if (widget.sourcePolicy === 'adapter-required') return 'connection required'
  if (widget.sourcePolicy === 'live-source') return 'live source'
  if (widget.sourcePolicy === 'local') return 'local'
  return 'Panacea'
}

function widgetMetric(widget: ForYouWidgetDefinition, vitals: Partial<Vitals>) {
  if (widget.kind === 'music') return 'Spotify · Apple Music'
  if (widget.kind === 'sports') {
    if (typeof vitals.steps === 'number' && vitals.steps > 0) return `${Math.round(vitals.steps).toLocaleString('en-US')} steps`
    return 'Live'
  }
  if (widget.kind === 'faith') return 'Today'
  if (widget.kind === 'mental-wellbeing') {
    if (typeof vitals.hrvMs === 'number' && vitals.hrvMs > 0) return `HRV ${Math.round(vitals.hrvMs)} ms`
    return 'Private'
  }
  if (widget.kind === 'motivation') {
    if (typeof vitals.sleepH === 'number' && vitals.sleepH > 0) return `Sleep ${vitals.sleepH.toFixed(1)}h`
    return '1 next action'
  }
  if (widget.kind === 'library') return 'Continue'
  if (widget.kind === 'stories') return 'Read'
  return 'Activity'
}

export function ForYouDailyStack() {
  const store = useOptionalStore()
  const account = store?.account ?? null
  const [infoId, setInfoId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [rev, setRev] = useState(0)

  useEffect(() => {
    const bump = () => setRev((x) => x + 1)
    window.addEventListener('panacea:health-updated', bump)
    window.addEventListener('panacea:body-character-updated', bump)
    window.addEventListener('storage', bump)
    return () => {
      window.removeEventListener('panacea:health-updated', bump)
      window.removeEventListener('panacea:body-character-updated', bump)
      window.removeEventListener('storage', bump)
    }
  }, [])

  const vitals = useMemo<Partial<Vitals>>(() => {
    void rev
    try {
      return readUnifiedLocalVitals(account, {
        sleepLogs: store?.state.sleepLogs,
      })
    } catch {
      return {}
    }
  }, [account, store?.state.sleepLogs, rev])

  const visibleWidgets = useMemo(
    () => expanded ? FOR_YOU_WIDGET_CATALOG : FOR_YOU_WIDGET_CATALOG.slice(0, 4),
    [expanded],
  )

  const triageTier = useMemo<'neutral' | 'green' | 'yellow' | 'red'>(() => {
    const pos = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
    const sbp = pos(vitals.systolic)
    const dbp = pos(vitals.diastolic)
    const hr = pos(vitals.restingHr) ?? pos(vitals.heartRate)
    const spo2 = pos(vitals.spo2Pct)
    const sleep = pos(vitals.sleepH)

    if (sbp == null && dbp == null && hr == null && spo2 == null && sleep == null) {
      return 'neutral'
    }
    if ((sbp != null && sbp >= 160) || (dbp != null && dbp >= 100) || (hr != null && hr >= 120) || (spo2 != null && spo2 < 92)) {
      return 'red'
    }
    if ((sbp != null && sbp >= 130) || (dbp != null && dbp >= 85) || (hr != null && hr >= 100) || (sleep != null && sleep < 6)) {
      return 'yellow'
    }
    return 'green'
  }, [vitals])

  return (
    <section aria-label="For You daily stack" className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white">
      <div className="flex items-center justify-between gap-3">
        <div className="text-[11px] font-bold uppercase tracking-[.14em] text-slate-500 dark:text-slate-400">Daily stack</div>
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="min-h-[36px] rounded-full border border-black/10 bg-slate-50 px-3.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:border-white/12 dark:bg-white/[.06] dark:text-slate-200 dark:hover:bg-white/12 dark:hover:text-white"
        >
          {expanded ? 'Compact' : `All ${FOR_YOU_WIDGET_CATALOG.length}`}
        </button>
      </div>

      <div className="pmd-surface-grouped flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200">
        <span>
          {vitals.restingHr || vitals.heartRate || vitals.hrvMs || vitals.sleepH || vitals.steps
            ? `Live signals — HR ${vitals.restingHr ?? vitals.heartRate ?? '—'} · HRV ${vitals.hrvMs ?? '—'} ms · Sleep ${vitals.sleepH != null ? `${vitals.sleepH.toFixed(1)}h` : '—'}`
            : 'No wearable readings recorded yet — connect a monitor in Body or enter Health Data.'}
        </span>
        <div className="flex items-center gap-3">
          <Link to="/fitness?t=body-exposure" className="inline-flex min-h-[44px] min-w-[44px] items-center font-bold text-emerald-700 transition hover:text-emerald-900 dark:text-emerald-300 dark:hover:text-white">
            Wearables →
          </Link>
          <Link to="/emergency" className="inline-flex min-h-[44px] min-w-[44px] items-center font-bold text-rose-600 transition hover:text-rose-800 dark:text-rose-300 dark:hover:text-white">
            Emergency 118/119 →
          </Link>
        </div>
      </div>

      {/* 24-Hour Circadian Companion (Fail-closed when vitals unrecorded) */}
      <div className="pmd-surface-grouped p-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2.5 dark:border-white/10">
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{
                backgroundColor:
                  triageTier === 'red' ? '#e11d48'
                    : triageTier === 'yellow' ? '#d97706'
                      : triageTier === 'green' ? '#059669'
                        : '#64748b',
              }}
            />
            <span className="font-bold text-slate-900 dark:text-white">
              {triageTier === 'red'
                ? 'Triase: Perhatian Medis Diperlukan Segera (Draft)'
                : triageTier === 'yellow'
                  ? 'Triase: Perlu Penyesuaian Istirahat & Hidrasi (Draft)'
                  : triageTier === 'green'
                    ? 'Triase: Tanda Vital Tercatat dalam Rentang Acuan (Draft)'
                    : 'Panduan Harian 24 Jam (Menunggu Pengukuran Awal)'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="tel:119"
              className="inline-flex min-h-[36px] items-center rounded-xl border border-rose-500/30 bg-rose-50 px-3 py-1 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
              title="Hubungi Sistem Penanggulangan Gawat Darurat Terpadu (SPGDT) 119"
            >
              SPGDT 119
            </a>
            <Link
              to="/emergency"
              className="inline-flex min-h-[36px] items-center rounded-xl border border-black/10 bg-white px-3 py-1 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 dark:border-white/15 dark:bg-white/[.08] dark:text-slate-200 dark:hover:bg-white/15"
            >
              Protokol Darurat →
            </Link>
          </div>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {triageTier === 'red'
            ? 'Bacaan terbaru berada di luar ambang istirahat normal. Bila muncul nyeri dada, sesak napas berat, atau pusing mendadak, hubungi SPGDT 119 atau kunjungi IGD terdekat.'
            : triageTier === 'yellow'
              ? 'Tekanan darah/nadi berada di batas atas atau durasi tidur belum optimal. Prioritaskan hidrasi, istirahat cukup, dan konsultasi bila keluhan berlanjut.'
              : triageTier === 'green'
                ? 'Parameter vital yang tercatat berada dalam batas referensi umum. Lanjutkan rutinitas sirkadian harian (bukan pengganti evaluasi dokter).'
                : 'Belum ada angka tekanan darah, denyut jantung, SpO2, atau tidur yang tercatat — lengkapi di Your Body -> Data atau sinkronkan wearable.'}
        </p>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { tag: '06:00–09:00 · Pagi', tagClass: 'text-amber-700 dark:text-amber-300', title: 'Hidrasi & Cahaya Pagi', desc: 'Minum bertahap sesuai kebutuhan & paparan cahaya pagi.' },
            { tag: '09:00–14:00 · Siang', tagClass: 'text-cyan-700 dark:text-cyan-300', title: 'Nutrisi & Ergonomi', desc: 'Makan seimbang & peregangan tiap 60 menit duduk.' },
            {
              tag: '14:00–18:00 · Sore',
              tagClass: 'text-emerald-700 dark:text-emerald-300',
              title: 'Aktivitas Terukur',
              desc: vitals.steps ? `Langkah tercatat: ${Math.round(vitals.steps).toLocaleString('en-US')}.` : 'Lanjutkan aktivitas fisik ringan sesuai kondisi Anda.',
            },
            { tag: '18:00–22:00 · Malam', tagClass: 'text-violet-700 dark:text-violet-300', title: 'Pemulihan Sirkadian', desc: 'Redupkan layar 1 jam sebelum tidur; target 7–8 jam.' },
          ].map((slot) => (
            <div key={slot.tag} className="rounded-xl border border-black/8 bg-white p-3 dark:border-white/10 dark:bg-white/[.04]">
              <div className={`text-[10px] font-extrabold uppercase tracking-[0.08em] ${slot.tagClass}`}>{slot.tag}</div>
              <div className="mt-1 text-xs font-bold text-slate-900 dark:text-white">{slot.title}</div>
              <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">{slot.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {visibleWidgets.map((widget) => {
          const body = (
            <div className="pmd-surface-grouped flex h-full min-h-[112px] flex-col justify-between p-3.5 transition hover:border-emerald-500/35">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9px] font-bold uppercase tracking-[.12em] text-slate-500 dark:text-slate-400">{widget.primaryVisual}</span>
                <span className="truncate text-[9px] font-bold uppercase tracking-[.08em] text-slate-400 dark:text-slate-500">{sourceLabel(widget)}</span>
              </div>

              <div className="min-w-0 pr-7">
                <div className="truncate text-[10px] font-bold uppercase tracking-[.1em] text-slate-600 dark:text-slate-300">{widget.title}</div>
                <div className="mt-1 truncate text-xl font-black tracking-[-.04em] text-slate-900 dark:text-white">{widgetMetric(widget, vitals)}</div>
              </div>
            </div>
          )

          const needsAdapter = widget.sourcePolicy === 'adapter-required'

          return (
            <article key={widget.id} className="relative min-w-0">
              {widget.route ? (
                <Link to={widget.route} aria-label={`Open ${widget.title}`}>{body}</Link>
              ) : needsAdapter ? (
                <button
                  type="button"
                  className="block w-full text-left"
                  aria-label={`${widget.title} adapter status`}
                  aria-expanded={infoId === widget.id}
                  onClick={() => setInfoId((current) => current === widget.id ? null : widget.id)}
                >
                  {body}
                </button>
              ) : body}
              <button
                type="button"
                className="absolute bottom-2.5 right-2.5 z-10 grid h-7 w-7 place-items-center rounded-full border border-black/10 bg-white text-[10px] font-bold text-slate-500 transition hover:text-slate-900 dark:border-white/12 dark:bg-white/10 dark:text-slate-300 dark:hover:text-white"
                onClick={() => setInfoId((current) => current === widget.id ? null : widget.id)}
                aria-expanded={infoId === widget.id}
                aria-label={`About ${widget.title}`}
              >
                i
              </button>
              {infoId === widget.id && (
                <div className="mt-1.5 rounded-xl border border-black/10 bg-white px-3 py-2 text-[11px] leading-relaxed text-slate-600 dark:border-white/10 dark:bg-white/[.04] dark:text-slate-300">
                  {widget.kind === 'music' && widget.adapters ? (
                    <ul className="space-y-1">
                      {widget.adapters.map((adapter) => (
                        <li key={adapter} className="flex items-center justify-between gap-2">
                          <span>{adapter === 'spotify' ? 'Spotify' : 'Apple Music'}</span>
                          <span className="font-bold uppercase tracking-[.06em] text-slate-500 dark:text-slate-400">Not connected — sign-in not configured</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{widget.oneSentence}</p>
                  )}
                </div>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}

export default ForYouDailyStack
