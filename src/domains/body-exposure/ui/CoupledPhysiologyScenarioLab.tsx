import { useMemo, useState } from 'react'
import {
  TWENTY_FIVE_COUPLED_PHYSIOLOGICAL_SCENARIOS,
  evaluateCoupledPhysiologicalScenario,
  type CoupledPhysiologicalScenarioId,
} from '../engine/physiology/multiscaleCoupledOrganPhysiologyAndMathSolverEngine'

export interface CoupledPhysiologyScenarioLabProps {
  onBukaOrgan?: (organKey: string) => void
}

interface ScenarioMeta {
  readonly label: string
  readonly shortLabel: string
  readonly focusOrganKey: string
}

const SCENARIO_META: Readonly<Record<CoupledPhysiologicalScenarioId, ScenarioMeta>> = {
  '1_RESTING_HOMEOSTASIS': { label: '1. Resting Homeostasis', shortLabel: 'Resting', focusOrganKey: 'heart' },
  '2_AEROBIC_EXERCISE': { label: '2. Aerobic Exercise', shortLabel: 'Exercise', focusOrganKey: 'heart' },
  '3_POST_EXERCISE_RECOVERY': { label: '3. Post-Exercise Recovery', shortLabel: 'Recovery', focusOrganKey: 'heart' },
  '4_ISOTONIC_DEHYDRATION': { label: '4. Isotonic Dehydration', shortLabel: 'Dehydration', focusOrganKey: 'kidneys' },
  '5_CRYSTALLOID_VOLUME_EXPANSION': { label: '5. Crystalloid Volume Expansion', shortLabel: 'Volume+', focusOrganKey: 'heart' },
  '6_ACUTE_HEMORRHAGE_CLASS_II': { label: '6. Acute Hemorrhage (Class II)', shortLabel: 'Hemorrhage', focusOrganKey: 'heart' },
  '7_ALVEOLAR_HYPOXEMIA': { label: '7. Alveolar Hypoxemia', shortLabel: 'Hypoxemia', focusOrganKey: 'lungs' },
  '8_ACUTE_HYPERCAPNIA': { label: '8. Acute Hypercapnia', shortLabel: 'Hypercapnia', focusOrganKey: 'lungs' },
  '9_BRONCHOSPASM_AIRWAY_OBSTRUCTION': { label: '9. Bronchospasm / Airway Obstruction', shortLabel: 'Bronchospasm', focusOrganKey: 'lungs' },
  '10_SYSTOLIC_HEART_FAILURE_HFrEF': { label: '10. Systolic Heart Failure (HFrEF)', shortLabel: 'HFrEF', focusOrganKey: 'heart' },
  '11_SYSTEMIC_HYPERTENSION_AFTERLOAD': { label: '11. Systemic Hypertension (Afterload)', shortLabel: 'HTN', focusOrganKey: 'heart' },
  '12_PYROGENIC_FEVER': { label: '12. Pyrogenic Fever', shortLabel: 'Fever', focusOrganKey: 'brain' },
  '13_SEPSIS_VASODILATION': { label: '13. Sepsis Vasodilation', shortLabel: 'Sepsis', focusOrganKey: 'heart' },
  '14_PRERENAL_OLIGURIA': { label: '14. Prerenal Oliguria', shortLabel: 'Prerenal', focusOrganKey: 'kidneys' },
  '15_POSTPRANDIAL_HYPERGLYCEMIA': { label: '15. Postprandial Hyperglycemia', shortLabel: 'Postprandial', focusOrganKey: 'pancreas' },
  '16_INSULIN_INDUCED_HYPOGLYCEMIA': { label: '16. Insulin-Induced Hypoglycemia', shortLabel: 'Hypoglycemia', focusOrganKey: 'pancreas' },
  '17_HIGH_ANION_GAP_METABOLIC_ACIDOSIS': { label: '17. High Anion Gap Metabolic Acidosis', shortLabel: 'HAGMA', focusOrganKey: 'kidneys' },
  '18_ACUTE_RESPIRATORY_ACIDOSIS': { label: '18. Acute Respiratory Acidosis', shortLabel: 'Resp Acidosis', focusOrganKey: 'lungs' },
  '19_HYPERVENTILATION_RESPIRATORY_ALKALOSIS': { label: '19. Hyperventilation (Resp Alkalosis)', shortLabel: 'Resp Alkalosis', focusOrganKey: 'lungs' },
  '20_VOMITING_METABOLIC_ALKALOSIS': { label: '20. Vomiting Metabolic Alkalosis', shortLabel: 'Met Alkalosis', focusOrganKey: 'stomach' },
  '21_ENVIRONMENTAL_HEAT_STRESS': { label: '21. Environmental Heat Stress', shortLabel: 'Heat Stress', focusOrganKey: 'skin' },
  '22_COLD_THERMOGENESIS': { label: '22. Cold Thermogenesis', shortLabel: 'Cold', focusOrganKey: 'skin' },
  '23_SLOW_WAVE_SLEEP_PARASYMPATHETIC': { label: '23. Slow-Wave Sleep (Parasympathetic)', shortLabel: 'Sleep', focusOrganKey: 'brain' },
  '24_SYMPATHOADRENAL_STRESS_FIGHT_FLIGHT': { label: '24. Sympathoadrenal Stress', shortLabel: 'Stress', focusOrganKey: 'adrenal' },
  '25_CHRONIC_ENDURANCE_ADAPTATION': { label: '25. Chronic Endurance Adaptation', shortLabel: 'Endurance', focusOrganKey: 'heart' },
}

