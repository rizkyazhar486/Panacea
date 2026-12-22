import { useState } from 'react'
import { compareRunPair, runDeltaText, type RunDeltaSession } from '../../domains/personal-health/engine/workout/runDelta'

// Panel "Perubahan sejak lari sebelumnya" (patch Rizky, 2026-12-18). Dipakai di
// catatan latihan dan di tab Pace 4. Aturan perbandingan ada di runDelta.ts.
export function RunDelta({ latest, previous }: {
  latest: RunDeltaSession
  previous: RunDeltaSession
}) {
  const [confirmed, setConfirmed] = useState(false)
  const hasil = compareRunPair(latest, previous)
  if (hasil.kind === 'insufficient') {
    return <p className="mt-2 text-sm">Belum bisa dibandingkan: perlu dua sesi dengan pace, HR, dan jarak.</p>
  }
  if (hasil.kind === 'not_comparable') {
    return <p className="mt-2 text-sm">Tidak dibandingkan: lingkungan lari berbeda atau selisih jarak lebih dari 10%.</p>
  }
  const { pace: paceText, hr: hrText } = runDeltaText(hasil.paceDeltaSec, hasil.hrDeltaBpm)

  return (
    <section className="mt-3 space-y-2 rounded-xl border p-3" aria-label="Perubahan sejak lari sebelumnya">
      <h3 className="font-semibold">Perubahan sejak lari sebelumnya</h3>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={confirmed}
          onChange={(event) => setConfirmed(event.currentTarget.checked)} />
        <span>Rute atau treadmill, sensor, tujuan latihan, dan kondisi kedua sesi serupa.</span>
      </label>
      <div aria-live="polite" className="text-sm">
        {confirmed
          ? <>Dibanding sesi sebelumnya: {paceText}; {hrText}. Ini selisih antar-sesi, bukan bukti kebugaran meningkat atau saran menaikkan intensitas.</>
          : 'Konfirmasi kondisi sebelum melihat selisih.'}
      </div>
    </section>
  )
}
