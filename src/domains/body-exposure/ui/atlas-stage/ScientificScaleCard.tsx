import { useState } from 'react'
import {
  SYSTEM_ATOMIC_CONTEXTS,
  SYSTEM_DNA_CONTEXTS,
  SYSTEM_PHYSICAL_MODELS,
  systemForSpecimenId,
} from '../../multiscale/systemScaleRepresentations'
import { TONE, eyebrow, paragraph } from './stageTokens'

export function ScientificScaleCard({ specimenId }: { specimenId: string }) {
  const system = systemForSpecimenId(specimenId)
  const model = system ? SYSTEM_PHYSICAL_MODELS.find((m) => m.system === system) ?? null : null
  const atomic = system ? SYSTEM_ATOMIC_CONTEXTS.find((a) => a.system === system) ?? null : null
  const dna = system ? SYSTEM_DNA_CONTEXTS.find((d) => d.system === system) ?? null : null
  const [param, setParam] = useState<number>(() => model?.defaultParam ?? 0)

  if (!system || (!model && !atomic && !dna)) return null
  const value = model ? model.compute(param >= model.minParam && param <= model.maxParam ? param : model.defaultParam) : null

  return (
    <details
      data-scientific-scale-card={system}
      style={{
        borderTop: `1px solid ${TONE.line}`,
        paddingTop: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <summary style={{ ...eyebrow, cursor: 'pointer', listStyle: 'none' }}>
        Atomic, DNA &amp; physical-model context ({system}) · proposed v2
      </summary>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8, fontSize: 12 }}>
        {dna && (
          <div data-modality="sequence-dna" style={{ border: `1px solid ${TONE.line}`, borderRadius: 10, padding: '8px 10px' }}>
            <div style={{ fontWeight: 700, color: TONE.text }}>
              DNA/RNA · {dna.geneSymbol} ({dna.pdbId}, {dna.organism})
            </div>
            <div style={{ color: TONE.dim, marginTop: 2 }}>{dna.biologicalRole}</div>
            <div style={{ color: TONE.faint, marginTop: 2 }}>
              Source: {dna.citationLabel} (PMID {dna.pmid}) · {dna.limitation}
            </div>
          </div>
        )}
        {atomic && (
          <div data-modality="parameterized-atomic" style={{ border: `1px solid ${TONE.line}`, borderRadius: 10, padding: '8px 10px' }}>
            <div style={{ fontWeight: 700, color: TONE.text }}>
              Elements &amp; ions (Modality E · reference)
            </div>
            <ul style={{ margin: '4px 0 0', paddingLeft: 16, color: TONE.dim }}>
              {atomic.primaryIons.map((ion) => (
                <li key={ion.ionLabel}>
                  <strong>{ion.ionLabel}</strong> (Z={ion.atomicNumber}): {ion.context}
                </li>
              ))}
            </ul>
            <div style={{ color: TONE.faint, marginTop: 4 }}>
              Source: {atomic.sourceId}; {atomic.citationLabel} (PMID {atomic.pmid}) · {atomic.limitation}
            </div>
          </div>
        )}
        {model && value !== null && (
          <div data-modality={model.modelClass} style={{ border: `1px solid ${TONE.line}`, borderRadius: 10, padding: '8px 10px' }}>
            <div style={{ fontWeight: 700, color: TONE.text }}>
              {model.title}
            </div>
            <div style={{ color: TONE.faint, fontSize: 11, marginTop: 2 }}>
              Class: {model.modelClass === 'quantum-mechanical' ? 'Quantum-mechanical relation (reference)' : 'Classical biophysical thermodynamics (NOT quantum simulation)'}
            </div>
            <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 11, color: TONE.text, marginTop: 4 }}>
              {model.equation}
            </div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6, color: TONE.dim }}>
              <span>
                {model.paramLabel}: <strong style={{ color: TONE.text }}>{param.toFixed(model.stepParam < 0.1 ? 2 : 1)} {model.paramUnit}</strong>
              </span>
              <input
                type="range"
                min={model.minParam}
                max={model.maxParam}
                step={model.stepParam}
                value={param >= model.minParam && param <= model.maxParam ? param : model.defaultParam}
                onChange={(e) => setParam(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </label>
            <div style={{ color: TONE.liveText, fontWeight: 700, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
              {model.resultLabel}: {value.toFixed(2)} {model.resultUnit}
            </div>
            <p style={{ ...paragraph, fontSize: 11, marginTop: 4 }}>
              {model.assumptions} Source: {model.citationLabel} (PMID {model.pmid}). {model.limitation}
            </p>
          </div>
        )}
      </div>
    </details>
  )
}
