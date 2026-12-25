import { useState } from 'react'
import { Prosa } from '../../components/Prosa'
import { Link } from 'react-router-dom'
import { useStore, uid } from '../../lib/store'
import { Card, SectionTitle, Badge, Button, Field, inputClass, SearchableSelect } from '../../components/ui'
import { IconPlan, IconCheck, IconPlus, IconSparkle, IconShield } from '../../components/icons'
import { evaluatePlanSafety, scorePlanItem, WEIGHTS } from '../../lib/cdss'
import { checkInteractions } from '../../lib/ddi'
import { ensureEpisodeFromVerifiedPlan } from '../../lib/careEpisode'
import type { Account, PlanItem, Patient } from '../../lib/types'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { PanaceaZoneNav } from '../../components/PanaceaZoneNav'

const CATEGORIES: PlanItem['category'][] = [
  'Suportif',
  'Definitif',
  'Edukasi',
  'Follow-up',
  'Monitoring',
]

// Kuncinya TERSIMPAN di dalam rekam medis dan dibandingkan dengan ===, jadi ia
// tetap data. Yang dialihkan hanya labelnya. Sebelum ini kuncinya dirender
// mentah di tiga tempat sehingga bahasa Indonesia tampil di layar Perencanaan.
const CAT_LABEL: Record<PlanItem['category'], string> = {
  Suportif: 'Supportive',
  Definitif: 'Definitive',
  Edukasi: 'Education',
  'Follow-up': 'Follow-up',
  Monitoring: 'Monitoring',
}

