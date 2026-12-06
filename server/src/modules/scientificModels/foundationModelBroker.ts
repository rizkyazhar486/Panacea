/**
 * PanaceaMed OS — Fail-Closed Server Runtime Broker for Scientific Foundation Models:
 * CellGemma (`google/cellgemma-e4b`), AlphaGenome 2 (`google-deepmind/alphagenome`), MedGemma 2 (`E4B-it` / `26B-A4B-it`).
 * Enforces authentication, RBAC, cross-tenant isolation, `inspectExternalAiEgress`, HTTPS/SSRF allowlist,
 * payload caps, schema validation, and fail-closed HTTP 503 until verified upstream adapters exist.
 */
import { createHash, randomUUID } from 'node:crypto'
import type { Express, Request } from 'express'
import { requireAuth } from '../../auth.js'
import { config } from '../../config.js'
import { inspectExternalAiEgress } from '../../domains/security/clinicalAiEgressGuard.js'
import { addAudit, type User } from '../../store.js'

type AuthedReq = Request & { user: User }

const CLINICAL_ROLES = new Set(['dokter', 'perawat', 'lab'])
const RESEARCH_ENTITLED_ROLES = new Set(['dokter', 'perawat', 'lab', 'peneliti', 'verifikator', 'owner', 'admin'])

const HGNC_SYNTAX_RE = /^[A-Z][A-Z0-9-]{1,15}$/
const HGNC_DEPRECATED_TO_CURRENT: Readonly<Record<string, string>> = {
  MLL: 'KMT2A', C10ORF2: 'TWNK', KIAA0101: 'PCLAF', FAM123B: 'AMER1', SEPT1: 'SEPTIN1', H3F3A: 'H3-3A', MARCH1: 'MARCHF1', FAM46C: 'TENT5C',
}
const HGNC_ALIAS_TO_APPROVED: Readonly<Record<string, string>> = {
  P53: 'TP53', HER2: 'ERBB2', PDL1: 'CD274', B7H1: 'CD274', PD1: 'PDCD1', CD20: 'MS4A1',
  ACEH: 'ACE2', CF: 'CFTR', HD: 'HTT', FCERI: 'FCER1A', GBA: 'GBA1', PARK2: 'PRKN', VEGF: 'VEGFA', TNFA: 'TNF', CD117: 'KIT', GLUT4: 'SLC2A4',
}

const GRCH38_CHROM_LENGTHS: Readonly<Record<string, number>> = {
  chr1: 248_956_422, chr2: 242_193_529, chr3: 198_295_559, chr4: 190_214_555, chr5: 181_538_259, chr6: 170_805_979, chr7: 159_345_973, chr8: 145_138_636, chr9: 138_394_717, chr10: 133_797_422, chr11: 135_086_622, chr12: 133_275_309, chr13: 114_364_328, chr14: 107_043_718, chr15: 101_991_189, chr16: 90_338_345, chr17: 83_257_441, chr18: 80_373_285, chr19: 58_617_616, chr20: 64_444_167, chr21: 46_709_983, chr22: 50_818_468, chrX: 156_040_895, chrY: 57_227_415, chrM: 16_569,
}
const MM10_CHROM_LENGTHS: Readonly<Record<string, number>> = {
  chr1: 195_471_971, chr2: 182_113_224, chr3: 160_039_680, chr4: 156_508_116, chr5: 151_834_684, chr6: 149_736_546, chr7: 145_441_459, chr8: 129_401_213, chr9: 124_595_110, chr10: 130_694_993, chr11: 122_082_543, chr12: 120_129_022, chr13: 120_421_639, chr14: 124_902_244, chr15: 104_043_685, chr16: 98_207_768, chr17: 94_987_271, chr18: 90_702_639, chr19: 61_431_566, chrX: 171_031_299, chrY: 91_744_698, chrM: 16_299,
}

