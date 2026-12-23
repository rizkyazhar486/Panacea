import { useState } from 'react'
import { useStore } from '../../lib/store'
import { Card, SectionTitle, Badge, Button, SearchableSelect } from '../../components/ui'
import { IconShield, IconSparkle, IconCheck } from '../../components/icons'
import { verifyMaterial } from '../../lib/ai'
import { backendEnabled } from '../../lib/api'
import type { Material } from '../../lib/types'

const statusLabel: Record<Material['status'], { label: string; tone: 'high' | 'normal' | 'brand' | 'critical' }> = {
  'pending-ai': { label: 'Awaiting AI Review', tone: 'high' },
  'pending-verifier': { label: 'Awaiting Verifier', tone: 'high' },
  verified: { label: 'Verified', tone: 'brand' },
  rejected: { label: 'Rejected', tone: 'critical' },
}

export function Verification() {
  const {
    state,
    currentUser,
    setCurrentUser,
    setMaterialAIReview,
    setMaterialVerifierReview,
  } = useStore()
  const [busyId, setBusyId] = useState('')
  const [aiError, setAiError] = useState('')

  const queue = state.materials.filter((m) => m.status === 'pending-ai' || m.status === 'pending-verifier')
  const canVerify = !backendEnabled && currentUser.canVerify

  async function runAI(m: Material) {
    if (backendEnabled) return
    setBusyId(m.id)
    setAiError('')
    try {
      const review = await verifyMaterial(state.settings, m)
      setMaterialAIReview(m.id, review)
    } catch {
      setAiError('AI review is unavailable right now — the item remains awaiting review without a fabricated score.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="space-y-6">
      {/* Act-as / role switcher (offline demo only — never shown when backend is enabled) */}
      <Card>
        <SectionTitle
          icon={<IconShield size={20} />}
          title="Verification Center"
          subtitle="Two layers: AI pre-screen (accuracy & safety) then a Specialist/Subspecialist verifier"
          right={
            !backendEnabled ? (
              <label className="flex items-center gap-2 text-sm">
                <span className="text-neutral-500">Demo acting as:</span>
                <SearchableSelect
                  value={currentUser.id}
                  onChange={(e) => setCurrentUser(e.target.value)}
                  className="rounded-lg border border-neutral-200 px-2 py-1 text-sm font-semibold"
                >
                  {state.contributors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.canVerify ? '(Verifier)' : ''}
                    </option>
                  ))}
                </SearchableSelect>
              </label>
            ) : undefined
          }
        />
        {backendEnabled ? (
          <div role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-400/10 dark:text-amber-200">
            Live material verification is paused while server-side persistence and RBAC enforcement are finalized. Account switching, local approvals, and automated author notifications are disabled so unpersisted items are never marked verified.
          </div>
        ) : (
          <div
            className={`rounded-xl px-3 py-2 text-sm ${
              canVerify ? 'bg-brand-50 text-brand-dark' : 'bg-amber-50 text-amber-700'
            }`}
          >
            {canVerify
              ? `Demo mode: acting as ${currentUser.role} ${currentUser.specialty} (local state only).`
              : 'Demo mode: General Practitioner accounts cannot give final approval. Switch to a Specialist/Subspecialist demo account to test.'}
          </div>
        )}
      </Card>

      {/* Material verification queue */}
      <Card>
        <SectionTitle title="Material Verification Queue" subtitle={`${queue.length} item(s) pending`} />
        {aiError && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">{aiError}</p>}
        <div className="space-y-4">
          {queue.length === 0 && <p className="text-sm text-neutral-500">No pending items. 🎉</p>}
          {queue.map((m) => (
            <div key={m.id} className="rounded-xl border border-neutral-100 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="mb-1 flex items-center gap-2">
                    <Badge tone="neutral">{m.category}</Badge>
                    <Badge tone="brand">{m.exam}</Badge>
                    <span className="text-xs text-neutral-500">{m.fileType}</span>
                  </div>
                  <h4 className="font-bold">{m.title}</h4>
                  <p className="text-sm text-neutral-500">
                    {m.description} · by {m.authorName}
                  </p>
                </div>
                <Badge tone={statusLabel[m.status].tone}>{statusLabel[m.status].label}</Badge>
              </div>

              {/* AI review */}
              <div className="mt-3 rounded-lg bg-neutral-50 p-3">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-neutral-500">
                  <IconSparkle size={13} /> AI Review
                </div>
                {m.aiReview ? (
                  <div className="text-sm">
                    <span className="font-bold">
                      {m.aiReview.verdict === 'approved' ? '✓ Approved by AI' : '⚠ Revision needed'} · Score{' '}
                      {m.aiReview.score}/100
                    </span>
                    <p className="mt-1 text-neutral-600">{m.aiReview.notes}</p>
                  </div>
                ) : (
                  <Button variant="outline" onClick={() => void runAI(m)} disabled={backendEnabled || busyId === m.id}>
                    <IconSparkle size={14} /> {backendEnabled ? 'Server verification pending' : busyId === m.id ? 'Checking…' : 'Run AI Review'}
                  </Button>
                )}
              </div>

              {/* Verifier action */}
              {m.status === 'pending-verifier' && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    disabled={!canVerify}
                    onClick={() => {
                      if (!canVerify) return
                      setMaterialVerifierReview(m.id, {
                        verifierName: currentUser.name,
                        verifierRole: currentUser.role === 'Subspesialis' ? 'Subspesialis' : 'Spesialis',
                        approved: true,
                        notes: 'Content is valid & suitable for education (demo local state only).',
                        at: new Date().toISOString(),
                      })
                    }}
                  >
                    <IconCheck size={14} /> Approve & Publish
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={!canVerify}
                    onClick={() => {
                      if (!canVerify) return
                      setMaterialVerifierReview(m.id, {
                        verifierName: currentUser.name,
                        verifierRole: currentUser.role === 'Subspesialis' ? 'Subspesialis' : 'Spesialis',
                        approved: false,
                        notes: 'Needs improvement before publishing (demo local state only).',
                        at: new Date().toISOString(),
                      })
                    }}
                  >
                    Reject
                  </Button>
                  {!canVerify && (
                    <span className="text-xs text-amber-600">
                      {backendEnabled
                        ? 'Approval requires server-side verifier authorization (not yet connected).'
                        : 'Only Specialist/Subspecialist verifiers can approve.'}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Contributor roster */}
      <Card>
        <SectionTitle title="Contributors & Verifiers" subtitle="Authors must be verified before their material appears" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-neutral-500">
                <th className="pb-2 pr-4 font-semibold">Name</th>
                <th className="pb-2 pr-4 font-semibold">Role</th>
                <th className="pb-2 pr-4 font-semibold">Specialty</th>
                <th className="pb-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {state.contributors.map((c) => (
                <tr key={c.id} className="border-t border-neutral-100">
                  <td className="py-2.5 pr-4 font-medium">{c.name}</td>
                  <td className="py-2.5 pr-4">
                    <Badge tone={c.canVerify ? 'brand' : 'neutral'}>{c.role}</Badge>
                  </td>
                  <td className="py-2.5 pr-4 text-neutral-500">{c.specialty}</td>
                  <td className="py-2.5">
                    {c.verified ? (
                      <span className="flex items-center gap-1 text-brand-dark">
                        <IconCheck size={14} /> Verified
                      </span>
                    ) : (
                      <span className="text-amber-600">Awaiting verification</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
