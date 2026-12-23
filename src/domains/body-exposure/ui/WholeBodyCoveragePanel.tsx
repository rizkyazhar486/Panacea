import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  MULTISCALE_PATH_RUNGS, QUANTUM_REPRESENTATIONS, SEX_AGE_COHORT_COVERAGE, WHOLE_BODY_SYSTEM_COVERAGE,
  summarizeWholeBodyCoverage, type CoverageStatus, type MultiscalePathRung, type WholeBodySystemRecord,
} from '../engine/wholeBodyCoverageRegistry'

interface WholeBodyCoveragePanelProps {
  onOpenCloseUp: (organId: string) => void
  onSelectFullBodyLayer: (layer: WholeBodySystemRecord['fullBodyLayer']) => void
  onOpenScaleTab: (tab: NonNullable<MultiscalePathRung['targetTab']>) => void
}

const STATUS_BADGE: Record<CoverageStatus, { label: string; cls: string }> = {
  '3d-terverifikasi': { label: '3D terverifikasi', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
  skema: { label: 'Skema', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30' },
  kosong: { label: 'Kosong', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' },
  'izin-belum-jelas': { label: 'Izin belum jelas', cls: 'bg-neutral-500/15 text-neutral-700 dark:text-neutral-300 border-neutral-500/30' },
}

const Badge = ({ status }: { status: CoverageStatus }) => (
  <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[status].cls}`}>{STATUS_BADGE[status].label}</span>
)

export function WholeBodyCoveragePanel({ onOpenCloseUp, onSelectFullBodyLayer, onOpenScaleTab }: WholeBodyCoveragePanelProps) {
  const summary = summarizeWholeBodyCoverage()
  const [section, setSection] = useState<'systems' | 'scales' | 'cohorts' | 'quantum'>('systems')
  const [activeQuantumId, setActiveQuantumId] = useState(QUANTUM_REPRESENTATIONS[0].id)
  const activeQuantum = QUANTUM_REPRESENTATIONS.find((q) => q.id === activeQuantumId) ?? QUANTUM_REPRESENTATIONS[0]
  const tabs = [
    ['systems', `13 Sistem (${summary.systemsTotal})`], ['scales', `10 Skala (${summary.rungsTotal})`],
    ['cohorts', 'Usia & Jenis Kelamin'], ['quantum', 'Skema Kuantum'],
  ] as const

  return (
    <div lang="id" data-whole-body-coverage="true" className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-neutral-600 dark:text-neutral-300">
          {summary.systemsTotal} sistem · {summary.systemsMacro.verified3d} makro 3D terverifikasi · {summary.rungsTotal} tangga skala · {summary.cohorts.empty} kohort usia/kehamilan masih kosong (tidak diganti pria dewasa).
        </p>
        <div role="tablist" aria-label="Bagian cakupan seluruh tubuh" className="flex flex-wrap gap-1.5">
          {tabs.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={section === id} onClick={() => setSection(id)}
              className={`min-h-9 rounded-full border px-3 text-[11px] font-bold transition ${section === id ? 'border-brand bg-brand text-white' : 'border-neutral-200 text-neutral-600 dark:border-white/15 dark:text-neutral-300'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {section === 'systems' && (
        <div className="grid gap-2 sm:grid-cols-2">
          {WHOLE_BODY_SYSTEM_COVERAGE.map((sys) => (
            <div key={sys.id} className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-2.5 dark:border-white/10 dark:bg-white/5">
              <div className="flex items-start justify-between gap-2"><div className="font-bold text-ink dark:text-white">{sys.label}</div><Badge status={sys.macroStatus} /></div>
              <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                <span className="text-neutral-500">Suborgan:</span> <Badge status={sys.suborganStatus} />
                <span className="text-neutral-500">Mikro:</span> <Badge status={sys.microStatus} />
                <span className="text-neutral-500">Molekul:</span> <Badge status={sys.molecularQuantumStatus} />
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-700 dark:text-neutral-200">{sys.crossScaleBridge}</p>
              <p className="mt-1 text-[10px] text-neutral-500">Gap terbuka: {sys.openGaps}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {sys.defaultCloseUpId && (
                  <button type="button" onClick={() => onOpenCloseUp(sys.defaultCloseUpId!)} className="min-h-8 rounded-full border border-brand px-2.5 text-[11px] font-bold text-brand hover:bg-brand hover:text-white">Buka 3D organ</button>
                )}
                <button type="button" onClick={() => onSelectFullBodyLayer(sys.fullBodyLayer)} className="min-h-8 rounded-full border border-neutral-300 px-2.5 text-[11px] font-semibold text-neutral-700 dark:border-white/20 dark:text-neutral-200">Lapisan tubuh</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {section === 'scales' && (
        <ol className="space-y-1.5">
          {MULTISCALE_PATH_RUNGS.map((rung) => (
            <li key={rung.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-2.5 dark:border-white/10 dark:bg-white/5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-neutral-400">{rung.order}.</span>
                  <span className="font-bold text-ink dark:text-white">{rung.label}</span>
                  <span className="font-mono text-[10px] text-neutral-500">{rung.typicalSize}</span>
                  <Badge status={rung.status} />
                </div>
                <p className="mt-0.5 text-[11px] text-neutral-600 dark:text-neutral-300">{rung.assetSummary}</p>
              </div>
              {rung.id === 'skema-kuantum' ? (
                <button type="button" onClick={() => setSection('quantum')} className="min-h-8 shrink-0 rounded-full border border-brand px-2.5 text-[11px] font-bold text-brand">Lihat skema kuantum</button>
              ) : rung.targetRoute === '/body-exposure' ? (
                <Link to="/body-exposure" className="inline-flex min-h-8 shrink-0 items-center rounded-full border border-brand px-2.5 text-[11px] font-bold text-brand">Buka tangga 3D</Link>
              ) : rung.targetTab ? (
                <button type="button" onClick={() => onOpenScaleTab(rung.targetTab!)} className="min-h-8 shrink-0 rounded-full border border-brand px-2.5 text-[11px] font-bold text-brand">Buka skala</button>
              ) : null}
            </li>
          ))}
        </ol>
      )}

      {section === 'cohorts' && (
        <div className="space-y-1.5">
          {SEX_AGE_COHORT_COVERAGE.map((cohort) => (
            <div key={cohort.id} className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-2.5 dark:border-white/10 dark:bg-white/5">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-bold text-ink dark:text-white">{cohort.label} ({cohort.structures} struktur)</span><Badge status={cohort.status} /></div>
              <p className="mt-0.5 text-[11px] text-neutral-600 dark:text-neutral-300">{cohort.source}</p>
              <p className="mt-0.5 text-[10px] text-neutral-500">{cohort.gapNote}</p>
            </div>
          ))}
        </div>
      )}

      {section === 'quantum' && (
        <div className="space-y-2">
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
            Model kuantum adalah representasi ilmiah berbasis rujukan — BUKAN rekaman atau pengukuran langsung dari pasien.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUANTUM_REPRESENTATIONS.map((q) => (
              <button key={q.id} type="button" aria-pressed={activeQuantum.id === q.id} onClick={() => setActiveQuantumId(q.id)}
                className={`min-h-8 rounded-full border px-2.5 text-[11px] font-bold ${activeQuantum.id === q.id ? 'border-brand bg-brand text-white' : 'border-neutral-200 text-neutral-600 dark:border-white/15 dark:text-neutral-300'}`}>
                {q.title.split(' ')[0]} · {q.linkedSpecimenId}
              </button>
            ))}
          </div>
          <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 dark:border-white/10 dark:bg-white/5">
            <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-xs font-bold text-ink dark:text-white">{activeQuantum.title}</h4><Badge status="skema" /></div>
            <p className="mt-1 font-mono text-[10px] text-neutral-500">Skala fisik: {activeQuantum.physicalScale} · Tautan molekul PDB: {activeQuantum.linkedSpecimenId}</p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-700 dark:text-neutral-200">{activeQuantum.mechanism}</p>
            <p className="mt-1 text-[10px] text-neutral-500">{activeQuantum.boundaryNote}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => onOpenScaleTab('molekul')} className="text-[11px] font-bold text-brand underline">Buka spesimen molekul & atom →</button>
              <a href={`https://pubmed.ncbi.nlm.nih.gov/${activeQuantum.citationPmid}/`} target="_blank" rel="noopener noreferrer" className="text-[11px] underline text-neutral-600 dark:text-neutral-300">
                {activeQuantum.citationLabel} (PMID:{activeQuantum.citationPmid})
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
