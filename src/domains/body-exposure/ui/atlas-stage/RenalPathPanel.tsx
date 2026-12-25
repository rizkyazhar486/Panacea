// Jalur ginjal di panel stage yang sama: sembilan langkah dari tubuh sampai molekul, satu paragraf bersumber,
// dan tiga kelas kebenaran yang dipisah. Langkah kosong tetap bisa diklik dan menjelaskan mengapa kosong.

import type { CSSProperties } from 'react'
import {
  RENAL_PARAGRAPH, RENAL_PATH, RENAL_TRUTH_SPLIT, renalPathCounts,
  type RenalStep, type RenalStepId, type RenalTruth,
} from '../../engine/scale/renalPath'
import { TONE, TOUCH, eyebrow, paragraph, primaryButton } from './stageTokens'

const TRUTH_LABEL: Readonly<Record<RenalTruth, string>> = { referensi: 'Referensi', pengukuran: 'Pengukuran', simulasi: 'Simulasi' }
const TRUTH_TONE: Readonly<Record<RenalTruth, string>> = { referensi: TONE.ref, pengukuran: TONE.liveText, simulasi: TONE.sim }

const stepButton = (active: boolean, empty: boolean): CSSProperties => ({
  display: 'grid', gridTemplateColumns: '22px minmax(0, 1fr)', alignItems: 'start', gap: 8, width: '100%', textAlign: 'left',
  minHeight: TOUCH, padding: '8px 10px', borderRadius: 10, cursor: 'pointer',
  border: `1px solid ${active ? TONE.live : TONE.line}`,
  background: active ? 'rgba(0, 191, 99, 0.12)' : 'transparent',
  color: empty ? TONE.dim : TONE.text,
})

export function RenalPathStart({ onStart }: { onStart: () => void }) {
  const { total } = renalPathCounts()
  return (
    <div data-renal-path-start style={{ borderTop: `1px solid ${TONE.line}`, paddingTop: 12 }}>
      <div style={eyebrow}>Satu jalur utuh</div>
      <p style={paragraph}>Ikuti ginjal dari seluruh tubuh sampai molekul dan kembali, {total} langkah di viewer ini.</p>
      <button type="button" data-renal-path-begin onClick={onStart} className="as-focus as-hover as-fade" style={{ ...primaryButton, marginTop: 8 }}>
        Mulai jalur ginjal
      </button>
    </div>
  )
}

interface RenalPathPanelProps {
  active: RenalStepId
  /** Name of the molecule on the stage when it is not the one this path describes. */
  otherMolecule?: string | null
  onStep: (step: RenalStep) => void
  onBack: () => void
}

export function RenalPathPanel({ active, otherMolecule, onStep, onBack }: RenalPathPanelProps) {
  const counts = renalPathCounts()
  const current = RENAL_PATH.find((s) => s.id === active) ?? RENAL_PATH[0]
  return (
    <section data-renal-path aria-labelledby="renal-path-title" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <div style={eyebrow}>Jalur ginjal · {counts.tersedia} dari {counts.total} langkah punya aset</div>
        <h3 id="renal-path-title" lang="id" style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 800, color: TONE.text }}>{current.label}</h3>
        <p lang="id" data-renal-step-note={current.id} style={paragraph}>{current.note}</p>
        {otherMolecule && <p lang="id" data-renal-other-molecule style={paragraph}>Di panggung sekarang: {otherMolecule}, bukan ATP. Teks langkah ini tentang ATP.</p>}
      </div>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {RENAL_PATH.map((step, i) => {
          const isActive = step.id === active
          const empty = step.status === 'kosong'
          return (
            <li key={step.id}>
              <button type="button" data-renal-step={step.id} data-renal-status={step.status} aria-current={isActive ? 'step' : undefined}
                onClick={() => onStep(step)} className="as-focus as-hover as-fade" style={stepButton(isActive, empty)}>
                <span aria-hidden style={{ fontSize: 12, fontWeight: 800, color: empty ? TONE.faint : TONE.liveText }}>{i + 1}</span>
                <span lang="id" style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <span style={{ fontSize: 13, fontWeight: 800 }}>
                    {step.label}{empty && <span style={{ fontWeight: 600, color: TONE.faint }}> · kosong</span>}
                  </span>
                  {step.ontology.length > 0 && (
                    <span style={{ fontSize: 11, color: TONE.faint, overflowWrap: 'anywhere' }}>
                      {step.ontology.map((o) => `${o.id}${o.checked === 'data-repo' ? '*' : ''}`).join(' · ')}
                    </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      <p lang="id" style={{ ...paragraph, fontSize: 11, margin: 0 }}>* ID dari data repo, belum dicek ulang ke ontologi hari ini.</p>
      <div>
        <div style={eyebrow}>Ginjal</div>
        <p lang="id" data-renal-paragraph style={paragraph}>
          {RENAL_PARAGRAPH.map((part) => (
            <span key={part.text}>
              {part.text}{' '}
              <a href={`https://pubmed.ncbi.nlm.nih.gov/${part.cite.pmid}/`} target="_blank" rel="noreferrer" style={{ color: TONE.ref, fontSize: 11 }}>
                [{part.cite.work}, PMID {part.cite.pmid}]
              </a>{' '}
            </span>
          ))}
        </p>
      </div>
      <dl data-renal-truth style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: '6px 10px', fontSize: 12 }}>
        {(Object.keys(RENAL_TRUTH_SPLIT) as RenalTruth[]).map((k) => (
          <div key={k} style={{ display: 'contents' }}>
            <dt style={{ color: TRUTH_TONE[k], fontWeight: 800 }}>{TRUTH_LABEL[k]}</dt>
            <dd lang="id" style={{ margin: 0, color: TONE.dim }}>{RENAL_TRUTH_SPLIT[k]}</dd>
          </div>
        ))}
      </dl>
      <button type="button" data-renal-back onClick={onBack} className="as-focus as-hover as-fade"
        style={{ minHeight: TOUCH, borderRadius: 10, border: `1px solid ${TONE.line}`, background: TONE.raised, color: TONE.text, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
        ← Kembali ke seluruh tubuh
      </button>
    </section>
  )
}

/** Isi viewer untuk tingkat jalur ginjal yang sengaja kosong: alasannya, bukan bentuk pengganti. */
/**
 * An empty level, said on the stage between the panels. The side panel and the phone sheet already carry the reason, so
 * it is repeated here only when that panel is closed (`reason`). On a phone the text starts below Explore and Back.
 */
export function RenalEmptyStage({ step, clearance, reason }: { step: RenalStep; clearance?: { left: number; right: number }; reason: boolean }) {
  return (
    <div role="status" data-renal-empty={step.id} lang="id"
      style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: clearance ? 'center' : 'start center', padding: clearance ? `72px ${clearance.right}px 24px ${clearance.left}px` : '164px 24px 0' }}>
      <div style={{ maxWidth: 420, textAlign: 'center' }}>
        <div style={{ ...eyebrow, color: TONE.sim }}>Belum ada aset layak</div>
        <div style={{ fontSize: 18, fontWeight: 800, color: TONE.text, marginTop: 6 }}>{step.label}</div>
        {reason && <p style={paragraph}>{step.note}</p>}
        <p style={{ ...paragraph, fontSize: 12 }}>Tingkat ini sengaja dikosongkan. Tidak ada bentuk pengganti dari organ lain.</p>
      </div>
    </div>
  )
}
