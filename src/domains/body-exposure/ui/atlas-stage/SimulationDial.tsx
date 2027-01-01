// One control and one number for the whole-body simulation on the atlas stage: pick a state, see the body light up,
// read the cardiac output. Everything shown is computed by lib/bodySim; nothing here is a measurement of the viewer.

import { useEffect, useState, type ComponentType } from 'react'
import { createPortal } from 'react-dom'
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

  useEffect(() => {
    if (!editOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setEditOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editOpen])

  const activeScenarioLabel = MOTION_SCENARIOS.find((s) => s.key === scenario)?.label ?? scenario

  if (hidden) {
    return (
      <button
        type="button"
        data-pmd-native="true"
        onClick={() => setHidden(false)}
        aria-label="Show simulation controls"
        data-sim-dial={result.ok ? result.scenarioKey : 'unavailable'}
        data-sim-dial-collapsed
        className="dark"
        style={{
          ...glass,
          background: TONE.bg,
          minHeight: TOUCH,
          borderRadius: 9999,
          padding: '0 14px',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          cursor: 'pointer',
          color: TONE.text,
          fontSize: 12,
          fontWeight: 700,
        }}
      >
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: TONE.sim }}>
          Simulated
        </span>
        <span style={{ color: TONE.dim, fontWeight: 600 }}>{activeScenarioLabel}</span>
        {result.ok && (
          <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
            {fixed(result.readout.cardiacOutputLMin, 1)} L/min
          </span>
        )}
        <span style={{ fontSize: 11, color: TONE.ref, fontWeight: 700, borderLeft: `1px solid ${TONE.lineStrong}`, paddingLeft: 10 }}>
          Controls ▾
        </span>
      </button>
    )
  }

  const popupContent = editOpen && liveInput && onChangeInput ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit Vitals and Environment Simulation"
      data-pmd-liquid="off"
      data-pmd-unclamped="true"
      className="dark fixed inset-0 z-[260] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) setEditOpen(false) }}
    >
      <div
        data-live-editable-sim="v1"
        data-pmd-liquid="off"
        data-pmd-unclamped="true"
        className="w-full max-w-5xl overflow-y-auto rounded-[20px] border border-white/15 bg-[#090e16] p-5 text-slate-100 shadow-2xl"
        style={{
          maxHeight: '90vh',
          color: '#f1f5f9',
          colorScheme: 'dark',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            paddingBottom: 12,
            borderBottom: `1px solid ${TONE.line}`,
          }}
        >
          <div>
            <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: TONE.sim }}>
              Simulated Physiology · {activeScenarioLabel}
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: TONE.text, marginTop: 2 }}>
              {isCustomModified ? 'Edit Vitals (Custom Override)' : 'Edit Vitals & Environment'}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {liveOutput && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(255,255,255,0.05)', border: `1px solid ${TONE.line}`, fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                  <span style={{ color: TONE.faint, marginRight: 4 }}>BP</span>
                  {Math.round(liveOutput.systolic)}/{Math.round(liveOutput.diastolic)}
                </span>
                <span style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(255,255,255,0.05)', border: `1px solid ${TONE.line}`, fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                  <span style={{ color: TONE.faint, marginRight: 4 }}>PaO₂/CO₂</span>
                  {Math.round(liveOutput.pao2)}/{Math.round(liveOutput.paco2)}
                </span>
                <span style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(255,255,255,0.05)', border: `1px solid ${TONE.line}`, fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: liveOutput.lactate > 2.2 ? '#fbbf24' : TONE.liveText }}>
                  <span style={{ color: TONE.faint, marginRight: 4 }}>pH · Lac</span>
                  {liveOutput.ph.toFixed(2)} · {liveOutput.lactate.toFixed(1)}
                </span>
              </div>
            )}

            {isCustomModified && onResetInput && (
              <button
                type="button"
                data-pmd-native="true"
                onClick={onResetInput}
                style={{ minHeight: 36, borderRadius: 10, border: `1px solid ${TONE.lineStrong}`, background: 'rgba(255,255,255,0.06)', color: TONE.sim, fontSize: 12, fontWeight: 700, padding: '0 12px', cursor: 'pointer' }}
              >
                Reset baseline
              </button>
            )}

            <button
              type="button"
              data-pmd-native="true"
              onClick={() => setEditOpen(false)}
              style={{ minHeight: 36, borderRadius: 10, border: `1px solid ${TONE.lineStrong}`, background: 'rgba(255,255,255,0.08)', color: TONE.text, fontSize: 12, fontWeight: 700, padding: '0 14px', cursor: 'pointer' }}
            >
              Done ✕
            </button>
          </div>
        </div>

        <div
          style={{
            marginTop: 14,
            display: 'grid',
            gridTemplateColumns: compact ? '1fr' : 'minmax(0, 1.55fr) minmax(260px, 1fr)',
            gap: 16,
            alignItems: 'start',
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: TONE.ref, marginBottom: 8 }}>
              Cardiopulmonary &amp; Renal Vitals
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: compact ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '10px 14px' }}>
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
                <label
                  key={ctrl.key}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    fontSize: 12,
                    color: TONE.dim,
                    padding: '8px 10px',
                    borderRadius: 12,
                    background: 'rgba(255,255,255,0.03)',
                    border: `1px solid ${TONE.line}`,
                  }}
                >
                  <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontWeight: 600, color: TONE.text }}>{ctrl.label}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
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
                        style={{
                          width: 60,
                          minHeight: 32,
                          padding: '2px 6px',
                          borderRadius: 8,
                          border: `1px solid ${TONE.lineStrong}`,
                          background: TONE.panelSolid,
                          color: TONE.text,
                          fontSize: 12,
                          fontWeight: 700,
                          textAlign: 'right',
                        }}
                      />
                      <span style={{ fontSize: 11, color: TONE.faint, minWidth: 26 }}>{ctrl.unit}</span>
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
                    style={{ width: '100%', minHeight: 28, accentColor: '#22d3ee', cursor: 'pointer' }}
                  />
                </label>
              ))}
            </div>
          </div>

          {environment && onChangeEnvironment && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: TONE.liveText }}>
                Environment / Ecosystem Coupling
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {([
                  { key: 'altitudeM', label: 'Altitude', unit: 'm', min: 0, max: 5500, step: 250, val: environment.altitudeM, onSet: (v: number) => onChangeEnvironment({ altitudeM: v }) },
                  { key: 'ambientTempC', label: 'Ambient Temp', unit: '°C', min: 0, max: 45, step: 1, val: environment.ambientTempC, onSet: (v: number) => onChangeEnvironment({ ambientTempC: v }) },
                  { key: 'pm25UgM3', label: 'PM2.5 Air', unit: 'µg/m³', min: 0, max: 300, step: 10, val: environment.pm25UgM3, onSet: (v: number) => onChangeEnvironment({ pm25UgM3: v }) },
                  { key: 'hydrationPct', label: 'Hydration', unit: '%', min: 65, max: 115, step: 5, val: environment.hydrationPct, onSet: (v: number) => onChangeEnvironment({ hydrationPct: v }) },
                ]).map((ctrl) => (
                  <label
                    key={ctrl.key}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      fontSize: 12,
                      color: TONE.dim,
                      padding: '8px 10px',
                      borderRadius: 12,
                      background: 'rgba(255,255,255,0.03)',
                      border: `1px solid ${TONE.line}`,
                    }}
                  >
                    <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontWeight: 600, color: TONE.text }}>{ctrl.label}</span>
                      <span style={{ fontWeight: 700, color: TONE.liveText, fontVariantNumeric: 'tabular-nums' }}>{ctrl.val} {ctrl.unit}</span>
                    </span>
                    <input
                      type="range"
                      aria-label={ctrl.label}
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={ctrl.val}
                      onChange={(e) => ctrl.onSet(Number(e.target.value))}
                      style={{ width: '100%', minHeight: 28, accentColor: '#34d399', cursor: 'pointer' }}
                    />
                  </label>
                ))}
              </div>
              <div style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(255,255,255,0.03)', border: `1px solid ${TONE.line}`, fontSize: 11, lineHeight: 1.5, color: TONE.faint }}>
                Simulated physiological overrides update cardiac output and 3D vessel lighting immediately. Values stay strictly non-clinical.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  ) : null

  return (
    <div
      role="group"
      aria-label="Whole-body simulation"
      data-sim-dial={result.ok ? result.scenarioKey : 'unavailable'}
      className="dark"
      style={{
        ...glass,
        background: TONE.bg,
        borderRadius: 14,
        padding: compact ? '8px 10px' : '10px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        width: '100%',
        maxWidth: '100%',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: compact ? 8 : 14,
          flexWrap: 'wrap',
          width: '100%',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 10 : 14, flexWrap: 'wrap', minWidth: 0 }}>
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
              <span style={{ fontVariantNumeric: 'tabular-nums', color: TONE.text, fontWeight: 800, fontSize: compact ? 20 : 28, lineHeight: 1 }}>
                {fixed(result.readout.cardiacOutputLMin, 1)}
                <span style={{ fontSize: compact ? 11 : 13, fontWeight: 700, color: TONE.dim }}> L/min</span>
              </span>
              <span style={{ fontSize: 11, color: TONE.dim, marginTop: 2 }}>Cardiac output</span>
            </div>
          ) : (
            <span role="status" style={{ fontSize: 12, color: TONE.gate }}>Simulation unavailable for this state.</span>
          )}

          {stalled && !running && result.ok && (
            <span role="status" data-sim-stalled style={{ fontSize: 11, color: TONE.dim, maxWidth: compact ? 140 : 180 }}>Paused to keep this device responsive.</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginLeft: 'auto' }}>
          {insideHidden && result.ok && (
            <button
              type="button"
              data-pmd-native="true"
              onClick={onSeeInside}
              data-sim-see-inside
              style={{ minHeight: TOUCH, borderRadius: 12, border: `1px solid ${TONE.sim}`, background: 'transparent', color: TONE.sim, fontSize: 12, fontWeight: 800, padding: '0 12px', cursor: 'pointer' }}
            >
              See it inside
            </button>
          )}

          {liveInput && onChangeInput && (
            <div data-live-editable-sim="v1" style={{ display: 'inline-flex' }}>
              <button
                type="button"
                data-pmd-native="true"
                aria-expanded={editOpen}
                onClick={() => setEditOpen(true)}
                style={{
                  minHeight: TOUCH,
                  borderRadius: 12,
                  border: `1px solid ${TONE.lineStrong}`,
                  background: isCustomModified ? 'rgba(56, 189, 248, 0.16)' : TONE.panelSolid,
                  color: TONE.ref,
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '0 14px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>{isCustomModified ? 'Vitals (Custom)' : 'Edit Vitals'}</span>
                <span aria-hidden style={{ fontSize: 11, color: TONE.dim }}>↗</span>
              </button>
            </div>
          )}

          <button
            type="button"
            data-pmd-native="true"
            onClick={onToggle}
            aria-pressed={running}
            aria-label={running ? 'Pause simulation' : 'Play simulation'}
            disabled={!result.ok}
            style={{
              minWidth: TOUCH,
              minHeight: TOUCH,
              borderRadius: 12,
              border: `1px solid ${TONE.lineStrong}`,
              background: running ? TONE.active : TONE.panelSolid,
              color: TONE.text,
              fontSize: 14,
              fontWeight: 800,
              cursor: result.ok ? 'pointer' : 'not-allowed',
              opacity: result.ok ? 1 : 0.5,
            }}
          >
            <span aria-hidden>{running ? '❚❚' : '▶'}</span>
          </button>

          <button
            type="button"
            data-pmd-native="true"
            onClick={() => setHidden(true)}
            aria-label="Hide simulation controls"
            data-sim-dial-hide
            style={{
              minHeight: TOUCH,
              borderRadius: 12,
              border: `1px solid ${TONE.lineStrong}`,
              background: 'rgba(255,255,255,0.04)',
              color: TONE.dim,
              fontSize: 12,
              fontWeight: 700,
              padding: '0 12px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <span aria-hidden>Hide ▴</span>
          </button>
        </div>
      </div>

      {result.ok && (
        <details data-sim-outputs style={{ width: '100%', borderTop: `1px solid ${TONE.line}`, paddingTop: 4 }}>
          <summary
            style={{
              minHeight: 34,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 700,
              color: TONE.dim,
              listStyle: 'none',
            }}
          >
            <span>▸ System outputs</span>
            {resting.ok && (
              <span style={{ fontSize: 11, color: TONE.faint, fontWeight: 500 }}>
                MAP {fixed(result.readout.mapMmHg, 0)} mmHg · SaO₂ {fixed(result.readout.sao2Pct, 0)}% · Urine {fixed(result.readout.urineMlPerHour, 0)} mL/h
              </span>
            )}
          </summary>
          {resting.ok && <small style={{ display: 'block', marginTop: 6, marginBottom: 6, color: TONE.dim }}>Top · scenario　 Bottom · rest</small>}
          <dl
            style={{
              display: 'grid',
              gridTemplateColumns: compact ? '1fr' : 'repeat(3, minmax(0, 1fr))',
              gap: 10,
              margin: '6px 0 4px',
              fontSize: 12,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {systemMetrics.map(({ key, label, unit }) => {
              const value = result.readout[key]
              const baseline = resting.ok ? resting.readout[key] : null
              const ceiling = Math.max(1, value, baseline ?? 0)
              return (
                <div
                  key={key}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.03)',
                    border: `1px solid ${TONE.line}`,
                  }}
                >
                  <dt style={{ color: TONE.dim, fontSize: 11 }}>{label}</dt>
                  {/* The bar lives inside <dd>: a <dl> group may only hold dt/dd (axe definition-list). */}
                  <dd style={{ margin: '2px 0 0', fontWeight: 700, color: TONE.text }}>
                    {fixed(value, 0)}{unit}
                    {baseline !== null && (
                      <svg
                        role="img"
                        aria-label={`Scenario ${fixed(value, 0)}${unit}, rest ${fixed(baseline, 0)}${unit}`}
                        viewBox="0 0 100 10"
                        preserveAspectRatio="none"
                        width="100%"
                        height="10"
                        style={{ display: 'block', marginTop: 4 }}
                      >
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
      )}

      {popupContent && (typeof document !== 'undefined' ? createPortal(popupContent, document.body) : popupContent)}
    </div>
  )
}
