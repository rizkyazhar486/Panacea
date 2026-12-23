import { lazy, Suspense, useState } from 'react'
import { Prosa } from '../../components/Prosa'
import { Link } from 'react-router-dom'
import { Card, SectionTitle } from '../../components/ui'
import { IconRun } from '../../components/icons'
import { BAGIAN, FISIOLOGI, LABEL_BUKTI, RUJUKAN_LARI } from '../../lib/teknikLari'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'

// ─────────────────────────────────────────────────────────────────────────────
// Teknik Lari.
//
// Tiap bagian membawa TINGKAT BUKTI-nya sendiri, dan itu keputusan yang paling
// menentukan kegunaan halaman ini. Menyamakan "naikkan irama langkah 5%" (uji
// terkendali, manfaat terukur) dengan "condongkan badan dari pergelangan kaki"
// (kebiasaan pelatih) membuat pembaca menghabiskan tenaga pada hal yang salah —
// dan pada bagian pendaratan kaki, mendorong perubahan justru memindahkan
// cedera, bukan mencegahnya.
//
// Karena itu daftarnya diurutkan menurut kekuatan bukti, bukan menurut urutan
// anatomi dari kepala ke kaki. Yang paling berpengaruh dibaca lebih dulu.
// ─────────────────────────────────────────────────────────────────────────────

const UniversalVideoCoachAnalyzer = lazy(() => import('../../components/fitness/UniversalVideoCoachAnalyzer'))

const URUT: Record<string, number> = { kuat: 0, sedang: 1, lemah: 2 }

