import { useEffect, useMemo, useRef, useState } from 'react'
import { rancangPanduan } from '../../lib/crispr'
import {
  classifyHgncGeneSymbol,
  HGNC_NOMENCLATURE_SNAPSHOT_VERSION,
  OFFICIAL_FOUNDATION_MODELS,
  validateCellGemmaPerturbationInput,
  type CellGemmaPerturbationType,
} from '../../domains/scientific-foundation-models'
import {
  fetchScientificModelsStatus,
  readResearchBookmarks,
  runCellGemmaPerturbation,
  saveResearchBookmark,
  type BrokerApiOutcome,
  type SavedResearchBookmark,
  type ScientificModelsStatusPayload,
} from '../../shared/api/scientificFoundationModelsClient'

const CRISPR_EXON_PRESETS: ReadonlyArray<{ id: string; label: string; gene: string; seq: string }> = [
  {
    id: 'tp53',
    label: 'TP53 Exon 5 (reference educational)',
    gene: 'TP53',
    seq: 'ATGGAGGAGCCGCAGTCAGATCCTAGCGTCGAGCCCCCTCTGAGTCAGGAAACATTTTCAGACCTATGGAAACTACTTCCTGAAAACAACGTTCTGTCCCCCTTGCCGTCCCAAGCAATGGATGATTTGATGCTGTCCCCGGACGATATTGAACAATGG',
  },
  {
    id: 'ighe',
    label: 'IGHE Constant Region (IgE allergy research)',
    gene: 'IGHE',
    seq: 'GCCTCCACACAGAGCCCATCCGTCTTCCCCTTGACCCGCTGCTGCAAAAACATTCCCTCCAATGCCACCTCCGTGACTCTGGGCTGCCTGGCCACGGGCTACTTCCCGGAGCCGGTGATGGTGACCTGGGACACAGGCTCCCTCAACGGGACAACTATG',
  },
  {
    id: 'fcer1a',
    label: 'FCER1A Receptor Subunit (mast-cell signaling)',
    gene: 'FCER1A',
    seq: 'ATGGCTCCTGCCATGGAATCCCCTACTCTACTGTGTGTAGCCTTACTGTTCTTCGCTCCAGATGGCGTGTTAGCAGTCCCTCAGAAACCTAAGGTCTCCTTGAACCCTCCATGGAATAGAATATTTAAAGGAGAGAATGTGACTCTTACATGTAA',
  },
]

const IGE_ALLERGY_CASCADE: ReadonlyArray<{
  step: number
  scale: string
  title: string
  genes: readonly string[]
  evidenceClass: 'established_scientific' | 'database_annotation' | 'unsupported_hypothesis'
  detail: string
}> = [
  {
    step: 1,
    scale: 'MOLECULAR_INTERACTION',
    title: 'Allergen Cross-Linking of Surface IgE on FcεRI',
    genes: ['IGHE', 'FCER1A', 'MS4A2', 'FCER1G'],
    evidenceClass: 'established_scientific',
    detail: 'Multivalent food epitopes cross-link high-affinity IgE bound to tetrameric FcεRI (αβγ₂) on mast cells and basophils, activating Lyn/Syk ITAM phosphorylation.',
  },
  {
    step: 2,
    scale: 'CELLULAR_RESPONSE',
    title: 'Mast Cell & Basophil Degranulation',
    genes: ['HDC', 'TPSAB1', 'KIT', 'IL4', 'IL13'],
    evidenceClass: 'established_scientific',
    detail: 'Rapid Ca²⁺-dependent release of histamine (synthesized via HDC), tryptase (TPSAB1), and leukotrienes alongside Th2 cytokine signaling (IL4/IL13).',
  },
  {
    step: 3,
    scale: 'ORGAN_FUNCTION',
    title: 'Microvascular Permeability & Bronchial Smooth-Muscle Constriction',
    genes: ['IL4R', 'VEGFA', 'TNF'],
    evidenceClass: 'database_annotation',
    detail: 'H1-receptor activation drives capillary vasodilation, mucosal edema, and airway hyperresponsiveness (urticaria, angioedema, wheezing, hypotension).',
  },
  {
    step: 4,
    scale: 'CLINICAL_PHENOTYPE',
    title: 'Published Anti-IgE Therapy vs Preclinical Investigational Targets',
    genes: ['IGHE', 'FCER1A', 'IL4R'],
    evidenceClass: 'unsupported_hypothesis',
    detail: 'Omalizumab binds free IgE Cε3 to prevent FcεRI docking (established mechanism). AI-assisted preclinical antibody/small-molecule candidates (e.g. Divergence Labs) remain research hypotheses, not proven human therapies.',
  },
]

