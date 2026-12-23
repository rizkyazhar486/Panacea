// Typed frontend client for PanaceaMed's fail-closed Scientific Foundation Model Broker.
// Imported ONLY by lazy Body/Clinical panels so shared boot bundles stay at 0 extra bytes.
// Never fabricates mock inference outputs when the server returns HTTP 401/403/503.
import { API_BASE, backendEnabled } from '../../lib/api'
import type { ModelReadinessState } from '../../domains/scientific-foundation-models'

export interface ProviderStatusEntry {
  readonly modelId: string
  readonly license: string
  readonly configured: boolean
  readonly endpointTlsApproved?: boolean
  readonly status: ModelReadinessState
  readonly missingRequirement: string | null
  readonly permittedScope: string
  readonly commercialAuthorized?: boolean
  readonly variant?: string
  readonly clinicallyValidated?: false
  readonly modalityGates?: Readonly<Record<string, {
    readonly modelSupported: boolean
    readonly softwareSupported: boolean
    readonly evaluated: false
    readonly clinicallyValidated: false
    readonly institutionallyAuthorized: false
  }>>
}

export interface ScientificModelsStatusPayload {
  readonly schema: string
  readonly fakeInferenceProhibited: true
  readonly readinessScale: readonly ModelReadinessState[]
  readonly nomenclatureVersion: string
  readonly callerEntitlement: {
    readonly role: string
    readonly researchAccessGranted: boolean
    readonly clinicalAssistGranted: boolean
  }
  readonly providers: {
    readonly cellgemma: ProviderStatusEntry
    readonly alphagenome: ProviderStatusEntry
    readonly medgemma2: ProviderStatusEntry
  }
  readonly timeoutMs: number
}

export type BrokerApiOutcome<T> =
  | { readonly ok: true; readonly status: number; readonly data: T }
  | {
      readonly ok: false
      readonly status: number
      readonly error: string
      readonly reason: string
      readonly requestId?: string
      readonly providerStatus?: string
      readonly missingRequirement?: string
      readonly fakeInferenceRefused?: boolean
      readonly resolvedAliases?: ReadonlyArray<{ readonly from: string; readonly to: string }>
    }

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  try {
    const token = localStorage.getItem('pmd-token')
    if (token) headers.authorization = `Bearer ${token}`
  } catch {
    /* ignore storage restrictions */
  }
  return headers
}

async function callBroker<T>(
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
  signal?: AbortSignal,
  timeoutMs = 20_000,
): Promise<BrokerApiOutcome<T>> {
  if (!backendEnabled || !API_BASE) {
    return {
      ok: false,
      status: 503,
      error: 'backend_origin_unavailable',
      reason: 'No backend API origin is configured in this build; scientific model broker cannot be reached.',
      fakeInferenceRefused: true,
    }
  }
  const ac = new AbortController()
  const onAbort = () => ac.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  const timer = setTimeout(() => ac.abort(), timeoutMs)
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers: authHeaders(),
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      signal: ac.signal,
    })
    const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (res.ok) {
      return { ok: true, status: res.status, data: payload as T }
    }
    return {
      ok: false,
      status: res.status,
      error: String(payload.error ?? `http_${res.status}`),
      reason: String(
        payload.reason ??
          payload.missingRequirement ??
          (res.status === 401
            ? 'Authentication required. Sign in with an entitled research or clinician account.'
            : res.status === 403
              ? 'Access denied by server RBAC, biosecurity, license, or PHI egress policy.'
              : res.status === 503
                ? 'Provider unavailable: fail-closed broker refused fabricated inference.'
                : 'Request rejected by broker validation.'),
      ),
      requestId: typeof payload.requestId === 'string' ? payload.requestId : undefined,
      providerStatus: typeof payload.status === 'string' ? payload.status : undefined,
      missingRequirement: typeof payload.missingRequirement === 'string' ? payload.missingRequirement : undefined,
      fakeInferenceRefused: payload.fakeInferenceRefused === true,
      resolvedAliases: Array.isArray(payload.resolvedAliases)
        ? (payload.resolvedAliases as Array<{ from: string; to: string }>)
        : undefined,
    }
  } catch (err: unknown) {
    const aborted = err instanceof DOMException && err.name === 'AbortError'
    return {
      ok: false,
      status: 0,
      error: aborted ? 'request_cancelled_or_timed_out' : 'network_unreachable',
      reason: aborted ? 'Request cancelled or exceeded timeout.' : 'Unable to reach PanaceaMed backend.',
      fakeInferenceRefused: true,
    }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

export function fetchScientificModelsStatus(signal?: AbortSignal) {
  return callBroker<ScientificModelsStatusPayload>('/api/scientific-models/status', 'GET', undefined, signal)
}

export function runCellGemmaPerturbation(
  payload: {
    species: string
    cellType: string
    tissueContext: string
    perturbationType: string
    perturbationLabel: string
    baselineGenes: readonly string[]
  },
  signal?: AbortSignal,
) {
  return callBroker<Record<string, unknown>>('/api/scientific-models/cellgemma/perturb', 'POST', payload, signal)
}

export function runAlphaGenomePrediction(
  payload: {
    assembly: 'GRCh38' | 'mm10'
    chromosome: string
    startBp: number
    endBp: number
    referenceAllele: string
    alternateAllele: string
    geneSymbol?: string
    tissueOntologyId?: string
    intendedPurpose: string
  },
  signal?: AbortSignal,
) {
  return callBroker<Record<string, unknown>>('/api/scientific-models/alphagenome/predict', 'POST', payload, signal)
}

export function runMedGemmaAssist(
  payload: { workflow: string; modality?: 'text'; prompt: string },
  signal?: AbortSignal,
) {
  return callBroker<Record<string, unknown>>('/api/scientific-models/medgemma/assist', 'POST', payload, signal)
}

export interface MedGemmaAuditResponse {
  readonly requestId: string
  readonly machineGeneratedUnverified: true
  readonly requiresClinicianSignOff: true
  readonly passedSafetyAudit: boolean
  readonly contradictions: readonly string[]
  readonly policyViolations: readonly string[]
}

export function runMedGemmaDraftAudit(
  payload: {
    draftText: string
    citedSourceCount: number
    deterministicFacts: ReadonlyArray<{ label: string; expectedValue: number; unit: string; toleranceAbs: number }>
  },
  signal?: AbortSignal,
) {
  return callBroker<MedGemmaAuditResponse>('/api/scientific-models/medgemma/audit-draft', 'POST', payload, signal)
}

// Non-clinical local research session bookmarking (isolated from clinical EMR records)
export interface SavedResearchBookmark {
  readonly id: string
  readonly createdAt: string
  readonly modelFamily: 'CellGemma' | 'AlphaGenome 2' | 'CRISPR'
  readonly summary: string
  readonly statusLabel: string
}

const BOOKMARK_KEY = 'panacea.research.bookmarks.v1'

export function readResearchBookmarks(): readonly SavedResearchBookmark[] {
  try {
    const raw = sessionStorage.getItem(BOOKMARK_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveResearchBookmark(item: SavedResearchBookmark): readonly SavedResearchBookmark[] {
  const next = [item, ...readResearchBookmarks()].slice(0, 10)
  try {
    sessionStorage.setItem(BOOKMARK_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}