export function Planning() {
  const { state, activePatient, saveRecord } = useStore()
  const record = state.records[activePatient.id]
  const [newCat, setNewCat] = useState<PlanItem['category']>('Definitif')
  const [newText, setNewText] = useState('')

  if (!record) {
    return (
      <div className="space-y-5">
        <PanaceaZoneNav />
        <Card className="mx-auto max-w-md text-center">
          <IconPlan size={40} className="mx-auto text-brand" />
          <h3 className="mt-3 text-lg font-bold">No plan yet</h3>
          <p className="mt-1 text-sm text-neutral-500">
            Draft a plan in the <b>AI Chatbot</b> first to generate AI plan suggestions.
          </p>
          <Link to="/chatbot" className="mt-4 inline-block">
            <Button>Open AI Chatbot</Button>
          </Link>
        </Card>
      </div>
    )
  }

  // Server menegakkan aturan yang sama; tombol dinonaktifkan supaya pasien tidak diberi keputusan yang akan ditolak.
  const canDecide = isVerifiedClinician(state.account)
  const clinicianIdentity = canDecide ? (state.account?.name ?? '').trim() : ''

  function medicationContextFor(planItemId: string): string[] {
    return [
      record!.anamnesis.riwayatPengobatan,
      ...record!.plan
        .filter((p) => p.id !== planItemId && p.status !== 'ditolak')
        .map((p) => p.text),
    ].filter((text) => text.trim().length > 0)
  }

  function planSafety(item: PlanItem) {
    return evaluatePlanSafety(item, activePatient, medicationContextFor(item.id))
  }

  function update(plan: PlanItem[]) {
    let next = { ...record!, plan, updatedAt: new Date().toISOString() }
    // The first plan item verified for a diagnosis is the moment the care
    // journey actually starts — seed its Care Episode automatically rather
    // than requiring a manual "Start" on a separate screen.
    if (plan.some((p) => p.status === 'diverifikasi')) next = ensureEpisodeFromVerifiedPlan(next)
    saveRecord(next)
  }
  function setStatus(id: string, status: PlanItem['status']) {
    if (status === 'diverifikasi') {
      const item = record!.plan.find((p) => p.id === id)
      if (!item) return
      const safety = evaluatePlanSafety(item, activePatient, medicationContextFor(id))
      if (!safety.canVerify) return
    }
    update(record!.plan.map((p) => (p.id === id ? { ...p, status } : p)))
  }
  function add() {
    if (!newText.trim()) return
    update([
      ...record!.plan,
      { id: uid(), category: newCat, text: newText.trim(), source: 'Dokter', status: 'usulan' },
    ])
    setNewText('')
  }
  function remove(id: string) {
    update(record!.plan.filter((p) => p.id !== id))
  }

  const verified = record.plan.filter((p) => p.status === 'diverifikasi').length
  const pending = record.plan.filter((p) => p.status === 'usulan').length

  return (
    <div className="space-y-6">
      <PanaceaZoneNav />
      {record.careEpisodes && record.careEpisodes.length > 0 && (
        <Card data-planning-care-journey="v1" className="border border-brand/20 bg-brand/5 dark:bg-brand/10">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Badge tone="brand">Care Journey Active</Badge>
                {record.careEpisodes[0].diagnosisCode && (
                  <span className="font-mono text-xs font-bold text-neutral-600 dark:text-neutral-400">
                    ICD-10: {record.careEpisodes[0].diagnosisCode}
                  </span>
                )}
              </div>
              <h4 className="mt-1 font-bold text-ink">{record.careEpisodes[0].title}</h4>
              <p className="mt-0.5 text-xs text-neutral-500">
                {record.careEpisodes.length} active care journey episode(s) linked to this patient. Verified plan items advance downstream trajectory stages.
              </p>
            </div>
            <Link
              to="/care-episode"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white shadow transition hover:opacity-90"
            >
              View Care Journey →
            </Link>
          </div>
        </Card>
      )}
      <CdssPanel
        plan={record.plan}
        patient={activePatient}
        medicationHistory={record.anamnesis.riwayatPengobatan}
        clinicianIdentity={clinicianIdentity}
        onOverride={(id, findingIds, reason, by) =>
          update(
            record.plan.map((p) =>
              p.id === id
                ? {
                    ...p,
                    safetyOverride: {
                      reason: reason,
                      by: by,
                      at: new Date().toISOString(),
                      findingIds: findingIds,
                    },
                  }
                : p,
            ),
          )
        }
      />
      <DDICheck
        texts={[
          ...record.plan.filter((p) => p.status !== 'ditolak').map((p) => p.text),
          record.anamnesis.riwayatPengobatan,
        ]}
      />
      <SurgeryCard />

      <Card>
        <SectionTitle
          icon={<IconPlan size={20} />}
          title="Planning — AI Recommendations, Physician Verification"
          subtitle="AI proposes the management plan; the doctor reviews, rejects, or adds to it"
          right={
            <div className="flex items-center gap-2">
              <Badge tone="brand">{verified} verified</Badge>
              {pending > 0 && <Badge tone="high">{pending} pending</Badge>}
              <Link to="/care-episode" className="text-xs font-semibold text-brand-dark underline">
                Track journey
              </Link>
            </div>
          }
        />

        <div className="space-y-3">
          {record.plan.map((pi) => (
            <div
              key={pi.id}
              className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3 ${
                pi.status === 'diverifikasi'
                  ? 'border-brand/30 bg-brand-50/40'
                  : pi.status === 'ditolak'
                    ? 'border-neutral-200 bg-neutral-50'
                    : 'border-amber-200 bg-amber-50/40'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center gap-2">
                  <Badge tone="neutral">{CAT_LABEL[pi.category] ?? pi.category}</Badge>
                  <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                    {pi.source === 'AI' ? <IconSparkle size={12} /> : <IconCheck size={12} />}
                    {pi.source}
                  </span>
                  {pi.status === 'usulan' && <Badge tone="high">Proposed</Badge>}
                  {pi.status === 'ditolak' && <Badge tone="neutral">Rejected</Badge>}
                </div>
                <p className={`text-sm ${pi.status === 'ditolak' ? 'text-neutral-500 line-through' : ''}`}>
                  {pi.text}
                </p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                {pi.status !== 'diverifikasi' && (
                  <Button
                    variant="outline"
                    onClick={() => setStatus(pi.id, 'diverifikasi')}
                    disabled={!canDecide || !planSafety(pi).canVerify}
                  >
                    <IconCheck size={14} /> Verify
                  </Button>
                )}
                {pi.status !== 'ditolak' ? (
                  <Button variant="ghost" onClick={() => setStatus(pi.id, 'ditolak')}>
                    Reject
                  </Button>
                ) : (
                  <Button variant="ghost" onClick={() => remove(pi.id)}>
                    Delete
                  </Button>
                )}
              </div>
            </div>
          ))}
          {record.plan.length === 0 && (
            <p className="text-sm text-neutral-500">No plan items yet.</p>
          )}
        </div>
      </Card>

      <Card>
        <SectionTitle icon={<IconPlus size={18} />} title="Add Physician's Plan" />
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <Field label="Category">
              <SearchableSelect
                className={inputClass}
                value={newCat}
                onChange={(e) => setNewCat(e.target.value as PlanItem['category'])}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CAT_LABEL[c] ?? c}
                  </option>
                ))}
              </SearchableSelect>
            </Field>
          </div>
          <div className="min-w-[240px] flex-1">
            <Field label="Instructions / Treatment">
              <input
                className={inputClass}
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && add()}
                placeholder="e.g. Furosemide 40 mg IV — check the dose against the formulary"
              />
            </Field>
          </div>
          <Button onClick={add} disabled={!newText.trim()}>
            <IconPlus size={16} /> Add
          </Button>
        </div>
        <Prosa kelas="mt-3 text-xs text-neutral-500">⚕️ For high-alert medications (anticoagulants, insulin, opioids, vasopressors), AI only provides a range & reference — the final dose is calculated and verified by the physician.</Prosa>
      </Card>
    </div>
  )
}

