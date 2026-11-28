// One control and one number for the whole-body simulation on the atlas stage: pick a state, see the body light up,
// read the cardiac output. Everything shown is computed by lib/bodySim; nothing here is a measurement of the viewer.

import { useState } from 'react'
import type { BodyMotionResult } from '../../engine/body-motion/bodyMotion.ts'
import { MOTION_SCENARIOS, planScenarioMotion } from '../../engine/body-motion/bodyMotion.ts'
import { TONE, TOUCH, glass } from './stageTokens'

export interface SimulationDialProps {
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
}

const fixed = (v: number, digits: number) => v.toFixed(digits)

const resting = planScenarioMotion('normal')
const systemMetrics = [
  { key: 'mapMmHg', label: 'Mean arterial pressure', unit: ' mmHg' },
  { key: 'sao2Pct', label: 'Arterial O₂ saturation', unit: '%' },
  { key: 'urineMlPerHour', label: 'Urine output', unit: ' mL/h' },
] as const

export function SimulationDial({ scenario, onScenario, running, stalled = false, onToggle, result, compact, insideHidden, onSeeInside }: SimulationDialProps) {
  // Hiding folds the card to one chip; the simulation keeps running so the lit body on the stage does not change.
  // On a phone the card would cover the body, so it starts folded.
  const [hidden, setHidden] = useState(compact)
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
        <select
          aria-label="Simulation scenario"
          value={scenario}
          onChange={(e) => onScenario(e.target.value)}
          style={{ minHeight: TOUCH, maxWidth: compact ? 150 : 200, background: TONE.panelSolid, color: TONE.text, border: `1px solid ${TONE.lineStrong}`, borderRadius: 10, padding: '0 8px', fontSize: 13, fontWeight: 700 }}
        >
          {MOTION_SCENARIOS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>

      {result.ok ? (
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }} data-sim-readout>
          <span style={{ fontVariantNumeric: 'tabular-nums', color: TONE.text, fontWeight: 800, fontSize: compact ? 20 : 30, lineHeight: 1 }}>
            {fixed(result.readout.cardiacOutputLMin, 1)}
            <span style={{ fontSize: compact ? 11 : 13, fontWeight: 700, color: TONE.dim }}> L/min</span>
          </span>
          <span style={{ fontSize: 11, color: TONE.dim }}>Cardiac output</span>
          <details open={!compact} key={compact ? 'compact' : 'wide'}>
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
