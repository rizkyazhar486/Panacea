import { useState } from 'react'
import { Link } from 'react-router-dom'
import { KESENANGAN, WARNA, tawaranHariIni, hariIniSelesai, tandai } from '../../lib/semangat'
import { Cincin } from '../Rupa'
import { IconCheck, IconSparkle } from '../ui/icons'
import '../../styles/home-dark-comfort-v34.css'

// Optional daily prompts at the start of Home. The art stays expressive, but
// the copy remains literal: completion is not a health score or a judgement.

function sapaan(jam: number): string {
  if (jam < 4) return 'Late night'
  if (jam < 11) return 'Good morning'
  if (jam < 15) return 'Good afternoon'
  if (jam < 19) return 'Good evening'
  return 'Evening'
}

export function UbinSemangat() {
  const [selesai, setSelesai] = useState<string[]>(hariIniSelesai)
  const [buka, setBuka] = useState<string | null>(null)
  const tawaran = tawaranHariIni()
  const jam = new Date().getHours()
  const jumlah = tawaran.filter((t) => selesai.includes(t.id)).length

  return (
    <section data-pmd-unclamped="true" data-pmd-liquid="off">
      <div className="mb-2 flex min-h-[36px] items-center justify-between gap-2">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{sapaan(jam)}</h2>
        <Link to="/all-features" className="inline-flex min-h-[36px] items-center text-xs font-semibold text-[#00a857] hover:underline">More →</Link>
      </div>

      <div className="pmd-surface-card p-4" style={{ borderRadius: '20px' }}>
        <div className="flex items-center gap-3">
          <Cincin isi={jumlah / Math.max(1, tawaran.length)} ukuran={42} tebal={4}
            anak={jumlah === tawaran.length ? <IconCheck size={15} className="text-emerald-600" /> : <IconSparkle size={15} className="text-emerald-600" />} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{jumlah} of {tawaran.length} optional prompts logged</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Completion is not a health score. Use only what is useful today.</p>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          {tawaran.map((k) => {
            const w = WARNA[k.warna]
            void w
            const sudah = selesai.includes(k.id)
            const terbuka = buka === k.id
            return (
              <div
                key={k.id}
                className="rounded-xl border border-black/8 bg-slate-50/70 p-2.5 transition-colors hover:border-black/15 focus-within:ring-2 focus-within:ring-emerald-500/30 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/15"
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    data-pmd-native="true"
                    data-touch-compact="true"
                    onClick={() => setSelesai(tandai(k.id))}
                    aria-pressed={sudah}
                    aria-label={sudah ? `Undo ${k.judul}` : `Mark ${k.judul} done`}
                    className={`grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full border transition-all focus:outline-none ${
                      sudah
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-black/15 bg-white text-transparent hover:border-emerald-500 dark:border-white/20 dark:bg-white/5'
                    }`}
                  >
                    <IconCheck size={14} />
                  </button>

                  <button
                    type="button"
                    data-pmd-native="true"
                    onClick={() => setBuka(terbuka ? null : k.id)}
                    aria-expanded={terbuka}
                    className="min-w-0 flex-1 cursor-pointer text-left focus:outline-none"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`block text-[13px] font-semibold ${sudah ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-slate-100'}`}>
                        {k.judul}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/8 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/10 dark:text-slate-300">
                        <span>~{k.menit} min</span>
                        <span className={`text-[9px] text-slate-400 transition-transform ${terbuka ? 'rotate-180' : ''}`} aria-hidden="true">▾</span>
                      </span>
                    </div>
                    <span className="mt-0.5 block text-xs leading-snug text-slate-500 dark:text-slate-400">{k.ajakan}</span>
                  </button>
                </div>

                {terbuka && (
                  <div className="mt-2 rounded-lg border border-black/6 bg-white p-2.5 dark:border-white/5 dark:bg-white/5">
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{k.kenapa}</p>
                    {k.ke && (
                      <Link
                        to={k.ke}
                        className="mt-2 inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-[#00a857] transition hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                      >
                        Open related tool →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <p className="mt-2.5 text-[11px] leading-snug text-slate-400 dark:text-slate-500">
          {KESENANGAN.length} prompts rotate by date. They are suggestions only and do not replace medical advice, treatment, or your own priorities.
        </p>
      </div>
    </section>
  )
}

export default UbinSemangat
