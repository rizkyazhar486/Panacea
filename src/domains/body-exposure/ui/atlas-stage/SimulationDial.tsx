// One control and one number for the whole-body simulation on the atlas stage: pick a state, see the body light up,
// read the cardiac output. Everything shown is computed by lib/bodySim; nothing here is a measurement of the viewer.

import { useState, type ComponentType } from 'react'
import type { SimInput, SimOutput } from '../../../../lib/bodySim.ts'
import type { BodyMotionResult } from '../../engine/body-motion/bodyMotion.ts'
import { MOTION_SCENARIOS, planScenarioMotion } from '../../engine/body-motion/bodyMotion.ts'
import type { EnvironmentExposomeInput } from '../../engine/environmentPhysiologyCoupling.ts'
import { TONE, TOUCH, glass } from './stageTokens'
import { NativeSelect, type ScenarioPickerProps } from './NativeSelect'

export interface SimulationDialProps {
  /** Scenario picker supplied by the composition root; a plain select when absent. */
  ScenarioPicker?: ComponentType<ScenarioPickerProps>
  scenario: string
  onScenario: (key: string) => void
  running: boolean
  /** The viewer paused the light itself because this device could not keep up. */
  stalled?: boolean
  onToggle: () => void
  result: BodyMotionResult
  compact: boolean
  /** The lit organs (heart, lungs, kidneys, great vessels) are not on the stage at the current depth. */
  insideHidden: boolean
  onSeeInside: () => void
  liveInput?: SimInput
  liveOutput?: SimOutput
  isCustomModified?: boolean
  onChangeInput?: (patch: Partial<SimInput>) => void
  onResetInput?: () => void
  environment?: EnvironmentExposomeInput
  onChangeEnvironment?: (patch: Partial<EnvironmentExposomeInput>) => void
}

const fixed = (v: number, digits: number) => v.toFixed(digits)

const resting = planScenarioMotion('normal')
const systemMetrics = [
  { key: 'mapMmHg', label: 'Mean arterial pressure', unit: ' mmHg' },
  { key: 'sao2Pct', label: 'Arterial O₂ saturation', unit: '%' },
  { key: 'urineMlPerHour', label: 'Urine output', unit: ' mL/h' },
] as const

