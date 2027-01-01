import { useEffect, useState } from 'react'
import { kutipanHariIni, durasiBacaMs } from '../../lib/lifeQuotes'
import { IconX, IconFlame } from '../icons'

// The daily reminder opens in place and starts its reading timer when expanded.
const SEEN_KEY = 'pmd-quote-seen-date'

function todayKey(): string {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

function tandaiSudahDilihat() {
  try { localStorage.setItem(SEEN_KEY, todayKey()) } catch { /* ignore */ }
}

// Diputuskan pada render PERTAMA, bukan setelah jeda: kartu yang baru muncul
// 500 ms kemudian menyisip di atas Beranda dan mendorong seluruh halaman 116 px
// ke bawah tepat saat orang mulai mengetuk (CLS 0,127 terukur pada 390x844).
function belumDilihatHariIni(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== todayKey()
  } catch {
    return true // localStorage tidak tersedia — tampilkan saja
  }
}

export function DailyQuoteBanner() {
  const [visible, setVisible] = useState(belumDilihatHariIni)
  const [expanded, setExpanded] = useState(false)
  const quote = kutipanHariIni()

  // Setelah waktu baca, hari ini dicatat sudah dilihat sehingga kutipan tidak
  // kembali pada kunjungan berikutnya ke Beranda hari ini. Kartunya TIDAK dicabut
  // selagi tampil: ia berada di alur isi Beranda (tidak menutupi judul), dan
  // mencabutnya melompatkan halaman 116 px ke atas di bawah jari pembaca
  // (pergeseran kedua, ~13 dtk). Ia pergi saat × ditekan atau Beranda ditinggalkan.
  useEffect(() => {
    if (!visible || !expanded) return
    const t = setTimeout(() => {
      tandaiSudahDilihat()
    }, durasiBacaMs(`${quote.quote} ${quote.source}`))
    return () => clearTimeout(t)
  }, [visible, expanded, quote.quote, quote.source])

  function dismiss() {
    setVisible(false)
    tandaiSudahDilihat()
  }

  if (!visible) return null

  return (
    // Remain in Home's content flow so the quote cannot cover the heading or
    // primary actions on either viewport. Quiet Apple hairline pill (zero rainbow border).
    <div
      data-daily-reminder="v1"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="relative mt-2 flex w-full justify-center px-3 sm:px-6 lg:px-8 xl:px-10"
    >
      <div
        className="fly-in-drop motion-reduce:animate-none! pmd-surface-card pointer-events-auto relative mx-auto w-full max-w-7xl overflow-hidden has-[details[open]]:min-h-[100px]"
        style={{
          animation: 'fly-in-drop 0.55s var(--ease-apple) both',
          borderRadius: '16px',
        }}
      >
        <button
          type="button"
          data-pmd-native="true"
          onClick={dismiss}
          aria-label="Dismiss"
          className="absolute right-1.5 top-0.5 z-10 grid h-11 w-11 cursor-pointer place-items-center rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--text-tertiary)' }}
        >
          <IconX size={13} />
        </button>

        <details onToggle={(event) => setExpanded(event.currentTarget.open)} className="relative px-4 pr-12">
          <summary
            className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-xs font-semibold sm:text-sm"
            style={{ color: 'var(--text-primary)' }}
          >
            <IconFlame size={15} className="shrink-0 text-amber-500" aria-hidden="true" />
            <span>Daily quote</span>
            <span className="hidden text-xs font-normal text-slate-400 dark:text-slate-500 sm:inline">· Tap to read today&rsquo;s reflection</span>
          </summary>
          <div className="pb-3.5">
            <p
              className="text-xs leading-relaxed sm:text-sm"
              style={{
                color: 'var(--text-primary)',
                display: '-webkit-box',
                WebkitLineClamp: 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              “{quote.quote}”
            </p>
            <p className="mt-1.5 text-xs" style={{ color: 'var(--text-tertiary)' }}>
              — {quote.source}
            </p>
          </div>
        </details>
      </div>
    </div>
  )
}

export default DailyQuoteBanner
