/**
 * @file NeuroFascicularReflexDeck.tsx
 * @description Interactive 4D Cranial Nerve Reflex Arcs & Long Tract Deficit Localizer Deck (Pillar VII).
 * Pure inline styles to preserve zero Tailwind bundle overhead.
 */

import { useState, useMemo, useEffect } from 'react'
import {
  CRANIAL_NERVES,
  BRAINSTEM_REFLEX_ARCS,
  NEURO_SYNDROMES,
  simulateReflexArc,
  evaluateNeurologicalSyndrome,
  type CranialNerveProfile,
} from '../engine/neuroFascicularTractographyEngine'
import { OculomotorLesionLab } from './OculomotorLesionLab'

export interface NeuroFascicularReflexDeckProps {
  readonly initialTab?: 'nerves' | 'reflexes' | 'syndromes'
  readonly initialNerveId?: string
}

export function NeuroFascicularReflexDeck({ initialTab = 'nerves', initialNerveId = 'cn-3' }: NeuroFascicularReflexDeckProps = {}) {
  const [activeTab, setActiveTab] = useState<'nerves' | 'reflexes' | 'syndromes'>(initialTab)
  const [selectedNerveId, setSelectedNerveId] = useState<string>(initialNerveId)

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab)
    }
  }, [initialTab])

  useEffect(() => {
    if (initialNerveId) {
      setSelectedNerveId(initialNerveId)
    }
  }, [initialNerveId])
  const [selectedReflexId, setSelectedReflexId] = useState<string>('pupillary-light-reflex')
  const [stimulusSide, setStimulusSide] = useState<'left' | 'right'>('right')
  const [afferentIntact, setAfferentIntact] = useState<boolean>(true)
  const [centralIntact, setCentralIntact] = useState<boolean>(true)
  const [efferentIpsiIntact, setEfferentIpsiIntact] = useState<boolean>(true)
  const [efferentContraIntact, setEfferentContraIntact] = useState<boolean>(true)
  const [selectedSyndromeId, setSelectedSyndromeId] = useState<string>('wallenberg-syndrome')

  const activeNerve: CranialNerveProfile = useMemo(
    () => CRANIAL_NERVES.find((n) => n.id === selectedNerveId) ?? CRANIAL_NERVES[2],
    [selectedNerveId],
  )

  const reflexResult = useMemo(
    () =>
      simulateReflexArc(selectedReflexId, stimulusSide, {
        afferentIntact,
        centralIntact,
        efferentIpsilateralIntact: efferentIpsiIntact,
        efferentContralateralIntact: efferentContraIntact,
      }),
    [selectedReflexId, stimulusSide, afferentIntact, centralIntact, efferentIpsiIntact, efferentContraIntact],
  )

  const syndromeResult = useMemo(
    () => evaluateNeurologicalSyndrome(selectedSyndromeId),
    [selectedSyndromeId],
  )

  return (
    <div
      data-pmd-unclamped="true"
      style={{
        borderRadius: '14px',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        backgroundColor: '#0c1118',
        padding: '14px',
        color: '#f8fafc',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        colorScheme: 'dark',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '10px', marginBottom: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#38bdf8' }}>
            Pillar VII · Cranial Nerve &amp; Tractography
          </span>
          <span
            style={{
              fontSize: '10px',
              padding: '2px 7px',
              borderRadius: '6px',
              background: 'rgba(6, 182, 212, 0.14)',
              border: '1px solid rgba(6, 182, 212, 0.28)',
              color: '#67e8f9',
              fontWeight: 700,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Rule-of-4
          </span>
        </div>
        <h3 style={{ margin: 0, fontSize: '15px', lineHeight: 1.3, fontWeight: 700, color: '#f8fafc' }}>
          Neuro-Fascicular Reflex Arcs &amp; Deficit Localizer
        </h3>

        {/* Tab Switcher */}
        <div role="group" aria-label="Neuro view" style={{ display: 'flex', flexWrap: 'wrap', maxWidth: '100%', gap: '4px', background: 'rgba(255, 255, 255, 0.04)', padding: '3px', borderRadius: '9px', border: '1px solid rgba(255,255,255,0.08)' }}>
          {(['nerves', 'reflexes', 'syndromes'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              data-pmd-native="true"
              aria-pressed={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              style={{
                flex: '1 1 auto',
                background: activeTab === tab ? 'rgba(6, 182, 212, 0.22)' : 'transparent',
                color: activeTab === tab ? '#a5f3fc' : '#94a3b8',
                border: activeTab === tab ? '1px solid rgba(34, 211, 238, 0.45)' : '1px solid transparent',
                padding: '5px 8px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
              }}
            >
              {tab === 'nerves' ? '12 Cranial Nerves' : tab === 'reflexes' ? 'Brainstem Reflex Loops' : 'Syndromic Localizer'}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: 12 CRANIAL NERVES CATALOG */}
      {activeTab === 'nerves' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
          {/* Left: Nerve Grid */}
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8', marginBottom: '0.5rem' }}>
              Select Cranial Nerve
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.4rem' }}>
              {CRANIAL_NERVES.map((n) => {
                const isSelected = n.id === selectedNerveId
                return (
                  <button
                    key={n.id}
                    type="button"
                    data-pmd-native="true"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedNerveId(n.id)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0.45rem 0.25rem',
                      borderRadius: '8px',
                      border: isSelected ? '1px solid rgba(34, 211, 238, 0.55)' : '1px solid rgba(255,255,255,0.08)',
                      background: isSelected ? 'rgba(6, 182, 212, 0.18)' : 'rgba(255,255,255,0.025)',
                      color: isSelected ? '#67e8f9' : '#e2e8f0',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <span style={{ fontSize: '0.75rem', fontWeight: 900 }}>{n.roman}</span>
                    <span style={{ fontSize: '0.625rem', color: isSelected ? 'inherit' : '#94a3b8', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '60px' }}>
                      {n.name.split(' ')[0]}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Brainstem level badge */}
            <div style={{ marginTop: '0.75rem', padding: '0.5rem 0.75rem', borderRadius: '0.5rem', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', fontSize: '0.75rem' }}>
              <div style={{ color: '#94a3b8', fontSize: '0.65rem', textTransform: 'uppercase', fontWeight: 700 }}>Brainstem Level Anatomy</div>
              <div style={{ color: '#38bdf8', fontWeight: 800, marginTop: '0.15rem' }}>{activeNerve.brainstemLevel}</div>
              <div style={{ color: '#cbd5e1', fontSize: '0.7rem', marginTop: '0.2rem' }}>
                Exit: <b>{activeNerve.exitForamen}</b>
              </div>
            </div>
          </div>

          {/* Right: Detailed Dossier */}
          <div style={{ background: 'rgba(0,0,0,0.25)', borderRadius: '0.75rem', padding: '1rem', border: '1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: '1.05rem', fontWeight: 900, color: '#38bdf8' }}>{activeNerve.roman} — {activeNerve.name}</span>
              <div style={{ display: 'flex', gap: '0.25rem' }}>
                {activeNerve.functionalTypes.map((ft) => (
                  <span key={ft} style={{ fontSize: '0.6rem', padding: '0.1rem 0.35rem', borderRadius: '0.2rem', background: 'rgba(56, 189, 248, 0.2)', color: '#bae6fd', fontWeight: 800 }}>
                    {ft}
                  </span>
                ))}
              </div>
            </div>

            <div style={{ marginTop: '0.75rem', display: 'grid', gap: '0.6rem', fontSize: '0.75rem' }}>
              <div>
                <span style={{ color: '#94a3b8', fontSize: '0.65rem', textTransform: 'uppercase', fontWeight: 700, display: 'block' }}>Nuclei of Origin</span>
                <span style={{ color: '#e2e8f0' }}>{activeNerve.originNuclei.join(', ')}</span>
              </div>
              <div>
                <span style={{ color: '#94a3b8', fontSize: '0.65rem', textTransform: 'uppercase', fontWeight: 700, display: 'block' }}>Peripheral Innervation</span>
                <span style={{ color: '#e2e8f0' }}>{activeNerve.innervation}</span>
              </div>
              <div style={{ padding: '0.5rem', borderRadius: '0.5rem', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.2)' }}>
                <span style={{ color: '#38bdf8', fontSize: '0.65rem', textTransform: 'uppercase', fontWeight: 800, display: 'block' }}>Clinical Bedside Maneuver</span>
                <span style={{ color: '#f1f5f9', fontWeight: 600 }}>{activeNerve.clinicalTest}</span>
              </div>
              {['cn-3', 'cn-4', 'cn-6'].includes(activeNerve.id) && (
                <div style={{ marginTop: '0.5rem' }}>
                  <div style={{ fontSize: '0.65rem', fontWeight: 800, textTransform: 'uppercase', color: '#a78bfa', marginBottom: '0.4rem', letterSpacing: '0.08em' }}>
                    Interactive 9-Cardinal Gaze Motility Simulator
                  </div>
                  <OculomotorLesionLab />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BRAINSTEM REFLEX LOOPS */}
      {activeTab === 'reflexes' && (
        <div>
          {/* Reflex Selector 2-Col Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '5px', marginBottom: '10px' }}>
            {BRAINSTEM_REFLEX_ARCS.map((r) => (
              <button
                key={r.id}
                type="button"
                data-pmd-native="true"
                aria-pressed={selectedReflexId === r.id}
                onClick={() => setSelectedReflexId(r.id)}
                style={{
                  background: selectedReflexId === r.id ? 'rgba(6, 182, 212, 0.18)' : 'rgba(255,255,255,0.03)',
                  border: selectedReflexId === r.id ? '1px solid rgba(34, 211, 238, 0.5)' : '1px solid rgba(255,255,255,0.08)',
                  color: selectedReflexId === r.id ? '#ecfeff' : '#cbd5e1',
                  padding: '6px 8px',
                  borderRadius: '8px',
                  fontSize: '11px',
                  lineHeight: 1.25,
                  textAlign: 'left',
                  fontWeight: selectedReflexId === r.id ? 600 : 500,
                  cursor: 'pointer',
                }}
              >
                {r.name}
              </button>
            ))}
          </div>

          {/* Interactive Reflex Simulator: Answer First + Controls Below */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '10px', background: 'rgba(255, 255, 255, 0.025)', padding: '10px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
            {/* Results Output First */}
            <div>
              <div style={{ fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#94a3b8', marginBottom: '6px' }}>
                Reflex Arc Response
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginBottom: '8px' }}>
                <div style={{ padding: '8px', borderRadius: '8px', background: reflexResult.directResponse === 'intact' ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.1)', border: reflexResult.directResponse === 'intact' ? '1px solid rgba(34,197,94,0.28)' : '1px solid rgba(239,68,68,0.32)', textAlign: 'center' }}>
                  <div style={{ fontSize: '10px', textTransform: 'uppercase', fontWeight: 700, color: '#94a3b8' }}>Direct Response</div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: reflexResult.directResponse === 'intact' ? '#4ade80' : '#f87171', marginTop: '2px' }}>
                    {reflexResult.directResponse.toUpperCase()}
                  </div>
                </div>
                <div style={{ padding: '8px', borderRadius: '8px', background: reflexResult.consensualResponse === 'intact' ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.1)', border: reflexResult.consensualResponse === 'intact' ? '1px solid rgba(34,197,94,0.28)' : '1px solid rgba(239,68,68,0.32)', textAlign: 'center' }}>
                  <div style={{ fontSize: '10px', textTransform: 'uppercase', fontWeight: 700, color: '#94a3b8' }}>Consensual Response</div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: reflexResult.consensualResponse === 'intact' ? '#4ade80' : '#f87171', marginTop: '2px' }}>
                    {reflexResult.consensualResponse.toUpperCase()}
                  </div>
                </div>
              </div>

              <div style={{ padding: '8px', borderRadius: '8px', background: 'rgba(6, 182, 212, 0.08)', border: '1px solid rgba(34, 211, 238, 0.22)', fontSize: '11.5px', lineHeight: 1.4 }}>
                <span style={{ color: '#67e8f9', fontWeight: 700 }}>Clinical Diagnostic: </span>
                <span style={{ color: '#e2e8f0' }}>{reflexResult.diagnosticSummary}</span>
                <div style={{ marginTop: '4px', color: '#94a3b8', fontSize: '10.5px', fontFamily: 'monospace' }}>
                  Conduction latency: ~{reflexResult.latencyMs} ms
                </div>
              </div>
            </div>

            {/* Sandbox Controls */}
            <div>
              <div style={{ fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#94a3b8', marginBottom: '6px' }}>
                Stimulus &amp; Pathway Lesion Sandbox
              </div>
              <div role="group" aria-label="Stimulus side" style={{ display: 'flex', gap: '5px', marginBottom: '8px' }}>
                <button
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={stimulusSide === 'right'}
                  onClick={() => setStimulusSide('right')}
                  style={{
                    flex: 1,
                    padding: '6px 8px',
                    borderRadius: '8px',
                    border: stimulusSide === 'right' ? '1px solid rgba(34, 211, 238, 0.55)' : '1px solid rgba(255,255,255,0.1)',
                    background: stimulusSide === 'right' ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255, 255, 255, 0.03)',
                    color: stimulusSide === 'right' ? '#a5f3fc' : '#cbd5e1',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Stimulus Right Side
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={stimulusSide === 'left'}
                  onClick={() => setStimulusSide('left')}
                  style={{
                    flex: 1,
                    padding: '6px 8px',
                    borderRadius: '8px',
                    border: stimulusSide === 'left' ? '1px solid rgba(34, 211, 238, 0.55)' : '1px solid rgba(255,255,255,0.1)',
                    background: stimulusSide === 'left' ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255, 255, 255, 0.03)',
                    color: stimulusSide === 'left' ? '#a5f3fc' : '#cbd5e1',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Stimulus Left Side
                </button>
              </div>

              {/* Toggles for arc integrity */}
              <div style={{ display: 'grid', gap: '4px', fontSize: '11.5px' }}>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 8px', borderRadius: '6px', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                  <span>Afferent Limb Intact ({BRAINSTEM_REFLEX_ARCS.find((r) => r.id === selectedReflexId)?.afferentCranialNerve})</span>
                  <input type="checkbox" checked={afferentIntact} onChange={(e) => setAfferentIntact(e.target.checked)} style={{ accentColor: '#22d3ee', colorScheme: 'dark', cursor: 'pointer' }} />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 8px', borderRadius: '6px', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                  <span>Central Interneurons Intact</span>
                  <input type="checkbox" checked={centralIntact} onChange={(e) => setCentralIntact(e.target.checked)} style={{ accentColor: '#22d3ee', colorScheme: 'dark', cursor: 'pointer' }} />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 8px', borderRadius: '6px', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                  <span>Ipsilateral Efferent Intact</span>
                  <input type="checkbox" checked={efferentIpsiIntact} onChange={(e) => setEfferentIpsiIntact(e.target.checked)} style={{ accentColor: '#22d3ee', colorScheme: 'dark', cursor: 'pointer' }} />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 8px', borderRadius: '6px', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                  <span>Contralateral Efferent Intact</span>
                  <input type="checkbox" checked={efferentContraIntact} onChange={(e) => setEfferentContraIntact(e.target.checked)} style={{ accentColor: '#22d3ee', colorScheme: 'dark', cursor: 'pointer' }} />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SYNDROMIC LESION LOCALIZER */}
      {activeTab === 'syndromes' && (
        <div>
          {/* Syndrome Selector 2x2 Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '5px', marginBottom: '10px' }}>
            {NEURO_SYNDROMES.map((s) => (
              <button
                key={s.id}
                type="button"
                data-pmd-native="true"
                aria-pressed={selectedSyndromeId === s.id}
                onClick={() => setSelectedSyndromeId(s.id)}
                style={{
                  background: selectedSyndromeId === s.id ? 'rgba(6, 182, 212, 0.18)' : 'rgba(255,255,255,0.03)',
                  border: selectedSyndromeId === s.id ? '1px solid rgba(34, 211, 238, 0.5)' : '1px solid rgba(255,255,255,0.08)',
                  color: selectedSyndromeId === s.id ? '#ecfeff' : '#cbd5e1',
                  padding: '6px 8px',
                  borderRadius: '8px',
                  fontSize: '11px',
                  lineHeight: 1.25,
                  textAlign: 'left',
                  fontWeight: selectedSyndromeId === s.id ? 600 : 500,
                  cursor: 'pointer',
                }}
              >
                {s.name.split(' ')[0]} {s.name.split(' ')[1]}
              </button>
            ))}
          </div>

          {/* Dossier Card */}
          <div style={{ background: 'rgba(255, 255, 255, 0.025)', borderRadius: '10px', padding: '10px', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '14px', fontWeight: 700, color: '#67e8f9', lineHeight: 1.3 }}>{syndromeResult.syndromeName}</span>
              <span style={{ fontSize: '10px', padding: '2px 7px', borderRadius: '6px', background: 'rgba(6, 182, 212, 0.14)', border: '1px solid rgba(6, 182, 212, 0.25)', color: '#67e8f9', fontWeight: 700, whiteSpace: 'nowrap' }}>
                Level: {syndromeResult.ruleOf4Level}
              </span>
            </div>

            <div style={{ marginTop: '6px', fontSize: '11.5px', lineHeight: 1.4, color: '#94a3b8' }}>
              Vascular Territory: <b style={{ color: '#e2e8f0' }}>{syndromeResult.vascularTerritory}</b>
            </div>

            <div style={{ marginTop: '8px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
              {/* Ipsilateral Findings */}
              <div style={{ padding: '9px 10px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.07)', border: '1px solid rgba(239, 68, 68, 0.22)' }}>
                <span style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#fca5a5' }}>
                  Ipsilateral Cranial &amp; Body Signs
                </span>
                <ul style={{ margin: '5px 0 0', paddingLeft: '14px', fontSize: '11.5px', lineHeight: 1.4, color: '#fecaca', display: 'grid', gap: '4px', listStyleType: 'disc' }}>
                  {syndromeResult.ipsilateralBodySigns.map((sign, idx) => (
                    <li key={idx}>{sign}</li>
                  ))}
                </ul>
              </div>

              {/* Contralateral Findings */}
              <div style={{ padding: '9px 10px', borderRadius: '8px', background: 'rgba(6, 182, 212, 0.07)', border: '1px solid rgba(34, 211, 238, 0.22)' }}>
                <span style={{ fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#67e8f9' }}>
                  Contralateral Body Deficits (Long Tracts)
                </span>
                <ul style={{ margin: '5px 0 0', paddingLeft: '14px', fontSize: '11.5px', lineHeight: 1.4, color: '#cffafe', display: 'grid', gap: '4px', listStyleType: 'disc' }}>
                  {syndromeResult.contralateralBodySigns.map((sign, idx) => (
                    <li key={idx}>{sign}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fail-closed Boundary Notice */}
      <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '4px 10px', fontSize: '10.5px', color: '#94a3b8' }}>
        <span>Truth Class: <b>mechanistic_simulation_proxy</b> · Never manufactures biomarkers</span>
        <span>Haines &amp; Blumenfeld Neuroanatomy</span>
      </div>
    </div>
  )
}
