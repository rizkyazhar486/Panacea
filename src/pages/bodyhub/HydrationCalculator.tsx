import { useEffect, useState } from 'react'
import { Prosa } from '../../components/Prosa'
import { Card, SectionTitle, Field, inputClass, SearchableSelect } from '../../components/ui'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { SumberKalkulator } from '../../components/ui/SumberKalkulator'
import { IconActivity } from '../../components/icons'
import { getHealthCache, hasHealth } from '../../lib/profile'
import { hydrationTarget, parseNumberField, type HydrationIntensity } from '../../domains/clinical-calculators'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

// ─────────────────────────────────────────────────────────────────────────────
// Daily Hydration Calculator — pure arithmetic, no external API. Baseline is
// the commonly-cited clinical rule of thumb of ~30-35 mL/kg/day for a healthy
// adult at rest in a temperate climate (used widely in nutrition & geriatric
// references); this tool uses 33 mL/kg as the midpoint. Add-ons for exercise
// (ACSM guidance: roughly replace 400-800 mL of sweat loss per hour of
// activity, depending on intensity), hot/humid climate (+500 mL/day is a
// common practical adjustment), pregnancy (+300 mL/day) and breastfeeding
// (+700 mL/day) follow IOM/EFSA total-water-intake guidance. These are
// population averages — thirst, urine color, and a clinician's advice (e.g.
// for kidney/heart/liver conditions where fluid may need to be RESTRICTED)
// should always override a generic calculator.
// ─────────────────────────────────────────────────────────────────────────────

function deviceWeight(): number | undefined {
  const v = getHealthCache().weightKg
  return typeof v === 'number' && v > 0 ? v : undefined
}

export function HydrationCalculator() {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const [weightKg, setWeightKg] = useState(() => String(deviceWeight() ?? 70))
  const [weightFromDevice, setWeightFromDevice] = useState(hasHealth('weightKg'))
  const [exerciseMin, setExerciseMin] = useState('0')
  const [intensity, setIntensity] = useState<HydrationIntensity>('moderate')
  const [hotClimate, setHotClimate] = useState(false)
  const [pregnant, setPregnant] = useState(false)
  const [breastfeeding, setBreastfeeding] = useState(false)

  // Keep weight in step with the Health Profile (Apple Health / WHOOP / etc.)
  // so this calculator never silently drifts from what a synced scale reports —
  // same pattern as Body Composition and Longevity.
  useEffect(() => {
    const resync = () => {
      const w = deviceWeight()
      if (w) { setWeightKg(String(w)); setWeightFromDevice(true) }
    }
    window.addEventListener('focus', resync)
    window.addEventListener('panacea:health-updated', resync)
    return () => { window.removeEventListener('focus', resync); window.removeEventListener('panacea:health-updated', resync) }
  }, [])

  // Teks mentah: berat kosong tetap "belum diisi" (NaN); menit olahraga kosong = 0 menit (nilai sah).
  const res = hydrationTarget({
    weightKg: parseNumberField(weightKg), exerciseMin: exerciseMin.trim() ? parseNumberField(exerciseMin) : 0,
    intensity, hotClimate, pregnant, breastfeeding,
  })

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-24">
      <Card className="!p-5">
        <SectionTitle icon={<IconActivity size={20} />} title="Daily Hydration Calculator" subtitle="Population-average fluid target from weight, activity & climate — not a prescription" />
        <BatasKlaimKesehatan permukaan="wellness.hydration" />
        <SumberKalkulator ids={['hydrationTarget']} />
        <p className="mt-2 text-[13px] leading-relaxed text-neutral-500">
          This is a population-average estimate, not a personal prescription. Thirst and pale-yellow urine
          are the best everyday guides for most healthy people. If you have a kidney, heart, or liver
          condition where fluid may need to be <b>restricted</b>, follow your clinician's guidance instead
          of this number.
        </p>
      </Card>

      <Card className="!p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={<>Body weight (kg) {weightFromDevice && <span className="ml-1 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-dark">From Health Profile</span>}</>}>
            <input className={inputClass} type="number" min={30} max={200} value={weightKg} onChange={(e) => { setWeightKg(e.target.value); setWeightFromDevice(false) }} />
          </Field>
          <Field label="Exercise today (minutes)">
            <input className={inputClass} type="number" min={0} max={600} value={exerciseMin} onChange={(e) => setExerciseMin(e.target.value)} />
          </Field>
          <Field label="Exercise intensity">
            <SearchableSelect className={inputClass} value={intensity} onChange={(e) => setIntensity(e.target.value as HydrationIntensity)}>
              <option value="none">No exercise</option>
              <option value="light">Light (easy walk, gentle yoga)</option>
              <option value="moderate">Moderate (jog, cycling, gym session)</option>
              <option value="intense">Intense (hard training, hot/humid, heavy sweating)</option>
            </SearchableSelect>
          </Field>
          <div className="flex flex-col justify-end gap-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-neutral-600">
              <input type="checkbox" checked={hotClimate} onChange={(e) => setHotClimate(e.target.checked)} className="h-4 w-4 accent-brand" /> Hot / humid climate
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold text-neutral-600">
              <input type="checkbox" checked={pregnant} onChange={(e) => setPregnant(e.target.checked)} className="h-4 w-4 accent-brand" /> Pregnant
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold text-neutral-600">
              <input type="checkbox" checked={breastfeeding} onChange={(e) => setBreastfeeding(e.target.checked)} className="h-4 w-4 accent-brand" /> Breastfeeding
            </label>
          </div>
        </div>
      </Card>

      <Card className="!p-5">
        {!res.ok ? (
          <p role="alert" className="text-sm font-semibold text-amber-700 dark:text-amber-300">{res.reason}</p>
        ) : (
          <>
        <div className="text-xs font-black uppercase tracking-wide text-neutral-500">Your estimated daily target</div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-3xl font-black text-brand-dark">{res.data.totalL.toFixed(1)} L</span>
          <span className="text-sm font-semibold text-neutral-500">≈ {res.data.glasses} glasses (250 mL each)</span>
        </div>
        <div className="mt-4 space-y-1.5">
          {res.data.rows.map((r) => (
            <div key={r.label} className="flex items-center gap-2 text-[12px]">
              <span className="w-52 shrink-0 truncate text-neutral-500">{r.label}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100">
                <span className="block h-full rounded-full bg-sky-400" style={{ width: `${(r.ml / res.data.totalMl) * 100}%` }} />
              </span>
              <span className="w-14 shrink-0 text-right font-semibold text-neutral-600">{Math.round(r.ml)} mL</span>
            </div>
          ))}
        </div>
        <Prosa kelas="mt-3 text-[11px] text-neutral-500">{tr('This already includes water from all drinks and food (about 20% of intake usually comes from food). Spread it across the day rather than drinking it all at once.')}</Prosa>
          </>
        )}
      </Card>
    </div>
  )
}

export default HydrationCalculator