function isVerifiedClinician(account: Account | null | undefined): boolean {
  return account?.role === 'dokter' && account.strStatus === 'verified'
}

// ---- Drug–drug interaction (DDI) checker ----------------------------------
function DDICheck({ texts }: { texts: string[] }) {
  const hits = checkInteractions(texts)
  const toneFor = (s: string): 'critical' | 'high' | 'normal' =>
    s === 'mayor' ? 'critical' : s === 'moderat' ? 'high' : 'normal'
  const SEVERITY_LABEL: Record<string, string> = { mayor: 'major', moderat: 'moderate', minor: 'minor' }
  return (
    <Card>
      <SectionTitle
        icon={<IconShield size={18} />}
        title="Drug–Drug Interaction (DDI) Checker"
        subtitle="Automatic local-rule screening of the plan against medication history"
        right={hits.length === 0 ? <Badge tone="brand">No local-rule hits</Badge> : <Badge tone="critical">{hits.length} interactions</Badge>}
      />
      {hits.length === 0 ? (
        <p className="text-sm text-neutral-500">
          No interactions found in the current local rule set — this is not a comprehensive interaction database.
        </p>
      ) : (
        <div className="space-y-2">
          {hits.map((h, i) => (
            <div key={i} className="flex items-start gap-2 rounded-xl border border-neutral-100 p-3">
              <Badge tone={toneFor(h.severity)}>{SEVERITY_LABEL[h.severity] ?? h.severity}</Badge>
              <div className="text-sm">
                <span className="font-bold capitalize">{h.drugs[0]} × {h.drugs[1]}</span>
                <p className="text-neutral-600">{h.effect}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

// ---- Surgery recommendation + multi-stage informed consent ----------------
function SurgeryCard() {
  const { state, activePatient, saveRecord } = useStore()
  const record = state.records[activePatient.id]
  if (!record) return null
  const s = record.surgery
  const canDecide = isVerifiedClinician(state.account)

  function recommend() {
    const dx = record!.problems[0]?.title ?? 'procedure'
    saveRecord({
      ...record!,
      surgery: {
        recommended: true,
        procedure: 'Surgical procedure per indication',
        indication: dx,
        pre: 'Fasting 6–8 hours, pre-surgical evaluation (labs, ECG, anesthesia consult), informed consent, comorbidity optimization, antibiotic prophylaxis if needed.',
        intra: 'Anesthesia per ASA status, continuous vital sign monitoring, aseptic technique, WHO surgical safety checklist (sign-in/time-out/sign-out).',
        post: 'Recovery room monitoring, pain control, early mobilization, wound care, complication-sign education, follow-up schedule.',
        risks: 'Bleeding, infection, anesthesia reaction, procedure-specific risks — discussed during informed consent.',
        consent: (['Chatbot-AI', 'Rekomendasi Operasi', 'Pemberian Obat', 'Tindakan/Operasi'] as const).map((stage) => ({ stage, agreed: false })),
      },
      updatedAt: new Date().toISOString(),
    })
  }

  function patch(field: string, value: string) {
    saveRecord({ ...record!, surgery: { ...record!.surgery!, [field]: value }, updatedAt: new Date().toISOString() })
  }

  if (!s?.recommended) {
    return (
      <Card>
        <SectionTitle icon={<IconShield size={18} />} title="Surgical / Procedure Recommendation" subtitle="If needed, pre/intra/post-operative education & multi-stage informed consent become active" />
        <Button onClick={recommend} disabled={!canDecide}>Recommend Surgery</Button>
        {!canDecide && <p className="mt-2 text-xs text-neutral-500">Only a verified clinician can recommend a procedure.</p>}
      </Card>
    )
  }

  const agreed = s.consent.filter((c) => c.agreed).length
  return (
    <Card className="border-2 border-brand/20">
      <SectionTitle
        icon={<IconShield size={18} />}
        title="Surgery Recommended"
        subtitle="Education & consent appear in the patient’s account"
        right={<Badge tone={agreed === s.consent.length ? 'brand' : 'high'}>{agreed}/{s.consent.length} consent</Badge>}
      />
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-neutral-500">Procedure</label>
          <input className={inputClass} value={s.procedure} onChange={(e) => patch('procedure', e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-neutral-500">Indication</label>
          <input className={inputClass} value={s.indication} onChange={(e) => patch('indication', e.target.value)} />
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {(['pre', 'intra', 'post'] as const).map((k) => (
          <div key={k}>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-neutral-500">
              {k === 'pre' ? 'Pre-Operative' : k === 'intra' ? 'Intra-Operative' : 'Post-Operative'}
            </label>
            <textarea className={inputClass} rows={4} value={s[k]} onChange={(e) => patch(k, e.target.value)} />
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-neutral-500">Multi-stage informed consent (Chatbot-AI → Recommendation → Medication → Procedure) approved by the patient on the Education page, after this record is signed.</p>
    </Card>
  )
}

// ---- CDSS hybrid safety engine -------------------------------------------
function ScoreBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-8 text-[10px] font-bold text-neutral-500">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-100">
        <div className="h-full rounded-full" style={{ width: `${value * 100}%`, background: color }} />
      </div>
      <span className="w-8 text-right text-[10px] font-bold tabular-nums">{value.toFixed(2)}</span>
    </div>
  )
}

function CdssPanel({
  plan,
  patient,
  medicationHistory,
  clinicianIdentity,
  onOverride,
}: {
  plan: PlanItem[]
  patient: Patient
  medicationHistory: string
  clinicianIdentity: string
  onOverride: (id: string, findingIds: string[], reason: string, by: string) => void
}) {
  const [open, setOpen] = useState(true)
  const [drafting, setDrafting] = useState<string>('')
  const [note, setNote] = useState('')

  const scored = plan.map((item) => {
    const medicationContext = [
      medicationHistory,
      ...plan
        .filter((other) => other.id !== item.id && other.status !== 'ditolak')
        .map((other) => other.text),
    ].filter((text) => text.trim().length > 0)

    return {
      item,
      s: scorePlanItem(item, patient, medicationContext),
      safety: evaluatePlanSafety(item, patient, medicationContext),
    }
  })
  const blocked = scored.filter((entry) => entry.safety.blocked)

  return (
    <Card className="border-2 border-brand/20">
      <SectionTitle
        icon={<IconShield size={20} />}
        title="CDSS Safety Engine — Verification Gate"
        subtitle={`Heuristic display: α·V + β·L + γ·S (α=${WEIGHTS.alpha}, β=${WEIGHTS.beta}, γ=${WEIGHTS.gamma}); verification is governed by explicit blocker rules. Not a clinically validated Panacea decision.`}
        right={
          <div className="flex items-center gap-2">
            {blocked.length > 0 ? (
              <Badge tone="critical">{blocked.length} blocked</Badge>
            ) : (
              <Badge tone="brand">No local blockers</Badge>
            )}
            <Button variant="ghost" onClick={() => setOpen((o) => !o)}>
              {open ? 'Hide' : 'Show'}
            </Button>
          </div>
        }
      />
      <BatasKlaimKesehatan permukaan="care.cdss" />
      {open && (
        <div className="space-y-2.5">
          {scored.length === 0 && <p className="text-sm text-neutral-500">No items to score yet.</p>}
          {scored.map(({ item, s, safety }) => {
            const isBlocked = safety.blocked
            const findings = [...safety.blockers, ...safety.warnings]
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-3 ${
                  isBlocked ? 'border-accent/40 bg-red-50/50' : 'border-neutral-100'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center gap-2">
                      <Badge tone="neutral">{CAT_LABEL[item.category] ?? item.category}</Badge>
                      {s.highAlert && <Badge tone="critical">High-alert</Badge>}
                      {safety.overrideApplied && <Badge tone="high">Clinician override</Badge>}
                    </div>
                    <p className="text-sm">{item.text}</p>
                  </div>
                  <div className="w-44 shrink-0 space-y-1">
                    <ScoreBar label="V" value={s.V} color="#0b7a4b" />
                    <ScoreBar label="L" value={s.L} color="#3b82f6" />
                    <ScoreBar label="S" value={s.S} color={safety.blockers.length > 0 ? '#FF3131' : '#00BF63'} />
                    <div className="flex justify-between border-t border-neutral-100 pt-1 text-[11px] font-bold">
                      <span className="text-neutral-500">Final</span>
                      <span className={isBlocked ? 'text-accent' : 'text-brand-dark'}>
                        {isBlocked ? 'BLOCKED' : s.final.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {findings.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs">
                    {safety.blockers.map((finding) => (
                      <li key={finding.id} className="text-accent">🚫 {finding.message}</li>
                    ))}
                    {safety.warnings.map((finding) => (
                      <li key={finding.id} className="text-amber-700">⚠ {finding.message}</li>
                    ))}
                  </ul>
                )}

                {isBlocked && (
                  <div className="mt-2 border-t border-red-100 pt-2">
                    {drafting === item.id ? (
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-[220px] flex-1">
                          <input
                            className={inputClass}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            placeholder="Clinical justification required to override…"
                          />
                          {!clinicianIdentity && (
                            <p className="mt-1 text-[11px] text-accent">
                              An identified clinician is required before an override can be recorded.
                            </p>
                          )}
                        </div>
                        <Button
                          variant="danger"
                          disabled={note.trim().length < 12 || !clinicianIdentity}
                          onClick={() => {
                            onOverride(
                              item.id,
                              safety.blockers.map((finding) => finding.id),
                              note.trim(),
                              clinicianIdentity,
                            )
                            setDrafting('')
                            setNote('')
                          }}
                        >
                          Log & Override
                        </Button>
                        <Button variant="ghost" onClick={() => setDrafting('')}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-accent">
                          🚫 Verification blocked — resolve the finding or record an identified clinician override.
                        </span>
                        <Button variant="outline" onClick={() => setDrafting(item.id)}>
                          Override (justification)
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {item.safetyOverride && safety.overrideApplied && (
                  <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-700">
                    📝 Audit: {item.safetyOverride.by} overrode {item.safetyOverride.findingIds.length} blocker(s) at{' '}
                    {new Date(item.safetyOverride.at).toLocaleString()} — “{item.safetyOverride.reason}”
                  </p>
                )}
                {item.safetyOverride && !safety.overrideApplied && safety.blockers.length > 0 && (
                  <p className="mt-2 rounded-lg bg-red-50 px-2 py-1 text-[11px] text-accent">
                    Prior override no longer covers the current blocker set; re-review is required.
                  </p>
                )}
              </div>
            )
          })}
          <p className="text-[11px] leading-relaxed text-neutral-500">
            V/L/S are explanatory heuristics; verification uses bounded local blocker rules, and no local hit is not comprehensive medication clearance.
          </p>
        </div>
      )}
    </Card>
  )
}

