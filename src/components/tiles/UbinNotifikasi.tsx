import { useEffect, useState } from 'react'
import { api, backendEnabled } from '../../lib/api'
import { pushStatus, type PushStatus } from '../../lib/push'
import { DiagnosaNotifikasi } from '../DiagnosaNotifikasi'
import { SaklarNotifikasi } from '../SaklarNotifikasi'
import { muatSetelan, simpanSetelan } from '../../lib/adzan'
import { SearchableSelect } from '../ui/SearchableSelect'

// ─────────────────────────────────────────────────────────────────────────────
// Satu tempat untuk menyalakan pengingat: latihan harian, gol tim, dan adzan.
//
// KENAPA DI BERANDA, BUKAN HANYA DI PENGATURAN. Pengingat yang tidak pernah
// ditemukan sama saja dengan pengingat yang tidak ada. Tiga saklar ini yang
// paling sering ditanyakan, dan ketiganya sebelum ini terkubur di halaman
// pengaturan yang berbeda-beda.
//
// APA YANG SEBENARNYA TERJADI DI BALIK TIAP SAKLAR — ditulis apa adanya di
// widgetnya, karena janji notifikasi yang tidak ditepati lebih buruk daripada
// tidak menjanjikan apa pun:
//
//   · LATIHAN HARIAN dan GOL TIM dikirim oleh server lewat Web Push, jadi
//     keduanya sampai meski aplikasi ditutup — tetapi HANYA setelah izin
//     notifikasi diberikan dan langganan push terdaftar. Karena itu saklarnya
//     mati sendiri bila push belum menyala, bukan pura-pura menyala.
//   · ADZAN berbunyi dan bergetar DARI DALAM aplikasi, jadi ia hanya bekerja
//     selama halaman ini terbuka. Itu bukan kekurangan yang disembunyikan:
//     bunyi adzan yang dijadwalkan server akan berupa notifikasi biasa, bukan
//     lantunan, dan menamainya "adzan" berarti menjanjikan yang bukan-bukan.
//
// Jam pengingat latihan disimpan bersama SELISIH ZONA WAKTU perangkat, supaya
// pukul 17.00 berarti pukul lima sore di tempat pemakainya berada, bukan di
// tempat servernya berdiri.
// ─────────────────────────────────────────────────────────────────────────────

interface Setelan {
  notifLatihan?: boolean
  latihanHHMM?: string
  sportsNotif?: boolean
  notifSalat?: boolean
  salatLeadMin?: number
  salatKota?: string
  salatNegara?: string
  salatMetode?: number
  // Kategori mesin aturan — lihat server/src/aturanNotif.ts.
  notifPemulihan?: boolean
  notifLatihanPintar?: boolean
  notifVital?: boolean
  notifLingkungan?: boolean
  notifGizi?: boolean
  notifKebiasaan?: boolean
  notifKuota?: number
  notifSenyapMulai?: number
  notifSenyapSelesai?: number
}

/* Kategori notifikasi berbasis keadaan — bukan jam tetap seperti tiga saklar
   di atasnya. Isinya baru dikirim BILA syaratnya terpenuhi, dan yang
   menentukan syaratnya adalah data yang benar-benar masuk. Karena itu
   keterangannya menyebut contoh syarat, bukan menjanjikan notifikasi harian. */
const KATEGORI: { kunci: keyof Setelan; judul: string; contoh: string }[] = [
  { kunci: 'notifPemulihan', judul: 'Recovery & sleep', contoh: 'HRV or resting heart rate drifting, sleep debt piling up' },
  { kunci: 'notifLatihanPintar', judul: 'Training', contoh: 'three days without a session, weekly minutes short, steps behind' },
  { kunci: 'notifVital', judul: 'Vitals & prevention', contoh: 'high blood pressure, two nights of low saturation, data stopped arriving' },
  { kunci: 'notifLingkungan', judul: 'Air & UV', contoh: 'AQI above 80, or a peak UV index of 8 or more in your city' },
  { kunci: 'notifGizi', judul: 'Nutrition & caffeine', contoh: 'protein behind by late afternoon, late coffee, a long fasting window' },
  { kunci: 'notifKebiasaan', judul: 'Logging habits', contoh: 'several days with no daily note or food log' },
]

