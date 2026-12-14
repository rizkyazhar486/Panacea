import { useState } from 'react'
import { IconDownload } from '../icons'

// Pure reusable UI: only page layer owns Vite lazy page imports.
export type OfflinePage = { label: string; imp: () => Promise<unknown> }
export function OfflineReady({ pages }: { pages: readonly OfflinePage[] }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(0)
  const [result, setResult] = useState<{ loaded: number; failed: string[] } | null>(null)

  async function prepare() {
    if (busy || pages.length === 0) return
    setBusy(true)
    setDone(0)
    setResult(null)
    const failed: string[] = []
    let loaded = 0
    for (let i = 0; i < pages.length; i++) {
      try {
        await pages[i].imp()
        loaded++
      } catch {
        failed.push(pages[i].label)
      }
      setDone(i + 1)
    }
    setResult({ loaded, failed })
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
          <h3 className="text-[16px] font-semibold tracking-[-0.02em] text-slate-900 dark:text-white">Persiapan koneksi terbatas</h3>
          <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
            Muat halaman lebih awal saat koneksi tersedia. Ini bukan unduhan rekam medis atau jaminan halaman bisa dibuka tanpa internet.
          </p>
        </div>
      </div>

      {busy ? (
        <div className="mt-1">
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
            <div className="h-full rounded-full bg-[#047857] transition-all duration-300" style={{ width: `${(done / pages.length) * 100}%` }} />
          </div>
          <p className="mt-2 text-[12px] text-slate-500 dark:text-slate-400">Memuat… {done}/{pages.length}</p>
        </div>
      ) : (
        <>
          <button
            type="button"
            data-pmd-native="true"
            onClick={prepare}
            disabled={pages.length === 0}
            style={{ backgroundColor: '#047857', color: '#ffffff' }}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[14px] font-semibold shadow-2xs transition hover:brightness-95 active:scale-[0.99]"
          >
            <IconDownload size={16} />
            <span>{result?.failed.length ? 'Coba muat ulang' : 'Muat halaman sekarang'}</span>
          </button>
          {result && (
            <div role="status" className="mt-2.5 text-[12px] text-slate-700 dark:text-slate-300">
              <p>{result.loaded}/{pages.length} halaman berhasil dimuat. Akses tanpa internet belum diverifikasi.</p>
              {result.failed.length > 0 && <p>Gagal dimuat: {result.failed.join(', ')}.</p>}
            </div>
          )}
        </>
      )}

      <p className="mt-3 text-[12px] text-slate-500 dark:text-slate-400">
        Rekam medis, sinkronisasi, dan konsultasi server tidak disiapkan oleh fitur ini. Jika koneksi putus saat pelayanan, gunakan prosedur downtime fasilitas.
      </p>
    </div>
  )
}
