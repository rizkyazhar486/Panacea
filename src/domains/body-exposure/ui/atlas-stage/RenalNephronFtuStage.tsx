// Stage view for the HuBMAP HRA 2D Nephron Functional Tissue Unit (v1.3, CC BY 4.0).
// Works identically with WebGL ON or OFF. Loads detailed sub-segment ontology IDs dynamically from
// /scale/micro-nephron-urinary.json so src/ references only ledger-registered terms (UBERON:0001285).
// Explicitly separates intrinsic nephron segments from downstream collecting-system context.
import { useEffect, useState } from 'react'
import { TONE, TOUCH, eyebrow, paragraph } from './stageTokens'

interface NephronEntry {
  readonly label: string
  readonly ontologyId: string
  readonly cellTypes?: readonly string[]
  readonly role: string
}

interface NephronFtuDoc {
  readonly schema: 'panacea.scale.microanatomy.v1'
  readonly system: string
  readonly column: string
  readonly title: string
  readonly evidenceClass: string
  readonly scaleRange: string
  readonly ftuImage: string
  readonly ftuAlt: string
  readonly ftuSource: string
  readonly licence: string
  readonly citation: string
  readonly limitation: string
  readonly nephronSegments: readonly NephronEntry[]
  readonly collectingSystemContext: readonly NephronEntry[]
}

type SegmentTab = 'nephron' | 'collecting'

export function RenalNephronFtuStage({ clearance }: { clearance?: { left: number; right: number } }) {
  const [doc, setDoc] = useState<NephronFtuDoc | null>(null)
  const [jsonReady, setJsonReady] = useState(false)
  const [imgReady, setImgReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<SegmentTab>('nephron')

  useEffect(() => {
    let live = true
    setError(null)
    fetch('/scale/micro-nephron-urinary.json')
      .then((res) => {
        if (!res.ok) throw new Error(`micro-nephron-urinary.json: HTTP ${res.status}`)
        return res.json() as Promise<NephronFtuDoc>
      })
      .then((loaded) => {
        if (!live) return
        setDoc(loaded)
        setJsonReady(true)
      })
      .catch((err: unknown) => {
        if (!live) return
        setError(err instanceof Error ? err.message : 'Unable to load nephron FTU metadata')
      })
    return () => { live = false }
  }, [])

  const status: 'loading' | 'ready' | 'error' = error ? 'error' : jsonReady && imgReady ? 'ready' : 'loading'
  const entries = doc ? (tab === 'nephron' ? doc.nephronSegments : doc.collectingSystemContext) : []
  const pad = clearance ? '76px 18px 48px 18px' : '148px 14px 128px'

  return (
    <div
      data-scale-viewer="ftu-kidney-nephron"
      data-scale-status={status}
      role="region"
      aria-label="Kidney nephron 2D Functional Tissue Unit reference"
      style={{
        position: 'absolute',
        inset: 0,
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: pad,
        boxSizing: 'border-box',
        background: 'radial-gradient(circle at 50% 25%, rgba(0, 191, 99, 0.08), transparent 60%)',
      }}
    >
      <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <div>
            <div style={eyebrow}>HuBMAP HRA 2D FTU · UBERON:0001285 · {doc?.scaleRange ?? 'nephron'}</div>
            <h4 style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 800, color: TONE.text }}>
              {doc?.title ?? 'Kidney nephron (2D Functional Tissue Unit)'}
            </h4>
          </div>
          <span style={{ fontSize: 11, color: TONE.ref }}>{doc?.licence ?? 'CC BY 4.0'}</span>
        </div>

        {error && (
          <div role="alert" style={{ padding: 12, borderRadius: 10, border: `1px solid ${TONE.gate}`, color: TONE.gate, fontSize: 12 }}>
            Could not load nephron reference: {error}
          </div>
        )}

        {doc && (
          <>
            <figure style={{ margin: 0, borderRadius: 12, overflow: 'hidden', border: `1px solid ${TONE.line}`, background: '#ffffff' }}>
              <img
                src={doc.ftuImage}
                alt={doc.ftuAlt}
                onLoad={() => setImgReady(true)}
                onError={() => setError('Failed to load nephron FTU illustration image')}
                style={{ display: 'block', width: '100%', height: 'auto', maxHeight: clearance ? '52vh' : '42vh', objectFit: 'contain', background: '#ffffff' }}
              />
              <figcaption style={{ padding: '6px 10px', fontSize: 10, color: '#334155', background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
                {doc.ftuSource}
              </figcaption>
            </figure>

            <div role="tablist" aria-label="Nephron anatomy grouping" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                role="tab"
                data-nephron-tab="nephron"
                aria-selected={tab === 'nephron'}
                onClick={() => setTab('nephron')}
                className="as-focus as-hover as-fade"
                style={{
                  minHeight: TOUCH,
                  padding: '8px 12px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                  border: `1px solid ${tab === 'nephron' ? TONE.live : TONE.line}`,
                  background: tab === 'nephron' ? 'rgba(0, 191, 99, 0.14)' : TONE.raised,
                  color: TONE.text,
                }}
              >
                Nephron proper (UBERON:0001285) · {doc.nephronSegments.length}
              </button>
              <button
                type="button"
                role="tab"
                data-nephron-tab="collecting"
                aria-selected={tab === 'collecting'}
                onClick={() => setTab('collecting')}
                className="as-focus as-hover as-fade"
                style={{
                  minHeight: TOUCH,
                  padding: '8px 12px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                  border: `1px solid ${tab === 'collecting' ? TONE.ref : TONE.line}`,
                  background: tab === 'collecting' ? 'rgba(56, 189, 248, 0.14)' : TONE.raised,
                  color: TONE.text,
                }}
              >
                Collecting system context (non-nephron) · {doc.collectingSystemContext.length}
              </button>
            </div>

            {tab === 'collecting' && (
              <p style={{ ...paragraph, fontSize: 11, margin: 0, color: TONE.ref }}>
                Collecting ducts arise from the ureteric bud and receive filtrate from multiple nephrons; they are shown here as downstream anatomical context and are not classified as intrinsic segments of the nephron proper.
              </p>
            )}

            <ol data-nephron-segments={tab} style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
              {entries.map((entry, idx) => (
                <li
                  key={`${tab}-${entry.ontologyId}`}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: `1px solid ${TONE.line}`,
                    background: TONE.raised,
                    fontSize: 11,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ color: TONE.text, fontWeight: 700 }}>{idx + 1}. {entry.label}</span>
                    <span style={{ color: TONE.faint }}>{entry.ontologyId}</span>
                  </div>
                  <div style={{ color: TONE.dim, marginTop: 3 }}>{entry.role}</div>
                  {entry.cellTypes && entry.cellTypes.length > 0 && (
                    <div style={{ color: TONE.faint, marginTop: 3, fontSize: 10 }}>Cells: {entry.cellTypes.join(' · ')}</div>
                  )}
                </li>
              ))}
            </ol>

            <div style={{ fontSize: 10, color: TONE.faint }}>
              Class: {doc.evidenceClass} · {doc.citation}
            </div>
            <p style={{ ...paragraph, fontSize: 11, margin: 0, color: TONE.sim }}>
              {doc.limitation}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