function jamDariMenit(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
function menitDariJam(v: string): number {
  const [h, m] = v.split(':').map(Number)
  return (Number.isFinite(h) ? h : 22) * 60 + (Number.isFinite(m) ? m : 0)
}

function Saklar({ nyala, onUbah, label }: { nyala: boolean; onUbah: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={nyala}
      aria-label={label}
      onClick={() => onUbah(!nyala)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition ${nyala ? 'bg-brand' : 'bg-neutral-300 dark:bg-white/20'}`}
    >
      <span
        className="absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all"
        style={{ left: nyala ? 18 : 2 }}
      />
    </button>
  )
}

function Baris({ judul, catatan, kanan }: { judul: string; catatan: string; kanan: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 py-2">
      <span className="min-w-0 flex-1">
        <span className="t-kecil block truncate font-bold text-ink dark:text-white">{judul}</span>
        <span className="t-mikro block truncate text-neutral-400">{catatan}</span>
      </span>
      {kanan}
    </div>
  )
}

export function UbinNotifikasi() {
  const [push, setPush] = useState<PushStatus>('disabled')
  const [setelan, setSetelan] = useState<Setelan>({})
  const [adzan, setAdzan] = useState(() => muatSetelan())
  const [galat, setGalat] = useState<string | null>(null)

  const muatSetelanServer = () => {
    if (!backendEnabled) return
    void api.getSettings()
      .then((s) => { setSetelan((s ?? {}) as Setelan); setGalat(null) })
      .catch(() => setGalat('Could not load reminder settings from the server.'))
  }

  useEffect(() => {
    void pushStatus().then(setPush)
    // Jawaban server yang tidak berbentuk seperti dugaan TIDAK BOLEH menjatuhkan
    // halaman. Sebelum penjaga ini, satu jawaban kosong dari server membuat
    // seluruh beranda berganti menjadi layar "Something went wrong" — dan yang
    // hilang bukan hanya widget pengingatnya, melainkan semuanya.
    muatSetelanServer()
  }, [])

  const simpanServer = async (patch: Setelan) => {
    let sebelumnya: Setelan = {}
    setSetelan((s) => { sebelumnya = s; return { ...s, ...patch } })
    if (!backendEnabled) return
    try {
      // Selisih zona waktu ikut disimpan setiap kali, bukan sekali saat
      // mendaftar: orang berpindah zona waktu, dan pengingat pukul 17.00 yang
      // berbunyi pukul 20.00 sesudah terbang adalah pengingat yang rusak.
      await api.saveSettings({ ...patch, tzOffsetMin: -new Date().getTimezoneOffset() })
      setGalat(null)
    } catch {
      setSetelan(sebelumnya)
      setGalat('Could not save reminder change — previous setting restored.')
    }
  }

  const pushNyala = push === 'enabled'

  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="t-kecil font-black uppercase tracking-wide text-neutral-500">Reminders</h2>
      </div>

      <div className="kaca rounded-3xl px-3 py-1">
        {/* Keadaan push disebut lebih dahulu, karena dua saklar di bawahnya
            bergantung padanya. Menaruhnya di bawah membuat orang menyalakan
            saklar yang tidak akan pernah berbunyi. */}
        {/* Satu tombol yang mengerjakan KETIGA langkahnya sekaligus — izin,
            langganan, dan jenis pengingat bawaan. Sebelum ini langkah ketiga
            tidak pernah disebutkan, dan yang melewatkannya mendapat lencana
            hijau beserta kesunyian. */}
        {!pushNyala && (
          <div className="py-2">
            <SaklarNotifikasi onSelesai={() => { void pushStatus().then(setPush); muatSetelanServer() }} />
          </div>
        )}
        {galat && (
          <p role="alert" className="t-mikro py-1.5 font-semibold text-amber-700 dark:text-amber-300">
            {galat}
          </p>
        )}

        <div className="border-t border-neutral-100 dark:border-white/10">
          <Baris
            judul="Daily training"
            catatan={pushNyala ? 'Sent by the server — it arrives even with the app closed' : 'Turn notifications on first'}
            kanan={
              <span className="flex shrink-0 items-center gap-2">
                <input
                  type="time"
                  value={setelan.latihanHHMM ?? '17:00'}
                  onChange={(e) => void simpanServer({ latihanHHMM: e.target.value })}
                  aria-label="Training reminder time"
                  className="t-kecil rounded-lg border border-neutral-200 bg-transparent px-1.5 py-1 tabular-nums text-ink dark:border-white/12 dark:text-white"
                />
                <Saklar
                  label="Daily training reminder"
                  nyala={!!setelan.notifLatihan && pushNyala}
                  onUbah={(v) => void simpanServer({ notifLatihan: v, latihanHHMM: setelan.latihanHHMM ?? '17:00' })}
                />
              </span>
            }
          />
        </div>

        <div className="border-t border-neutral-100 dark:border-white/10">
          <Baris
            judul="Goals from the teams you starred"
            catatan={pushNyala ? 'Goals and full-time, checked by the server every 90 seconds' : 'Turn notifications on first'}
            kanan={
              <Saklar
                label="Team goal alerts"
                nyala={setelan.sportsNotif !== false && pushNyala}
                onUbah={(v) => void simpanServer({ sportsNotif: v })}
              />
            }
          />
        </div>

        {/* Pengingat SEBELUM waktu salat, dikirim server — beda benda dengan
            baris Adzan di bawahnya, dan bedanya disebut supaya tidak dikira
            saklar yang sama. Yang ini sampai walau aplikasi ditutup, tetapi
            berupa notifikasi biasa; yang di bawah berbunyi dan bergetar,
            tetapi hanya selama aplikasi terbuka. */}
        <div className="border-t border-neutral-100 dark:border-white/10">
          <Baris
            judul="Shortly before the prayer time"
            catatan={pushNyala ? `${setelan.salatLeadMin ?? 5} menit sebelumnya · ${setelan.salatKota ?? adzan.kota}` : 'Turn notifications on first'}
            kanan={
              <span className="flex shrink-0 items-center gap-2">
                <SearchableSelect
                  value={String(setelan.salatLeadMin ?? 5)}
                  onChange={(e) => void simpanServer({ salatLeadMin: Number(e.target.value), salatKota: adzan.kota, salatNegara: adzan.negara, salatMetode: adzan.metode } as Setelan)}
                  aria-label="How many minutes before the prayer time"
                  className="t-kecil rounded-lg border border-neutral-200 bg-transparent px-1.5 py-1 tabular-nums text-ink dark:border-white/12 dark:text-white"
                >
                  {[0, 2, 5, 10, 15].map((m) => (
                    <option key={m} value={m}>{m === 0 ? 'tepat' : `${m} mnt`}</option>
                  ))}
                </SearchableSelect>
                <Saklar
                  label="Pre-prayer reminder"
                  nyala={!!setelan.notifSalat && pushNyala}
                  onUbah={(v) => void simpanServer({
                    notifSalat: v,
                    salatLeadMin: setelan.salatLeadMin ?? 5,
                    salatKota: adzan.kota,
                    salatNegara: adzan.negara,
                    salatMetode: adzan.metode,
                  } as Setelan)}
                />
              </span>
            }
          />
        </div>

        <div className="border-t border-neutral-100 dark:border-white/10">
          <Baris
            judul="Adhan"
            catatan={adzan.aktif ? `Sound${adzan.getar ? ' + vibrate' : ''} · only while the app is open` : 'In-app sound · off'}
            kanan={
              <span className="flex shrink-0 items-center gap-2">
                {adzan.aktif && (
                  <button
                    onClick={() => { const b = { ...adzan, getar: !adzan.getar }; setAdzan(b); simpanSetelan(b) }}
                    aria-label="Vibrate at the adhan"
                    aria-pressed={adzan.getar}
                    className={`t-mikro min-h-[40px] rounded-lg px-2 font-black ${
                      adzan.getar ? 'bg-brand/15 text-brand-dark dark:text-brand' : 'text-neutral-400'
                    }`}
                  >
                    Getar
                  </button>
                )}
                <Saklar
                  label="Adhan reminder"
                  nyala={adzan.aktif}
                  onUbah={(v) => { const b = { ...adzan, aktif: v }; setAdzan(b); simpanSetelan(b) }}
                />
              </span>
            }
          />
        </div>

        {/* ── Notifikasi berbasis keadaan ─────────────────────────────────
            Tiga saklar di atas berbunyi pada JAM yang ditentukan; yang di
            bawah ini hanya berbunyi bila SYARATNYA terpenuhi. Bedanya
            disebut karena harapan yang salah adalah cara tercepat membuat
            orang mematikan seluruh notifikasi. */}
        <div className="border-t border-neutral-100 pt-2 dark:border-white/10">
          <p className="t-mikro pb-1 font-black uppercase tracking-wide text-neutral-500">Condition-based</p>
          {KATEGORI.map((c) => (
            <div key={String(c.kunci)} className="border-t border-neutral-100 first:border-t-0 dark:border-white/10">
              <Baris
                judul={c.judul}
                catatan={pushNyala ? c.contoh : 'Turn notifications on first'}
                kanan={
                  <Saklar
                    label={c.judul}
                    nyala={!!setelan[c.kunci] && pushNyala}
                    onUbah={(v) => void simpanServer({ [c.kunci]: v } as Setelan)}
                  />
                }
              />
            </div>
          ))}

          {/* KUOTA DAN JAM SENYAP ADA DI SINI, bukan tersembunyi di
              pengaturan: keduanya yang menentukan apakah aplikasi ini masih
              boleh menyela hidup orang besok. */}
          <div className="flex items-center gap-2 border-t border-neutral-100 py-2 dark:border-white/10">
            <span className="min-w-0 flex-1">
              <span className="t-kecil block truncate font-bold text-ink dark:text-white">At most per day</span>
              <span className="t-mikro block truncate text-neutral-400">Once the quota is used up, the rest wait until tomorrow</span>
            </span>
            <SearchableSelect
              value={String(setelan.notifKuota ?? 6)}
              onChange={(e) => void simpanServer({ notifKuota: Number(e.target.value) })}
              aria-label="Daily notification quota"
              className="t-kecil shrink-0 rounded-lg border border-neutral-200 bg-transparent px-1.5 py-1 tabular-nums text-ink dark:border-white/12 dark:text-white"
            >
              {[2, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n}</option>)}
            </SearchableSelect>
          </div>

          <div className="flex items-center gap-2 border-t border-neutral-100 py-2 dark:border-white/10">
            <span className="min-w-0 flex-1">
              <span className="t-kecil block truncate font-bold text-ink dark:text-white">Quiet hours</span>
              <span className="t-mikro block truncate text-neutral-400">Nothing is sent during these hours</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <input
                type="time"
                value={jamDariMenit(setelan.notifSenyapMulai ?? 22 * 60)}
                onChange={(e) => void simpanServer({ notifSenyapMulai: menitDariJam(e.target.value) })}
                aria-label="Quiet hours start"
                className="t-kecil rounded-lg border border-neutral-200 bg-transparent px-1 py-1 tabular-nums text-ink dark:border-white/12 dark:text-white"
              />
              <span className="t-mikro text-neutral-400">–</span>
              <input
                type="time"
                value={jamDariMenit(setelan.notifSenyapSelesai ?? 6 * 60)}
                onChange={(e) => void simpanServer({ notifSenyapSelesai: menitDariJam(e.target.value) })}
                aria-label="Quiet hours end"
                className="t-kecil rounded-lg border border-neutral-200 bg-transparent px-1 py-1 tabular-nums text-ink dark:border-white/12 dark:text-white"
              />
            </span>
          </div>
        </div>

        <DiagnosaNotifikasi setelan={setelan as Record<string, unknown>} />
      </div>
    </section>
  )
}

export default UbinNotifikasi
