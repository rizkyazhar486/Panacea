import { useLongitudinalState } from '../../lib/useLongitudinalState'
import { JENDELA_HARI, evaluasiPerubahan, comparisonReasonLabel, labelMetrik, asal, angka, timelineHarian } from '../../lib/perubahanLongitudinal'
import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'

// "What changed" — konsumen runtime pertama status longitudinal kanonik.
// Menaruh lab, vital, dan kebugaran di satu daftar yang sama, diurutkan menurut
// besarnya perubahan relatif dalam 180 hari. Ini deskripsi perubahan, bukan
// penilaian klinis: tidak ada label normal/abnormal di sini.
export function ApaYangBerubah() {
  const { state, labels, labSource, serverSource, deviceSource, selfSource, vo2Source } = useLongitudinalState()
  if (!state) return null
  const { rows: daftar, withheld } = evaluasiPerubahan(state, new Date())
  return (
    <section className="kaca rounded-3xl p-3" aria-label="What changed" data-what-changed data-lab-source={labSource} data-server-source={serverSource} data-device-source={deviceSource} data-self-source={selfSource} data-vo2-source={vo2Source}>
      <h2 className="t-kecil font-black uppercase tracking-wide text-neutral-500">What changed · last {JENDELA_HARI} days</h2>
      <BatasKlaimKesehatan permukaan="lab.what-changed" />
      {daftar.length === 0 ? (
        <p className="t-kecil mt-1 text-neutral-500">No comparable pair in this window. Open Timeline to see individual records.</p>
      ) : (
        <ul className="mt-1.5 divide-y divide-neutral-100 dark:divide-white/10">
          {daftar.map(({ m, t, before, latest }) => (
            <li key={m} className="flex min-h-[44px] items-center justify-between gap-3 py-1.5" data-metric={m}>
              <div className="min-w-0">
                <p className="t-kecil truncate font-bold text-ink dark:text-white">{labelMetrik(m, labels)}</p>
                <p className="t-mikro text-neutral-500">{before.recordedAt.slice(0, 10)} → {latest.recordedAt.slice(0, 10)} · {asal(before.provenance.method, before.provenance.sourceKind)}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="t-kecil font-black tabular-nums text-ink dark:text-white">{angka(before.value)} → {angka(latest.value)} <span className="t-mikro font-normal text-neutral-400">{t.unit}</span></p>
                <p className="t-mikro tabular-nums text-neutral-500">{t.absoluteDelta >= 0 ? '▲ +' : '▼ −'}{angka(Math.abs(t.absoluteDelta))} ({Math.round(Math.abs(t.relativeDelta!) * 100)}%)</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {withheld.length > 0 && (
        <section className="mt-2 border-t border-neutral-100 pt-2 dark:border-white/10" aria-label="Readings not compared">
          <h3 className="t-kecil font-bold text-ink dark:text-white">Readings not compared</h3>
          <ul className="mt-1 space-y-1">
            {withheld.map(({ m, reason, earlierAt, laterAt }) => (
              <li key={m} className="t-kecil text-neutral-500" data-comparison-withheld={reason}>
                <span className="font-semibold text-ink dark:text-white">{labelMetrik(m, labels)} · </span>
                {comparisonReasonLabel[reason]} ({earlierAt.slice(0, 10)} / {laterAt.slice(0, 10)})
              </li>
            ))}
          </ul>
        </section>
      )}
      {(() => {
        const hari = timelineHarian(state, 30, labels)
        if (!hari.length) return null
        return (
          <details className="mt-2 border-t border-neutral-100 pt-2 dark:border-white/10" data-personal-timeline>
            <summary className="t-kecil cursor-pointer font-bold text-brand">Timeline · {hari.length} day{hari.length > 1 ? 's' : ''} with records</summary>
            <ol className="mt-1.5 space-y-2">
              {hari.map((h) => (
                <li key={h.tanggal}>
                  <p className="t-mikro font-black uppercase tracking-wide text-neutral-400">{h.tanggal}</p>
                  <ul>
                    {h.butir.map((b) => (
                      <li key={b.id} className="t-kecil flex justify-between gap-3">
                        <span className="min-w-0 truncate text-ink dark:text-white">{b.label} <span className="t-mikro text-neutral-400">· {b.asal}</span></span>
                        <span className="shrink-0 tabular-nums font-bold text-ink dark:text-white">{typeof b.value === 'number' ? angka(b.value) : b.value} <span className="t-mikro font-normal text-neutral-400">{b.unit}</span></span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </details>
        )
      })()}
    </section>
  )
}

export default ApaYangBerubah
