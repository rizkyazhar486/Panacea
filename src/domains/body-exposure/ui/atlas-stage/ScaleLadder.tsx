// The levels of organisation below the body, as three small pieces the stage places where they fit:
//   ScalePicker  — one native select (Body … Atom), so a phone shows its own picker and nothing else is added;
//   ScaleChoices — one row under the specimen: the legend switches (meshes) or the molecule to show (atoms);
//   ScaleSource  — where the specimen comes from, stated in full, including that it is not from this body.

import type { CSSProperties } from 'react'
import {
  SCALE_LEVELS, SPECIMENS, isComputed, isReferenceModel,
  type ScaleLevelId, type ScaleSpecimen,
} from '../../engine/scale/scaleLadder'
import { classStyle } from '../../engine/scale/regionSpecimens'
import { clinicalTests } from '../../engine/scale/clinicalLinks'
import { ElementalBiophysicsPanel } from './ElementalBiophysicsPanel'
import { ScientificScaleCard } from './ScientificScaleCard'
import { MicroanatomyReferencePanel } from './MicroanatomyReferencePanel'
import { systemForSpecimenId } from '../../multiscale/systemScaleRepresentations'
import type { LatestLab } from '../../engine/scale/scaleViewerContract'
import { TONE, TOUCH, eyebrow, glass, paragraph } from './stageTokens'

const chip: CSSProperties = {
  minHeight: 36, borderRadius: 9999, padding: '0 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', flex: 'none',
}

/** `region` names what stands in the body's place (the kidney cortex): neither the body nor a level, so it gets its own entry and Body stays choosable. */
export function ScalePicker({ level, onLevel, region = null }: { level: ScaleLevelId; onLevel: (next: ScaleLevelId) => void; region?: string | null }) {
  return (
    // The app's dark theme paints every select (index.css, !important), so the select itself is the pill.
    <label style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Level of organisation</span>
      <select
        data-scale-picker
        value={region ? '' : level}
        onChange={(event) => onLevel(event.target.value as ScaleLevelId)}
        className="as-focus as-scale-pick"
        style={{ ...glass, appearance: 'none', WebkitAppearance: 'none', borderRadius: 9999, color: TONE.text, fontSize: 13, fontWeight: 800, minHeight: TOUCH, padding: '0 30px 0 14px', cursor: 'pointer' }}
      >
        {region && <option value="" disabled>{region}</option>}
        {SCALE_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label} · {l.typicalSize}</option>)}
      </select>
      <span aria-hidden style={{ position: 'absolute', right: 12, fontSize: 10, color: TONE.dim, pointerEvents: 'none' }}>▼</span>
    </label>
  )
}

interface ScaleChoicesProps {
  specimen: ScaleSpecimen
  /** Molecule ids to offer, the selected structure's own proteins first (moleculeChoices). */
  molecules: readonly string[]
  /** Optional tissue specimen variants when a structure holds a specialized receptor (e.g. Skin -> Meissner axons). */
  tissues?: readonly string[]
  hiddenClasses: ReadonlySet<string>
  onToggleClass: (cls: string) => void
  onMolecule: (id: string) => void
  onTissue?: (id: string) => void
}

