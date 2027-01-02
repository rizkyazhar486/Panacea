// Pengaturan > Privasi: salinan data dari server, penarikan persetujuan data kesehatan, dan hapus akun (E4).
// Layar hanya menampilkan keadaan yang dijawab server; tidak ada tanggal atau jumlah yang dihitung di sini.
import { useCallback, useEffect, useState } from 'react'
import { api, backendEnabled, type AccountDataStatus } from '../../lib/api'
import type { Lang } from '../../lib/i18n'

const TEKS = {
  id: {
    judul: 'Data dan akun saya', simpan: 'Data Anda disimpan selamanya, kecuali Anda memilih lain di bawah ini.', muat: 'Memuat status data…', gagal: 'Status data belum dapat dimuat. Coba lagi.', cobaLagi: 'Coba lagi', galat: 'Permintaan gagal. Tidak ada yang berubah.',
    unduh: 'Unduh data saya', unduhKet: 'Berkas JSON dari server: profil, catatan kesehatan, rekam yang boleh Anda lihat, pos, dan transaksi.', terunduh: 'Data Anda terunduh.',
    izin: 'Data kesehatan mandiri', izinKet: 'Bila persetujuan ditarik, kiriman perangkat dan akses dokter ke riwayat lab pribadi berhenti saat itu juga.', izinHapus: (h: number) => ` Data yang tersimpan dihapus setelah ${h} hari.`,
    tarik: 'Tarik persetujuan', pulih: 'Beri persetujuan lagi', ditarik: (t: string) => `Persetujuan sudah ditarik. Data dihapus pada ${t}.`, sudahHapus: 'Persetujuan sudah ditarik dan datanya sudah dihapus dari server.',
    hapus: 'Hapus akun', hapusKet: (h: number) => `Akun dan data non-klinis dihapus setelah ${h} hari. Sebelum itu Anda dapat membatalkannya. Setelah dihapus, saldo tidak dapat dipakai lagi.`,
    tahan: 'Rekam medis, catatan keuangan, dan jejak audit tidak ikut dihapus.', dijadwal: (t: string) => `Akun dijadwalkan dihapus pada ${t}.`, batal: 'Batalkan penghapusan',
    ketik: 'Ketik HAPUS untuk melanjutkan', lanjut: 'Kirim permintaan', tutup: 'Tidak jadi',
    ditarikTahan: (t: string) => `Persetujuan ditarik pada ${t}. Kiriman data baru sudah berhenti.`, hapusTahan: 'Permintaan Anda dicatat dan dapat dibatalkan.',
    dimintaTahan: (t: string) => `Permintaan hapus akun dicatat pada ${t}.`, belum: 'Penghapusan otomatis belum berjalan: aturannya masih menunggu persetujuan hukum. Data Anda masih tersimpan.',
    owner: 'Akun pemilik platform tidak dapat dihapus dari sini.', institusi: 'Akun ini dikelola oleh institusi Anda. Hubungi administratornya.',
  },
  en: {
    judul: 'My data and account', simpan: 'Your data is kept forever unless you choose otherwise below.', muat: 'Loading data status…', gagal: 'Data status could not be loaded. Try again.', cobaLagi: 'Try again', galat: 'The request failed. Nothing was changed.',
    unduh: 'Download my data', unduhKet: 'A JSON file from the server: profile, health entries, records you may view, posts and transactions.', terunduh: 'Your data was downloaded.',
    izin: 'Self-recorded health data', izinKet: "If you withdraw consent, device uploads and doctors' access to your personal lab history stop at once.", izinHapus: (h: number) => ` Stored data is deleted after ${h} days.`,
    tarik: 'Withdraw consent', pulih: 'Give consent again', ditarik: (t: string) => `Consent withdrawn. Data will be deleted on ${t}.`, sudahHapus: 'Consent withdrawn, and the data has been deleted from the server.',
    hapus: 'Delete account', hapusKet: (h: number) => `Your account and non-clinical data are deleted after ${h} days. You can cancel before then. After deletion the balance can no longer be used.`,
    tahan: 'Medical records, financial records and the audit trail are not deleted.', dijadwal: (t: string) => `Account deletion is scheduled for ${t}.`, batal: 'Cancel deletion',
    ketik: 'Type HAPUS to continue', lanjut: 'Send request', tutup: 'Keep my account',
    ditarikTahan: (t: string) => `Consent was withdrawn on ${t}. New data is no longer accepted.`, hapusTahan: 'Your request is recorded and can be cancelled.',
    dimintaTahan: (t: string) => `Account deletion was requested on ${t}.`, belum: 'Automatic deletion is not running yet: its rules still await legal approval. Your data is still stored.',
    owner: 'The platform owner account cannot be deleted from here.', institusi: 'This account is managed by your institution. Contact its administrator.',
  },
}
const TOMBOL = 'min-h-[44px] cursor-pointer rounded-xl border px-3.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50'
const NETRAL = `${TOMBOL} border-black/[0.08] bg-white text-slate-800 hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.07] dark:text-slate-100 dark:hover:bg-white/12`
const BAHAYA = `${TOMBOL} border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20`
const KOTAK = 'space-y-2.5 rounded-2xl border border-black/[0.06] bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.03]'
const JUDUL = 'text-[14px] font-medium text-slate-900 dark:text-white'
const KET = 'text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300'

