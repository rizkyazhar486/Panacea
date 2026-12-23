// One body system's physiology on the Physiology stage. Presentational: the view is planned by the engine
// (engine/system-physiology), and every handler is handed in. Interpretation and sources sit behind disclosures;
// the first screen says what the system does, what it works with, and what can be simulated.

import type { ReactNode } from 'react'
import type { BodySystemId } from '../../data/bodySystems'
import { VERTICAL_GAP_MARKER } from '../../engine/system-physiology/anatomyPhysiologyProvenance'
import type { SystemPhysiologyView } from '../../engine/system-physiology/systemPhysiology'
import type { StageSimulation } from '../../engine/system-physiology/systemSimulations'
import type { PhysiologyMechanism } from '../../engine/system-physiology/physiologySources'
import { Note, Tag } from '../atlas-stage/StagePieces'
import { TONE, TOUCH, eyebrow, paragraph, primaryButton, subtleButton } from '../atlas-stage/stageTokens'
import { MechanismBody } from './MechanismBody'
import { persistenceLine, selfCheckAction, selfCheckStatus, type RecallPersistence } from './SelfCheck'
import type { RecallDeckPlan } from '../../../prometheus-learning/index.ts'

const FIDELITY_LABEL: Record<SystemPhysiologyView['fidelity'], string> = {
  direct: 'Direct physiology',
  compound: 'Spans two domains',
  contextual: 'Context only',
}

const disclosure = { border: `1px solid ${TONE.line}`, borderRadius: 12, background: TONE.raised } as const
const summaryRow = { minHeight: TOUCH, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', color: TONE.text, fontSize: 13, fontWeight: 700 } as const

function Section({ title, color = TONE.ref, children }: { title: string; color?: string; children: ReactNode }) {
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h5 style={{ ...eyebrow, margin: 0, color }}>{title}</h5>
      {children}
    </section>
  )
}

function Mechanism({ mechanism, labels, current }: { mechanism: PhysiologyMechanism; labels: ReadonlyMap<BodySystemId, string>; current: BodySystemId }) {
  return (
    <details style={disclosure}>
      <summary className="as-focus" style={summaryRow}>
        <span style={{ flex: 1, minWidth: 0 }}>
          {mechanism.label}
          {mechanism.organ && <span style={{ color: TONE.dim, fontWeight: 600 }}> · {mechanism.organ}</span>}
        </span>
        <span style={{ flex: 'none', color: TONE.liveText, fontSize: 11, fontWeight: 800 }}>{mechanism.citations.length} source{mechanism.citations.length === 1 ? '' : 's'}</span>
      </summary>
      <div style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <MechanismBody mechanism={mechanism} labels={labels} current={current} />
      </div>
    </details>
  )
}

/** Where this system's self-check stands, from the explorer. */
export interface SelfCheckEntry {
  plan: RecallDeckPlan
  day: number | null
  persistence: RecallPersistence
  /** Why ratings saved earlier could not be read back, when that happened. */
  notice: string | null
  onStart: () => void
}

export interface SystemCardProps {
  view: SystemPhysiologyView
  simulations: readonly StageSimulation[]
  labels: ReadonlyMap<BodySystemId, string>
  onBack: () => void
  onSystem: (id: BodySystemId) => void
  onSimulate: (simulation: StageSimulation) => void
  /** Absent, or ignored for a system without sourced mechanisms: there is nothing to recall. */
  selfCheck?: SelfCheckEntry
}

export const selfCheckStartId = (id: BodySystemId) => `self-check-start-${id}`

