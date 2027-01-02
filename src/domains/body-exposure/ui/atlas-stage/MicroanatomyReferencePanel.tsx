// On-demand ontology-grounded microanatomy & HuBMAP HRA 2D FTU reference panel for /tubuh.
// Loads compact public/scale/micro-{tissue,cell,organelle}-<system>.json datasets and optional CC BY 4.0
// HuBMAP 2D Functional Tissue Unit PNGs only when opened below the Body scale (zero initial Home bytes).
// Never presents a 2D FTU or ontology morphometric reference as a FIB-SEM 3D mesh or patient biopsy.
import { useEffect, useState } from 'react'
import { TONE, eyebrow, paragraph } from './stageTokens'

interface CompartmentEntry {
  readonly label: string
  readonly ontologyId: string
  readonly sizeHint: string
  readonly role: string
}

interface MicroanatomyDoc {
  readonly schema: 'panacea.scale.microanatomy.v1'
  readonly system: string
  readonly column: 'jaringan' | 'sel' | 'organel'
  readonly title: string
  readonly evidenceClass: string
  readonly ontologyIds: readonly string[]
  readonly scaleRange: string
  readonly ftuImage?: string
  readonly ftuAlt?: string
  readonly ftuSource?: string
  readonly licence: string
  readonly citation: string
  readonly limitation: string
  readonly compartments: readonly CompartmentEntry[]
}

const MICRO_FILES_BY_SYSTEM: Readonly<Record<string, readonly string[]>> = {
  cardiovascular: ['micro-cell-cardiovascular.json'],
  nervous: ['micro-cell-nervous.json'],
  respiratory: ['micro-tissue-respiratory.json', 'micro-cell-respiratory.json', 'micro-organelle-respiratory.json'],
  digestive: ['micro-cell-digestive.json'],
  urinary: ['micro-cell-urinary.json'],
  endocrine: ['micro-cell-endocrine.json', 'micro-organelle-endocrine.json'],
  reproductive: ['micro-cell-reproductive.json'],
  musculoskeletal: ['micro-tissue-musculoskeletal.json', 'micro-cell-musculoskeletal.json', 'micro-organelle-musculoskeletal.json'],
  'sensory-ent': ['micro-organelle-sensory-ent.json'],
  'integumentary-surface': ['micro-organelle-integumentary-surface.json'],
}

export function microFilesForSystem(system: string): readonly string[] {
  return MICRO_FILES_BY_SYSTEM[system] ?? []
}

export function MicroanatomyReferencePanel({ system }: { system: string }) {
  const [docs, setDocs] = useState<MicroanatomyDoc[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const files = microFilesForSystem(system)
    if (files.length === 0) {
      setDocs([])
      setError(null)
      return
    }
    let active = true
    setError(null)
    setDocs([])
    Promise.all(
      files.map((file) =>
        fetch(`/scale/${file}`).then((res) => {
          if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
          return res.json() as Promise<MicroanatomyDoc>
        }),
      ),
    )
      .then((loaded) => {
        if (!active) return
        setDocs(loaded)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Unable to load microanatomy references')
      })
    return () => { active = false }
  }, [system])

  if (microFilesForSystem(system).length === 0) return null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: `1px solid ${TONE.line}`, paddingTop: 10 }}>
      <div style={eyebrow}>Microanatomy &amp; HRA 2D FTU references</div>
      {error && <p style={{ ...paragraph, fontSize: 11, color: TONE.gate, margin: 0 }}>Could not load microanatomy reference: {error}</p>}
      {docs.map((doc) => (
        <section
          key={`${doc.system}/${doc.column}`}
          data-scale-micro={`${doc.system}/${doc.column}`}
          data-scale-micro-status="ready"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            border: `1px solid ${TONE.line}`,
            borderRadius: 10,
            padding: '8px 10px',
            background: TONE.raised,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 12, color: TONE.text }}>{doc.title}</strong>
            <span style={{ fontSize: 10, color: TONE.ref }}>{doc.scaleRange}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {doc.ontologyIds.map((oid) => (
              <span key={oid} style={{ fontSize: 10, padding: '1px 6px', borderRadius: 9999, border: `1px solid ${TONE.line}`, color: TONE.dim }}>{oid}</span>
            ))}
          </div>
          {doc.ftuImage && (
            <figure style={{ margin: 0 }}>
              <img
                src={doc.ftuImage}
                alt={doc.ftuAlt || doc.title}
                loading="lazy"
                style={{ width: '100%', height: 'auto', borderRadius: 8, background: '#fff', display: 'block', border: `1px solid ${TONE.line}` }}
              />
              {doc.ftuSource && <figcaption style={{ fontSize: 10, color: TONE.faint, marginTop: 4 }}>{doc.ftuSource}</figcaption>}
            </figure>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {doc.compartments.map((c) => (
              <div key={`${doc.column}-${c.ontologyId}`} style={{ fontSize: 11, borderTop: `1px solid ${TONE.line}`, paddingTop: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ color: TONE.text, fontWeight: 700 }}>{c.label}</span>
                  <span style={{ color: TONE.faint }}>{c.ontologyId} · {c.sizeHint}</span>
                </div>
                <div style={{ color: TONE.dim }}>{c.role}</div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 10, color: TONE.faint }}>Class: {doc.evidenceClass} · Licence: {doc.licence} · {doc.citation}</div>
          <div style={{ fontSize: 10, color: TONE.sim }}>{doc.limitation}</div>
        </section>
      ))}
    </div>
  )
}
