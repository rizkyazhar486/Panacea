// On-demand elemental stoichiometry & experimental biophysical transition reference panel for /tubuh.
// Fetches public/scale/elements-<system>.json and public/scale/biophysics-<system>.json only when opened
// below the Body scale, adding zero bytes to the initial Home bundle. Reference constants only — never
// represents a patient electrolyte lab value or a measured patient quantum state.
import { useEffect, useState } from 'react'
import { systemForSpecimenId } from '../../multiscale/systemScaleRepresentations'
import { QuantumOrbital3D } from './QuantumOrbital3D'
import { TONE, eyebrow, paragraph } from './stageTokens'

export interface SystemOption {
  id: string
  label: string
}

export const SYSTEM_SCALE_OPTIONS: readonly SystemOption[] = [
  { id: 'cardiovascular', label: 'Cardiovascular' },
  { id: 'nervous', label: 'Nervous' },
  { id: 'respiratory', label: 'Respiratory' },
  { id: 'digestive', label: 'Digestive' },
  { id: 'urinary', label: 'Urinary' },
  { id: 'endocrine', label: 'Endocrine' },
  { id: 'reproductive', label: 'Reproductive' },
  { id: 'lymphatic-immune', label: 'Lymphatic / Immune' },
  { id: 'musculoskeletal', label: 'Musculoskeletal' },
  { id: 'sensory-ent', label: 'Sensory / ENT' },
  { id: 'integumentary-surface', label: 'Integumentary / Surface' },
]

interface ElementEntry {
  symbol: string
  atomicNumber: number
  name: string
  standardWeight: number
  cpkColor: string
  state: string
  coordinatingContext: string
  physiologicalRole: string
}

interface ElementsDoc {
  system: string
  label: string
  limitation: string
  reference: string
  elements: ElementEntry[]
}

interface BandEntry {
  state: string
  label: string
  wavelengthNm: number | null
  energyEv: number
  note?: string
}

interface BiophysicsDoc {
  system: string
  label: string
  title: string
  mechanism: string
  evidenceClass: string
  unit: string
  limitation: string
  citation: string
  bands: BandEntry[]
}

const SPECIMEN_SYSTEM: Readonly<Record<string, string>> = {
  hemoglobin: 'cardiovascular',
  'dna-nkx25': 'cardiovascular',
  'tissue-heart': 'cardiovascular',
  'organelle-heart-crop423': 'cardiovascular',
  'dna-foxp2': 'nervous',
  'dna-neurod1': 'nervous',
  'tissue-hippocampus': 'nervous',
  'organelle-cortex-mito': 'nervous',
  ace2: 'respiratory',
  'dna-nkx21': 'respiratory',
  amylase: 'digestive',
  'dna-hnf4a': 'digestive',
  'tissue-liver': 'digestive',
  'organelle-liver-crop267': 'digestive',
  renin: 'urinary',
  atp: 'urinary',
  'dna-wt1': 'urinary',
  'tissue-kidney': 'urinary',
  'cell-podocyte-hra': 'urinary',
  'organelle-kidney-cortex': 'urinary',
  insulin: 'endocrine',
  'dna-hnf1a': 'endocrine',
  'dna-pdx1': 'endocrine',
  'tissue-pancreas': 'endocrine',
  'dna-esr1': 'reproductive',
  'tissue-epididymis': 'reproductive',
  'cell-cytotrophoblast-human': 'reproductive',
  'cell-hela': 'reproductive',
  'organelle-hela': 'reproductive',
  'dna-nfkb-human': 'lymphatic-immune',
  'dna-nfkb': 'lymphatic-immune',
  'tissue-thymus': 'lymphatic-immune',
  'cell-macrophage': 'lymphatic-immune',
  actin: 'musculoskeletal',
  myoglobin: 'musculoskeletal',
  'tissue-trabecular-bone': 'musculoskeletal',
  'tissue-skeletal-muscle': 'musculoskeletal',
  'dna-mef2a': 'musculoskeletal',
  'dna-myod': 'musculoskeletal',
  crystallin: 'sensory-ent',
  lysozyme: 'lymphatic-immune',
  'dna-pax6': 'sensory-ent',
  'tissue-meissner': 'sensory-ent',
  'cell-lamellar': 'sensory-ent',
  'dna-p63': 'integumentary-surface',
  'tissue-skin': 'integumentary-surface',
  'cell-csc': 'integumentary-surface',
}

export function defaultSystemForSpecimen(specimenId: string): string {
  return systemForSpecimenId(specimenId) ?? SPECIMEN_SYSTEM[specimenId] ?? ''
}

