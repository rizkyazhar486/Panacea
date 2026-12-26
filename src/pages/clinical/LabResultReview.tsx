import './LabResultReview.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Prosa } from '../../components/Prosa'
import { Link } from 'react-router-dom'
import { useStore } from '../../lib/store'
import { api, backendEnabled, GalatApi } from '../../lib/api'
import { COMMUNICATION_CHANNELS, MAX_NOTE, bolehLangkah, buildAdvance, buildQueue, clearDraft, draftOf, editDraft, formatValue, parseLabResults, peranMeja, type CommunicationDrafts, type LabResultRecord, type QueueRow } from '../../domains/lab-results'
import { StaffIntakeForm } from '../../components/clinical/StaffIntakeForm'
import { OwnerStaffPanel } from '../../components/clinical/OwnerStaffPanel'
import { AdaptiveTabs, useAdaptive, type TabItem, SearchableSelect } from '../../shared/adaptive'

const STATUS_LABEL: Record<string, string> = {
  received: 'Received',
  pending_review: 'Awaiting review',
  reviewed: 'Reviewed',
  communicated: 'Communicated',
  closed: 'Closed',
}
const ACTION_LABEL: Record<string, string> = {
  pending_review: 'Mark awaiting review',
  reviewed: 'Mark reviewed',
  communicated: 'Record communication',
  closed: 'Close result',
}
const ERROR_TEXT: Record<string, string> = {
  'stale-status': 'This result changed since you opened it. The list was refreshed.',
  forbidden: 'Your role is not allowed to do this.',
  'role-not-permitted': 'Your role is not allowed to do this step.',
  'clinician-not-authorized': 'Only an authorized clinician can mark a result reviewed.',
  'evidence-required': 'Add how the result was communicated.',
  'not-found': 'Result not found.',
  'trail-corrupt': 'Audit trail failed verification; this result is blocked.',
}

type StatusFilter = 'all' | 'pending_review' | 'reviewed' | 'communicated' | 'closed'
type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; records: LabResultRecord[] }

function statusBadgeTone(status: string, needsReview: boolean): { bg: string; fg: string } {
  if (needsReview || status === 'pending_review') {
    return { bg: 'var(--lab-pending-surface)', fg: 'var(--lab-pending-ink)' }
  }
  if (status === 'reviewed' || status === 'communicated') {
    return { bg: 'var(--accent-brand-soft)', fg: 'var(--accent-brand)' }
  }
  return { bg: 'var(--surface-secondary)', fg: 'var(--text-secondary)' }
}