export function TeknikLari() {
  const [buka, setBuka] = useState<string | null>('irama')
  const [bukaFis, setBukaFis] = useState<string | null>(null)
  const [videoCoachOpen, setVideoCoachOpen] = useState(false)

  const bagian = [...BAGIAN].sort((a, b) => URUT[a.bukti] - URUT[b.bukti])

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-24">
      <SectionTitle
        icon={<IconRun />}
        title="Running Technique"
        subtitle="From your first stride to your breathing — ordered by strength of evidence"
      />
      <BatasKlaimKesehatan permukaan="performance.running-form" />

      {/* Yang paling sering salah dipahami, ditaruh paling atas. */}
      <Card className="!border-amber-500/30 !bg-amber-500/5">
        <div className="text-[11px] font-black uppercase tracking-wide text-amber-700">Read this first</div>
        <p className="mt-2 text-[12px] leading-relaxed text-neutral-600">
          <b>There is no single correct running form for everyone.</b> The best evidence available
          shows that forcibly changing your gait — especially forcing a forefoot landing — does not
          reduce injury risk, and often just moves it from the knee to the Achilles tendon and the
          bones of the foot.
        </p>
        <Prosa kelas="mt-2 text-[12px] leading-relaxed text-neutral-600">That's why each section below carries its own evidence rating, and the list is ordered from the most strongly supported. If your time is limited, work through the green ones first and leave the rest.</Prosa>
      </Card>

      {/* Unified Video Biomechanics & Multi-Sport AI Coach (lazy-loaded on demand) */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-black uppercase tracking-wide text-emerald-600">Video Biomechanics &amp; AI Coach</div>
            <p className="mt-1 text-[12px] text-neutral-600">
              Analyze Running, Tennis, Padel, Golf, Cycling, Swimming &amp; Strength on-device with real joint-angle kinematics.
            </p>
          </div>
          <button
            type="button"
            aria-expanded={videoCoachOpen}
            onClick={() => setVideoCoachOpen((v) => !v)}
            className="min-h-11 rounded-xl bg-brand px-3.5 text-xs font-black text-ink"
          >
            {videoCoachOpen ? 'Hide Video Analyzer' : 'Open Video Biomechanics Coach'}
          </button>
        </div>
        {videoCoachOpen && (
          <div className="mt-3">
            <Suspense fallback={<div className="rounded-2xl border border-neutral-200 p-4 text-xs text-neutral-500">Loading on-device biomechanics analyzer…</div>}>
              <UniversalVideoCoachAnalyzer />
            </Suspense>
          </div>
        )}
      </Card>

      {/* Teknik */}
      <Card>
        <div className="text-[11px] font-black uppercase tracking-wide text-neutral-500">Technique, best-supported first</div>
        <div className="mt-3 space-y-1.5">
          {bagian.map((b) => {
            const t = buka === b.id
            const bk = LABEL_BUKTI[b.bukti]
            return (
              <div key={b.id} className="overflow-hidden rounded-xl bg-white/5">
                <button
                  onClick={() => setBuka(t ? null : b.id)}
                  aria-expanded={t}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base">{b.emoji}</span>
                      <span className="text-[13px] font-black text-ink">{b.nama}</span>
                      {(b.video || b.gambar) && <span className="text-[10px]">{b.video ? '🎬' : '🖼️'}</span>}
                    </div>
                    <div className={`truncate text-[10px] font-bold ${bk.warna}`}>{bk.label} · {b.ringkas}</div>
                  </div>
                  <span className={`shrink-0 text-neutral-500 transition ${t ? 'rotate-90' : ''}`}>›</span>
                </button>
                {t && (
                  <div className="space-y-2 border-t border-white/10 px-3 py-2.5">
                    {b.video ? (
                      <video src={b.video} autoPlay muted loop playsInline preload="none"
                        aria-label={`Demonstration of ${b.nama}`}
                        className="aspect-square w-full rounded-xl object-cover" />
                    ) : b.gambar ? (
                      <img src={b.gambar} alt={`Reference for ${b.nama}`} loading="lazy"
                        className="aspect-square w-full rounded-xl object-cover" />
                    ) : null}

                    <p className="text-[12px] leading-relaxed text-ink">{b.intinya}</p>

                    <div>
                      <div className="text-[10px] font-black uppercase tracking-wide text-slate-500">How to do it</div>
                      <ol className="mt-1 space-y-1">
                        {b.langkah.map((l, i) => (
                          <li key={l} className="flex gap-2 text-[12px] leading-snug text-ink">
                            <span className="font-black text-brand">{i + 1}.</span><span>{l}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="rounded-lg bg-rose-500/10 p-2">
                      <div className="text-[10px] font-black uppercase text-rose-600">The most common mistake</div>
                      <p className="text-[12px] leading-snug text-neutral-600">{b.kesalahan}</p>
                    </div>

                    <div className="rounded-lg bg-emerald-500/10 p-2">
                      <div className="text-[10px] font-black uppercase text-emerald-700">Drill</div>
                      <p className="text-[12px] leading-snug text-neutral-600">{b.latihan}</p>
                    </div>

                    <p className="text-[10px] leading-relaxed text-slate-500">{bk.label}: {bk.arti}</p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </Card>

      {/* Fisiologi endurance */}
      <Card>
        <div className="text-[11px] font-black uppercase tracking-wide text-neutral-500">Building endurance</div>
        <p className="mt-1 text-[12px] leading-relaxed text-neutral-500">
          Technique determines how cheap each stride is. These four things determine how long you
          can sustain it.
        </p>
        <div className="mt-3 space-y-1.5">
          {FISIOLOGI.map((f) => {
            const t = bukaFis === f.id
            return (
              <div key={f.id} className="overflow-hidden rounded-xl bg-white/5">
                <button
                  onClick={() => setBukaFis(t ? null : f.id)}
                  aria-expanded={t}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left">
                  <div className="min-w-0">
                    <div className="text-[13px] font-black text-ink">{f.emoji} {f.judul}</div>
                    <div className="truncate text-[10px] text-neutral-500">{f.pertanyaan}</div>
                  </div>
                  <span className={`shrink-0 text-neutral-500 transition ${t ? 'rotate-90' : ''}`}>›</span>
                </button>
                {t && (
                  <div className="space-y-2 border-t border-white/10 px-3 py-2.5">
                    <p className="text-[12px] leading-relaxed text-ink">{f.jawaban}</p>
                    <ul className="space-y-1">
                      {f.aturan.map((a) => (
                        <li key={a} className="flex gap-2 text-[12px] leading-snug text-neutral-600">
                          <span className="text-brand">•</span><span>{a}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </Card>

      {/* Pace tidak diduplikasi — sudah punya halamannya sendiri. */}
      <Card>
        <div className="text-[11px] font-black uppercase tracking-wide text-neutral-500">Your own pace</div>
        <p className="mt-2 text-[12px] leading-relaxed text-neutral-600">
          Easy, tempo and interval pace figures depend on your current fitness, so they aren't
          repeated here. The <b>Foundation Training &amp; Posture</b> page calculates them from your race
          or test results using the VDOT framework, and <b>Analysis Pro</b> reads pace zones directly
          from your synced sessions.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to="/latihan-dasar"
            className="rounded-xl bg-brand px-3 py-2 text-[12px] font-bold text-ink">Calculate my pace zones</Link>
          <Link to="/analisis-pro"
            className="rounded-xl bg-white/5 px-3 py-2 text-[12px] font-bold text-neutral-600">Zones from my own data</Link>
        </div>
      </Card>

      <Card>
        <div className="text-[11px] font-black uppercase tracking-wide text-neutral-500">References</div>
        <ul className="mt-2 space-y-1">
          {RUJUKAN_LARI.map((r) => (
            <li key={r} className="text-[10px] leading-relaxed text-slate-500">{r}</li>
          ))}
        </ul>
        <Prosa kelas="mt-3 text-[11px] leading-relaxed text-neutral-500">Clips and images are AI-generated as form references, not coach footage. Recurring pain in the same spot is a healthcare matter — not something to fix by yourself from a web page.</Prosa>
      </Card>
    </div>
  )
}

export default TeknikLari