export default function CellGemmaCrisprAllergyPanel() {
  const [subMode, setSubMode] = useState<'cellgemma' | 'crispr' | 'ige-allergy'>('cellgemma')

  // CellGemma live request state
  const [cellType, setCellType] = useState('Mast cell (human mucosal)')
  const [tissueContext, setTissueContext] = useState('Gastrointestinal lamina propria')
  const [perturbationType, setPerturbationType] = useState<CellGemmaPerturbationType>('small_molecule')
  const [perturbationLabel, setPerturbationLabel] = useState('Anti-IgE FcεRI signaling blockade research probe')
  const [geneCsv, setGeneCsv] = useState('FCER1A, IGHE, HDC, TPSAB1, IL4, P53')

  const [brokerStatus, setBrokerStatus] = useState<BrokerApiOutcome<ScientificModelsStatusPayload> | null>(null)
  const [runOutcome, setRunOutcome] = useState<BrokerApiOutcome<Record<string, unknown>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [bookmarks, setBookmarks] = useState<readonly SavedResearchBookmark[]>(() => readResearchBookmarks())
  const abortRef = useRef<AbortController | null>(null)

  // CRISPR interactive state
  const [crisprPresetId, setCrisprPresetId] = useState(CRISPR_EXON_PRESETS[0].id)
  const [dnaSeq, setDnaSeq] = useState(CRISPR_EXON_PRESETS[0].seq)
  const [selectedGuideIdx, setSelectedGuideIdx] = useState(0)

  // IgE cascade interactive step
  const [igeStep, setIgeStep] = useState(0)

  useEffect(() => {
    const ac = new AbortController()
    void fetchScientificModelsStatus(ac.signal).then(setBrokerStatus)
    return () => ac.abort()
  }, [])

  const geneList = useMemo(
    () => geneCsv.split(/[,\s]+/).map((g) => g.trim()).filter(Boolean),
    [geneCsv],
  )
  const geneClassifications = useMemo(() => geneList.map((g) => classifyHgncGeneSymbol(g)), [geneList])
  const localValidation = useMemo(
    () =>
      validateCellGemmaPerturbationInput({
        species: 'Homo sapiens',
        cellType,
        tissueContext,
        perturbationType,
        perturbationLabel,
        baselineGenes: geneList,
      }),
    [cellType, tissueContext, perturbationType, perturbationLabel, geneList],
  )

  const crisprGuides = useMemo(() => rancangPanduan(dnaSeq, 12), [dnaSeq])
  const cleanSeq = useMemo(() => dnaSeq.toUpperCase().replace(/[^ACGT]/g, ''), [dnaSeq])
  const activeGuide = crisprGuides[Math.min(selectedGuideIdx, Math.max(0, crisprGuides.length - 1))] ?? null

  async function submitCellGemma() {
    if (!localValidation.ok) return
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setBusy(true)
    setRunOutcome(null)
    const outcome = await runCellGemmaPerturbation(
      {
        species: 'Homo sapiens',
        cellType: localValidation.normalized.cellType,
        tissueContext: localValidation.normalized.tissueContext,
        perturbationType: localValidation.normalized.perturbationType,
        perturbationLabel: localValidation.normalized.perturbationLabel,
        baselineGenes: localValidation.normalized.baselineGenes,
      },
      ac.signal,
    )
    setBusy(false)
    setRunOutcome(outcome)
    setBookmarks(
      saveResearchBookmark({
        id: `cg-${Date.now()}`,
        createdAt: new Date().toISOString(),
        modelFamily: 'CellGemma',
        summary: `${localValidation.normalized.cellType} · ${localValidation.normalized.baselineGenes.slice(0, 4).join(',')}`,
        statusLabel: outcome.ok ? 'VERIFIED_RESPONSE' : `${outcome.status} ${outcome.error}`,
      }),
    )
  }

  const cgProvider = brokerStatus?.ok ? brokerStatus.data.providers.cellgemma : null

  return (
    <div className="space-y-3 rounded-2xl border border-cyan-500/25 bg-slate-950 p-3.5 text-slate-100" data-cellgemma-crispr-panel>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.16em] text-cyan-300">
            Cellular &amp; Molecular Intelligence · {OFFICIAL_FOUNDATION_MODELS.cellgemma_e4b.officialModelId}
          </p>
          <h3 className="text-sm font-black text-white">CellGemma Perturbation · CRISPR-Cas9 Cut Visualizer · IgE Allergy Cascade</h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            ['cellgemma', 'CellGemma (e4b)'],
            ['crispr', 'CRISPR-Cas9 3D/SVG Cuts'],
            ['ige-allergy', 'IgE Food Allergy Case'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={subMode === id}
              onClick={() => setSubMode(id)}
              className={`min-h-[44px] rounded-xl border px-3 text-[11px] font-black ${
                subMode === id ? 'border-cyan-400 bg-cyan-500/20 text-white' : 'border-white/15 bg-white/[.04] text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {subMode === 'cellgemma' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-[11px]">
            <div>
              <span className="font-bold text-cyan-200">Runtime Status: </span>
              <span className="font-mono font-black text-amber-300">
                {cgProvider ? cgProvider.status : brokerStatus ? `${brokerStatus.status} (${brokerStatus.error})` : 'Checking…'}
              </span>
              <span className="ml-2 text-slate-400">· License: Apache 2.0 · Research only</span>
            </div>
            <span className="font-mono text-[10px] text-slate-400">{HGNC_NOMENCLATURE_SNAPSHOT_VERSION}</span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block text-[11px]">
              <span className="font-bold text-slate-300">Cell Type (Homo sapiens)</span>
              <input
                type="text"
                value={cellType}
                onChange={(e) => setCellType(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-900 px-3 text-xs text-white"
              />
            </label>
            <label className="block text-[11px]">
              <span className="font-bold text-slate-300">Tissue Context</span>
              <input
                type="text"
                value={tissueContext}
                onChange={(e) => setTissueContext(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-900 px-3 text-xs text-white"
              />
            </label>
            <label className="block text-[11px]">
              <span className="font-bold text-slate-300">Perturbation Class</span>
              <select
                value={perturbationType}
                onChange={(e) => setPerturbationType(e.target.value as CellGemmaPerturbationType)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-900 px-3 text-xs text-white"
              >
                <option value="small_molecule">Small molecule compound</option>
                <option value="genetic_crispr">Genetic CRISPR perturbation</option>
                <option value="cytokine">Cytokine / immune signal</option>
                <option value="clinical_therapy_research">Published therapy mechanism (research)</option>
              </select>
            </label>
            <label className="block text-[11px]">
              <span className="font-bold text-slate-300">Perturbation Label</span>
              <input
                type="text"
                value={perturbationLabel}
                onChange={(e) => setPerturbationLabel(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-900 px-3 text-xs text-white"
              />
            </label>
          </div>

          <label className="block text-[11px]">
            <span className="font-bold text-slate-300">Baseline HGNC Gene Symbols (comma-separated — aliases resolved, deprecated blocked)</span>
            <input
              type="text"
              value={geneCsv}
              onChange={(e) => setGeneCsv(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-900 px-3 font-mono text-xs text-cyan-200"
            />
          </label>

          <div className="flex flex-wrap gap-1.5">
            {geneClassifications.map((c, idx) => (
              <span
                key={`${c.input}-${idx}`}
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                  c.status === 'approved_hgnc'
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : c.status === 'alias_resolved'
                      ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                      : c.status === 'deprecated_symbol' || c.status === 'invalid_syntax'
                        ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                        : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                }`}
              >
                {c.status === 'approved_hgnc' && `${c.canonicalSymbol} · HGNC`}
                {c.status === 'alias_resolved' && `${c.input.toUpperCase()} → ${c.canonicalSymbol}`}
                {c.status === 'deprecated_symbol' && `${c.input.toUpperCase()} DEPRECATED → ${c.replacementSymbol}`}
                {c.status === 'unverified_outside_curated_snapshot' && `${c.canonicalSymbol} · unverified`}
                {c.status === 'invalid_syntax' && `${c.input} · invalid`}
              </span>
            ))}
          </div>

          {!localValidation.ok && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 p-2.5 text-xs text-rose-200" role="alert">
              <b>Validation Blocked ({localValidation.error}):</b> {localValidation.reason}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!localValidation.ok || busy}
              onClick={() => void submitCellGemma()}
              className="min-h-[44px] rounded-xl bg-cyan-600 px-4 text-xs font-black text-white disabled:opacity-45"
            >
              {busy ? 'Querying Broker…' : 'Execute CellGemma Perturbation'}
            </button>
            {busy && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="min-h-[44px] rounded-xl border border-white/20 px-3 text-xs font-bold text-slate-200"
              >
                Cancel
              </button>
            )}
          </div>

          {runOutcome && (
            <div
              className={`rounded-xl border p-3 text-xs ${
                runOutcome.ok
                  ? 'border-emerald-400/40 bg-emerald-950/50 text-emerald-100'
                  : 'border-amber-400/40 bg-amber-950/50 text-amber-100'
              }`}
              data-cellgemma-outcome
            >
              {runOutcome.ok ? (
                <pre className="max-h-48 overflow-auto font-mono text-[11px]">{JSON.stringify(runOutcome.data, null, 2)}</pre>
              ) : (
                <div className="space-y-1">
                  <div className="font-mono font-black">
                    HTTP {runOutcome.status} · {runOutcome.error} {runOutcome.providerStatus ? `(${runOutcome.providerStatus})` : ''}
                  </div>
                  <p>{runOutcome.reason}</p>
                  {runOutcome.fakeInferenceRefused && (
                    <p className="text-[11px] text-amber-200">
                      Fail-closed guarantee: no synthetic DEG bars or mock expression shifts were generated.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {bookmarks.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-white/[.02] p-2.5 text-[11px]">
              <div className="font-bold text-slate-300">Recent Research Requests (non-clinical session log)</div>
              <ul className="mt-1 space-y-1 font-mono text-[10px] text-slate-400">
                {bookmarks.slice(0, 4).map((b) => (
                  <li key={b.id}>{b.modelFamily} · {b.summary} · {b.statusLabel}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {subMode === 'crispr' && (
        <div className="space-y-3" data-crispr-visual-lab>
          <div className="flex flex-wrap items-center gap-2">
            {CRISPR_EXON_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={crisprPresetId === p.id}
                onClick={() => { setCrisprPresetId(p.id); setDnaSeq(p.seq); setSelectedGuideIdx(0) }}
                className={`min-h-[44px] rounded-xl border px-3 text-[11px] font-bold ${
                  crisprPresetId === p.id ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100' : 'border-white/15 bg-white/[.04] text-slate-300'
                }`}
              >
                {p.gene} Exon
              </button>
            ))}
          </div>

          <label className="block text-[11px]">
            <span className="font-bold text-slate-300">Target DNA Sequence (5&apos;→3&apos; A/C/G/T — live SpCas9 NGG PAM &amp; blunt-cut calculation via src/lib/crispr.ts)</span>
            <textarea
              rows={2}
              value={dnaSeq}
              onChange={(e) => { setDnaSeq(e.target.value); setSelectedGuideIdx(0) }}
              className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 p-2.5 font-mono text-xs text-emerald-200"
            />
          </label>

          {/* Interactive SVG DNA Strand & Cas9 Cleavage Map */}
          <div className="rounded-xl border border-white/10 bg-black/50 p-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>5&apos; → 3&apos; Double-Strand Cleavage Map ({cleanSeq.length} bp · {crisprGuides.length} candidate SpCas9 sgRNAs)</span>
              {activeGuide && <span className="text-emerald-300">Cut @ bp {activeGuide.posisiPotong} ({activeGuide.untai} strand · PAM {activeGuide.pam})</span>}
            </div>
            <svg viewBox="0 0 600 92" className="h-24 w-full" role="img" aria-label="CRISPR SpCas9 cleavage map">
              <line x1="12" y1="30" x2="588" y2="30" stroke="#334155" strokeWidth="4" strokeLinecap="round" />
              <line x1="12" y1="62" x2="588" y2="62" stroke="#1e293b" strokeWidth="4" strokeLinecap="round" />
              {crisprGuides.map((g, i) => {
                const len = Math.max(1, cleanSeq.length)
                const x1 = 12 + ((g.posisi - 1) / len) * 576
                const w = Math.max(8, (20 / len) * 576)
                const cutX = 12 + ((g.posisiPotong - 1) / len) * 576
                const y = g.untai === '+' ? 20 : 54
                const selected = i === selectedGuideIdx
                return (
                  <g key={`${g.posisi}-${g.untai}`} onClick={() => setSelectedGuideIdx(i)} style={{ cursor: 'pointer' }}>
                    <rect
                      x={x1}
                      y={y}
                      width={w}
                      height={14}
                      rx={3}
                      fill={selected ? '#10b981' : '#0284c7'}
                      fillOpacity={selected ? 0.9 : 0.45}
                      stroke={selected ? '#a7f3d0' : 'none'}
                      strokeWidth={1.5}
                    />
                    {selected && (
                      <line x1={cutX} y1={10} x2={cutX} y2={82} stroke="#f43f5e" strokeWidth={2} strokeDasharray="3 2" />
                    )}
                  </g>
                )
              })}
            </svg>
          </div>

          {activeGuide && (
            <div className="grid gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-white/[.03] p-2.5"><span className="block text-[9.5px] uppercase text-slate-400">20-nt Protospacer</span><b className="font-mono text-[11px] text-emerald-300">{activeGuide.spacer}</b></div>
              <div className="rounded-xl border border-white/10 bg-white/[.03] p-2.5"><span className="block text-[9.5px] uppercase text-slate-400">PAM / Cut Position</span><b className="font-mono text-xs">{activeGuide.pam} · bp {activeGuide.posisiPotong}</b></div>
              <div className="rounded-xl border border-white/10 bg-white/[.03] p-2.5"><span className="block text-[9.5px] uppercase text-slate-400">GC% / Filter Score</span><b className="font-mono text-xs">{activeGuide.gc.toFixed(0)}% · {activeGuide.skor}/100</b></div>
              <div className="rounded-xl border border-white/10 bg-white/[.03] p-2.5"><span className="block text-[9.5px] uppercase text-slate-400">In-Seq Seed Matches</span><b className="font-mono text-xs">{activeGuide.sasaranLain}</b></div>
            </div>
          )}
          <p className="text-[10.5px] text-amber-200/85">
            Educational sgRNA pre-screen only (local sequence seed check). Whole-genome human off-target indexing and wet-lab validation are mandatory before any bench experiment.
          </p>
        </div>
      )}

      {subMode === 'ige-allergy' && (
        <div className="space-y-3" data-ige-allergy-research-case>
          <div className="flex flex-wrap gap-1.5">
            {IGE_ALLERGY_CASCADE.map((node, idx) => (
              <button
                key={node.step}
                type="button"
                aria-pressed={igeStep === idx}
                onClick={() => setIgeStep(idx)}
                className={`min-h-[44px] rounded-xl border px-3 text-[11px] font-black ${
                  igeStep === idx ? 'border-amber-400 bg-amber-500/20 text-amber-100' : 'border-white/15 bg-white/[.04] text-slate-300'
                }`}
              >
                {node.step}. {node.scale.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
          {(() => {
            const current = IGE_ALLERGY_CASCADE[igeStep]
            return (
              <div className="space-y-2 rounded-xl border border-amber-400/30 bg-amber-950/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-black text-white">{current.title}</h4>
                  <span className="rounded-full border border-white/20 bg-black/50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                    {current.evidenceClass}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-200">{current.detail}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {current.genes.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => { setGeneCsv(current.genes.join(', ')); setSubMode('cellgemma') }}
                      className="min-h-[36px] rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 font-mono text-[11px] font-bold text-cyan-200"
                    >
                      Load {g} → CellGemma
                    </button>
                  ))}
                </div>
              </div>
            )
          })()}
        </div>
      )}
    </div>
  )
}