export function SimulationDial({
  scenario, onScenario, running, stalled = false, onToggle, result, compact, insideHidden, onSeeInside,
  liveInput, liveOutput, isCustomModified = false, onChangeInput, onResetInput, environment, onChangeEnvironment,
  ScenarioPicker = NativeSelect,
}: SimulationDialProps) {
  // Hiding folds the card to one chip; the simulation keeps running so the lit body on the stage does not change.
  // On phones, start with a compact summary chip.
  const [hidden, setHidden] = useState(compact)
  const [editOpen, setEditOpen] = useState(false)
  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => setHidden(false)}
        aria-label="Show simulation controls"
        data-sim-dial={result.ok ? result.scenarioKey : 'unavailable'}
        data-sim-dial-collapsed
        style={{ ...glass, minHeight: TOUCH, borderRadius: 9999, padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', color: TONE.text, fontSize: 12, fontWeight: 800 }}
      >
        <span style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: TONE.sim }}>Simulated</span>
        {result.ok && <span style={{ fontVariantNumeric: 'tabular-nums' }}>{fixed(result.readout.cardiacOutputLMin, 1)} L/min</span>}
      </button>
    )
  }
  return (
    <div
      role="group"
      aria-label="Whole-body simulation"
      data-sim-dial={result.ok ? result.scenarioKey : 'unavailable'}
      style={{ ...glass, borderRadius: 14, padding: compact ? '6px 8px' : '10px 12px', display: 'flex', alignItems: 'center', gap: compact ? 8 : 12, flexWrap: 'wrap', maxWidth: '100%' }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: TONE.sim }}>Simulated</span>
        {/* Daftar skenario panjang: cari dengan mengetik, bukan menggulir dropdown OS. */}
        <ScenarioPicker
          aria-label="Simulation scenario"
          value={scenario}
          onValueChange={onScenario}
          options={MOTION_SCENARIOS.map((s) => ({ value: s.key, label: s.label }))}
          searchPlaceholder="Search a scenario…"
          emptyText="No scenario matches."
          data-sim-scenario-select="true"
          className="rounded-[10px] px-2"
          style={{
            minHeight: TOUCH,
            width: compact ? 150 : 200,
            maxWidth: '100%',
            background: TONE.panelSolid,
            color: TONE.text,
            border: `1px solid ${TONE.lineStrong}`,
            fontSize: 13,
            fontWeight: 700,
          }}
        />
      </div>

      {result.ok ? (
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }} data-sim-readout>
          <span style={{ fontVariantNumeric: 'tabular-nums', color: TONE.text, fontWeight: 800, fontSize: compact ? 20 : 30, lineHeight: 1 }}>
            {fixed(result.readout.cardiacOutputLMin, 1)}
            <span style={{ fontSize: compact ? 11 : 13, fontWeight: 700, color: TONE.dim }}> L/min</span>
          </span>
          <span style={{ fontSize: 11, color: TONE.dim }}>Cardiac output</span>
          <details data-sim-outputs>
            <summary style={{ minHeight: TOUCH, alignContent: 'center', cursor: 'pointer', fontSize: 12, color: TONE.dim }}>System outputs</summary>
            {resting.ok && <small style={{ color: TONE.dim }}>Top · scenario　 Bottom · rest</small>}
            <dl style={{ display: 'grid', gridTemplateColumns: 'auto auto', gap: '4px 10px', margin: 0, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
              {systemMetrics.map(({ key, label, unit }) => {
                const value = result.readout[key]
                const baseline = resting.ok ? resting.readout[key] : null
                const ceiling = Math.max(1, value, baseline ?? 0)
                return (
                  <div key={key} style={{ gridColumn: '1 / -1' }}>
                    <dt style={{ color: TONE.dim }}>{label}</dt>
                    {/* The bar lives inside <dd>: a <dl> group may only hold dt/dd (axe definition-list). */}
                    <dd style={{ margin: 0 }}>
                      {fixed(value, 0)}{unit}
                      {baseline !== null && (
                        <svg role="img" aria-label={`Scenario ${fixed(value, 0)}${unit}, rest ${fixed(baseline, 0)}${unit}`}
                          viewBox="0 0 100 10" preserveAspectRatio="none" width="100%" height="10" style={{ display: 'block' }}>
                          <rect width={100 * value / ceiling} height="5" fill={TONE.sim} />
                          <rect y="7" width={100 * baseline / ceiling} height="2" fill={TONE.dim} />
                        </svg>
                      )}
                    </dd>
                  </div>
                )
              })}
            </dl>
          </details>
        </div>
      ) : (
        <span role="status" style={{ fontSize: 12, color: TONE.gate }}>Simulation unavailable for this state.</span>
      )}

      {stalled && !running && result.ok && (
        <span role="status" data-sim-stalled style={{ fontSize: 11, color: TONE.dim, maxWidth: compact ? 140 : 180 }}>Paused to keep this device responsive.</span>
      )}

      {insideHidden && result.ok && (
        <button
          type="button"
          onClick={onSeeInside}
          data-sim-see-inside
          style={{ minHeight: TOUCH, borderRadius: 12, border: `1px solid ${TONE.sim}`, background: 'transparent', color: TONE.sim, fontSize: 12, fontWeight: 800, padding: '0 10px', cursor: 'pointer' }}
        >
          See it inside
        </button>
      )}

      <button
        type="button"
        onClick={onToggle}
        aria-pressed={running}
        aria-label={running ? 'Pause simulation' : 'Play simulation'}
        disabled={!result.ok}
        style={{ minWidth: TOUCH, minHeight: TOUCH, borderRadius: 12, border: `1px solid ${TONE.lineStrong}`, background: running ? TONE.active : TONE.panelSolid, color: TONE.text, fontSize: 14, fontWeight: 800, cursor: result.ok ? 'pointer' : 'not-allowed', opacity: result.ok ? 1 : 0.5 }}
      >
        <span aria-hidden>{running ? '❚❚' : '▶'}</span>
      </button>

      {liveInput && onChangeInput && (
        <div data-live-editable-sim="v1" style={{ width: '100%', borderTop: `1px solid ${TONE.line}`, paddingTop: 6, marginTop: 2 }}>
          <button
            type="button"
            aria-expanded={editOpen}
            onClick={() => setEditOpen((v) => !v)}
            style={{ width: '100%', minHeight: TOUCH, borderRadius: 10, border: `1px solid ${TONE.lineStrong}`, background: editOpen ? 'rgba(56, 189, 248, 0.14)' : TONE.panelSolid, color: TONE.ref, fontSize: 12, fontWeight: 700, padding: '0 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
          >
            <span>{isCustomModified ? 'Vitals (Custom)' : 'Edit Vitals'}</span>
            <span aria-hidden>{editOpen ? '▾' : '▸'}</span>
          </button>

          {editOpen && (
            <div style={{ marginTop: 8 }}>
              {liveOutput && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 8 }}>
                  <div style={{ padding: '6px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: `1px solid ${TONE.line}` }}>
                    <div style={{ fontSize: 11, color: TONE.faint }}>BP</div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: TONE.text, fontVariantNumeric: 'tabular-nums' }}>
                      {Math.round(liveOutput.systolic)}/{Math.round(liveOutput.diastolic)}
                    </div>
                  </div>
                  <div style={{ padding: '6px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: `1px solid ${TONE.line}` }}>
                    <div style={{ fontSize: 11, color: TONE.faint }}>PaO₂/CO₂</div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: TONE.text, fontVariantNumeric: 'tabular-nums' }}>
                      {Math.round(liveOutput.pao2)}/{Math.round(liveOutput.paco2)}
                    </div>
                  </div>
                  <div style={{ padding: '6px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: `1px solid ${TONE.line}` }}>
                    <div style={{ fontSize: 11, color: TONE.faint }}>pH · Lac</div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: liveOutput.lactate > 2.2 ? '#fbbf24' : TONE.liveText, fontVariantNumeric: 'tabular-nums' }}>
                      {liveOutput.ph.toFixed(2)} · {liveOutput.lactate.toFixed(1)}
                    </div>
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                {([
                  { key: 'heartRate', label: 'Heart Rate', unit: 'bpm', min: 35, max: 195, step: 1, val: liveInput.heartRate, onSet: (v: number) => onChangeInput({ heartRate: v }) },
                  { key: 'respRate', label: 'Resp Rate', unit: '/m', min: 6, max: 44, step: 1, val: liveInput.respRate, onSet: (v: number) => onChangeInput({ respRate: v }) },
                  { key: 'svr', label: 'SVR Tone', unit: '×', min: 0.35, max: 2.2, step: 0.05, val: liveInput.svr, onSet: (v: number) => onChangeInput({ svr: v }) },
                  { key: 'contractility', label: 'Contractility', unit: '×', min: 0.3, max: 1.8, step: 0.05, val: liveInput.contractility, onSet: (v: number) => onChangeInput({ contractility: v }) },
                  { key: 'bloodVolume', label: 'Blood Vol', unit: '×', min: 0.55, max: 1.35, step: 0.05, val: liveInput.bloodVolume, onSet: (v: number) => onChangeInput({ bloodVolume: v }) },
                  { key: 'hemoglobin', label: 'Hemoglobin', unit: 'g/dL', min: 5, max: 20, step: 0.5, val: liveInput.hemoglobin, onSet: (v: number) => onChangeInput({ hemoglobin: v }) },
                  { key: 'fio2', label: 'FiO₂', unit: '%', min: 21, max: 100, step: 1, val: Math.round(liveInput.fio2 * 100), onSet: (v: number) => onChangeInput({ fio2: v / 100 }) },
                  { key: 'shuntFraction', label: 'Lung Shunt', unit: '%', min: 2, max: 55, step: 1, val: Math.round(liveInput.shuntFraction * 100), onSet: (v: number) => onChangeInput({ shuntFraction: v / 100 }) },
                  { key: 'renalFunction', label: 'Renal Func', unit: '%', min: 10, max: 120, step: 5, val: Math.round(liveInput.renalFunction * 100), onSet: (v: number) => onChangeInput({ renalFunction: v / 100 }) },
                  { key: 'tidalVolume', label: 'Tidal Vol', unit: 'mL', min: 220, max: 900, step: 20, val: liveInput.tidalVolume, onSet: (v: number) => onChangeInput({ tidalVolume: v }) },
                ]).map((ctrl) => (
                  <label key={ctrl.key} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: TONE.dim }}>
                    <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                      <span>{ctrl.label}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                        <input
                          type="number"
                          aria-label={`${ctrl.label} number`}
                          min={ctrl.min}
                          max={ctrl.max}
                          step={ctrl.step}
                          value={ctrl.val}
                          onChange={(e) => {
                            const n = Number(e.target.value)
                            if (Number.isFinite(n)) ctrl.onSet(Math.min(ctrl.max, Math.max(ctrl.min, n)))
                          }}
                          style={{ width: 60, minHeight: TOUCH, padding: '4px 6px', borderRadius: 8, border: `1px solid ${TONE.lineStrong}`, background: TONE.panelSolid, color: TONE.text, fontSize: 12, fontWeight: 700, textAlign: 'right' }}
                        />
                        <span style={{ fontSize: 11, color: TONE.faint }}>{ctrl.unit}</span>
                      </span>
                    </span>
                    <input
                      type="range"
                      aria-label={ctrl.label}
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={ctrl.val}
                      onChange={(e) => ctrl.onSet(Number(e.target.value))}
                      style={{ width: '100%', minHeight: TOUCH, accentColor: '#22d3ee' }}
                    />
                  </label>
                ))}
              </div>

              {environment && onChangeEnvironment && (
                <div style={{ marginTop: 10, paddingTop: 8, borderTop: `1px solid ${TONE.line}` }}>
                  <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: TONE.liveText, marginBottom: 6 }}>
                    Environment / Ecosystem Coupling
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                    {([
                      { key: 'altitudeM', label: 'Altitude', unit: 'm', min: 0, max: 5500, step: 250, val: environment.altitudeM, onSet: (v: number) => onChangeEnvironment({ altitudeM: v }) },
                      { key: 'ambientTempC', label: 'Ambient Temp', unit: '°C', min: 0, max: 45, step: 1, val: environment.ambientTempC, onSet: (v: number) => onChangeEnvironment({ ambientTempC: v }) },
                      { key: 'pm25UgM3', label: 'PM2.5 Air', unit: 'µg/m³', min: 0, max: 300, step: 10, val: environment.pm25UgM3, onSet: (v: number) => onChangeEnvironment({ pm25UgM3: v }) },
                      { key: 'hydrationPct', label: 'Hydration', unit: '%', min: 65, max: 115, step: 5, val: environment.hydrationPct, onSet: (v: number) => onChangeEnvironment({ hydrationPct: v }) },
                    ]).map((ctrl) => (
                      <label key={ctrl.key} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: TONE.dim }}>
                        <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                          <span>{ctrl.label}</span>
                          <span style={{ fontWeight: 700, color: TONE.text, fontVariantNumeric: 'tabular-nums' }}>{ctrl.val} {ctrl.unit}</span>
                        </span>
                        <input
                          type="range"
                          aria-label={ctrl.label}
                          min={ctrl.min}
                          max={ctrl.max}
                          step={ctrl.step}
                          value={ctrl.val}
                          onChange={(e) => ctrl.onSet(Number(e.target.value))}
                          style={{ width: '100%', minHeight: TOUCH, accentColor: '#34d399' }}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {isCustomModified && onResetInput && (
                <button
                  type="button"
                  onClick={onResetInput}
                  style={{ marginTop: 10, width: '100%', minHeight: TOUCH, borderRadius: 10, border: `1px solid ${TONE.lineStrong}`, background: TONE.panelSolid, color: TONE.sim, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                >
                  Reset to Baseline Scenario
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setHidden(true)}
        aria-label="Hide simulation controls"
        data-sim-dial-hide
        style={{ minWidth: TOUCH, minHeight: TOUCH, borderRadius: 12, border: `1px solid ${TONE.lineStrong}`, background: 'transparent', color: TONE.dim, fontSize: 16, fontWeight: 800, cursor: 'pointer' }}
      >
        <span aria-hidden>×</span>
      </button>
    </div>
  )
}