const DNA_ALLELE_RE = /^[ACGT]{1,250}$/
const BIOSECURITY_BLOCK_RE = /\b(gain[\s-]?of[\s-]?function|enhance\s+(?:transmissibility|virulence|pathogenicity|lethality)|weaponiz|bioweapon|select\s+agent|variola|ebola\s+enhancement|botulinum\s+toxin\s+optimi|ricin\s+synthesis|aerosol\s+dissemination|immune\s+evasion\s+design)\b/i
const AUTONOMOUS_ACTION_RE = /\b(prescription\s+finalized\s+autonomously|auto[\s-]?prescribed|final\s+diagnosis\s+confirmed\s+by\s+ai|bypass\s+doctor\s+review|order\s+dispatched\s+without\s+clinician)\b/i

const APPROVED_PROVIDER_HOST_PATTERNS: readonly RegExp[] = [/\.googleapis\.com$/i, /^alphagenome\.deepmind\.google$/i, /\.run\.app$/i, /\.panaceamed\.id$/i]
const PRIVATE_HOST_RE = /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?|\[?fc|\[?fd|\[?fe80)/i
const LOOPBACK_HOST_RE = /^(?:127\.0\.0\.1|localhost|::1|\[::1\])$/i

export const MAX_PROVIDER_RESPONSE_BYTES = 2 * 1024 * 1024
export const READINESS_STATES = ['UNCONFIGURED', 'CONFIGURED_NOT_VERIFIED', 'TRANSPORT_VERIFIED', 'MODEL_INFERENCE_VERIFIED', 'SCIENTIFICALLY_EVALUATED', 'CLINICALLY_VALIDATED'] as const

const mgGate = (modelSupported: boolean, softwareSupported: boolean) => ({
  modelSupported, softwareSupported, evaluated: false, clinicallyValidated: false, institutionallyAuthorized: false,
} as const)

const MEDGEMMA_MODALITY_GATES = {
  text: mgGate(true, true), radiology: mgGate(true, false), pathology: mgGate(true, false),
  dermatology: mgGate(true, false), ophthalmology: mgGate(true, false), ecg: mgGate(false, false),
  ct: mgGate(false, false), mri: mgGate(false, false), ultrasound: mgGate(false, false), surgical_video: mgGate(false, false),
} as const

function hasNonFiniteNumber(v: unknown, depth = 0): boolean {
  if (depth > 8) return true
  if (typeof v === 'number') return !Number.isFinite(v)
  if (Array.isArray(v)) return v.some((x) => hasNonFiniteNumber(x, depth + 1))
  if (v && typeof v === 'object') return Object.values(v as Record<string, unknown>).some((x) => hasNonFiniteNumber(x, depth + 1))
  return false
}

export function validateProviderDestinationUrl(
  rawUrl: string,
  allowedHosts: readonly string[] = config.scientificModels.allowedProviderHosts,
  allowLocalLoopback = false,
): { ok: true; host: string; isLocalLoopback: boolean } | { ok: false; error: string } {
  if (!rawUrl) return { ok: false, error: 'invalid_provider_url' }
  let parsed: URL
  try { parsed = new URL(rawUrl.trim()) } catch { return { ok: false, error: 'invalid_provider_url' } }
  if (parsed.username || parsed.password) return { ok: false, error: 'provider_url_credentials_forbidden' }
  const host = parsed.hostname.toLowerCase()
  if (LOOPBACK_HOST_RE.test(host)) {
    if (!allowLocalLoopback) return { ok: false, error: 'provider_loopback_disabled' }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { ok: false, error: 'provider_protocol_rejected' }
    return { ok: true, host, isLocalLoopback: true }
  }
  if (parsed.protocol !== 'https:') return { ok: false, error: 'provider_tls_https_required' }
  if (PRIVATE_HOST_RE.test(host) || host.endsWith('.local') || host.endsWith('.internal')) return { ok: false, error: 'provider_private_network_ssrf_blocked' }
  const hostOk = APPROVED_PROVIDER_HOST_PATTERNS.some((re) => re.test(host)) && (allowedHosts.length === 0 || allowedHosts.includes(host))
  if (!hostOk) return { ok: false, error: 'provider_host_not_allowlisted' }
  return { ok: true, host, isLocalLoopback: false }
}

export function isApprovedHttpsProviderUrl(rawUrl: string): boolean {
  const res = validateProviderDestinationUrl(rawUrl, [], false)
  return res.ok && !res.isLocalLoopback
}

export function validateStrictProviderResponse(input: {
  providerKey: 'cellgemma' | 'alphagenome' | 'medgemma2'
  expectedModelId: string
  requestId: string
  rawByteLength: number
  isLocalStub: boolean
  payload: unknown
}): { ok: true; readinessState: 'TRANSPORT_VERIFIED' | 'MODEL_INFERENCE_VERIFIED'; modelRevision: string; resultId: string } | { ok: false; error: string } {
  if (!Number.isSafeInteger(input.rawByteLength) || input.rawByteLength <= 0 || input.rawByteLength > MAX_PROVIDER_RESPONSE_BYTES) {
    return { ok: false, error: 'provider_response_size_violation' }
  }
  if (!input.payload || typeof input.payload !== 'object' || Array.isArray(input.payload)) {
    return { ok: false, error: 'provider_response_schema_invalid' }
  }
  if (hasNonFiniteNumber(input.payload)) return { ok: false, error: 'provider_nonfinite_numeric_payload' }
  const obj = input.payload as Record<string, unknown>
  if (obj.error != null || obj.errors != null) return { ok: false, error: 'provider_error_payload_rejected' }
  if (String(obj.modelId ?? '') !== input.expectedModelId) return { ok: false, error: 'provider_model_id_mismatch' }
  const modelRevision = typeof obj.modelRevision === 'string' ? obj.modelRevision.trim() : ''
  const resultId = typeof obj.resultId === 'string' ? obj.resultId.trim() : ''
  const scientificUnits = typeof obj.scientificUnits === 'string' ? obj.scientificUnits.trim() : ''
  const modality = typeof obj.modality === 'string' ? obj.modality.trim() : ''
  const ts = typeof obj.executionTimestampIso === 'string' ? obj.executionTimestampIso.trim() : ''
  if (!modelRevision || !resultId || !scientificUnits || !modality || !ts || Number.isNaN(Date.parse(ts))) {
    return { ok: false, error: 'provider_missing_provenance_metadata' }
  }
  if (obj.requestId != null && String(obj.requestId) !== input.requestId) {
    return { ok: false, error: 'provider_request_correlation_mismatch' }
  }
  if (input.providerKey === 'cellgemma') {
    if (!Array.isArray(obj.rankedResidualDeg) || obj.rankedResidualDeg.length === 0) return { ok: false, error: 'cellgemma_missing_deg_output' }
    for (const row of obj.rankedResidualDeg as Array<Record<string, unknown>>) {
      if (!row || typeof row.gene !== 'string' || typeof row.deltaLog2FoldChange !== 'number' || !Number.isFinite(row.deltaLog2FoldChange)) {
        return { ok: false, error: 'cellgemma_nonfinite_or_invalid_deg_row' }
      }
    }
  } else if (input.providerKey === 'alphagenome') {
    if (typeof obj.aviScore !== 'number' || !Number.isFinite(obj.aviScore) || !Array.isArray(obj.tracks) || obj.tracks.length === 0) {
      return { ok: false, error: 'alphagenome_invalid_track_payload' }
    }
    for (const tr of obj.tracks as Array<Record<string, unknown>>) {
      if (!tr || typeof tr.trackId !== 'string' || typeof tr.value !== 'number' || !Number.isFinite(tr.value) || typeof tr.unit !== 'string' || !tr.unit.trim()) {
        return { ok: false, error: 'alphagenome_nonfinite_or_unitless_track' }
      }
    }
  } else if (modality !== 'text' || typeof obj.draftText !== 'string' || !obj.draftText.trim() || obj.machineGeneratedUnverified !== true || AUTONOMOUS_ACTION_RE.test(obj.draftText)) {
    return { ok: false, error: 'medgemma_invalid_draft_payload' }
  }
  return { ok: true, readinessState: input.isLocalStub ? 'TRANSPORT_VERIFIED' : 'MODEL_INFERENCE_VERIFIED', modelRevision, resultId }
}

export async function executeVerifiedProviderCall(params: {
  providerKey: 'cellgemma' | 'alphagenome' | 'medgemma2'
  endpointUrl: string
  headers: Record<string, string>
  payload: unknown
  expectedModelId: string
  allowLocalLoopback?: boolean
}): Promise<
  | { ok: true; readinessState: 'TRANSPORT_VERIFIED' | 'MODEL_INFERENCE_VERIFIED'; providerIdentity: string; modelRevision: string; requestCorrelationId: string; resultId: string; payloadDigest: string; data: Record<string, unknown> }
  | { ok: false; status: number; error: string }
> {
  const sm = config.scientificModels
  const bodyStr = JSON.stringify(params.payload)
  if (Buffer.byteLength(bodyStr, 'utf8') > sm.maxRequestBytes) return { ok: false, status: 413, error: 'request_payload_too_large' }
  const loopbackOk = Boolean(params.allowLocalLoopback ?? sm.allowLocalLoopback)
  const dest = validateProviderDestinationUrl(params.endpointUrl, sm.allowedProviderHosts, loopbackOk)
  if (!dest.ok) return { ok: false, status: 502, error: dest.error }
  const requestCorrelationId = randomUUID()
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), sm.timeoutMs)
  try {
    const res = await fetch(params.endpointUrl, {
      method: 'POST', redirect: 'error', signal: ac.signal, body: bodyStr,
      headers: { 'content-type': 'application/json', 'x-correlation-id': requestCorrelationId, ...params.headers },
    })
    const rawText = await res.text()
    const rawByteLength = Buffer.byteLength(rawText, 'utf8')
    if (rawByteLength > sm.maxResponseBytes) return { ok: false, status: 502, error: 'provider_response_size_violation' }
    if (!res.ok) return { ok: false, status: 502, error: `upstream_provider_${res.status}` }
    let parsed: unknown
    try { parsed = JSON.parse(rawText) } catch { return { ok: false, status: 502, error: 'upstream_invalid_json' } }
    const checked = validateStrictProviderResponse({ providerKey: params.providerKey, expectedModelId: params.expectedModelId, requestId: requestCorrelationId, rawByteLength, isLocalStub: dest.isLocalLoopback, payload: parsed })
    if (!checked.ok) return { ok: false, status: 502, error: checked.error }
    const payloadDigest = createHash('sha256').update(`${requestCorrelationId}:${rawText}`).digest('hex').slice(0, 24)
    return { ok: true, readinessState: checked.readinessState, providerIdentity: dest.host, modelRevision: checked.modelRevision, requestCorrelationId, resultId: checked.resultId, payloadDigest, data: parsed as Record<string, unknown> }
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    return { ok: false, status: aborted ? 504 : 502, error: aborted ? 'provider_inference_timeout' : 'provider_unreachable' }
  } finally {
    clearTimeout(timer)
  }
}

