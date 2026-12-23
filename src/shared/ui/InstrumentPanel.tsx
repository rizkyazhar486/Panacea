/**
 * @file InstrumentPanel.tsx
 * @description One shared "today instrument" panel: a signal ring plus a grid of readings.
 *
 * Satu sumber kebenaran untuk bahasa visual instrumen Panacea. Home dan Body Exposure
 * memproyeksikan state manusia yang sama, jadi keduanya harus terbaca sama persis —
 * bukan dua tiruan yang pelan-pelan melenceng.
 *
 * Murni presentasi: tanpa store, tanpa fetch, tanpa Date.now(). Pemanggil menyiapkan
 * nilai yang sudah diformat; "—" berarti belum terekam dan tidak pernah ditebak.
 * Kelasnya (`panacea-instrument-*`, `panacea-signal-*`) hidup di src/styles/home-*.css
 * dan disajikan global lewat /home-styles.css.
 */

import type { CSSProperties, ReactNode } from 'react'

/** Satu pembacaan yang sudah diformat. `value` '—' berarti sinyal belum terekam. */
export type InstrumentReading = {
  /** Kunci stabil; juga memilih warna segmen cincin lewat `data-signal` di CSS Home. */
  readonly key: string
  readonly label: string
  /** Sudah diformat oleh pemanggil. Gunakan '—' untuk data yang tidak ada. */
  readonly value: string
  readonly unit?: string
  readonly icon?: ReactNode
  /** Warna segmen eksplisit untuk kunci di luar palet Home. */
  readonly tone?: string
}

export type InstrumentPanelProps = {
  readonly ariaLabel: string
  /** Baris kiri kepala panel: tanggal, eyebrow, atau penanda provenance. */
  readonly eyebrow?: ReactNode
  /** Baris kanan kepala panel: satu aksi atau status. */
  readonly headAction?: ReactNode
  /** Catatan satu baris di bawah kepala (status koneksi, hasil pemulihan). */
  readonly notice?: ReactNode
  /** Pembacaan besar di dalam cincin. */
  readonly primary: InstrumentReading
  /** Pembacaan pendamping di grid kanan. */
  readonly secondary: readonly InstrumentReading[]
  /** Teks kecil di bawah nilai cincin, mis. "2/4 signals". */
  readonly ringMeta?: ReactNode
  /** Tambahan di dalam cincin (chip posisi mingguan). */
  readonly ringExtra?: ReactNode
  /** Lapisan dekoratif di dasar cincin (micro trend). */
  readonly ringTrend?: ReactNode
  /** Tambahan di dalam tiap ubin pembacaan. */
  readonly readingExtra?: (reading: InstrumentReading) => ReactNode
  /** Sel terakhir grid: satu aksi utama atau pintasan. */
  readonly trailing?: ReactNode
  /** Blok di bawah rail, mis. satu baris tautan kedalaman. */
  readonly footer?: ReactNode
  /**
   * Membuka detail satu pembacaan. Tanpa ini ubin dirender non-interaktif,
   * sehingga tidak pernah ada tombol mati pada permukaan yang tak punya riwayat.
   */
  readonly onOpenReading?: (reading: InstrumentReading, origin: HTMLElement) => void
  /** Label aksesibilitas ubin; dipakai hanya bila `onOpenReading` ada. */
  readonly describeReading?: (reading: InstrumentReading) => string
  /** Penanda data-atribut milik permukaan pemanggil. */
  readonly markers?: Readonly<Record<string, string>>
  readonly className?: string
  readonly style?: CSSProperties
}

const tileButton: CSSProperties = { font: 'inherit', textAlign: 'left', cursor: 'pointer', width: '100%' }

function segmentStyle(reading: InstrumentReading): CSSProperties | undefined {
  return reading.tone ? { color: reading.tone, stroke: 'currentColor' } : undefined
}