export function LabResultReview() {
  const { account } = useStore()
  const { isDesktop } = useAdaptive()
  const peran = peranMeja(account?.role, Boolean(account?.isOwner))
  const authorized = peran !== null
  const staff = peran === 'perawat' || peran === 'lab'
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [busy, setBusy] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  // Prevent repeat taps before React has rendered the busy state.
  const actionInFlight = useRef(false)
  const [cooldownRows, setCooldownRows] = useState<Record<string, boolean>>({})
  const cooldownTimers = useRef<number[]>([])
  useEffect(() => () => { for (const timer of cooldownTimers.current) window.clearTimeout(timer) }, [])
  const [notice, setNotice] = useState<string | null>(null)
  // One draft per result: a note typed for one patient must never show, or be saved, on another patient's row.
  const [drafts, setDrafts] = useState<CommunicationDrafts>(() => new Map())

  const refresh = useCallback(async () => {
    try {
      const parsed = parseLabResults(await api.labResultsList())
      setLoad(parsed.ok ? { state: 'ready', records: parsed.records } : { state: 'error', message: 'The server returned results in an unexpected shape, so nothing is shown.' })
    } catch (e) {
      setLoad({ state: 'error', message: e instanceof GalatApi && e.status === 403 ? ERROR_TEXT.forbidden : 'Could not load lab results. Try again.' })
    }
  }, [])
  useEffect(() => { if (authorized && backendEnabled) void refresh() }, [authorized, refresh])

  const rows: QueueRow[] = useMemo(() => (load.state === 'ready' ? buildQueue(load.records, new Date()) : []), [load])

  const counts = useMemo(() => {
    const c = { all: rows.length, pending_review: 0, reviewed: 0, communicated: 0, closed: 0 }
    for (const r of rows) {
      if (r.status === 'pending_review' || r.status === 'received') c.pending_review++
      else if (r.status === 'reviewed') c.reviewed++
      else if (r.status === 'communicated') c.communicated++
      else if (r.status === 'closed') c.closed++
    }
    return c
  }, [rows])

  const filterTabs: TabItem<StatusFilter>[] = useMemo(() => [
    { id: 'all', label: 'All', badge: counts.all },
    { id: 'pending_review', label: 'Awaiting review', badge: counts.pending_review },
    { id: 'reviewed', label: 'Reviewed', badge: counts.reviewed },
    { id: 'communicated', label: 'Communicated', badge: counts.communicated },
    { id: 'closed', label: 'Closed', badge: counts.closed },
  ], [counts])

  const visibleRows = useMemo(() => {
    if (statusFilter === 'all') return rows
    if (statusFilter === 'pending_review') return rows.filter((r) => r.status === 'pending_review' || r.status === 'received')
    return rows.filter((r) => r.status === statusFilter)
  }, [rows, statusFilter])

  const advance = async (row: QueueRow) => {
    if (busy || actionInFlight.current || cooldownRows[row.id]) return
    const built = buildAdvance(row, draftOf(drafts, row.id))
    if (!built.ok) {
      setNotice(built.reason === 'note-too-long' ? `Note is limited to ${MAX_NOTE} characters.` : ERROR_TEXT['evidence-required'])
      return
    }
    actionInFlight.current = true
    setBusy(row.id)
    setNotice(null)
    try {
      await api.labResultAdvance(row.id, built.request)
      // The same screen coordinate becomes a different clinical action after refresh.
      // Ignore repeat physical taps on this result for 1.5 seconds after success.
      setCooldownRows((prev) => ({ ...prev, [row.id]: true }))
      cooldownTimers.current.push(window.setTimeout(() => {
        setCooldownRows((prev) => { const next = { ...prev }; delete next[row.id]; return next })
      }, 1500))
      if (built.request.communication) setDrafts((d) => clearDraft(d, row.id))
    } catch (e) {
      setNotice(e instanceof GalatApi ? (ERROR_TEXT[e.message] ?? 'The server rejected this step.') : 'Could not reach the server.')
    } finally {
      try { await refresh() } finally { setBusy(null); actionInFlight.current = false }
    }
  }

  if (!authorized) {
    return (
      <section
        aria-label="Lab review access"
        data-pmd-unclamped="true"
        data-pmd-liquid="off"
        className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6"
      >
        <div className="pmd-surface-card space-y-4 p-6 sm:p-8">
          <p className="pmd-type-eyebrow">Restricted Clinical Queue</p>
          <h1 className="pmd-type-display text-2xl font-bold sm:text-3xl">Lab result review</h1>
          <p className="pmd-type-body max-w-2xl text-sm">
            This queue is reserved for clinicians and verified nursing and lab staff.
          </p>
          <Link
            to="/clinical-hub"
            className="pmd-btn-secondary inline-flex min-h-[44px] items-center rounded-full px-5 text-sm font-semibold"
          >
            Back to Clinical →
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section
      aria-label="Lab result review"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="mx-auto w-full max-w-5xl space-y-6 px-4 pb-24 pt-6 sm:px-6"
    >
      {/* Clean Apple-style workspace header */}
      <header className="pmd-surface-card p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="pmd-type-eyebrow">
              {staff ? 'Staff workspace · assigned patients only' : 'Doctor workspace · workflow only'}
            </p>
            <h1 className="pmd-type-display mt-2 text-2xl font-bold sm:text-4xl">Lab result review</h1>
            <p className="pmd-type-body mt-2.5 max-w-2xl text-sm">
              Review, communicate and close results; every step is audited.
            </p>
            <Prosa kelas="mt-1.5 max-w-2xl text-xs leading-5 text-neutral-500 dark:text-neutral-400">
              It does not interpret values. Reference ranges are shown only as recorded, and the server decides who may review.
            </Prosa>
          </div>
          {!staff && (
            <Link
              to="/clinical-hub"
              className="pmd-btn-secondary inline-flex min-h-[44px] shrink-0 items-center rounded-full px-4 text-xs font-semibold"
            >
              Clinical →
            </Link>
          )}
        </div>

        {/* Summary metrics strip (live counts only, never fabricated) */}
        {load.state === 'ready' && (
          <div
            className="mt-5 grid grid-cols-2 gap-2.5 pt-5 sm:grid-cols-4"
            style={{ borderTop: '1px solid var(--separator)' }}
          >
            {[
              { label: 'Total', value: counts.all },
              { label: 'Awaiting review', value: counts.pending_review },
              { label: 'Reviewed', value: counts.reviewed },
              { label: 'Closed', value: counts.closed },
            ].map((stat) => (
              <div key={stat.label} className="pmd-surface-grouped px-3.5 py-2.5">
                <div className="text-[11px] font-medium" style={{ color: 'var(--text-tertiary)' }}>
                  {stat.label}
                </div>
                <div className="pmd-num mt-0.5 text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                  {stat.value}
                </div>
              </div>
            ))}
          </div>
        )}
      </header>

      {staff && backendEnabled && <StaffIntakeForm onSaved={() => void refresh()} />}
      {account?.isOwner && backendEnabled && <OwnerStaffPanel />}

      {!backendEnabled && (
        <div role="status" className="pmd-surface-card p-5 text-sm" style={{ color: 'var(--text-secondary)' }}>
          The server is not connected in this build, so there are no results to show.
        </div>
      )}

      {backendEnabled && load.state === 'loading' && (
        <div role="status" className="pmd-surface-card flex items-center gap-3 p-5 text-sm" style={{ color: 'var(--text-secondary)' }}>
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-t-transparent"
            style={{ borderColor: 'var(--separator-strong)', borderTopColor: 'var(--accent-brand-solid)' }}
          />
          <span>Loading results…</span>
        </div>
      )}

      {load.state === 'error' && (
        <div
          role="alert"
          className="pmd-surface-card space-y-3 p-5 text-sm"
          style={{ borderColor: 'rgba(239, 68, 68, 0.35)' }}
        >
          <p className="font-medium text-rose-600 dark:text-rose-300">{load.message}</p>
          <button
            type="button"
            data-pmd-native="true"
            onClick={() => { setLoad({ state: 'loading' }); void refresh() }}
            className="pmd-btn-secondary inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {notice && (
        <div
          role="alert"
          className="pmd-surface-card px-4 py-3 text-sm font-medium text-amber-700 dark:text-amber-300"
          style={{ borderColor: 'rgba(245, 158, 11, 0.35)' }}
        >
          {notice}
        </div>
      )}

      {load.state === 'ready' && rows.length > 0 && (
        <AdaptiveTabs
          tabs={filterTabs}
          activeTab={statusFilter}
          onChange={setStatusFilter}
          ariaLabel="Filter status hasil lab"
          idPrefix="lab-results-filter-tab"
          panelId="lab-results-filter-panel"
        />
      )}

      {load.state === 'ready' && rows.length === 0 && (
        <div className="pmd-surface-card p-8 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
          No lab results recorded yet.
        </div>
      )}

      {load.state === 'ready' && rows.length > 0 && (
        <div id="lab-results-filter-panel" role="tabpanel" aria-labelledby={'lab-results-filter-tab-' + statusFilter} tabIndex={0}>
      {visibleRows.length === 0 && (
        <div className="pmd-surface-card p-8 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
          No results in this status filter.
        </div>
      )}

      {/* Dual-Projection Queue: macOS tabular list container on desktop, stacked iOS cards on mobile.
          Uses semantic <li> items in both projections to preserve accessibility and E2E selectors. */}
      {visibleRows.length > 0 && (
        <div className={isDesktop ? 'pmd-surface-card overflow-hidden' : ''}>
          {isDesktop && (
            <div
              className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-center gap-4 px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.08em]"
              style={{
                borderBottom: '1px solid var(--separator)',
                backgroundColor: 'var(--surface-secondary)',
                color: 'var(--text-tertiary)',
              }}
            >
              <span>Result &amp; Recorded Metadata</span>
              <span>Status</span>
              <span className="text-right">Action</span>
            </div>
          )}

          <ul className={isDesktop ? 'm-0 list-none p-0' : 'm-0 list-none space-y-3 p-0'}>
            {visibleRows.map((r, idx) => {
              const badge = statusBadgeTone(r.status, r.needsReview)
              const canAct = Boolean(r.nextStatus && bolehLangkah(peran, r.nextStatus))
              const needsComm = r.nextStatus === 'communicated'

              return (
                <li
                  key={r.id}
                  className={isDesktop ? 'list-none px-5 py-4 transition-colors pmd-lab-row-hover' : 'pmd-surface-card list-none p-4'}
                  style={isDesktop && idx > 0 ? { borderTop: '1px solid var(--separator)' } : undefined}
                >
                  <div className={isDesktop ? 'grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-start gap-4' : 'space-y-3'}>
                    {/* Test name, value, and metadata */}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {r.item.name}{' '}
                          <span className="pmd-num ml-1 font-mono font-semibold" style={{ color: 'var(--accent-brand)' }}>
                            {formatValue(r.item)}
                          </span>
                        </p>
                        {!isDesktop && (
                          <span
                            className="inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                            style={{ backgroundColor: badge.bg, color: badge.fg }}
                          >
                            {STATUS_LABEL[r.status]}
                          </span>
                        )}
                      </div>
                      <p className="pmd-num mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
                        Patient {r.patientId} · collected {r.item.collectedAt.slice(0, 10)} · {r.source === 'lab-intake' ? 'lab intake' : 'manual entry'}
                        {r.item.referenceRange ? ` · recorded range ${r.item.referenceRange}` : ' · no range recorded'}
                        {r.ageHours === null ? '' : ` · ${Math.floor(r.ageHours)} h since recorded`}
                      </p>
                    </div>

                    {/* Desktop Status pill column */}
                    {isDesktop && (
                      <div className="pt-0.5">
                        <span
                          className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold"
                          style={{ backgroundColor: badge.bg, color: badge.fg }}
                        >
                          {STATUS_LABEL[r.status]}
                        </span>
                      </div>
                    )}

                    {/* Action column (for direct steps on desktop) */}
                    {canAct && !needsComm && r.nextStatus && (
                      <div className={isDesktop ? 'flex justify-end' : ''}>
                        <button
                          type="button"
                          data-pmd-native="true"
                          disabled={busy !== null || Boolean(cooldownRows[r.id])}
                          onClick={() => void advance(r)}
                          className={`pmd-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 ${
                            isDesktop ? '' : 'w-full'
                          }`}
                        >
                          {busy === r.id ? 'Saving…' : cooldownRows[r.id] ? 'Wait before next step…' : ACTION_LABEL[r.nextStatus]}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Communication evidence form when advancing to communicated */}
                  {canAct && needsComm && r.nextStatus && (
                    <div
                      className="mt-4 space-y-3 pt-4"
                      style={{ borderTop: '1px solid var(--separator)' }}
                    >
                      <div className="grid gap-3 pmd-lab-communication-grid">
                        <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Channel
                          <SearchableSelect
                            value={draftOf(drafts, r.id).channel}
                            onChange={(e) => setDrafts((d) => editDraft(d, r.id, { channel: e.target.value }))}
                            className="pmd-surface-grouped mt-1.5 block min-h-[44px] w-full px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                          >
                            {COMMUNICATION_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
                          </SearchableSelect>
                        </label>
                        <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          What was communicated
                          <input
                            value={draftOf(drafts, r.id).note}
                            maxLength={MAX_NOTE}
                            onChange={(e) => setDrafts((d) => editDraft(d, r.id, { note: e.target.value }))}
                            className="pmd-surface-grouped mt-1.5 block min-h-[44px] w-full px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        data-pmd-native="true"
                        disabled={busy !== null || Boolean(cooldownRows[r.id]) || !draftOf(drafts, r.id).note.trim()}
                        onClick={() => void advance(r)}
                        className={`pmd-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full px-5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 ${
                          isDesktop ? '' : 'w-full'
                        }`}
                      >
                        {busy === r.id ? 'Saving…' : cooldownRows[r.id] ? 'Wait before next step…' : ACTION_LABEL[r.nextStatus]}
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
        </div>
      )}
    </section>
  )
}
