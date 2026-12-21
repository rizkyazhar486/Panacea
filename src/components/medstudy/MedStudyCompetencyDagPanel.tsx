import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CANONICAL_MEDSTUDY_CURRICULUM_NODES,
  MEDSTUDY_COMPETENCY_DISCLAIMER,
  evaluateMedStudyCompetencyPath,
  type LearnerCompetencyRecord,
} from '../../domains/medstudyhub/engine/medStudyCompetencyGraphEngine'
import {
  readPersonalHealthStorageScope,
  readToolkitStorage,
  writeToolkitStorage,
} from '../../domains/personal-health/index.ts'
import { matchesPersonalHealthAccount } from '../../shared/kernel/personalHealthStorageScope.ts'
import { useOptionalStore } from '../../lib/store'

const DAG_SCORE_KEY = 'pmd_medstudy_dag_scores_v1'
const CONCEPT_LIST = Object.values(CANONICAL_MEDSTUDY_CURRICULUM_NODES)
type DagScope = Extract<ReturnType<typeof readPersonalHealthStorageScope>, { kind: 'account' }> | null

function sanitizeScores(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (
      Object.prototype.hasOwnProperty.call(CANONICAL_MEDSTUDY_CURRICULUM_NODES, k) &&
      typeof v === 'number' &&
      Number.isFinite(v) &&
      v >= 0 &&
      v <= 1
    ) {
      out[k] = v
    }
  }
  return out
}

export function MedStudyCompetencyDagPanel() {
  const store = useOptionalStore()
  const remembered = readPersonalHealthStorageScope()
  const scope: DagScope =
    remembered.kind === 'account' && matchesPersonalHealthAccount(remembered, store?.account ?? null)
      ? remembered
      : null
  return <MedStudyCompetencyDagPanelInner key={scope?.token ?? 'anonymous'} scope={scope} />
}

function MedStudyCompetencyDagPanelInner({ scope }: { scope: DagScope }) {
  const [targetId, setTargetId] = useState<string>('med-cv-04-acute-hfref-management')
  const [scores, setScores] = useState<Record<string, number>>(() =>
    readToolkitStorage(DAG_SCORE_KEY, scope, sanitizeScores),
  )

  const learnerRecords = useMemo<LearnerCompetencyRecord[]>(
    () =>
      Object.entries(scores).map(([conceptId, highestScoreFraction]) => ({
        conceptId,
        highestScoreFraction,
        verifiedAtIso: 'self-reported',
      })),
    [scores],
  )

  const result = useMemo(
    () => evaluateMedStudyCompetencyPath({ targetConceptId: targetId, learnerRecords }),
    [targetId, learnerRecords],
  )

  function updateScore(conceptId: string, pct: number) {
    const clamped = Math.max(0, Math.min(100, pct)) / 100
    const next = { ...scores, [conceptId]: clamped }
    setScores(next)
    if (scope) writeToolkitStorage(DAG_SCORE_KEY, scope, next)
  }

  return (
    <section
      data-medstudy-competency-dag="v1"
      className="space-y-3 rounded-2xl border border-emerald-500/20 bg-white p-4 text-sm text-ink shadow-sm dark:border-emerald-400/25 dark:bg-slate-900/70 dark:text-slate-100"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold tracking-tight">
            SKDI × L0–L8 Multiscale Competency Graph
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            {MEDSTUDY_COMPETENCY_DISCLAIMER} · clinically_reviewed=false (C6 Deferred)
          </p>
        </div>
        <Link
          to="/tubuh?node=heart"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-emerald-500/40 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          Explore Heart in 3D Body
        </Link>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Target competency">
        {CONCEPT_LIST.map((node) => (
          <button
            key={node.conceptId}
            type="button"
            onClick={() => setTargetId(node.conceptId)}
            className={`min-h-[44px] rounded-xl border px-3 text-left text-xs font-semibold ${
              targetId === node.conceptId
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200'
            }`}
          >
            SKDI {node.skdiLevel} · {node.bloomLevel}
          </button>
        ))}
      </div>

      {!result.ok ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          {result.reason}: {result.detail}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-black/30 sm:grid-cols-3">
            <div>
              <div className="text-[11px] uppercase text-slate-500 dark:text-slate-400">Target Status</div>
              <div className="mt-0.5 font-extrabold">
                {result.isTargetMastered ? 'Mastered' : result.isTargetUnlocked ? 'Unlocked' : 'Prerequisites blocked'}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-slate-500 dark:text-slate-400">Mastered Nodes</div>
              <div className="mt-0.5 font-extrabold">
                {result.masteredConceptIds.length} / {result.topologicalStudyOrder.length}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-slate-500 dark:text-slate-400">Remaining Study Time</div>
              <div className="mt-0.5 font-extrabold">{result.remainingStudyMinutes} min</div>
            </div>
          </div>

          <ol className="space-y-2">
            {result.topologicalStudyOrder.map((cid, idx) => {
              const node = CANONICAL_MEDSTUDY_CURRICULUM_NODES[cid]!
              const mastered = result.masteredConceptIds.includes(cid)
              const unlocked = result.unlockedConceptIds.includes(cid)
              const currentPct = Math.round((scores[cid] ?? 0) * 100)
              const thresholdPct = Math.round(node.masteryThresholdScore * 100)
              return (
                <li
                  key={cid}
                  className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold">
                        {idx + 1}. {node.title}
                      </div>
                      <div className="mt-0.5 font-mono text-[10.5px] text-slate-600 dark:text-slate-300">
                        {node.biologicalAnchor.scaleLevel} · {node.biologicalAnchor.fmaId} · {node.biologicalAnchor.uberonId} · SKDI {node.skdiLevel} · {node.estimatedStudyMinutes} min
                      </div>
                      <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {node.biologicalAnchor.l2Organ} → {node.biologicalAnchor.l4Tissue} → {node.biologicalAnchor.l5Cell} → {node.biologicalAnchor.l7Pathway}
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        Genes: {node.biologicalAnchor.hgncGenes.join(', ')} · PMID: {node.pmid}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                        mastered
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                          : unlocked
                            ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200'
                            : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'
                      }`}
                    >
                      {mastered ? 'Mastered' : unlocked ? 'Unlocked' : 'Locked'}
                    </span>
                  </div>
                  <label className="mt-2 block text-[11px]">
                    <span className="flex justify-between font-mono text-[10.5px]">
                      <span>Self-check score (target ≥ {thresholdPct}%)</span>
                      <b>{currentPct}%</b>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={currentPct}
                      onChange={(e) => updateScore(cid, Number(e.target.value))}
                      aria-label={`Self-check score for ${node.title}`}
                      className="h-11 w-full accent-emerald-600"
                    />
                  </label>
                </li>
              )
            })}
          </ol>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {scope
              ? 'Self-check scores stay saved to your signed-in account scope in this browser.'
              : 'Sign in to keep self-check scores isolated inside your account scope.'}
          </p>
        </div>
      )}
    </section>
  )
}