function ReadingBody({ reading, extra }: { readonly reading: InstrumentReading; readonly extra?: ReactNode }) {
  return (
    <span className="panacea-instrument-mini-main" style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
      <span className="panacea-instrument-mini-label">
        {reading.icon}
        {reading.label}
      </span>
      <span className="panacea-instrument-mini-value">
        <span>{reading.value}</span>
        {reading.unit && reading.value !== '—' ? <span className="panacea-instrument-unit">{reading.unit}</span> : null}
      </span>
      {extra}
    </span>
  )
}

export function InstrumentPanel({
  ariaLabel,
  eyebrow,
  headAction,
  notice,
  primary,
  secondary,
  ringMeta,
  ringExtra,
  ringTrend,
  readingExtra,
  trailing,
  footer,
  onOpenReading,
  describeReading,
  markers,
  className,
  style,
}: InstrumentPanelProps) {
  const all = [primary, ...secondary]

  return (
    <section
      {...markers}
      className={`panacea-instrument-strip flex flex-1 flex-col justify-between${className ? ` ${className}` : ''}`}
      style={style}
      aria-label={ariaLabel}
    >
      {(eyebrow || headAction) && (
        <div className="panacea-instrument-head">
          <div className="flex items-center gap-2">{eyebrow}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{headAction}</div>
        </div>
      )}
      {notice}

      <div className="panacea-instrument-rail flex-1">
        {onOpenReading ? (
          <button
            type="button"
            onClick={(event) => onOpenReading(primary, event.currentTarget)}
            className="panacea-signal-ring h-full"
            style={tileButton}
            aria-label={describeReading?.(primary) ?? ariaLabel}
          >
            <SignalRing readings={all} primary={primary} meta={ringMeta} extra={ringExtra} trend={ringTrend} />
          </button>
        ) : (
          <div className="panacea-signal-ring h-full">
            <SignalRing readings={all} primary={primary} meta={ringMeta} extra={ringExtra} trend={ringTrend} />
          </div>
        )}

        <div className="panacea-instrument-grid h-full">
          {secondary.map((reading) =>
            onOpenReading ? (
              <button
                key={reading.key}
                type="button"
                onClick={(event) => onOpenReading(reading, event.currentTarget)}
                className="panacea-instrument-mini h-full"
                style={tileButton}
                aria-label={describeReading?.(reading) ?? `${reading.label} ${reading.value}`}
              >
                <ReadingBody reading={reading} extra={readingExtra?.(reading)} />
              </button>
            ) : (
              <div key={reading.key} className="panacea-instrument-mini h-full">
                <ReadingBody reading={reading} extra={readingExtra?.(reading)} />
              </div>
            ),
          )}
          {trailing}
        </div>
      </div>
      {footer}
    </section>
  )
}

function SignalRing({
  readings,
  primary,
  meta,
  extra,
  trend,
}: {
  readonly readings: readonly InstrumentReading[]
  readonly primary: InstrumentReading
  readonly meta?: ReactNode
  readonly extra?: ReactNode
  readonly trend?: ReactNode
}) {
  const span = readings.length > 0 ? 100 / readings.length : 100
  const arc = Math.max(span - 7, 6)
  return (
    <>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="panacea-signal-ring-track" cx="60" cy="60" r="48" />
        {readings.map((reading, index) => (
          <circle
            key={reading.key}
            className="panacea-signal-segment"
            data-signal={reading.key}
            data-available={reading.value !== '—' ? 'true' : 'false'}
            style={segmentStyle(reading)}
            cx="60"
            cy="60"
            r="48"
            pathLength="100"
            strokeDasharray={`${arc} ${100 - arc}`}
            strokeDashoffset={-(index * span)}
          />
        ))}
      </svg>
      <span className="panacea-signal-ring-copy">
        <span className="panacea-signal-ring-kicker">{primary.label}</span>
        <span className="panacea-signal-ring-value">{primary.value}</span>
        {meta ? <span className="panacea-signal-ring-meta">{meta}</span> : null}
        {extra}
      </span>
      {trend}
    </>
  )
}

export default InstrumentPanel