function unduhJson(isi: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(isi, null, 2)], { type: 'application/json' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `panaceamed-data-${new Date().toISOString().slice(0, 10)}.json` })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function AccountDataCard({ lang }: { lang: Lang }) {
  const T = lang === 'id' ? TEKS.id : TEKS.en
  const [status, setStatus] = useState<AccountDataStatus | null>(null)
  const [gagal, setGagal] = useState(false)
  const [sibuk, setSibuk] = useState(false)
  const [pesan, setPesan] = useState('')
  const [tanya, setTanya] = useState(false)
  const [ketikan, setKetikan] = useState('')

  const muat = useCallback(() => {
    setGagal(false)
    api.accountData().then(setStatus).catch(() => setGagal(true))
  }, [])
  useEffect(() => { if (backendEnabled) muat() }, [muat])
  if (!backendEnabled) return null

  const jalankan = async (kerja: () => Promise<unknown>, selesai = '') => {
    setSibuk(true)
    setPesan('')
    try {
      await kerja()
      setPesan(selesai)
    } catch { setPesan(T.galat); setSibuk(false); return }
    // Aksi sudah berhasil; bila hanya pembacaan ulang yang gagal, tampilkan itu, bukan "tidak ada yang berubah".
    try { setStatus(await api.accountData()) } catch { setStatus(null); setGagal(true) }
    setSibuk(false)
  }
  const tanggal = (iso: string) => new Date(iso).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  if (!status) {
    return (
      <div className={KOTAK} data-testid="account-data">
        <p role="status" className={KET}>{gagal ? T.gagal : T.muat}</p>
        {gagal && <button type="button" data-pmd-native="true" className={NETRAL} onClick={muat}>{T.cobaLagi}</button>}
      </div>
    )
  }
  const izin = status.persetujuanKesehatanDitarik
  const aktif = status.penghapusanAktif
  const larangan = status.tidakDapatDihapusSendiri
  return (
    <div className="space-y-3" data-testid="account-data">
      <h3 className="text-[14px] font-semibold text-slate-900 dark:text-white">{T.judul}</h3>
      <p className={KET}>{T.simpan}</p>
      <div className={KOTAK}>
        <p className={KET}>{T.unduhKet}</p>
        <button type="button" data-pmd-native="true" disabled={sibuk} className={NETRAL} onClick={() => void jalankan(async () => unduhJson(await api.accountExport()), T.terunduh)}>{T.unduh}</button>
      </div>
      <div className={KOTAK}>
        <p className={JUDUL}>{T.izin}</p>
        <p className={KET}>{izin ? (izin.dijalankanPada ? T.sudahHapus : aktif ? T.ditarik(tanggal(izin.jatuhTempo)) : T.ditarikTahan(tanggal(izin.dimintaPada))) : `${T.izinKet}${aktif ? T.izinHapus(status.masaTungguHari) : ''}`}</p>
        {!aktif && izin && <p className={KET}>{T.belum}</p>}
        <button type="button" data-pmd-native="true" disabled={sibuk} className={NETRAL} onClick={() => void jalankan(izin ? api.restoreHealthConsent : api.withdrawHealthConsent)}>{izin ? T.pulih : T.tarik}</button>
      </div>
      <div className={KOTAK}>
        <p className={JUDUL}>{T.hapus}</p>
        <p className={KET}>{larangan ? (larangan === 'owner_account' ? T.owner : T.institusi) : status.hapusAkun ? (aktif ? T.dijadwal(tanggal(status.hapusAkun.jatuhTempo)) : T.dimintaTahan(tanggal(status.hapusAkun.dimintaPada))) : aktif ? T.hapusKet(status.masaTungguHari) : T.hapusTahan}</p>
        {!larangan && !aktif && <p className={KET}>{T.belum}</p>}
        {!larangan && aktif && <p className={KET}>{T.tahan}</p>}
        {!larangan && status.hapusAkun && <button type="button" data-pmd-native="true" disabled={sibuk} className={NETRAL} onClick={() => void jalankan(api.cancelAccountDeletion)}>{T.batal}</button>}
        {!larangan && !status.hapusAkun && !tanya && <button type="button" data-pmd-native="true" disabled={sibuk} className={BAHAYA} onClick={() => setTanya(true)}>{T.hapus}</button>}
        {!larangan && !status.hapusAkun && tanya && (
          <div className="space-y-2.5">
            <label className="block space-y-1.5">
              <span className={KET}>{T.ketik}</span>
              <input value={ketikan} onChange={(e) => setKetikan(e.target.value)} autoComplete="off" autoCapitalize="characters" className="min-h-[44px] w-full rounded-xl border border-black/[0.08] bg-white px-3.5 text-[16px] text-slate-900 dark:border-white/12 dark:bg-white/[0.04] dark:text-white" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" data-pmd-native="true" disabled={sibuk || ketikan.trim() !== 'HAPUS'} className={BAHAYA} onClick={() => void jalankan(async () => { await api.requestAccountDeletion(); setTanya(false); setKetikan('') })}>{T.lanjut}</button>
              <button type="button" data-pmd-native="true" className={NETRAL} onClick={() => { setTanya(false); setKetikan('') }}>{T.tutup}</button>
            </div>
          </div>
        )}
      </div>
      {pesan && <p role="status" className={KET}>{pesan}</p>}
    </div>
  )
}
