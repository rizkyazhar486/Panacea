import { useEffect, useState } from 'react'
import { daftarTertahan, isiTerbaca, kirimTertahan, peringatanKirim, type DataServer } from '../../domains/offline-care/model/heldClinicalNote'
import { PERISTIWA_SINKRON, type JenisOperasi, type OperasiKlinis, type TerimaBalasan } from '../../lib/antreanKlinis'
import { api, kirimDalamSesi, type ClinicalData } from '../../lib/api'
import { penyimpanSesiIni } from '../../lib/governance/penjagaPenyimpananRs'
import { kabarSinkron, kirimOperasiKlinis, kurasSinkronKlinis, rekamBalasan, terimaSesiIni, useStore } from '../../lib/store'

/** Penulis mengirim sendiri satu tulisannya yang tertahan, setelah membacanya lagi. Yang menunggunya lalu ikut dikuras. */
export async function kirimCatatanTertahan(akun: string, opId: string, terima?: TerimaBalasan) {
  const hasil = await kirimTertahan(penyimpanSesiIni(localStorage), opId, kirimDalamSesi(akun, kirimOperasiKlinis), terimaSesiIni(terima), akun)
  if (hasil === 'terkirim') await kurasSinkronKlinis(akun, terima)
  kabarSinkron()
  return hasil
}
/** Data klinis terbaru di server, hanya setelah server memastikan sesi ini milik `akun`. */
export const dataServerPenulis = (akun: string): Promise<ClinicalData> => kirimDalamSesi(akun, () => api.clinical())(undefined)

const JENIS: Record<JenisOperasi, string> = { patient: 'New patient', vital: 'Vital signs', supportive: 'Test result', record: 'Clinical note', education: 'Education sheet' }
const tombol = 'min-h-[44px] rounded-lg border px-3 text-[12px] font-black disabled:opacity-50'
const waktu = (t: string) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? 'time unknown' : d.toLocaleString() }

/** Tulisan tertahan milik akun yang sedang masuk: dibaca ulang dulu, lalu dikirim sendiri oleh penulisnya, satu per satu. */
export function CatatanTertahan({ akun }: { akun: string }) {
  const { state, terapkanRekamServer } = useStore()
  const [server, setServer] = useState<DataServer | null>(null)
  const [pesan, setPesan] = useState<string | null>(null)
  const [memuat, setMemuat] = useState(false)
  const [dibuka, setDibuka] = useState<string | null>(null)
  const [daftar, setDaftar] = useState(() => daftarTertahan(localStorage, akun))
  useEffect(() => {
    const segarkan = () => setDaftar(daftarTertahan(localStorage, akun))
    window.addEventListener(PERISTIWA_SINKRON, segarkan)
    return () => window.removeEventListener(PERISTIWA_SINKRON, segarkan)
  }, [akun])

  // Isi baru tampil setelah server memastikan sesi ini milik penulisnya; versi server diambil lagi tiap kali sebuah catatan dibuka.
  const buka = async (opId: string | null) => {
    setMemuat(true); setPesan(null)
    try { setServer(await dataServerPenulis(akun)); setDibuka(opId) } catch {
      setServer(null); setDibuka(null)
      setPesan('Connect and sign in again to verify it is you. Your notes stay on this device.')
    } finally { setMemuat(false) }
  }
  const kirim = async (op: OperasiKlinis) => {
    setMemuat(true); setPesan(null)
    try {
      const hasil = await kirimCatatanTertahan(akun, op.opId, (o, balasan) => { const r = rekamBalasan(o, balasan); if (r) terapkanRekamServer(r) })
      setPesan(hasil === 'terkirim' ? 'Sent. The server confirmed your note.'
        : hasil === 'ditolak' ? 'The server refused this note. It stays on this device.'
          : 'Not sent. The note stays on this device; try again when the connection is back.')
      if (hasil === 'terkirim') setDibuka(null)
    } finally { setMemuat(false) }
  }

  return (
    <div className="mt-1 space-y-2" data-held-notes>
      {pesan && <p>{pesan}</p>}
      {!server ? <button type="button" disabled={memuat} onClick={() => void buka(null)} className={tombol}>{memuat ? 'Checking…' : 'Read held notes'}</button> : <ul className="space-y-2">
        {daftar.map(({ op, bisaDikirim }) => (
          <li key={op.opId} className="rounded-lg border p-2">
            <p>{JENIS[op.jenis]} · {state.patients.find((p) => p.id === op.patientId)?.name ?? op.patientId} · {waktu(op.dibuat)}</p>
            {op.ditolak && !op.digantikan && <p>The server refused this earlier. Check it before you send it again.</p>}
            {dibuka !== op.opId ? (
              <button type="button" disabled={memuat} onClick={() => void buka(op.opId)} className={`${tombol} mt-1`}>Read</button>
            ) : (
              <>
                <dl className="mt-1 max-h-72 overflow-y-auto font-medium">
                  {isiTerbaca(op.payload).map((b, i) => <div key={i} className="py-0.5"><dt className="font-black">{b.label}</dt><dd className="whitespace-pre-wrap break-words">{b.nilai}</dd></div>)}
                </dl>
                {op.digantikan ? <p>You sent a later version. This one is kept for reading only.</p>
                  : !bisaDikirim ? <p>Send your earlier change for this patient first.</p>
                    : <>
                      {peringatanKirim(op, server).map((t) => <p key={t}>{t}</p>)}
                      <button type="button" disabled={memuat} onClick={() => void kirim(op)} className={`${tombol} mt-1`}>I have read this, send it</button>
                    </>}
              </>
            )}
          </li>
        ))}
      </ul>}
    </div>
  )
}