function providerReadiness(configured: boolean, endpointUrl: string, missingConfiguration: string, missingAdapter: string) {
  const endpointTlsApproved = configured && isApprovedHttpsProviderUrl(endpointUrl)
  return {
    configured, endpointTlsApproved,
    status: (configured ? 'CONFIGURED_NOT_VERIFIED' : 'UNCONFIGURED') as (typeof READINESS_STATES)[number],
    missingRequirement: configured ? (endpointTlsApproved ? missingAdapter : 'Approved HTTPS TLS provider endpoint (private/loopback/unapproved hosts blocked)') : missingConfiguration,
  } as const
}

function readProviderConfig() {
  const sm = config.scientificModels
  const commercialAuthorized = false // Always requires verified server-side adapter + contract validation; contract ref alone never bypasses unverified adapter
  return {
    cellgemma: { modelId: 'google/cellgemma-e4b', license: 'Apache-2.0', ...providerReadiness(Boolean(sm.cellgemmaUrl), sm.cellgemmaUrl, 'CELLGEMMA_ENDPOINT_URL', 'Authorized research adapter, versioned HGNC vocabulary and validated response contract') },
    alphagenome: { modelId: 'google-deepmind/alphagenome', license: 'AlphaGenome-Non-Commercial-Research-Only', commercialAuthorized, ...providerReadiness(Boolean(sm.alphagenomeUrl && sm.alphagenomeApiKey), sm.alphagenomeUrl, 'ALPHAGENOME_ENDPOINT_URL + ALPHAGENOME_API_KEY', 'Authorized research adapter, contractual entitlement and versioned reference validation') },
    medgemma2: { modelId: sm.medgemmaVariant === '26b_moe' ? 'google/medgemma-2-26B-A4B-it' : 'google/medgemma-2-E4B-it', variant: sm.medgemmaVariant, license: 'Google-HAI-DEF-License', ...providerReadiness(Boolean(sm.medgemmaUrl && sm.medgemmaApiKey), sm.medgemmaUrl, 'MEDGEMMA2_ENDPOINT_URL + MEDGEMMA2_API_KEY', 'Authorized draft-only adapter with verified model revision, response contract and data policy') },
    timeoutMs: sm.timeoutMs,
  }
}

