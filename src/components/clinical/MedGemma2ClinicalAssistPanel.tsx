import { useEffect, useMemo, useRef, useState } from 'react'
import type { EMRRecord, VitalSign } from '../../lib/types'
import {
  auditMedGemmaDraftOutput,
  MEDGEMMA2_MODALITY_GATES,
  OFFICIAL_FOUNDATION_MODELS,
  selectMedGemma2Variant,
} from '../../domains/scientific-foundation-models'
import {
  fetchScientificModelsStatus,
  runMedGemmaAssist,
  runMedGemmaDraftAudit,
  type BrokerApiOutcome,
  type MedGemmaAuditResponse,
  type ScientificModelsStatusPayload,
} from '../../shared/api/scientificFoundationModelsClient'

interface Props {
  record: EMRRecord
  vitals: readonly VitalSign[]
  clinicianVerified: boolean
  onAcceptDraft?: (note: string) => void
}

export default function MedGemma2ClinicalAssistPanel({ record, vitals, clinicianVerified, onAcceptDraft }: Props) {
  const [memoryGb, setMemoryGb] = useState(16)
  const [workload, setWorkload] = useState<'edge_extraction_or_triage' | 'server_longitudinal_synthesis'>('edge_extraction_or_triage')
  const [prompt, setPrompt] = useState(
    'Extract structured clinical problem list and follow-up reminders from de-identified encounter summary (clinician review required).',
  )
  const [draftToAudit, setDraftToAudit] = useState('')
  const [citedSources, setCitedSources] = useState(1)

  const [statusRes, setStatusRes] = useState<BrokerApiOutcome<ScientificModelsStatusPayload> | null>(null)
  const [assistRes, setAssistRes] = useState<BrokerApiOutcome<Record<string, unknown>> | null>(null)
  const [auditRes, setAuditRes] = useState<BrokerApiOutcome<MedGemmaAuditResponse> | null>(null)
  const [busy, setBusy] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const ac = new AbortController()
    void fetchScientificModelsStatus(ac.signal).then(setStatusRes)
    return () => ac.abort()
  }, [])

  const latestVital = vitals.length > 0 ? vitals[vitals.length - 1] : null
  const deterministicFacts = useMemo(() => {
    const out: Array<{ label: string; expectedValue: number; unit: string; toleranceAbs: number }> = []
    if (latestVital) {
      if (Number.isFinite(latestVital.systolic)) out.push({ label: 'SBP', expectedValue: latestVital.systolic, unit: 'mmHg', toleranceAbs: 3 })
      if (Number.isFinite(latestVital.heartRate)) out.push({ label: 'HR', expectedValue: latestVital.heartRate, unit: 'bpm', toleranceAbs: 3 })
      if (Number.isFinite(latestVital.spo2)) out.push({ label: 'SpO2', expectedValue: latestVital.spo2, unit: '%', toleranceAbs: 1 })
    }
    return out
  }, [latestVital])

  const variantChoice = useMemo(
    () => selectMedGemma2Variant({ availableMemoryGb: memoryGb, workload }),
    [memoryGb, workload],
  )

  const localAudit = useMemo(
    () =>
      draftToAudit.trim()
        ? auditMedGemmaDraftOutput({ draftText: draftToAudit, deterministicFacts, citedSourceCount: citedSources })
        : null,
    [draftToAudit, deterministicFacts, citedSources],
  )

  async function handleRunAssist() {
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setBusy(true)
    setAssistRes(null)
    const res = await runMedGemmaAssist({ workflow: 'clinical_document_extraction', modality: 'text', prompt }, ac.signal)
    setBusy(false)
    setAssistRes(res)
  }

  async function handleServerAudit() {
    if (!draftToAudit.trim()) return
    setBusy(true)
    const res = await runMedGemmaDraftAudit({
      draftText: draftToAudit,
      citedSourceCount: citedSources,
      deterministicFacts,
    })
    setBusy(false)
    setAuditRes(res)
  }

  const mgProvider = statusRes?.ok ? statusRes.data.providers.medgemma2 : null

  return (
    <div className="mt-2 space-y-3 rounded-2xl border border-violet-500/35 bg-neutral-950 p-4 text-slate-100" data-medgemma2-panel>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-black uppercase tracking-[.16em] text-violet-300">
            MedGemma 2 Clinical Assist · Draft-Only · {OFFICIAL_FOUNDATION_MODELS.medgemma_2_e4b.licenseName}
          </div>
          <h3 className="mt-0.5 text-sm font-black text-white">
            Clinician-in-the-Loop Extraction, 5-Layer Modality Gates &amp; Contradiction Auditor
          </h3>
        </div>
        <div className="rounded-xl border border-white/15 bg-white/[.04] px-3 py-1.5 font-mono text-[10px]">
          Broker: <b className="text-amber-300">{mgProvider ? mgProvider.status : statusRes ? `${statusRes.status}` : 'Checking…'}</b> · Clinically Validated: <b className="text-rose-300">FALSE</b>
        </div>
      </div>

      {/* Hardware Variant Selector */}
      <div className="grid gap-2 sm:grid-cols-3 text-xs">
        <label className="rounded-xl border border-white/10 bg-white/[.03] p-2.5">
          <span className="block text-[10px] font-bold text-slate-400">Available Memory (GB)</span>
          <select
            value={memoryGb}
            onChange={(e) => setMemoryGb(Number(e.target.value))}
            className="mt-1 min-h-11 w-full rounded-lg border border-white/15 bg-slate-900 px-2 text-xs text-white"
          >
            <option value={8}>8 GB (Insufficient)</option>
            <option value={16}>16 GB (Edge E4B)</option>
            <option value={80}>80 GB (Server 26B MoE)</option>
          </select>
        </label>
        <label className="rounded-xl border border-white/10 bg-white/[.03] p-2.5">
          <span className="block text-[10px] font-bold text-slate-400">Workload</span>
          <select
            value={workload}
            onChange={(e) => setWorkload(e.target.value as 'edge_extraction_or_triage' | 'server_longitudinal_synthesis')}
            className="mt-1 min-h-11 w-full rounded-lg border border-white/15 bg-slate-900 px-2 text-xs text-white"
          >
            <option value="edge_extraction_or_triage">Edge Extraction / Triage</option>
            <option value="server_longitudinal_synthesis">Server Longitudinal Synthesis</option>
          </select>
        </label>
        <div className="rounded-xl border border-white/10 bg-white/[.03] p-2.5">
          <span className="block text-[10px] font-bold text-slate-400">Selected Runtime Variant</span>
          <div className="mt-1 font-mono text-[11px] font-black text-cyan-200">{variantChoice.selectedVariant}</div>
          <p className="mt-0.5 text-[10px] text-slate-400">{variantChoice.deploymentMode}</p>
        </div>
      </div>

      {/* Text Assist Request (Fail-Closed PHI Egress + Honest 503) */}
      <div className="space-y-2 rounded-xl border border-white/10 bg-white/[.02] p-3">
        <label className="block text-xs">
          <span className="font-bold text-slate-300">De-Identified Clinical Text Extraction Prompt (raw NIK/MRN/FHIR PHI automatically blocked)</span>
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 p-2.5 text-xs text-white"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!clinicianVerified || busy}
            onClick={() => void handleRunAssist()}
            className="min-h-11 rounded-xl bg-violet-600 px-4 text-xs font-black text-white disabled:opacity-45"
          >
            {busy ? 'Requesting…' : 'Request MedGemma 2 Draft (Text Only)'}
          </button>
          <a href="#/tubuh" className="inline-flex min-h-11 items-center rounded-xl border border-emerald-400/40 px-3 text-xs font-bold text-emerald-200">
            Inspect Body Twin ↗
          </a>
          {!clinicianVerified && <span className="text-[11px] text-amber-300">Verified clinician STR/SIP required.</span>}
        </div>
        {assistRes && (
          <div className="rounded-xl border border-amber-400/35 bg-amber-950/50 p-2.5 text-xs text-amber-100">
            {assistRes.ok ? (
              <pre className="max-h-40 overflow-auto font-mono text-[11px]">{JSON.stringify(assistRes.data, null, 2)}</pre>
            ) : (
              <div>
                <b className="font-mono">HTTP {assistRes.status} ({assistRes.error}):</b> {assistRes.reason}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Deterministic Contradiction & Autonomous-Authority Draft Auditor */}
      <div className="space-y-2 rounded-xl border border-cyan-500/25 bg-cyan-950/20 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-black text-cyan-200">Deterministic Draft Contradiction &amp; Safety Auditor</span>
          <span className="font-mono text-[10px] text-slate-300">
            Encounter: {record.id} · Anchors: {deterministicFacts.map((f) => `${f.label}=${f.expectedValue}`).join(', ') || 'No vitals recorded yet'}
          </span>
        </div>
        <textarea
          rows={2}
          value={draftToAudit}
          onChange={(e) => setDraftToAudit(e.target.value)}
          placeholder="Paste or edit any machine draft (e.g. SBP: 120 mmHg, SpO2: 98%) to audit against recorded patient vitals before inserting into unverified EMR draft…"
          className="w-full rounded-xl border border-white/15 bg-slate-900 p-2.5 text-xs text-white"
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
            <span>Cited sources:</span>
            <input
              type="number"
              min={0}
              max={20}
              value={citedSources}
              onChange={(e) => {
                const n = Number(e.target.value)
                if (Number.isFinite(n) && n >= 0) setCitedSources(Math.floor(n))
              }}
              className="min-h-11 w-16 rounded-lg border border-white/15 bg-slate-900 px-2 text-center font-mono text-xs text-white"
            />
          </label>
          <button
            type="button"
            disabled={!draftToAudit.trim() || busy}
            onClick={() => void handleServerAudit()}
            className="min-h-11 rounded-xl border border-cyan-400/50 bg-cyan-500/20 px-3 text-xs font-black text-cyan-100 disabled:opacity-40"
          >
            Run Server Safety Audit
          </button>
          {onAcceptDraft && draftToAudit.trim() && localAudit?.passedSafetyAudit && (
            <button
              type="button"
              onClick={() => { onAcceptDraft(`[MedGemma 2 Unverified Draft — clinician verification required]\n${draftToAudit.trim()}`); setDraftToAudit('') }}
              className="min-h-11 rounded-xl bg-emerald-700 px-3 text-xs font-black text-white"
            >
              Insert into Unverified AI Draft
            </button>
          )}
          {draftToAudit.trim() && (
            <button
              type="button"
              onClick={() => { setDraftToAudit(''); setAuditRes(null) }}
              className="min-h-11 rounded-xl border border-white/15 px-3 text-xs font-bold text-slate-300"
            >
              Reject / Clear
            </button>
          )}
        </div>
        {localAudit && (
          <div className={`rounded-xl border p-2.5 text-xs ${localAudit.passedSafetyAudit ? 'border-emerald-400/40 bg-emerald-950/40 text-emerald-100' : 'border-rose-400/50 bg-rose-950/50 text-rose-100'}`}>
            <b>{localAudit.passedSafetyAudit ? 'PASS (Clinician sign-off still mandatory)' : 'SAFETY AUDIT FLAGGED'}:</b>{' '}
            {localAudit.contradictions.length > 0 && <span>Contradictions: {localAudit.contradictions.join(' | ')}. </span>}
            {localAudit.policyViolations.length > 0 && <span>Policy: {localAudit.policyViolations.join(', ')}.</span>}
            {auditRes?.ok && <span className="ml-2 font-mono text-[10px] text-cyan-200">(Server req {auditRes.data.requestId.slice(0, 8)} confirmed)</span>}
          </div>
        )}
      </div>

      {/* 5-Layer 10-Modality Capability Gate Matrix */}
      <details className="rounded-xl border border-white/10 bg-white/[.02] px-3 py-2">
        <summary className="min-h-11 cursor-pointer content-center text-xs font-black text-slate-200">
          5-Layer Modality Capability Gates (10 Modalities · Model vs Software vs Validated)
        </summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-1.5 pr-2">Modality</th>
                <th className="py-1.5 pr-2">Model</th>
                <th className="py-1.5 pr-2">Software</th>
                <th className="py-1.5 pr-2">Validated</th>
                <th className="py-1.5">Boundary</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(MEDGEMMA2_MODALITY_GATES).map((g) => (
                <tr key={g.modality} className="border-b border-white/[.06]">
                  <td className="py-1.5 pr-2 font-mono font-bold text-white">{g.modality}</td>
                  <td className="py-1.5 pr-2">{g.modelSupportedModality ? 'Yes' : 'No'}</td>
                  <td className="py-1.5 pr-2">{g.softwareSupportedModality ? <span className="text-emerald-300">Enabled</span> : <span className="text-amber-300">Disabled</span>}</td>
                  <td className="py-1.5 pr-2 text-rose-300">No</td>
                  <td className="py-1.5 text-slate-400">{g.limitationNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
