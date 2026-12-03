import { useEffect, useMemo, useState } from 'react'
import { Prosa } from '../../components/Prosa'
import { Link } from 'react-router-dom'
import { useJam } from '../../lib/useJam'
import { AreaChart, Area, Line, ComposedChart, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { Card, SectionTitle, SearchableSelect } from '../../components/ui'
import { IconChartUp, IconRun, IconTimer, IconActivity } from '../../components/icons'
import { getWorkouts, mergeWorkouts } from '../../lib/workoutStore'
import { parseWorkouts, hrMaxPerkiraan, fmtDurasi, fmtWorkoutDurasi, fmtPace, type ImportedWorkout } from '../../lib/workoutImport'
import { api, backendEnabled } from '../../lib/api'
import { getDemo, getDemoTersimpan } from '../../lib/profile'
import { sebaranIntensitas, sebaranPerMinggu, hanyutanDenyut, volumeMingguan, perkiraanRiegel } from '../../lib/analisisLari'
import { useVitals } from '../../lib/useVitals'
import {
  upayaRelatif, kebugaranKesegaran, bacaKesegaran, usahaTerbaik, logLatihan,
  kemajuanTarget, zonaPace, perkiraanPaceAmbang, hariRiwayatLatihan, lajuBeban, TIDAK_DIBANGUN,
  type Target, type JenisTarget, type PeriodeTarget,
} from '../../lib/analisisPro'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { parseTargetValue } from '../../domains/training-goals'

// ─────────────────────────────────────────────────────────────────────────────
// Analisis Pro — satu halaman berisi padanan fitur analisis berbayar Strava,
// dihitung dari sesi latihan yang sudah masuk sendiri lewat sinkronisasi.
//
// Yang tidak bisa dihitung tidak dikarang. Daftar beserta alasannya ada di
// kartu paling bawah, dan alasannya spesifik — bukan "belum tersedia".
// ─────────────────────────────────────────────────────────────────────────────

const KUNCI_TARGET = 'pmd-target-latihan'

function muatTarget(): Target {
  try {
    const raw = localStorage.getItem(KUNCI_TARGET)
    if (raw) return JSON.parse(raw) as Target
  } catch { /* abaikan */ }
  return { jenis: 'jarak', periode: 'pekan', nilai: 20 }
}

export function AnalisisPro() {
  const vitals = useVitals()
  const demo = useMemo(() => getDemo(), [])
  const [tarikan, setTarikan] = useState(0)
  const [target, setTarget] = useState<Target>(muatTarget)
  const [satuanLog, setSatuanLog] = useState<'pekan' | 'bulan'>('pekan')

  const workouts = useMemo(() => getWorkouts(), [vitals, tarikan])

  useEffect(() => {
    if (!backendEnabled) return
    let hidup = true
    api.deviceWorkouts()
      .then((r) => {
        if (!hidup || !r.workouts.length) return
        if (mergeWorkouts(parseWorkouts(JSON.stringify({ data: { workouts: r.workouts } })))) {
          setTarikan((n) => n + 1)
        }
      })
      .catch(() => { /* offline: yang lokal tetap dipakai */ })
    return () => { hidup = false }
  }, [])

  useEffect(() => {
    try { localStorage.setItem(KUNCI_TARGET, JSON.stringify(target)) } catch { /* kuota */ }
  }, [target])

  const sekarang = useJam()

  const konteks = useMemo(() => {
    const teramati = workouts.reduce((a, w) => Math.max(a, w.maxHr ?? 0), 0)
    return {
      hrMax: Math.max(teramati, hrMaxPerkiraan(getDemoTersimpan())),
      hrRest: demo.restingHr && demo.restingHr > 0 ? demo.restingHr : 60,
      sex: demo.sex,
    }
  }, [workouts, demo])

  // `sekarang` ikut dependensi: kelelahan meluruh terhadap jam berjalan, bukan
  // terhadap tanggal sesi terakhir.
  const ff = useMemo(() => kebugaranKesegaran(workouts, konteks, 120, sekarang), [workouts, konteks, sekarang])
  const kini = ff.length ? ff[ff.length - 1] : null
  const umurRiwayat = useMemo(() => hariRiwayatLatihan(workouts, sekarang), [workouts, sekarang])
  const baca = kini ? bacaKesegaran(kini.kesegaran, umurRiwayat) : null
  // Dipasang berdampingan dengan kesegaran karena keduanya menjawab pertanyaan
  // berbeda, dan pada riwayat pendek hanya yang ini yang punya jawaban.
  const laju = useMemo(() => lajuBeban(workouts, konteks, sekarang), [workouts, konteks, sekarang])
  const pr = useMemo(() => usahaTerbaik(workouts), [workouts])
  const log = useMemo(() => logLatihan(workouts, konteks, satuanLog), [workouts, konteks, satuanLog])
  const [nilaiTeks, setNilaiTeks] = useState(() => String(target.nilai))
  const alvoValido = useMemo(() => parseTargetValue(nilaiTeks), [nilaiTeks])
  const kemajuan = useMemo(() => kemajuanTarget(workouts, target), [workouts, target])
  const ambang = useMemo(() => perkiraanPaceAmbang(workouts), [workouts])
  const zp = useMemo(() => (ambang ? zonaPace(workouts, ambang) : []), [workouts, ambang])
  const terbaru = useMemo(
    () => [...workouts].sort((a, b) => Date.parse(b.mulai) - Date.parse(a.mulai)).slice(0, 8),
    [workouts],
  )

  if (!workouts.length) {
    return (
      <div className="space-y-4 pb-24">
        <SectionTitle icon={<IconChartUp />} title="Pro Analysis" subtitle="Fitness, freshness, relative effort, records and targets" />
        <BatasKlaimKesehatan permukaan="performance.analisis-pro" />
        <Card>
          <Prosa kelas="text-sm leading-relaxed text-neutral-600">No training sessions stored yet, so there is nothing to analyse. Every number on this page is computed from real sessions — there is no sample or default data.</Prosa>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            Sessions arrive automatically through sync when Health Auto Export has an automation with
            <strong className="text-neutral-600"> Data Type: Workouts</strong> and
            <strong className="text-neutral-600"> Date Range: Today</strong>. Check it in{' '}
            <Link to="/health-data/tutorial" className="font-semibold text-ink underline">Sync diagnostics</Link>.
          </p>
        </Card>
        <KartuTidakDibangun />
      </div>
    )
  }

  return (
    <div className="space-y-4 pb-24">
      <SectionTitle icon={<IconChartUp />} title="Pro Analysis"
        subtitle={`${workouts.length} sessions · HRmax ${konteks.hrMax} · Resting HR ${konteks.hrRest} bpm`} />

      <SeksiLari workouts={workouts} hrMax={konteks.hrMax} />

      {/* ── Kebugaran & Kesegaran ── */}
      {kini && baca && (
        <Card>
          <SectionTitle icon={<IconChartUp />} title="Fitness & Freshness"
            subtitle="Settled load (42 days) against the fatigue still hanging around (7 days)" />
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Stat label="Fitness" value={String(Math.round(kini.kebugaran))} warna="#60a5fa" />
            <Stat label="Fatigue" value={String(Math.round(kini.kelelahan))} warna="#f87171" />
            <Stat label="Freshness" value={String(Math.round(kini.kesegaran))} warna={baca.warna} />
          </div>
          <div className="mt-3 h-52">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={ff} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="fitFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#60a5fa" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#60a5fa" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="tanggal" tick={{ fontSize: 9, fill: '#9ca3af' }} minTickGap={44}
                  tickFormatter={(v) => new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} />
                <YAxis tick={{ fontSize: 9, fill: '#9ca3af' }} width={30} />
                <ReferenceLine y={0} stroke="#6b7280" strokeDasharray="3 3" />
                <Tooltip contentStyle={{ fontSize: 11, borderRadius: 10, background: '#0f172a', border: '1px solid #334155', color: '#e2e8f0' }}
                  wrapperStyle={{ outline: 'none' }} isAnimationActive={false}
                  labelFormatter={(v) => new Date(v as string).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} />
                <Area type="monotone" dataKey="kebugaran" name="Fitness" stroke="#60a5fa" strokeWidth={2} fill="url(#fitFill)" dot={false} />
                <Line type="monotone" dataKey="kelelahan" name="Fatigue" stroke="#f87171" strokeWidth={1.6} dot={false} />
                <Line type="monotone" dataKey="kesegaran" name="Freshness" stroke="#34d399" strokeWidth={1.6} strokeDasharray="4 3" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 rounded-xl p-3" style={{ background: `${baca.warna}1a` }}>
            <div className="text-sm font-bold" style={{ color: baca.warna }}>{baca.judul}</div>
            <p className="mt-1 text-[12px] leading-relaxed text-neutral-500">{baca.arti}</p>
          </div>

          {/* Laju penambahan beban — bisa dihitung sejak pekan kedua, jadi
              inilah yang menjaga orang selama kesegaran belum bisa dibaca. */}
          {laju && (
            <div className="mt-2 rounded-xl p-3" style={{ background: `${laju.warna}14`, border: `1px solid ${laju.warna}33` }}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-bold" style={{ color: laju.warna }}>{laju.judul}</span>
                {laju.rasio !== null && (
                  <span className="text-[11px] font-bold text-neutral-500">
                    7-day load {laju.akut} · baseline {laju.kronis} · ratio {laju.rasio}
                  </span>
                )}
              </div>
              {/* Pita rasio. Batas 0,8 dan 1,3 digambar sebagai RAMBU, dengan
                  keterangannya ikut tertulis — bukan sebagai zona aman. */}
              {laju.rasio !== null && (
                <div className="mt-2">
                  <div className="relative h-2.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-white/10">
                    <span className="absolute inset-y-0 bg-emerald-500/30" style={{ left: `${(0.8 / 2) * 100}%`, right: `${100 - (1.3 / 2) * 100}%` }} />
                    <span
                      className="absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full border-2 border-white shadow"
                      style={{ left: `calc(${Math.min(100, Math.max(0, (laju.rasio / 2) * 100))}% - 7px)`, background: laju.warna }}
                    />
                  </div>
                  <div className="mt-1 flex justify-between text-[10px] tabular-nums text-neutral-400">
                    <span>0</span><span>0,8</span><span>1,3</span><span>2,0</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-neutral-500">
                    The green band 0.8–1.3 comes from Gabbett (2016), Br J Sports Med 50:273-80, in team-sport athletes. That
                    framework has been sharply criticised — Impellizzeri et al. (2020), Br J Sports Med 54:1245-6 showed ratios
                    of this kind can show an association even in random data. Read it as a signpost, <b>not</b> a safety limit.
                  </p>
                </div>
              )}
              <p className="mt-1 text-[12px] leading-relaxed text-neutral-500">{laju.arti}</p>
              {laju.kmPekanLalu > 0 && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Distance: {laju.kmPekanIni} km this week, {laju.kmPekanLalu} km last week.
                </p>
              )}
              <p className="mt-1 text-[10px] leading-relaxed text-slate-600">
                The 0.8–1.3 signpost comes from research in team-sport athletes and has been widely criticised since —
                it marks the rate of increase, it does not predict injury.
              </p>
            </div>
          )}
        </Card>
      )}

      {/* ── Target ── */}
      <Card>
        <SectionTitle icon={<IconTimer />} title="Target" subtitle="Set it yourself; progress is counted from sessions actually recorded" />
        <div className="mt-3 flex flex-wrap gap-2">
          <Pilih value={target.jenis} onChange={(v) => setTarget({ ...target, jenis: v as JenisTarget })}
            opsi={[['jarak', 'Distance'], ['waktu', 'Time'], ['sesi', 'Session count']]} />
          <Pilih value={target.periode} onChange={(v) => setTarget({ ...target, periode: v as PeriodeTarget })}
            opsi={[['pekan', 'Per week'], ['bulan', 'Per month'], ['tahun', 'Per year']]} />
          <input type="number" min={1} value={nilaiTeks} aria-label="Target value"
            onChange={(e) => {
              setNilaiTeks(e.target.value)
              const v = parseTargetValue(e.target.value)
              if (v.ok) setTarget({ ...target, nilai: v.value })
            }}
            className="w-24 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-white" />
        </div>
        {!alvoValido.ok && (
          <p role="alert" className="mt-1 text-[11px] text-amber-700">{alvoValido.problem}. Showing your last saved target: {target.nilai}.</p>
        )}
        <div className="mt-3 flex items-baseline justify-between">
          <span className="text-2xl font-black text-ink">
            {kemajuan.tercapai} <span className="text-sm font-bold text-neutral-500">/ {kemajuan.sasaran} {kemajuan.satuan}</span>
          </span>
          <span className={`text-sm font-bold ${kemajuan.diJalur ? 'text-emerald-700' : 'text-amber-700'}`}>
            {kemajuan.pct}%
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full" style={{ width: `${kemajuan.pct}%`, background: kemajuan.diJalur ? '#22c55e' : '#f59e0b' }} />
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-neutral-500">
          {kemajuan.pct >= 100
            ? 'Target for this period is already met.'
            : `${kemajuan.sisaHari} days left — about ${kemajuan.perluPerHari} ${kemajuan.satuan} a day from here. ${kemajuan.diJalur ? 'You are on track.' : 'You are behind the pace needed.'}`}
        </p>
      </Card>

      {/* ── Upaya relatif ── */}
      <Card>
        <SectionTitle icon={<IconActivity />} title="Relative Effort"
          subtitle="How hard each session was, from heart rate — not from duration alone" />
        <div className="mt-3 space-y-1.5">
          {terbaru.map((w) => {
            const u = upayaRelatif(w, konteks)
            return (
              <div key={w.id} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-bold text-ink">{w.nama}</div>
                  <div className="text-[10px] text-slate-500">
                    {new Date(w.mulai).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                    {' · '}{fmtWorkoutDurasi(w)}{w.jarakKm ? ` · ${w.jarakKm} km` : ''}
                    {!u.dariDeret && ' · from the average'}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-lg font-black tabular-nums" style={{ color: u.warna }}>{u.skor}</div>
                  <div className="text-[10px]" style={{ color: u.warna }}>{u.label}</div>
                </div>
              </div>
            )
          })}
        </div>
        <Prosa kelas="mt-2 text-[11px] leading-relaxed text-slate-500">Based on Banister TRIMP: a hard minute weighs far more than an easy one. The scale will not match Strava's numbers exactly — their formula is unpublished — but comparisons between your own sessions remain valid.</Prosa>
      </Card>

      {/* ── Usaha terbaik ── */}
      {pr.length > 0 && (
        <Card>
          <SectionTitle icon={<IconRun />} title="Best Efforts" subtitle="Fastest time per distance" />
          <div className="mt-3 space-y-1.5">
            {pr.map((p) => (
              <div key={p.label} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2">
                <div>
                  <div className="text-[13px] font-bold text-ink">{p.label}</div>
                  <div className="text-[10px] text-slate-500">
                    {new Date(p.tanggal).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    {p.diskalakan && ' · scaled from an inexact distance'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[15px] font-black tabular-nums text-ink">{fmtDurasi(p.detik)}</div>
                  <div className="text-[10px] text-neutral-500">{fmtPace(p.paceSec)}/km</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ── Zona pace ── */}
      {zp.length > 0 && ambang && (
        <Card>
          <SectionTitle icon={<IconTimer />} title="Zona Pace"
            subtitle={`From a threshold pace of ${fmtPace(ambang)}/km, so the zones shift as your fitness changes`} />
          <div className="mt-3 space-y-1.5">
            {zp.map((z) => (
              <div key={z.nama} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: z.warna }} />
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-ink">{z.nama}</div>
                    <div className="text-[10px] text-slate-500">
                      {z.hinggaSec === Infinity ? `slower than ${fmtPace(z.dariSec)}` : `${fmtPace(z.hinggaSec)} – ${fmtPace(z.dariSec)}`}/km
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right text-[12px] tabular-nums text-neutral-600">
                  {z.sesi} sesi · {z.km} km
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ── Log latihan ── */}
      <Card>
        <div className="flex items-start justify-between gap-3">
          <SectionTitle icon={<IconChartUp />} title="Training Log" subtitle="Summary per period" />
          <div className="flex shrink-0 gap-1">
            {(['pekan', 'bulan'] as const).map((s) => (
              <button key={s} onClick={() => setSatuanLog(s)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${satuanLog === s ? 'bg-brand text-white' : 'bg-white/10 text-neutral-500'}`}>
                {s === 'pekan' ? 'Week' : 'Month'}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead>
              <tr className="text-[10px] uppercase tracking-wide text-slate-500">
                <th className="pb-2 pr-3 font-bold">Period</th>
                <th className="pb-2 pr-3 text-right font-bold">Sessions</th>
                <th className="pb-2 pr-3 text-right font-bold">Time</th>
                <th className="pb-2 pr-3 text-right font-bold">Distance</th>
                <th className="pb-2 text-right font-bold">Effort</th>
              </tr>
            </thead>
            <tbody>
              {log.slice(0, 12).map((b) => (
                <tr key={b.kunci} className="border-t border-white/5">
                  <td className="py-2 pr-3 font-semibold text-ink">{b.label}</td>
                  <td className="py-2 pr-3 text-right tabular-nums text-neutral-600">{b.sesi}</td>
                  <td className="py-2 pr-3 text-right tabular-nums text-neutral-600">{b.menit} m</td>
                  <td className="py-2 pr-3 text-right tabular-nums text-neutral-600">{b.km} km</td>
                  <td className="py-2 text-right tabular-nums text-neutral-600">{b.upaya}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <KartuTidakDibangun />
    </div>
  )
}

function KartuTidakDibangun() {
  return (
    <Card>
      <SectionTitle icon={<IconActivity />} title="What is not built here"
        subtitle="With the reason why — not simply ‘coming soon’" />
      <div className="mt-3 space-y-2">
        {TIDAK_DIBANGUN.map((t) => (
          <div key={t.fitur} className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <div className="text-[13px] font-semibold text-ink">{t.fitur}</div>
            <p className="mt-1 text-[12px] leading-relaxed text-neutral-500">{t.kenapa}</p>
          </div>
        ))}
      </div>
    </Card>
  )
}

function Stat({ label, value, warna }: { label: string; value: string; warna: string }) {
  return (
    <div className="rounded-xl bg-white/5 p-3 text-center">
      <div className="text-xl font-black tabular-nums" style={{ color: warna }}>{value}</div>
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
    </div>
  )
}

function Pilih({ value, onChange, opsi }: { value: string; onChange: (v: string) => void; opsi: [string, string][] }) {
  return (
    <SearchableSelect value={value} onChange={(e) => onChange(e.target.value)}
      className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-white">
      {opsi.map(([v, l]) => <option key={v} value={v} className="bg-slate-900">{l}</option>)}
    </SearchableSelect>
  )
}

export default AnalisisPro

// ── Analisis lari: sebaran intensitas, hanyutan denyut, volume, perkiraan ──
//
// Semuanya dihitung dari sesi yang tersimpan; tiap bagian menghilang bila
// bahannya kurang, bukan menampilkan nol.
function SeksiLari({ workouts, hrMax }: { workouts: ImportedWorkout[]; hrMax: number }) {
  const sebar = useMemo(() => sebaranIntensitas(workouts, hrMax), [workouts, hrMax])
  const hanyut = useMemo(() => hanyutanDenyut(workouts), [workouts])
  const perMinggu = useMemo(() => sebaranPerMinggu(workouts, hrMax), [workouts, hrMax])
  const vol = useMemo(() => volumeMingguan(workouts), [workouts])
  const rekor = useMemo(() => usahaTerbaik(workouts), [workouts])
  const acuan = rekor.find((r) => !r.diskalakan) ?? rekor[0]
  const ramal = useMemo(() => (acuan ? perkiraanRiegel(acuan.jarakKm, acuan.detik) : null), [acuan])

  if (!sebar && !vol && !ramal && !hanyut.length && !perMinggu.length) return null
  const maxKm = vol ? Math.max(...vol.minggu.map((m) => m.km), 1) : 1

  return (
    <Card>
      <SectionTitle icon={<IconRun />} title="Running Analysis"
        subtitle="Computed from stored sessions — each section disappears when its input is missing" />

      {sebar && (
        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-black text-ink dark:text-white">Intensity distribution</h3>
            <span className="text-[11px] text-neutral-500">{sebar.totalMenit} min · {sebar.sesi} sessions</span>
          </div>
          <div className="mt-2 flex h-6 overflow-hidden rounded-full">
            {[
              { p: sebar.persen[0], c: '#34d399', l: 'easy' },
              { p: sebar.persen[1], c: '#fbbf24', l: 'moderate' },
              { p: sebar.persen[2], c: '#f87171', l: 'hard' },
            ].map((x) => (
              <span key={x.l} style={{ width: `${x.p}%`, background: x.c }}
                className="grid place-items-center text-[10px] font-black text-white">
                {x.p >= 12 ? `${Math.round(x.p)}%` : ''}
              </span>
            ))}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-neutral-500">
            <span>&lt;80% HRmax easy</span><span>80–87% moderate</span><span>≥87% hard</span>
          </div>
          <p className="mt-2 text-[11.5px] leading-snug text-neutral-500">
            {Math.round(sebar.persen[0])}% of the time was easy.{' '}
            {sebar.persen[0] >= 75
              ? 'That is in line with the pattern observed in trained endurance athletes.'
              : 'Trained endurance athletes sit at around 80% easy; a large moderate share is the most common thing holding progress back.'}{' '}
            <span className="opacity-75">Seiler &amp; Kjerland (2006), Scand J Med Sci Sports 16:49-56 — a pattern OBSERVED in trained athletes, not a prescription for everyone.</span>
          </p>
        </div>
      )}

      {perMinggu.length > 0 && (
        <div className="mt-5">
          <h3 className="text-[13px] font-black text-ink dark:text-white">Week-by-week distribution</h3>
          <div className="mt-2 space-y-1.5">
            {perMinggu.map((m) => (
              <div key={m.mulai} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-[10px] tabular-nums text-neutral-500">{m.mulai.slice(5)}</span>
                <span className="flex h-3.5 flex-1 overflow-hidden rounded-full">
                  {[
                    { p: m.persen[0], c: '#34d399' },
                    { p: m.persen[1], c: '#fbbf24' },
                    { p: m.persen[2], c: '#f87171' },
                  ].map((x, i) => <span key={i} style={{ width: `${x.p}%`, background: x.c }} />)}
                </span>
                <span className="w-10 shrink-0 text-right text-[10.5px] font-bold tabular-nums text-neutral-500">
                  {Math.round(m.persen[0])}%
                </span>
              </div>
            ))}
          </div>
          <p className="mt-1 text-[11.5px] leading-snug text-neutral-500">
            The figure on the right is the easy portion. Weeks with no recorded heart rate are omitted — not drawn as empty.
          </p>
        </div>
      )}

      {vol && (
        <div className="mt-5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-black text-ink dark:text-white">8-week volume</h3>
            <span className="text-[11px] text-neutral-500">
              mean {vol.rataKm.toFixed(1)} km/wk · trend {vol.trenKmPerMinggu >= 0 ? '+' : ''}{vol.trenKmPerMinggu.toFixed(1)} km/wk
            </span>
          </div>
          <div className="mt-2 flex h-24 items-end gap-1">
            {vol.minggu.map((m) => (
              <span key={m.mulai} className="flex flex-1 flex-col items-center gap-1">
                <span className="w-full rounded-t bg-brand/70" style={{ height: `${Math.max(2, (m.km / maxKm) * 76)}px` }} />
                <span className="text-[9px] tabular-nums text-neutral-400">{m.km ? m.km.toFixed(0) : '–'}</span>
              </span>
            ))}
          </div>
          <p className="mt-1 text-[11.5px] leading-snug text-neutral-500">
            Least-squares regression slope over the last eight weeks. One missed week shifts this line further than you
            would expect.
          </p>
        </div>
      )}

      {hanyut.length > 0 && (
        <div className="mt-5">
          <h3 className="text-[13px] font-black text-ink dark:text-white">Heart-rate drift on long sessions</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[320px] text-[11.5px]">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wide text-neutral-500">
                  <th className="py-1">Date</th><th>Km</th><th>Start</th><th>End</th><th className="text-right">Difference</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {hanyut.map((h) => (
                  <tr key={h.tanggal + h.nama} className="border-t border-neutral-100 dark:border-white/10">
                    <td className="py-1.5">{h.tanggal}</td>
                    <td>{h.km ? h.km.toFixed(1) : '–'}</td>
                    <td>{h.awalBpm}</td>
                    <td>{h.akhirBpm}</td>
                    <td className={`text-right font-bold ${h.persen > 5 ? 'text-amber-600' : 'text-neutral-500'}`}>
                      {h.persen >= 0 ? '+' : ''}{h.persen.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-[11.5px] leading-snug text-neutral-500">
            The rise in average heart rate from the first half to the second. This is <b>not</b> decoupling (Pa:HR): pace per
            point is not stored, so the pace cannot be checked. This number only means something if you did hold pace steady.
          </p>
        </div>
      )}

      {ramal && acuan && (
        <div className="mt-5">
          <h3 className="text-[13px] font-black text-ink dark:text-white">Predicted race times</h3>
          <p className="text-[11px] text-neutral-500">
            Dari {acuan.label} {fmtDurasi(acuan.detik)} ({acuan.tanggal})
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {ramal.target.map((t) => (
              <span key={t.label} className="rounded-xl bg-black/[0.03] p-2 text-center dark:bg-white/5">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-neutral-500">{t.label}</span>
                <span className="block text-[15px] font-black tabular-nums text-ink dark:text-white">{fmtDurasi(Math.round(t.detik))}</span>
                {t.jauh && <span className="block text-[9.5px] leading-tight text-amber-600">outside the data range</span>}
              </span>
            ))}
          </div>
          <p className="mt-1 text-[11.5px] leading-snug text-neutral-500">
            Riegel (1981): T₂ = T₁ × (D₂/D₁)^1.06. The exponent was fitted to world records and tends to be <b>too optimistic</b>
            for distances far longer than any you have actually covered — those are marked above.
          </p>
        </div>
      )}
    </Card>
  )
}
