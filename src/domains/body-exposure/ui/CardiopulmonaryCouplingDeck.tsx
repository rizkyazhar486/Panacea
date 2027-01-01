import { useState, useMemo } from 'react';
import {
  evaluateCardiopulmonaryCoupling,
  CARDIOPULMONARY_SCENARIO_PRESETS,
  type CardiopulmonaryInput,
  type CardiopulmonaryScenario,
} from '../engine/cardiopulmonaryCouplingEngine';
import { sliderValueText } from './deck-kit/deckA11y';

const SCENARIOS: ReadonlyArray<{ id: CardiopulmonaryScenario; label: string; badge: string }> = [
  { id: 'normative_rest', label: 'Resting Baseline', badge: 'Normal' },
  { id: 'aerobic_exercise', label: 'Aerobic Exercise', badge: 'Sympathetic Surge' },
  { id: 'hfref_systolic_failure', label: 'HFrEF Failure', badge: 'Severe Uncoupling' },
  { id: 'acute_pulmonary_embolism', label: 'Pulmonary Embolism', badge: 'High Dead Space' },
  { id: 'copd_exacerbation', label: 'COPD Exacerbation', badge: 'Hypoxic HPV' },
];

export function CardiopulmonaryCouplingDeck() {
  const [selectedScenario, setSelectedScenario] = useState<CardiopulmonaryScenario>('normative_rest');
  const [customParams, setCustomParams] = useState<CardiopulmonaryInput>(CARDIOPULMONARY_SCENARIO_PRESETS.normative_rest);

  const handleScenarioChange = (scenario: CardiopulmonaryScenario) => {
    setSelectedScenario(scenario);
    setCustomParams(CARDIOPULMONARY_SCENARIO_PRESETS[scenario]);
  };

  const updateParam = <K extends keyof CardiopulmonaryInput>(key: K, value: number) => {
    setCustomParams((prev) => ({ ...prev, [key]: value }));
  };

  const simulation = useMemo(() => {
    return evaluateCardiopulmonaryCoupling(customParams, selectedScenario);
  }, [customParams, selectedScenario]);

  // Compute SVG PV loop coordinates normalized to SVG viewBox [0 0 320 220]
  const svgData = useMemo(() => {
    if (!simulation.ok) return null;
    const maxV = 260;
    const maxP = 180;
    const toSvgX = (vol: number) => 35 + (vol / maxV) * 265;
    const toSvgY = (press: number) => 195 - (press / maxP) * 165;

    const coords = simulation.pvCoordinates.map((p) => ({
      ...p,
      x: toSvgX(p.volumeMl),
      y: toSvgY(p.pressureMmHg),
    }));

    const pathString = coords.reduce((acc, curr, idx) => {
      return `${acc} ${idx === 0 ? 'M' : 'L'} ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    }, '') + ' Z';

    // ESPVR tangent line from V0 to Pes
    const v0 = customParams.v0Ml ?? 10;
    const xV0 = toSvgX(v0);
    const yV0 = toSvgY(0);
    const xPes = toSvgX(customParams.vesMl);
    const yPes = toSvgY(simulation.endSystolicPressureMmHg);

    // Ea arterial elastance line from (Ved, 0) to (Ves, Pes)
    const xVed = toSvgX(customParams.vedMl);
    const yZero = toSvgY(0);

    // The same numbers the gauges below show, so a screen reader hears what the loop depicts.
    const label = `Left ventricular pressure–volume loop: stroke volume ${simulation.strokeVolumeMl} mL, ejection fraction ${simulation.ejectionFractionPct}%, end-systolic pressure ${simulation.endSystolicPressureMmHg} mmHg`;

    return { coords, pathString, xV0, yV0, xPes, yPes, xVed, yZero, label };
  }, [simulation, customParams]);

  return (
    <article
      data-testid="cardiopulmonary-coupling-deck"
      data-pmd-unclamped="true"
      style={{
        borderRadius: '14px',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        backgroundColor: '#0c1118',
        padding: '14px',
        color: '#f1f5f9',
        colorScheme: 'dark',
      }}
    >
      {/* Header */}
      <header style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '10px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              borderRadius: '6px',
              padding: '2px 7px',
              fontSize: '10px',
              fontWeight: 700,
              textTransform: 'uppercase',
              color: '#67e8f9',
              backgroundColor: 'rgba(6, 182, 212, 0.12)',
              border: '1px solid rgba(6, 182, 212, 0.25)',
              letterSpacing: '0.06em',
              whiteSpace: 'nowrap',
            }}
          >
            Mechanistic Engine
          </span>
          <span
            title="truthClass: mechanistic_simulation_proxy"
            style={{ fontSize: '11px', color: '#94a3b8', whiteSpace: 'nowrap' }}
          >
            Sunagawa 1983 · West 2016 · Guyton 14e
          </span>
        </div>
        <h3 style={{ margin: '8px 0 0', fontSize: '15px', lineHeight: 1.3, fontWeight: 700, color: '#f8fafc' }}>
          Cardiopulmonary Inotropic Coupling & PV-Loop
        </h3>
        <p style={{ margin: '3px 0 0', fontSize: '11.5px', lineHeight: 1.4, color: '#94a3b8' }}>
          Suga–Sagawa ventricular elastance coupled with West lung ventilation–perfusion.
        </p>
      </header>

      {/* Scenario Presets */}
      <div style={{ marginTop: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
          <span style={{ fontSize: '11px', fontWeight: 600, color: '#cbd5e1', letterSpacing: '0.02em' }}>Clinical Scenarios</span>
          <span style={{ fontSize: '10.5px', fontFamily: 'monospace', color: '#fbbf24' }}>simulation_proxy</span>
        </div>
        <div role="group" aria-label="Clinical scenarios" style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
          {SCENARIOS.map((sc) => {
            const active = selectedScenario === sc.id;
            return (
              <button
                key={sc.id}
                type="button"
                data-pmd-native="true"
                aria-pressed={active}
                onClick={() => handleScenarioChange(sc.id)}
                style={{
                  borderRadius: '9999px',
                  padding: '4px 10px',
                  fontSize: '11.5px',
                  lineHeight: 1.3,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  backgroundColor: active ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                  border: active ? '1px solid rgba(34, 211, 238, 0.55)' : '1px solid rgba(255, 255, 255, 0.1)',
                  color: active ? '#a5f3fc' : '#cbd5e1',
                  whiteSpace: 'nowrap',
                }}
              >
                {sc.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content: Live PV Loop & Gauges First, Interactive Controls Below */}
      <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
        {/* Visualizer & Outputs */}
        <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: '10px', minWidth: 0 }}>
          {/* PV Loop SVG */}
          <div
            style={{
              position: 'relative',
              borderRadius: '10px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              padding: '10px 10px 6px',
              backgroundColor: '#060a10',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2px', gap: '6px' }}>
              <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#e2e8f0' }}>LV PV Loop & Elastance</span>
              <span style={{ fontSize: '10.5px', color: '#94a3b8', fontFamily: 'monospace' }}>P (mmHg) vs V (mL)</span>
            </div>

            {svgData ? (
              <svg viewBox="0 0 320 220" role="img" aria-label={svgData.label} style={{ width: '100%', height: '158px', userSelect: 'none', display: 'block' }}>
                {/* Grid Lines */}
                <line x1="35" y1="30" x2="35" y2="195" stroke="#334155" strokeWidth="1" />
                <line x1="35" y1="195" x2="300" y2="195" stroke="#334155" strokeWidth="1" />
                <line x1="35" y1="112" x2="300" y2="112" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />
                <line x1="167" y1="30" x2="167" y2="195" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />

                {/* Axis Labels */}
                <text x="35" y="24" fill="#94a3b8" fontSize="9" textAnchor="middle">P (mmHg)</text>
                <text x="300" y="208" fill="#94a3b8" fontSize="9" textAnchor="end">V (mL)</text>

                {/* ESPVR dashed tangent line */}
                <line
                  x1={svgData.xV0}
                  y1={svgData.yV0}
                  x2={svgData.xPes}
                  y2={svgData.yPes}
                  stroke="#06b6d4"
                  strokeWidth="1.5"
                  strokeDasharray="4 2"
                />

                {/* Ea arterial elastance line */}
                <line
                  x1={svgData.xVed}
                  y1={svgData.yZero}
                  x2={svgData.xPes}
                  y2={svgData.yPes}
                  stroke="#a855f7"
                  strokeWidth="1.5"
                  strokeDasharray="3 2"
                />

                {/* PV Loop Area */}
                <path
                  d={svgData.pathString}
                  fill="rgba(6, 182, 212, 0.14)"
                  stroke="#22d3ee"
                  strokeWidth="2"
                />

                {/* Vertex Points */}
                {svgData.coords.map((pt) => (
                  <circle
                    key={pt.id}
                    cx={pt.x}
                    cy={pt.y}
                    r="3.5"
                    fill="#38bdf8"
                    stroke="#082f49"
                    strokeWidth="1"
                  />
                ))}

                {/* Legend in corner */}
                <g transform="translate(185, 38)">
                  <line x1="0" y1="0" x2="15" y2="0" stroke="#06b6d4" strokeWidth="1.5" strokeDasharray="4 2" />
                  <text x="18" y="3" fill="#67e8f9" fontSize="8">ESPVR (Ees)</text>
                  <line x1="0" y1="12" x2="15" y2="12" stroke="#a855f7" strokeWidth="1.5" strokeDasharray="3 2" />
                  <text x="18" y="15" fill="#d8b4fe" fontSize="8">Arterial Ea</text>
                </g>
              </svg>
            ) : (
              <div style={{ height: '158px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', color: '#fb7185' }}>
                Invalid parameter bounds
              </div>
            )}
          </div>

          {/* Key Physiological Output Gauges — balanced 2x2 grid */}
          {simulation.ok && (
            <div
              style={{
                display: 'grid',
                gap: '6px',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              }}
            >
              {/* Cardiac Output */}
              <div
                style={{
                  borderRadius: '8px',
                  padding: '8px 10px',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  backgroundColor: 'rgba(255, 255, 255, 0.025)',
                }}
              >
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>Cardiac Output</div>
                <div style={{ fontSize: '15px', fontWeight: 700, fontFamily: 'monospace', color: '#67e8f9', lineHeight: 1.25 }}>
                  {simulation.cardiacOutputLMin} <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 400 }}>L/min</span>
                </div>
                <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '1px' }}>SV: {simulation.strokeVolumeMl} mL</div>
              </div>

              {/* Ejection Fraction */}
              <div
                style={{
                  borderRadius: '8px',
                  padding: '8px 10px',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  backgroundColor: 'rgba(255, 255, 255, 0.025)',
                }}
              >
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>Ejection Fraction</div>
                <div
                  style={{
                    fontSize: '15px',
                    fontWeight: 700,
                    fontFamily: 'monospace',
                    lineHeight: 1.25,
                    color: simulation.ejectionFractionPct < 40 ? '#f87171' : '#4ade80',
                  }}
                >
                  {simulation.ejectionFractionPct}%
                </div>
                <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '1px' }}>
                  {simulation.ejectionFractionPct < 40 ? 'Depressed' : 'Preserved'}
                </div>
              </div>

              {/* VAC Ratio */}
              <div
                style={{
                  borderRadius: '8px',
                  padding: '8px 10px',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  backgroundColor: 'rgba(255, 255, 255, 0.025)',
                }}
              >
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>V-A Coupling (Ea/Ees)</div>
                <div
                  style={{
                    fontSize: '15px',
                    fontWeight: 700,
                    fontFamily: 'monospace',
                    lineHeight: 1.25,
                    color: simulation.vacStatus === 'optimal_efficiency' ? '#4ade80' : '#fbbf24',
                  }}
                >
                  {simulation.vacRatio}
                </div>
                <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '1px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={simulation.vacStatus}>
                  {simulation.vacStatus === 'optimal_efficiency' ? 'Optimal (0.6-1.2)' : 'Uncoupled'}
                </div>
              </div>

              {/* V/Q Ratio */}
              <div
                style={{
                  borderRadius: '8px',
                  padding: '8px 10px',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  backgroundColor: 'rgba(255, 255, 255, 0.025)',
                }}
              >
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>Global VA/Q Ratio</div>
                <div
                  style={{
                    fontSize: '15px',
                    fontWeight: 700,
                    fontFamily: 'monospace',
                    lineHeight: 1.25,
                    color: simulation.vqStatus === 'matched' ? '#4ade80' : '#f87171',
                  }}
                >
                  {simulation.vqRatio}
                </div>
                <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '1px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={simulation.vqStatus}>
                  {simulation.vqStatus === 'matched' ? 'Matched' : simulation.vqStatus}
                </div>
              </div>
            </div>
          )}

          {/* Compact Secondary Telemetry Strip */}
          {simulation.ok && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: '6px',
                fontSize: '11px',
                borderRadius: '8px',
                padding: '7px 8px',
                backgroundColor: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
              }}
            >
              <div>
                <div style={{ color: '#94a3b8', fontSize: '10px' }}>Wall Stress</div>
                <div style={{ fontFamily: 'monospace', fontWeight: 600, color: '#f8fafc' }}>{simulation.peakWallStressKPa} kPa</div>
              </div>
              <div>
                <div style={{ color: '#94a3b8', fontSize: '10px' }}>Stroke Work</div>
                <div style={{ fontFamily: 'monospace', fontWeight: 600, color: '#f8fafc' }}>{simulation.strokeWorkGramMeters} g·m</div>
              </div>
              <div>
                <div style={{ color: '#94a3b8', fontSize: '10px' }}>O₂ Delivery (DO₂)</div>
                <div style={{ fontFamily: 'monospace', fontWeight: 600, color: '#67e8f9' }}>{simulation.do2MlMin} mL/m</div>
              </div>
            </div>
          )}
        </div>

        {/* Compact Controls Column */}
        <div style={{ flex: '1 1 280px', display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
          <div
            style={{
              borderRadius: '10px',
              padding: '10px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              backgroundColor: 'rgba(255, 255, 255, 0.025)',
            }}
          >
            <div
              style={{
                fontSize: '10.5px',
                fontWeight: 700,
                color: '#94a3b8',
                textTransform: 'uppercase',
                marginBottom: '8px',
                letterSpacing: '0.06em',
              }}
            >
              Cardiac Parameters (Suga–Sagawa)
            </div>

            {/* Ees Slider */}
            <div style={{ marginBottom: '7px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#e2e8f0' }}>
                <span>Inotropy Ees (Elastance)</span>
                <span style={{ fontFamily: 'monospace', color: '#67e8f9' }}>{customParams.eesMmHgPerMl} mmHg/mL</span>
              </div>
              <input
                type="range"
                data-pmd-native="true"
                min="0.5"
                max="4.5"
                step="0.05"
                value={customParams.eesMmHgPerMl}
                aria-label="Inotropy Ees (Elastance)"
                aria-valuetext={sliderValueText(customParams.eesMmHgPerMl, 'mmHg/mL')}
                onChange={(e) => updateParam('eesMmHgPerMl', parseFloat(e.target.value))}
                style={{ width: '100%', height: '16px', marginTop: '2px', cursor: 'pointer', accentColor: '#22d3ee', colorScheme: 'dark' }}
              />
            </div>

            {/* Ved Slider */}
            <div style={{ marginBottom: '7px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#e2e8f0' }}>
                <span>End-Diastolic Volume (Ved)</span>
                <span style={{ fontFamily: 'monospace', color: '#67e8f9' }}>{customParams.vedMl} mL</span>
              </div>
              <input
                type="range"
                data-pmd-native="true"
                min="80"
                max="240"
                step="5"
                value={customParams.vedMl}
                aria-label="End-Diastolic Volume (Ved)"
                aria-valuetext={sliderValueText(customParams.vedMl, 'mL')}
                onChange={(e) => {
                  const newVed = parseInt(e.target.value, 10);
                  if (newVed > customParams.vesMl) updateParam('vedMl', newVed);
                }}
                style={{ width: '100%', height: '16px', marginTop: '2px', cursor: 'pointer', accentColor: '#22d3ee', colorScheme: 'dark' }}
              />
            </div>

            {/* Ves Slider */}
            <div style={{ marginBottom: '7px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#e2e8f0' }}>
                <span>End-Systolic Volume (Ves)</span>
                <span style={{ fontFamily: 'monospace', color: '#67e8f9' }}>{customParams.vesMl} mL</span>
              </div>
              <input
                type="range"
                data-pmd-native="true"
                min="30"
                max="180"
                step="5"
                value={customParams.vesMl}
                aria-label="End-Systolic Volume (Ves)"
                aria-valuetext={sliderValueText(customParams.vesMl, 'mL')}
                onChange={(e) => {
                  const newVes = parseInt(e.target.value, 10);
                  if (newVes < customParams.vedMl) updateParam('vesMl', newVes);
                }}
                style={{ width: '100%', height: '16px', marginTop: '2px', cursor: 'pointer', accentColor: '#22d3ee', colorScheme: 'dark' }}
              />
            </div>

            {/* Heart Rate */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#e2e8f0' }}>
                <span>Heart Rate (HR)</span>
                <span style={{ fontFamily: 'monospace', color: '#67e8f9' }}>{customParams.hrBpm} bpm</span>
              </div>
              <input
                type="range"
                data-pmd-native="true"
                min="45"
                max="160"
                step="1"
                value={customParams.hrBpm}
                aria-label="Heart Rate (HR)"
                aria-valuetext={sliderValueText(customParams.hrBpm, 'bpm')}
                onChange={(e) => updateParam('hrBpm', parseInt(e.target.value, 10))}
                style={{ width: '100%', height: '16px', marginTop: '2px', cursor: 'pointer', accentColor: '#22d3ee', colorScheme: 'dark' }}
              />
            </div>
          </div>

          {/* Pulmonary Controls */}
          <div
            style={{
              borderRadius: '10px',
              padding: '10px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              backgroundColor: 'rgba(255, 255, 255, 0.025)',
            }}
          >
            <div
              style={{
                fontSize: '10.5px',
                fontWeight: 700,
                color: '#94a3b8',
                textTransform: 'uppercase',
                marginBottom: '8px',
                letterSpacing: '0.06em',
              }}
            >
              Pulmonary Ventilation (West Zones)
            </div>

            {/* Respiratory Rate */}
            <div style={{ marginBottom: '7px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#e2e8f0' }}>
                <span>Respiratory Rate (RR)</span>
                <span style={{ fontFamily: 'monospace', color: '#5eead4' }}>{customParams.rrBpm} /min</span>
              </div>
              <input
                type="range"
                data-pmd-native="true"
                min="8"
                max="36"
                step="1"
                value={customParams.rrBpm}
                aria-label="Respiratory Rate (RR)"
                aria-valuetext={sliderValueText(customParams.rrBpm, 'breaths per minute')}
                onChange={(e) => updateParam('rrBpm', parseInt(e.target.value, 10))}
                style={{ width: '100%', height: '16px', marginTop: '2px', cursor: 'pointer', accentColor: '#2dd4bf', colorScheme: 'dark' }}
              />
            </div>

            {/* Tidal Volume */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#e2e8f0' }}>
                <span>Tidal Volume (VT)</span>
                <span style={{ fontFamily: 'monospace', color: '#5eead4' }}>{customParams.tidalVolumeMl} mL</span>
              </div>
              <input
                type="range"
                data-pmd-native="true"
                min="300"
                max="1400"
                step="25"
                value={customParams.tidalVolumeMl}
                aria-label="Tidal Volume (VT)"
                aria-valuetext={sliderValueText(customParams.tidalVolumeMl, 'mL')}
                onChange={(e) => updateParam('tidalVolumeMl', parseInt(e.target.value, 10))}
                style={{ width: '100%', height: '16px', marginTop: '2px', cursor: 'pointer', accentColor: '#2dd4bf', colorScheme: 'dark' }}
              />
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