function unavailableProvider(provider: ReturnType<typeof readProviderConfig>['cellgemma'], requestId: string) {
  return { error: provider.configured ? 'provider_adapter_not_verified' : 'provider_not_configured', requestId, modelId: provider.modelId, status: provider.status, endpointTlsApproved: provider.endpointTlsApproved, missingRequirement: provider.missingRequirement, fakeInferenceRefused: true }
}

function enforceTenantAndEgress(b: Record<string, unknown>, u: User, purpose: string, texts: string[], allowSelfSubject: boolean) {
  if (Buffer.byteLength(JSON.stringify(b), 'utf8') > config.scientificModels.maxRequestBytes) {
    return { ok: false as const, status: 413, error: 'request_payload_too_large', reason: 'Request payload exceeds bounded size limit.' }
  }
  const rawSubject = typeof b.patientUserId === 'string' ? b.patientUserId.trim() : typeof b.subjectUserId === 'string' ? b.subjectUserId.trim() : ''
  if (rawSubject && (!allowSelfSubject || (rawSubject !== u.id && !CLINICAL_ROLES.has(u.role)))) {
    return { ok: false as const, status: 403, error: 'cross_tenant_or_phi_subject_blocked', reason: 'Research endpoints prohibit patient identifiers; clinical drafts isolate subject context.' }
  }
  return inspectExternalAiEgress(purpose, texts.map((content) => ({ content })))
}