export function ElementalBiophysicsPanel({ specimenId }: { specimenId: string }) {
  const [system, setSystem] = useState(() => defaultSystemForSpecimen(specimenId))
  const [elements, setElements] = useState<ElementsDoc | null>(null)
  const [biophysics, setBiophysics] = useState<BiophysicsDoc | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setSystem(defaultSystemForSpecimen(specimenId))
  }, [specimenId])

  useEffect(() => {
    if (!system) return
    let active = true
    setError(null)
    setElements(null)
    setBiophysics(null)
    Promise.all([
      fetch(`/scale/elements-${system}.json`).then((r) => {
        if (!r.ok) throw new Error(`elements HTTP ${r.status}`)
        return r.json() as Promise<ElementsDoc>
      }),
      fetch(`/scale/biophysics-${system}.json`).then((r) => {
        if (!r.ok) throw new Error(`biophysics HTTP ${r.status}`)
        return r.json() as Promise<BiophysicsDoc>
      }),
    ])
      .then(([elDoc, bpDoc]) => {
        if (!active) return
        if (elDoc.system !== system || bpDoc.system !== system || !Array.isArray(elDoc.elements) || !Array.isArray(bpDoc.bands)) {
          throw new Error('Reference data does not match the selected system')
        }
        setElements(elDoc)
        setBiophysics(bpDoc)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Unable to load reference data')
      })
    return () => { active = false }
  }, [system])

  const maxEnergy = Math.max(1, ...(biophysics?.bands.map((b) => b.energyEv) ?? [1]))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, borderTop: `1px solid ${TONE.line}`, paddingTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={eyebrow}>Elements &amp; biophysics (reference)</div>
        <select
          data-scale-system-select
          aria-label="Organ system reference"
          value={system}
          onChange={(e) => setSystem(e.target.value)}
          style={{
            background: TONE.raised,
            color: TONE.text,
            border: `1px solid ${TONE.line}`,
            borderRadius: 9999,
            padding: '4px 10px',
            fontSize: 11,
            fontWeight: 700,
            minHeight: 32,
            cursor: 'pointer',
          }}
        >
          {!system && <option value="" disabled>Choose a system</option>}
          {SYSTEM_SCALE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </div>

      {error && <p style={{ ...paragraph, fontSize: 12, color: TONE.gate, margin: 0 }}>Could not load reference context: {error}</p>}

      {elements?.system === system && (
        <section data-scale-elements={elements.system} data-scale-elements-status="ready" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: TONE.text }}>{elements.label} — key elements &amp; ions</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {elements.elements.map((item) => (
              <div key={`${item.symbol}-${item.state}`} style={{ border: `1px solid ${TONE.line}`, borderRadius: 10, padding: '6px 8px', background: TONE.raised, fontSize: 11 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: item.cpkColor, border: '1px solid rgba(255,255,255,0.28)', flex: 'none' }} />
                  <strong style={{ color: TONE.text }}>{item.symbol} (Z={item.atomicNumber})</strong>
                  <span style={{ color: TONE.dim }}>{item.state}</span>
                </div>
                <div style={{ color: TONE.dim, marginTop: 2 }}>{item.coordinatingContext}: {item.physiologicalRole}</div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 11, color: TONE.faint }}>{elements.reference}</div>
          <div style={{ fontSize: 11, color: TONE.sim }}>{elements.limitation}</div>
        </section>
      )}

      {biophysics?.system === system && (
        <section data-scale-biophysics={biophysics.system} data-scale-biophysics-status="ready" style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: `1px solid ${TONE.line}`, paddingTop: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: TONE.text }}>{biophysics.title}</div>
          <p style={{ ...paragraph, fontSize: 11, margin: 0 }}>{biophysics.mechanism}</p>
          <svg
            role="img"
            aria-label={`${biophysics.title} energy transitions`}
            viewBox={`0 0 320 ${Math.max(48, biophysics.bands.length * 30 + 12)}`}
            style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: `1px solid ${TONE.line}` }}
          >
            {biophysics.bands.map((band, idx) => {
              const y = 10 + idx * 30
              const width = band.energyEv > 0 ? Math.max(8, Math.round((band.energyEv / maxEnergy) * 200)) : 4
              const valueLabel = band.wavelengthNm !== null ? `${band.wavelengthNm} nm · ${band.energyEv} eV` : `${band.energyEv} eV`
              return (
                <g key={`${band.state}-${band.label}`}>
                  <text x={8} y={y + 10} fill={TONE.text} fontSize={8.5} fontWeight={700}>{band.state}</text>
                  <text x={312} y={y + 10} fill={TONE.ref} fontSize={8.5} textAnchor="end">{valueLabel}</text>
                  <rect x={8} y={y + 15} width={width} height={7} rx={3.5} fill={band.wavelengthNm !== null ? TONE.ref : TONE.live} opacity={0.85} />
                </g>
              )
            })}
          </svg>
          <div style={{ fontSize: 11, color: TONE.faint }}>Class: {biophysics.evidenceClass} · {biophysics.citation}</div>
          <div style={{ fontSize: 11, color: TONE.sim }}>{biophysics.limitation}</div>
        </section>
      )}

      {system && <QuantumOrbital3D systemId={system} />}

    </div>
  )
}