export function ScaleChoices({ specimen, molecules, tissues = [], hiddenClasses, onToggleClass, onMolecule, onTissue }: ScaleChoicesProps) {
  if (specimen.kind === 'mesh') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {tissues.length > 1 && onTissue && (
          <div role="radiogroup" aria-label="Tissue specimen" data-scale-tissues style={{ display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
            {tissues.map((id) => {
              const on = specimen.id === id
              return (
                <button key={id} type="button" role="radio" data-tissue={id} aria-checked={on} onClick={() => onTissue(id)} className="as-focus as-fade"
                  style={{ ...chip, background: on ? 'rgba(0, 191, 99, 0.14)' : 'transparent', border: `1px solid ${on ? TONE.live : TONE.line}`, color: on ? TONE.liveText : TONE.dim }}>
                  {SPECIMENS[id].name}
                </button>
              )
            })}
          </div>
        )}
        <div role="group" aria-label="Show or hide" data-scale-legend style={{ display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
          {(specimen.classes ?? []).map((cls) => {
            const style = classStyle(cls)
            const on = !hiddenClasses.has(cls)
            return (
              <button key={cls} type="button" aria-pressed={on} onClick={() => onToggleClass(cls)} className="as-focus as-fade"
                style={{ ...chip, background: on ? 'rgba(255,255,255,0.08)' : 'transparent', border: `1px solid ${on ? TONE.lineStrong : TONE.line}`, color: on ? TONE.text : TONE.faint }}>
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: style?.color ?? '#bbb', opacity: on ? 1 : 0.35 }} />
                {style?.label ?? cls}
              </button>
            )
          })}
        </div>
      </div>
    )
  }
  return (
    <div role="radiogroup" aria-label="Molecule" data-scale-molecules style={{ display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
      {molecules.map((id) => {
        const on = specimen.id === id
        return (
          <button key={id} type="button" role="radio" data-molecule={id} aria-checked={on} onClick={() => onMolecule(id)} className="as-focus as-fade"
            style={{ ...chip, background: on ? 'rgba(0, 191, 99, 0.14)' : 'transparent', border: `1px solid ${on ? TONE.live : TONE.line}`, color: on ? TONE.liveText : TONE.dim }}>
            {SPECIMENS[id].name}
          </button>
        )
      })}
    </div>
  )
}

export function ScaleSource({ specimen, atomStyle, latestLab }: { specimen: ScaleSpecimen; atomStyle: 'element' | 'chain'; latestLab?: LatestLab }) {
  const rows: [string, string][] = [
    ['Organism', specimen.organism],
    ['How it was measured', specimen.evidence],
    ['Size on screen', specimen.extent],
    ['Source', specimen.source],
    ['Licence', specimen.licence],
    ...(specimen.reference ? [['Found here', specimen.reference] as [string, string]] : []),
  ]
  return (
    <div data-scale-source={specimen.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <div style={eyebrow}>{isComputed(specimen) ? 'Computed structure' : isReferenceModel(specimen) ? 'Reference model' : 'Real specimen'}</div>
        <div style={{ fontSize: 16, fontWeight: 800, color: TONE.text, marginTop: 4 }}>{specimen.label}</div>
        <p style={paragraph}>{specimen.relation}</p>
      </div>
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: '6px 12px', fontSize: 12 }}>
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: 'contents' }}>
            <dt style={{ color: TONE.faint }}>{k}</dt>
            <dd style={{ margin: 0, color: TONE.dim, overflowWrap: 'anywhere' }}>{v}</dd>
          </div>
        ))}
      </dl>
      {specimen.kind === 'atoms' && (
        <p style={{ ...paragraph, fontSize: 12 }}>
          {atomStyle === 'element'
            ? 'Ball-and-stick: each ball is one atom in the standard CPK colours (carbon grey, nitrogen blue, oxygen red, sulfur yellow, phosphorus and iron orange); each stick is a covalent bond, from residue chemistry inside amino acids and from interatomic distance elsewhere.'
            : 'Space-filling: each sphere is one atom at its full van der Waals radius, coloured by the protein or DNA chain it belongs to; bound groups such as haem keep their element colours. Darker atoms sit deeper inside the structure: a shading cue, not a measurement.'}
        </p>
      )}
      <InTheClinic specimenId={specimen.id} latestLab={latestLab} />
      <ElementalBiophysicsPanel key={`el-${specimen.id}`} specimenId={specimen.id} />
      <ScientificScaleCard key={`sci-${specimen.id}`} specimenId={specimen.id} />
      {systemForSpecimenId(specimen.id) && (
        <MicroanatomyReferencePanel key={`micro-${specimen.id}`} system={systemForSpecimenId(specimen.id)!} />
      )}
      <p style={{ ...paragraph, fontSize: 12 }}>Moving between levels is a link by meaning, not a zoom into this body. The specimen itself says nothing about any person.</p>
    </div>
  )
}

/** The routine blood tests that read this level, with the person's own latest entry when there is one. */
function InTheClinic({ specimenId, latestLab }: { specimenId: string; latestLab?: LatestLab }) {
  const tests = clinicalTests(specimenId)
  return (
    <div data-scale-clinic={specimenId} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={eyebrow}>In the clinic</div>
      {tests.length === 0 && <p style={{ ...paragraph, fontSize: 12, margin: 0 }}>No routine blood test measures this directly.</p>}
      {tests.map((t) => {
        const latest = latestLab?.(t.labId)
        return (
          <div key={t.labId} data-clinic-test={t.labId} style={{ fontSize: 12, borderTop: `1px solid ${TONE.line}`, paddingTop: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ color: TONE.text, fontWeight: 700 }}>{t.name}</span>
              <span style={{ color: TONE.faint, whiteSpace: 'nowrap' }}>{t.loinc ? `LOINC ${t.loinc}` : 'no code yet'}</span>
            </div>
            <div style={{ color: TONE.dim, marginTop: 2 }}>{t.why}</div>
            <div style={{ color: latest ? TONE.liveText : TONE.faint, marginTop: 2 }}>
              {latest
                ? `Yours: ${String(latest.value)} ${latest.unit ?? t.unit} · ${latest.recordedAt.slice(0, 10)}${latest.reviewed ? '' : ' · not yet reviewed'}`
                : `No entry of yours yet (${t.unit})`}
            </div>
          </div>
        )
      })}
    </div>
  )
}
