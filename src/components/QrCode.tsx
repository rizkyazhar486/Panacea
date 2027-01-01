import { useEffect, useState } from 'react'
import { qrPath } from '../lib/clinical/visualConsultUi'

/** A scannable QR code. The drawing library loads only when a code is shown. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const [grid, setGrid] = useState<{ size: number; d: string } | null>(null)
  useEffect(() => {
    let live = true
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const qr = qrcode(0, 'M')
      qr.addData(text)
      qr.make()
      const size = qr.getModuleCount()
      if (live) setGrid({ size, d: qrPath((r, c) => qr.isDark(r, c), size) })
    })
    return () => { live = false }
  }, [text])
  if (!grid) return <div className="h-40 w-40 rounded-xl bg-white/10" aria-hidden="true" />
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`-2 -2 ${grid.size + 4} ${grid.size + 4}`}
      className="h-40 w-40 rounded-xl"
      shapeRendering="crispEdges"
    >
      {/* Drawn, not a bg-white class: dark mode recolours that class, and black on dark cannot be scanned. */}
      <rect x={-2} y={-2} width={grid.size + 4} height={grid.size + 4} fill="#fff" />
      <path d={grid.d} fill="#000" />
    </svg>
  )
}