const QUICK_PICKS: readonly CoupledPhysiologicalScenarioId[] = [
  '1_RESTING_HOMEOSTASIS',
  '2_AEROBIC_EXERCISE',
  '6_ACUTE_HEMORRHAGE_CLASS_II',
  '7_ALVEOLAR_HYPOXEMIA',
  '13_SEPSIS_VASODILATION',
  '10_SYSTOLIC_HEART_FAILURE_HFrEF',
]

function formatDelta(current: number, base: number, digits = 1, unit = ''): string {
  const diff = current - base
  if (Math.abs(diff) < Math.pow(10, -(digits + 1))) return `0${unit ? ` ${unit}` : ''}`
  const sign = diff > 0 ? '+' : ''
  return `${sign}${diff.toFixed(digits)}${unit ? ` ${unit}` : ''}`
}

function MetricRow({ label, value, unit, delta }: { label: string; value: string; unit: string; delta: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-white/10 py-1 last:border-b-0">
      <span className="text-[10.5px] text-slate-300">{label}</span>
      <span className="font-mono text-[10.5px] text-white">
        <b>{value}</b> {unit} <span className="text-[10px] text-cyan-200">({delta})</span>
      </span>
    </div>
  )
}

export function CoupledPhysiologyScenarioLab({ onBukaOrgan }: CoupledPhysiologyScenarioLabProps) {
  const [scenarioId, setScenarioId] = useState<CoupledPhysiologicalScenarioId>('1_RESTING_HOMEOSTASIS')

  const baseline = useMemo(() => evaluateCoupledPhysiologicalScenario('1_RESTING_HOMEOSTASIS'), [])
  const selected = useMemo(() => evaluateCoupledPhysiologicalScenario(scenarioId), [scenarioId])
  const meta = SCENARIO_META[scenarioId]

  const chainSteps = [
    { key: 'Structure', value: selected.mechanisticChain.structure },
    { key: 'Function', value: selected.mechanisticChain.function },
    { key: 'Mechanism', value: selected.mechanisticChain.mechanism },
    { key: 'Dysfunction', value: selected.mechanisticChain.dysfunction },
    { key: 'Manifestation', value: selected.mechanisticChain.manifestation },
    { key: 'Measurement', value: selected.mechanisticChain.measurement },
  ]

  return (
    <div
      data-coupled-physiology-scenario-lab="v1"
      className="space-y-2.5 rounded-xl border border-cyan-400/25 bg-cyan-950/20 p-3 text-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-black uppercase tracking-wider text-cyan-300">
            25-Scenario Coupled Organ Physiology Comparator
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-amber-200">
            {selected.truthClass} · Reference physiological model (not patient measurement) · clinically_reviewed={String(selected.clinicallyReviewed)} (C6 Deferred)
          </div>
        </div>
        {onBukaOrgan && (
          <button
            type="button"
            data-coupled-scenario-focus={meta.focusOrganKey}
            onClick={() => onBukaOrgan(meta.focusOrganKey)}
            className="min-h-11 rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-3 text-[11px] font-black text-white"
          >
            Highlight {meta.focusOrganKey} in 3D Body →
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick physiological scenarios">
        {QUICK_PICKS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={scenarioId === id}
            onClick={() => setScenarioId(id)}
            className={`min-h-11 rounded-xl border px-2.5 text-[11px] font-bold transition ${
              scenarioId === id
                ? 'border-emerald-400 bg-emerald-500/20 text-white'
                : 'border-white/15 bg-white/5 text-slate-300'
            }`}
          >
            {SCENARIO_META[id].shortLabel}
          </button>
        ))}
      </div>

      <label className="block space-y-1">
        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-300">
          All 25 Scenarios (vs 1. Resting Homeostasis)
        </span>
        <select
          aria-label="Coupled physiological scenario"
          value={scenarioId}
          onChange={(e) => setScenarioId(e.target.value as CoupledPhysiologicalScenarioId)}
          className="min-h-11 w-full rounded-xl border border-white/20 bg-neutral-900 px-3 text-xs font-bold text-white"
        >
          {TWENTY_FIVE_COUPLED_PHYSIOLOGICAL_SCENARIOS.map((id) => (
            <option key={id} value={id}>
              {SCENARIO_META[id].label}
            </option>
          ))}
        </select>
      </label>

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
          <div className="mb-1 font-mono text-[10px] font-black uppercase text-emerald-300">Cardiovascular</div>
          <MetricRow label="Heart Rate" value={String(selected.hemodynamics.heartRateBpm)} unit="bpm" delta={formatDelta(selected.hemodynamics.heartRateBpm, baseline.hemodynamics.heartRateBpm, 0)} />
          <MetricRow label="Stroke Volume" value={String(selected.hemodynamics.strokeVolumeMl)} unit="mL" delta={formatDelta(selected.hemodynamics.strokeVolumeMl, baseline.hemodynamics.strokeVolumeMl, 1)} />
          <MetricRow label="Ejection Fraction" value={String(selected.hemodynamics.ejectionFractionPercent)} unit="%" delta={formatDelta(selected.hemodynamics.ejectionFractionPercent, baseline.hemodynamics.ejectionFractionPercent, 1)} />
          <MetricRow label="Cardiac Output" value={String(selected.hemodynamics.cardiacOutputLMin)} unit="L/min" delta={formatDelta(selected.hemodynamics.cardiacOutputLMin, baseline.hemodynamics.cardiacOutputLMin, 2)} />
          <MetricRow label="MAP" value={String(selected.hemodynamics.meanArterialPressureMmHg)} unit="mmHg" delta={formatDelta(selected.hemodynamics.meanArterialPressureMmHg, baseline.hemodynamics.meanArterialPressureMmHg, 1)} />
          <MetricRow label="SVR" value={String(selected.hemodynamics.svrDynSecCm5)} unit="dyn·s/cm⁵" delta={formatDelta(selected.hemodynamics.svrDynSecCm5, baseline.hemodynamics.svrDynSecCm5, 0)} />
        </div>

        <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
          <div className="mb-1 font-mono text-[10px] font-black uppercase text-cyan-300">Pulmonary &amp; Gas</div>
          <MetricRow label="FiO₂" value={(selected.pulmonary.fiO2Fraction * 100).toFixed(0)} unit="%" delta={formatDelta(selected.pulmonary.fiO2Fraction * 100, baseline.pulmonary.fiO2Fraction * 100, 0)} />
          <MetricRow label="PAO₂" value={String(selected.pulmonary.alveolarPO2MmHg)} unit="mmHg" delta={formatDelta(selected.pulmonary.alveolarPO2MmHg, baseline.pulmonary.alveolarPO2MmHg, 1)} />
          <MetricRow label="PaO₂" value={String(selected.pulmonary.arterialPaO2MmHg)} unit="mmHg" delta={formatDelta(selected.pulmonary.arterialPaO2MmHg, baseline.pulmonary.arterialPaO2MmHg, 1)} />
          <MetricRow label="PaCO₂" value={String(selected.pulmonary.arterialPaCO2MmHg)} unit="mmHg" delta={formatDelta(selected.pulmonary.arterialPaCO2MmHg, baseline.pulmonary.arterialPaCO2MmHg, 1)} />
          <MetricRow label="A–a Gradient" value={String(selected.pulmonary.aaGradientMmHg)} unit="mmHg" delta={formatDelta(selected.pulmonary.aaGradientMmHg, baseline.pulmonary.aaGradientMmHg, 1)} />
          <MetricRow label="P50 / SpO₂" value={`${selected.pulmonary.p50MmHg} / ${selected.pulmonary.spo2Pct}`} unit="mmHg/%" delta={formatDelta(selected.pulmonary.spo2Pct, baseline.pulmonary.spo2Pct, 1, 'pp')} />
        </div>

        <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
          <div className="mb-1 font-mono text-[10px] font-black uppercase text-amber-300">Acid-Base &amp; Ions</div>
          <MetricRow label="Arterial pH" value={selected.acidBaseAndElectrolytes.arterialPh.toFixed(3)} unit={selected.acidBaseAndElectrolytes.acidBaseStatus} delta={formatDelta(selected.acidBaseAndElectrolytes.arterialPh, baseline.acidBaseAndElectrolytes.arterialPh, 3)} />
          <MetricRow label="HCO₃⁻" value={String(selected.acidBaseAndElectrolytes.bicarbonateMmolL)} unit="mmol/L" delta={formatDelta(selected.acidBaseAndElectrolytes.bicarbonateMmolL, baseline.acidBaseAndElectrolytes.bicarbonateMmolL, 1)} />
          <MetricRow label="Serum K⁺" value={selected.acidBaseAndElectrolytes.potassiumMmolL.toFixed(1)} unit="mmol/L" delta={formatDelta(selected.acidBaseAndElectrolytes.potassiumMmolL, baseline.acidBaseAndElectrolytes.potassiumMmolL, 1)} />
          <MetricRow label="Nernst E_K" value={String(selected.acidBaseAndElectrolytes.nernstPotassiumMv)} unit="mV" delta={formatDelta(selected.acidBaseAndElectrolytes.nernstPotassiumMv, baseline.acidBaseAndElectrolytes.nernstPotassiumMv, 1)} />
        </div>

        <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
          <div className="mb-1 font-mono text-[10px] font-black uppercase text-fuchsia-300">Renal Autoregulation</div>
          <MetricRow label="Estimated GFR" value={String(selected.renal.estimatedGfrMlMin)} unit="mL/min" delta={formatDelta(selected.renal.estimatedGfrMlMin, baseline.renal.estimatedGfrMlMin, 1)} />
          <MetricRow label="Urine Osmolality" value={String(selected.renal.finalUrineOsmolalityMosmKg)} unit="mOsm/kg" delta={formatDelta(selected.renal.finalUrineOsmolalityMosmKg, baseline.renal.finalUrineOsmolalityMosmKg, 0)} />
          <div className="pt-1 font-mono text-[10px] text-slate-300">
            TGF State: <b className="text-white">{selected.renal.tubuloglomerularFeedbackState}</b>
          </div>
        </div>
      </div>

      <div data-coupled-mechanistic-chain="v1" className="rounded-lg border border-white/10 bg-black/35 p-2.5">
        <div className="mb-1 font-mono text-[10px] font-black uppercase text-slate-200">
          Structure → Function → Mechanism → Dysfunction → Manifestation → Measurement
        </div>
        <div className="grid gap-1 sm:grid-cols-2">
          {chainSteps.map((s) => (
            <div key={s.key} className="text-[10.5px] text-slate-300">
              <b className="text-white">{s.key}:</b> {s.value}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