export function SystemCard({ view, simulations, labels, onBack, onSystem, onSimulate, selfCheck }: SystemCardProps) {
  const action = selfCheck ? selfCheckAction(selfCheck.plan) : null
  const titleId = `system-card-${view.id}`
  return (
    <article aria-labelledby={titleId} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <button type="button" onClick={onBack} className="as-focus as-hover as-fade" style={{ ...subtleButton, alignSelf: 'flex-start' }}>← All body systems</button>

      <h4 id={titleId} tabIndex={-1} style={{ margin: 0, fontSize: 20, lineHeight: 1.2, fontWeight: 800, color: TONE.text, outline: 'none' }}>{view.label}</h4>

      {simulations.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {simulations.map((simulation, index) => (
            <button
              key={simulation.id}
              type="button"
              onClick={() => onSimulate(simulation)}
              className="as-focus as-hover as-fade"
              style={index === 0 ? primaryButton : { ...subtleButton, width: '100%' }}
            >
              <span aria-hidden>▶ </span>{simulation.label}
            </button>
          ))}
          <div style={{ fontSize: 11, color: TONE.sim }}>truthClass: simulated</div>
        </div>
      )}

      {view.loops.length > 0 && (
        <div role="list" aria-label="Coupling loops" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {view.loops.map((loop) => (
            <div key={loop.id} role="listitem" aria-label={`${loop.label}: ${loop.path.join(' to ')}`} title={loop.teachingPoint}
              style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
              {loop.path.map((node, index) => (
                <span key={`${loop.id}-${node}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {index > 0 && <span aria-hidden style={{ color: TONE.ref, fontWeight: 800 }}>→</span>}
                  <span style={{ padding: '4px 10px', borderRadius: 999, border: `1px solid ${TONE.ref}`, color: TONE.text, fontSize: 12, fontWeight: 700 }}>{node}</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      )}

      {view.couplings.length > 0 && (
        <Section title="Works with">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {view.couplings.map((coupling) => (
              <button
                key={coupling.id}
                type="button"
                onClick={() => onSystem(coupling.id)}
                className="as-focus as-hover as-fade"
                style={{ minHeight: 36, padding: '0 12px', borderRadius: 999, border: `1px solid ${TONE.line}`, background: TONE.raised, color: TONE.text, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
              >
                {coupling.label}
              </button>
            ))}
          </div>
        </Section>
      )}

      <Section title={`Sourced mechanisms · ${view.mechanisms.length}`} color={TONE.liveText}>
        {view.mechanisms.length === 0 ? (
          <Note color={TONE.faint}>No sourced mechanism for this system is in the atlas yet. It stays a visible gap rather than being filled in.</Note>
        ) : (
          view.mechanisms.map((mechanism) => <Mechanism key={mechanism.id} mechanism={mechanism} labels={labels} current={view.id} />)
        )}
      </Section>

      {selfCheck && view.mechanisms.length > 0 && (
        <Section title="Self-check" color={TONE.liveText}>
          <p style={{ ...paragraph, margin: 0, color: TONE.text }}>{selfCheckStatus(selfCheck.plan, selfCheck.day)}</p>
          {action && (
            <button id={selfCheckStartId(view.id)} type="button" onClick={selfCheck.onStart} className="as-focus as-hover as-fade" style={{ ...subtleButton, width: '100%', color: TONE.liveText }}>
              {action}
            </button>
          )}
          {selfCheck.notice && <Note color={TONE.sim}>{selfCheck.notice}</Note>}
          <div style={{ fontSize: 11.5, lineHeight: 1.45, color: TONE.faint }}>{persistenceLine(selfCheck.persistence)}</div>
        </Section>
      )}

      {view.organGaps.length > 0 && (
        <Section title={`Not yet sourced · ${view.organGaps.length}`} color={TONE.faint}>
          {view.organGaps.map((gap) => (
            <details key={gap.id} style={{ ...disclosure, borderStyle: 'dashed' }}>
              <summary className="as-focus" style={summaryRow}>
                <span style={{ flex: 1, minWidth: 0 }}>{gap.subject}</span>
                {gap.partial && <span style={{ flex: 'none', color: TONE.dim, fontSize: 11, fontWeight: 800 }}>partly sourced above</span>}
              </summary>
              <div style={{ padding: '0 12px 12px' }}>
                <Note color={TONE.faint}><b>{VERTICAL_GAP_MARKER}:</b> {gap.boundary}</Note>
              </div>
            </details>
          ))}
        </Section>
      )}

      <details style={disclosure}>
        <summary className="as-focus" style={summaryRow}>How it works</summary>
        <div style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {view.domains.map((domain) => (
            <div key={domain.id}>
              <div style={{ fontSize: 13, fontWeight: 800, color: TONE.text }}>{domain.label}</div>
              <div style={{ marginTop: 2, fontSize: 12, lineHeight: 1.45, color: TONE.dim }}>{domain.role}</div>
              <div style={{ marginTop: 4, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, color: TONE.text, overflowWrap: 'anywhere' }}>{domain.equation}</div>
            </div>
          ))}
        </div>
      </details>

      <div style={{ fontSize: 11, color: TONE.faint }}>truthClass: reference · not your data</div>
    </article>
  )
}
