import { useState } from 'react'
import { draftTotal } from '../../domains/clinical/visualConsultation'

export function InstitutionalQuote() {
  const [seats, setSeats] = useState('')
  const [months, setMonths] = useState('')
  const [price, setPrice] = useState('')
  const total = draftTotal(seats, months, price)

  function download() {
    if (total === null) return
    const lines = [
      'PanaceaMed | DRAF TAGIHAN INSTITUSI | BUKAN BUKTI PEMBAYARAN',
      'Layanan: Edukasi visual jantung koroner',
      'Institusi: ____________________    Nomor tagihan: ____________________',
      'Masa layanan: ____________________    Jatuh tempo: ____________________',
      seats + ' lisensi × ' + months + ' bulan × Rp' + price + ' per lisensi per bulan',
      'Subtotal sebelum pajak: Rp' + total.toLocaleString('id-ID'),
      'Belum diterbitkan. Bagian keuangan harus memeriksa kontrak, pajak dan rekening resmi.',
      'Cocokkan pembayaran dengan mutasi bank dan nomor tagihan sebelum aktivasi terpisah.',
    ]
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }))
    link.download = 'panaceamed-draf-institusi.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  return (
    <details className="border-t border-white/20 pt-4">
      <summary className="cursor-pointer font-semibold">Institusi · Siapkan draf tagihan</summary>
      <p className="my-3">Gunakan tarif sesuai penawaran yang disetujui; draf ini tidak menagih, mencatat pendapatan atau memberi akses.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {([['Lisensi', seats, setSeats], ['Bulan', months, setMonths], ['Rp per lisensi/bulan', price, setPrice]] as const)
          .map(([label, value, update]) => (
            <label key={label}>{label}
              <input inputMode="numeric" className="mt-1 block min-h-11 w-full rounded-lg bg-white p-2 text-black"
                value={value} onChange={e => update(e.target.value)} />
            </label>
          ))}
      </div>
      <p aria-live="polite" className="my-3">{total === null ? 'Masukkan bilangan bulat positif tanpa pemisah.' : 'Subtotal sebelum pajak Rp' + total.toLocaleString('id-ID')}</p>
      <button type="button" disabled={total === null} onClick={download} className="min-h-11 rounded-lg border px-4 disabled:opacity-50">Unduh draf (.txt)</button>
    </details>
  )
}