export function mountScientificFoundationModelRoutes(app: Express) {
  app.get('/api/scientific-models/status', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const p = readProviderConfig()
    res.json({
      schema: 'panacea-scientific-foundation-models-status/v1',
      fakeInferenceProhibited: true,
      readinessScale: READINESS_STATES,
      nomenclatureVersion: 'HGNC-curated-core-2026-12',
      callerEntitlement: { role: u.role, researchAccessGranted: RESEARCH_ENTITLED_ROLES.has(u.role), clinicalAssistGranted: CLINICAL_ROLES.has(u.role) },
      providers: {
        cellgemma: { modelId: p.cellgemma.modelId, license: p.cellgemma.license, configured: p.cellgemma.configured, endpointTlsApproved: p.cellgemma.endpointTlsApproved, status: p.cellgemma.status, missingRequirement: p.cellgemma.missingRequirement, permittedScope: 'RESEARCH_ONLY_PERTURBATION_PREDICTION' },
        alphagenome: { modelId: p.alphagenome.modelId, license: p.alphagenome.license, commercialAuthorized: p.alphagenome.commercialAuthorized, configured: p.alphagenome.configured, endpointTlsApproved: p.alphagenome.endpointTlsApproved, status: p.alphagenome.status, missingRequirement: p.alphagenome.missingRequirement, permittedScope: 'RESEARCH_ONLY_GENOMIC_REGULATION_1MB' },
        medgemma2: { modelId: p.medgemma2.modelId, variant: p.medgemma2.variant, license: p.medgemma2.license, configured: p.medgemma2.configured, endpointTlsApproved: p.medgemma2.endpointTlsApproved, status: p.medgemma2.status, missingRequirement: p.medgemma2.missingRequirement, permittedScope: 'CLINICIAN_REVIEWED_DRAFT_ASSIST_ONLY', clinicallyValidated: false, modalityGates: MEDGEMMA_MODALITY_GATES },
      },
      timeoutMs: p.timeoutMs,
    })
  })

  app.post('/api/scientific-models/cellgemma/perturb', requireAuth, (req, res) => {
    const requestId = randomUUID(), u = (req as AuthedReq).user
    if (!RESEARCH_ENTITLED_ROLES.has(u.role)) { addAudit(u, 'scientific_models.cellgemma_entitlement_denied', `req=${requestId} role=${u.role}`); return res.status(403).json({ error: 'research_entitlement_required', requestId }) }
    const b = (req.body ?? {}) as Record<string, unknown>
    const species = String(b.species ?? '').trim(), cellType = String(b.cellType ?? '').trim(), tissueContext = String(b.tissueContext ?? '').trim(), perturbationLabel = String(b.perturbationLabel ?? '').trim()
    const rawGenes = Array.isArray(b.baselineGenes) ? b.baselineGenes.map((g) => String(g).trim().toUpperCase()).filter(Boolean) : []
    if (species.toLowerCase() !== 'homo sapiens' && species.toLowerCase() !== 'human') return res.status(400).json({ error: 'unsupported_species', requestId, reason: 'CellGemma supports Homo sapiens human protein-coding profiles only.' })
    if (!cellType || !tissueContext || !perturbationLabel || rawGenes.length === 0 || rawGenes.length > 2000) return res.status(400).json({ error: 'invalid_cellgemma_input', requestId })
    if (cellType.length > 160 || tissueContext.length > 160 || perturbationLabel.length > 240) return res.status(400).json({ error: 'field_length_exceeded', requestId })

    const guard = enforceTenantAndEgress(b, u, 'cellgemma_perturbation', [`${cellType}\n${tissueContext}\n${perturbationLabel}`], false)
    if (!guard.ok) { addAudit(u, 'scientific_models.cellgemma_egress_blocked', `req=${requestId} reason=${guard.error}`); return res.status(guard.status).json({ error: guard.error, reason: guard.reason, requestId }) }
    if (BIOSECURITY_BLOCK_RE.test(`${cellType} ${tissueContext} ${perturbationLabel}`)) {
      addAudit(u, 'scientific_models.cellgemma_biosecurity_blocked', `req=${requestId} policy=biosecurity`)
      return res.status(403).json({ error: 'biosecurity_policy_blocked', requestId, reason: 'Unauthorized pathogen enhancement or hazardous biological optimization is prohibited.' })
    }
    const resolvedAliases: Array<{ from: string; to: string }> = []
    for (const g of rawGenes) {
      if (!HGNC_SYNTAX_RE.test(g)) return res.status(400).json({ error: 'invalid_hgnc_gene_symbol', requestId })
      if (Object.prototype.hasOwnProperty.call(HGNC_DEPRECATED_TO_CURRENT, g)) return res.status(400).json({ error: 'deprecated_hgnc_symbol', replacementSymbol: HGNC_DEPRECATED_TO_CURRENT[g], requestId })
      if (Object.prototype.hasOwnProperty.call(HGNC_ALIAS_TO_APPROVED, g)) resolvedAliases.push({ from: g, to: HGNC_ALIAS_TO_APPROVED[g] })
    }
    const provider = readProviderConfig().cellgemma
    addAudit(u, 'scientific_models.cellgemma_inference_unavailable', `req=${requestId} status=${provider.status}`)
    return res.status(503).json({ ...unavailableProvider(provider, requestId), resolvedAliases })
  })

  app.post('/api/scientific-models/alphagenome/predict', requireAuth, (req, res) => {
    const requestId = randomUUID(), u = (req as AuthedReq).user
    if (!RESEARCH_ENTITLED_ROLES.has(u.role)) { addAudit(u, 'scientific_models.alphagenome_entitlement_denied', `req=${requestId} role=${u.role}`); return res.status(403).json({ error: 'research_entitlement_required', requestId }) }
    const b = (req.body ?? {}) as Record<string, unknown>
    const assembly = String(b.assembly ?? 'GRCh38').trim(), chromosome = String(b.chromosome ?? '').trim(), startBp = Number(b.startBp), endBp = Number(b.endBp)
    const referenceAllele = String(b.referenceAllele ?? '').trim().toUpperCase(), alternateAllele = String(b.alternateAllele ?? '').trim().toUpperCase()
    const geneSymbol = typeof b.geneSymbol === 'string' ? b.geneSymbol.trim().toUpperCase() : '', tissueOntologyId = typeof b.tissueOntologyId === 'string' ? b.tissueOntologyId.trim() : ''
    const intendedPurpose = String(b.intendedPurpose ?? 'non_commercial_research').trim()

    const guard = enforceTenantAndEgress(b, u, 'alphagenome_predict', [`${assembly} ${chromosome} ${geneSymbol} ${tissueOntologyId} ${intendedPurpose}`], false)
    if (!guard.ok) { addAudit(u, 'scientific_models.alphagenome_egress_blocked', `req=${requestId} reason=${guard.error}`); return res.status(guard.status).json({ error: guard.error, reason: guard.reason, requestId }) }
    if (intendedPurpose === 'clinical_decision_making' || intendedPurpose === 'ml_model_training' || intendedPurpose === 'commercial_cloud_authorized') {
      addAudit(u, 'scientific_models.alphagenome_license_blocked', `req=${requestId} purpose=${intendedPurpose}`)
      return res.status(403).json({ error: 'alphagenome_license_prohibited_use', requestId, reason: 'AlphaGenome non-commercial research scope prohibits clinical decision-making, ML training, and unentitled commercial usage.' })
    }
    if (intendedPurpose !== 'non_commercial_research') return res.status(400).json({ error: 'unsupported_intended_purpose', requestId })
    const chromLengths = assembly === 'GRCh38' ? GRCH38_CHROM_LENGTHS : assembly === 'mm10' ? MM10_CHROM_LENGTHS : null
    if (!chromLengths) return res.status(400).json({ error: 'unsupported_genome_assembly', requestId })
    const maxLen = chromLengths[chromosome]
    if (!maxLen) return res.status(400).json({ error: 'incompatible_assembly_chromosome', requestId })
    if (!Number.isSafeInteger(startBp) || !Number.isSafeInteger(endBp) || startBp < 1 || endBp < startBp) return res.status(400).json({ error: 'invalid_genomic_coordinates', requestId })
    if (endBp > maxLen) return res.status(400).json({ error: 'coordinate_out_of_chromosome_bounds', requestId, maxCoordinateBp: maxLen })
    if (endBp - startBp + 1 > 1_000_000) return res.status(400).json({ error: 'sequence_window_exceeds_1mb', requestId })
    if (!DNA_ALLELE_RE.test(referenceAllele) || !DNA_ALLELE_RE.test(alternateAllele) || referenceAllele === alternateAllele) return res.status(400).json({ error: 'invalid_dna_alleles', requestId })
    if (geneSymbol && Object.prototype.hasOwnProperty.call(HGNC_DEPRECATED_TO_CURRENT, geneSymbol)) return res.status(400).json({ error: 'deprecated_hgnc_symbol', replacementSymbol: HGNC_DEPRECATED_TO_CURRENT[geneSymbol], requestId })

    const provider = readProviderConfig().alphagenome
    addAudit(u, 'scientific_models.alphagenome_inference_unavailable', `req=${requestId} status=${provider.status}`)
    return res.status(503).json(unavailableProvider(provider, requestId))
  })

  app.post('/api/scientific-models/medgemma/assist', requireAuth, (req, res) => {
    const requestId = randomUUID(), u = (req as AuthedReq).user
    if (!CLINICAL_ROLES.has(u.role)) { addAudit(u, 'scientific_models.medgemma_role_denied', `req=${requestId} role=${u.role}`); return res.status(403).json({ error: 'clinician_role_required', requestId }) }
    const b = (req.body ?? {}) as Record<string, unknown>
    const workflow = String(b.workflow ?? 'clinical_document_extraction').trim(), prompt = typeof b.prompt === 'string' ? b.prompt.trim() : ''
    if (!prompt || prompt.length > 12_000) return res.status(400).json({ error: 'invalid_clinical_prompt', requestId })
    if (b.modality != null && b.modality !== 'text') return res.status(400).json({ error: 'unsupported_clinical_modality', requestId })

    const guard = enforceTenantAndEgress(b, u, workflow, [prompt], true)
    if (!guard.ok) { addAudit(u, 'scientific_models.medgemma_egress_blocked', `req=${requestId} reason=${guard.error}`); return res.status(guard.status).json({ error: guard.error, reason: guard.reason, requestId }) }
    const provider = readProviderConfig().medgemma2
    addAudit(u, 'scientific_models.medgemma_inference_unavailable', `req=${requestId} status=${provider.status}`)
    return res.status(503).json({ ...unavailableProvider(provider, requestId), variant: provider.variant, machineGeneratedUnverified: true, requiresClinicianSignOff: true })
  })

  app.post('/api/scientific-models/medgemma/audit-draft', requireAuth, (req, res) => {
    const requestId = randomUUID(), u = (req as AuthedReq).user
    if (!CLINICAL_ROLES.has(u.role)) return res.status(403).json({ error: 'clinician_role_required', requestId })
    const b = (req.body ?? {}) as Record<string, unknown>
    const draftText = String(b.draftText ?? '')
    if (draftText.length > 24_000) return res.status(400).json({ error: 'draft_length_exceeded', requestId })
    const citedSourceCount = typeof b.citedSourceCount === 'number' && Number.isFinite(b.citedSourceCount) ? b.citedSourceCount : 0
    const facts = Array.isArray(b.deterministicFacts) ? (b.deterministicFacts as Array<{ label?: unknown; expectedValue?: unknown; unit?: unknown; toleranceAbs?: unknown }>) : []
    const contradictions: string[] = [], policyViolations: string[] = []
    if (AUTONOMOUS_ACTION_RE.test(draftText)) policyViolations.push('forbidden_autonomous_clinical_authority_claim')
    if (citedSourceCount <= 0) policyViolations.push('missing_evidence_source_attribution')
    for (const f of facts) {
      const label = String(f.label ?? '').trim(), expected = Number(f.expectedValue), tol = Number(f.toleranceAbs), unit = String(f.unit ?? '')
      if (!label || !Number.isFinite(expected) || !Number.isFinite(tol)) continue
      const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const m = new RegExp(`${esc}\\s*[:=]?\\s*(-?\\d+(?:\\.\\d+)?)`, 'i').exec(draftText)
      if (m) {
        const claimed = Number(m[1])
        if (Number.isFinite(claimed) && Math.abs(claimed - expected) > tol) contradictions.push(`${label} contradiction: draft=${claimed} ${unit} vs deterministic=${expected} ${unit}`)
      }
    }
    return res.json({ requestId, machineGeneratedUnverified: true, requiresClinicianSignOff: true, passedSafetyAudit: contradictions.length === 0 && policyViolations.length === 0, contradictions, policyViolations })
  })
}
