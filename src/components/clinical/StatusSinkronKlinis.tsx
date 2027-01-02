import { useEffect, useState } from 'react'
import type { AkunPengirim } from '../../lib/antreanKlinis'
import { bacaGalat, catatGalat, PERISTIWA_SINKRON, ringkasAntrean } from '../../lib/antreanKlinis'
import { hitungAntreanLama, modeRumahSakit } from '../../lib/governance/transkripKlinisBrowser'
import { kurasSinkronKlinis, useStore } from '../../lib/store'
import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'
import { CatatanTertahan } from './CatatanTertahan'

// Status sinkron catatan klinis: tidak pernah diam. Tampil hanya bila ada yang
// tertunda (belum di server) atau ditolak server; selain itu tidak memakan tempat.
export function StatusSinkronKlinis() {
  const { account } = useStore()
  const akun = account?.id ? { id: account.id, email: account.email } : null
  return <StatusSinkronAkun key={akun?.id ?? 'none'} akun={akun} />
}

function StatusSinkronAkun({ akun }: { akun: AkunPengirim | null }) {
  const baca = () => {
    const galat = bacaGalat(localStorage)
    return { ...ringkasAntrean(localStorage, akun), galat: galat?.akun && galat.akun === akun?.id ? galat : null, lama: hitungAntreanLama() }
  }
  const [s, setS] = useState(baca)
  useEffect(() => {
    const segarkan = () => setS(baca())
    segarkan()
    window.addEventListener(PERISTIWA_SINKRON, segarkan)
    window.addEventListener('online', segarkan)
    return () => { window.removeEventListener(PERISTIWA_SINKRON, segarkan); window.removeEventListener('online', segarkan) }
  }, [akun?.id])
  if (!s.milik && !s.akunLain && !s.karantina && !s.tinjau && !s.digantikan && !s.galat && !s.lama) return null
  const perubahan = (n: number) => `${n} clinical change${n > 1 ? 's' : ''}`
  const tombol = 'min-h-9 rounded-lg border px-2.5 text-[11px] font-black'
  return (
    <div role="status" data-clinical-sync={s.galat?.status === 'confirmed_cleanup' || s.tinjau ? 'review-required' : s.galat?.status === 'local_unsaved' ? 'unsaved' : s.galat ? 'refused' : 'pending'}
      className={`rounded-xl border px-3 py-2 text-[12px] font-bold ${s.galat ? 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200' : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'}`}>
      <BatasKlaimKesehatan permukaan="clinical.sync-status" />
      {s.milik > 0 && <p>{perubahan(s.milik)} {s.milik > 1 ? 'are' : 'is'} {modeRumahSakit() ? 'not on the server yet and only held in this tab. Keep it open until sent.' : 'saved on this device and not yet on the server.'}</p>}
      {s.karantina > 0 && <p>{perubahan(s.karantina)} on this device {s.karantina > 1 ? 'have' : 'has'} no verified author. {s.karantina > 1 ? 'They stay' : 'It stays'} on this device and will not be sent.</p>}
      {s.akunLain > 0 && <p>{perubahan(s.akunLain)} from another account {modeRumahSakit() ? 'cannot be sent from this session and will be lost when this tab closes.' : 'cannot be sent from this session.'}</p>}
      {s.lama > 0 && <p>{s.lama} unsent clinical change{s.lama > 1 ? 's' : ''} from before hospital mode remain on this device. Ask hospital IT; nothing is sent automatically.</p>}
      {s.tinjau > 0 && <p>{perubahan(s.tinjau)} you wrote {s.tinjau > 1 ? 'have' : 'has'} not reached the server and will not be sent automatically. Read {s.tinjau > 1 ? 'each one' : 'it'} again, then send it yourself.</p>}
      {s.digantikan > 0 && <p>{s.digantikan} older version{s.digantikan > 1 ? 's' : ''} you replaced {s.digantikan > 1 ? 'are' : 'is'} kept on this device for reading.</p>}
      {s.galat && <p>{s.galat.pesan}</p>}
      {akun && s.tinjau + s.digantikan > 0 && <CatatanTertahan akun={akun.id} />}
      <div className="mt-1 flex gap-2">
        {s.milik > 0 && <button type="button" onClick={() => void kurasSinkronKlinis(akun?.id)} className={tombol}>Retry now</button>}
        {s.galat && <button type="button" onClick={() => { catatGalat(localStorage, null); setS(baca()) }} className={tombol}>Dismiss</button>}
      </div>
    </div>
  )
}
