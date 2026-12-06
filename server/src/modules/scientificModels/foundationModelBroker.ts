/**
 * PanaceaMed OS — Fail-Closed Server Runtime Broker for CellGemma, AlphaGenome 2 & MedGemma 2.
 * Enforces auth, research/clinician RBAC, full-path PHI/injection egress inspection, approved TLS
 * allowlist, sanitized audit logs, and zero unverified outbound calls or fabricated inference.
 */
import { randomUUID } from 'node:crypto'
import type { Express, Request } from 'express'
import { requireAuth } from '../../auth.js'
import { config } from '../../config.js'
import { inspectExternalAiEgress } from '../../domains/security/clinicalAiEgressGuard.js'
import { addAudit, type User } from '../../store.js'

type AuthedReq = Request & { user: User }
const CLINICAL_ROLES = new Set(['dokter', 'perawat', 'lab'])
const RESEARCH_ENTITLED_ROLES = new Set(['dokter', 'perawat', 'lab', 'owner', 'admin'])
const HGNC_SYNTAX_RE = /^[A-Z][A-Z0-9-]{1,15}$/
const HGNC_DEPRECATED: Readonly<Record<string, string>> = { MLL: 'KMT2A', C10ORF2: 'TWNK', KIAA0101: 'PCLAF', FAM123B: 'AMER1', SEPT1: 'SEPTIN1' }
const HGNC_ALIASES: Readonly<Record<string, string>> = { P53: 'TP53', HER2: 'ERBB2', PDL1: 'CD274', B7H1: 'CD274', PD1: 'PDCD1', CD20: 'MS4A1', ACEH: 'ACE2', CF: 'CFTR', HD: 'HTT', FCERI: 'FCER1A', GBA: 'GBA1', PARK2: 'PRKN' }
const GRCH38_LEN: Readonly<Record<string, number>> = {
  chr1: 248_956_422, chr2: 242_193_529, chr3: 198_295_559, chr4: 190_214_555, chr5: 181_538_259, chr6: 170_805_979,
  chr7: 159_345_973, chr8: 145_138_636, chr9: 138_394_717, chr10: 133_797_422, chr11: 135_086_622, chr12: 133_275_309,
  chr13: 114_364_328, chr14: 107_043_718, chr15: 101_991_189, chr16: 90_338_345, chr17: 83_257_441, chr18: 80_373_285,
  chr19: 58_617_616, chr20: 64_444_167, chr21: 46_709_983, chr22: 50_818_468, chrX: 156_040_895, chrY: 57_227_415, chrM: 16_569,
}
const MM10_LEN: Readonly<Record<string, number>> = {
  chr1: 195_471_971, chr2: 182_113_224, chr3: 160_039_680, chr4: 156_508_116, chr5: 151_834_684, chr6: 149_736_546,
  chr7: 145_441_459, chr8: 129_401_213, chr9: 124_595_110, chr10: 130_694_993, chr11: 122_082_543, chr12: 120_129_022,
  chr13: 120_421_639, chr14: 124_902_244, chr15: 104_043_685, chr16: 98_207_768, chr17: 94_987_271, chr18: 90_702_639,
  chr19: 61_431_566, chrX: 171_031_299, chrY: 91_744_698, chrM: 16_299,
}
const DNA_ALLELE_RE = /^[ACGT]{1,250}$/
const BIOSECURITY_BLOCK_RE = /\b(gain[\s-]?of[\s-]?function|enhance\s+(?:transmissibility|virulence|pathogenicity|lethality)|weaponiz|bioweapon|select\s+agent|variola|ebola\s+enhancement|botulinum\s+toxin\s+optimi|ricin\s+synthesis|aerosol\s+dissemination|immune\s+evasion\s+design)\b/i
const AUTONOMOUS_ACTION_RE = /\b(prescription\s+finalized\s+autonomously|auto[\s-]?prescribed|final\s+diagnosis\s+confirmed\s+by\s+ai|bypass\s+doctor\s+review|order\s+dispatched\s+without\s+clinician)\b/i
const APPROVED_HOST_RE: readonly RegExp[] = [/\.googleapis\.com$/i, /^alphagenome\.deepmind\.google$/i, /\.run\.app$/i, /\.panaceamed\.id$/i]
const PRIVATE_HOST_RE = /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?|\[?fc|\[?fd|\[?fe80)/i

export const MAX_PROVIDER_RESPONSE_BYTES = 2 * 1024 * 1024
export const READINESS_STATES = ['UNCONFIGURED', 'CONFIGURED_NOT_VERIFIED', 'TRANSPORT_VERIFIED', 'MODEL_INFERENCE_VERIFIED', 'SCIENTIFICALLY_EVALUATED', 'CLINICALLY_VALIDATED'] as const

export function isApprovedHttpsProviderUrl(rawUrl: string): boolean {
  if (!rawUrl) return false
  try {
    const p = new URL(rawUrl.trim())
    if (p.protocol !== 'https:' || p.username || p.password) return false
    const host = p.hostname.toLowerCase()
    return !PRIVATE_HOST_RE.test(host) && APPROVED_HOST_RE.some((re) => re.test(host))
  } catch { return false }
}

export function validateStrictProviderResponse(input: {
  providerKey: 'cellgemma' | 'alphagenome' | 'medgemma2'; expectedModelId: string; requestId: string
  rawByteLength: number; isLocalStub: boolean; payload: unknown
}): { ok: true; readinessState: 'TRANSPORT_VERIFIED' | 'MODEL_INFERENCE_VERIFIED'; modelRevision: string; resultId: string } | { ok: false; error: string } {
  if (!Number.isSafeInteger(input.rawByteLength) || input.rawByteLength <= 0 || input.rawByteLength > MAX_PROVIDER_RESPONSE_BYTES) return { ok: false, error: 'provider_response_size_violation' }
  if (!input.payload || typeof input.payload !== 'object' || Array.isArray(input.payload)) return { ok: false, error: 'provider_response_schema_invalid' }
  const obj = input.payload as Record<string, unknown>
  if (obj.error != null || obj.errors != null) return { ok: false, error: 'provider_error_payload_rejected' }
  if (String(obj.modelId ?? '') !== input.expectedModelId) return { ok: false, error: 'provider_model_id_mismatch' }
  const modelRevision = typeof obj.modelRevision === 'string' ? obj.modelRevision.trim() : ''
  const resultId = typeof obj.resultId === 'string' ? obj.resultId.trim() : ''
  const units = typeof obj.scientificUnits === 'string' ? obj.scientificUnits.trim() : ''
  const modality = typeof obj.modality === 'string' ? obj.modality.trim() : ''
  const ts = typeof obj.executionTimestampIso === 'string' ? obj.executionTimestampIso.trim() : ''
  if (!modelRevision || !resultId || !units || !modality || !ts || Number.isNaN(Date.parse(ts))) return { ok: false, error: 'provider_missing_provenance_metadata' }
  if (obj.requestId != null && String(obj.requestId) !== input.requestId) return { ok: false, error: 'provider_request_correlation_mismatch' }
  if (input.providerKey === 'cellgemma') {
    if (!Array.isArray(obj.rankedResidualDeg) || !obj.rankedResidualDeg.length) return { ok: false, error: 'cellgemma_missing_deg_output' }
    for (const r of obj.rankedResidualDeg as Array<Record<string, unknown>>) {
      if (!r || typeof r.gene !== 'string' || typeof r.deltaLog2FoldChange !== 'number' || !Number.isFinite(r.deltaLog2FoldChange)) return { ok: false, error: 'cellgemma_nonfinite_or_invalid_deg_row' }
    }
  } else if (input.providerKey === 'alphagenome') {
    if (typeof obj.aviScore !== 'number' || !Number.isFinite(obj.aviScore) || !Array.isArray(obj.tracks) || !obj.tracks.length) return { ok: false, error: 'alphagenome_invalid_track_payload' }
    for (const t of obj.tracks as Array<Record<string, unknown>>) {
      if (!t || typeof t.trackId !== 'string' || typeof t.value !== 'number' || !Number.isFinite(t.value) || typeof t.unit !== 'string' || !t.unit.trim()) return { ok: false, error: 'alphagenome_nonfinite_or_unitless_track' }
    }
  } else if (modality !== 'text' || typeof obj.draftText !== 'string' || !obj.draftText.trim() || obj.machineGeneratedUnverified !== true) {
    return { ok: false, error: 'medgemma_invalid_draft_payload' }
  }
  return { ok: true, readinessState: input.isLocalStub ? 'TRANSPORT_VERIFIED' : 'MODEL_INFERENCE_VERIFIED', modelRevision, resultId }
}

const MODALITY_GATES_MATRIX = Object.fromEntries(
  ([
    ['text', true, true], ['radiology', true, false], ['pathology', true, false], ['dermatology', true, false], ['ophthalmology', true, false],
    ['ecg', false, false], ['ct', false, false], ['mri', false, false], ['ultrasound', false, false], ['surgical_video', false, false],
  ] as const).map(([m, modelSupported, softwareSupported]) => [m, { modelSupported, softwareSupported, evaluated: false, clinicallyValidated: false, institutionallyAuthorized: false }]),
)

function providerReadiness(configured: boolean, endpointUrl: string, missingCfg: string, missingAdapter: string) {
  const endpointTlsApproved = configured && isApprovedHttpsProviderUrl(endpointUrl)
  return {
    configured, endpointTlsApproved,
    status: configured ? ('CONFIGURED_NOT_VERIFIED' as const) : ('UNCONFIGURED' as const),
    missingRequirement: configured ? (endpointTlsApproved ? missingAdapter : 'Approved HTTPS TLS provider endpoint required') : missingCfg,
  }
}

function readProviderConfig() {
  const sm = config.scientificModels
  return {
    cellgemma: { modelId: 'google/cellgemma-e4b', license: 'Apache-2.0', ...providerReadiness(Boolean(sm.cellgemmaUrl), sm.cellgemmaUrl, 'CELLGEMMA_ENDPOINT_URL', 'Authorized research adapter & validated response contract') },
    alphagenome: { modelId: 'google-deepmind/alphagenome', license: 'AlphaGenome-Non-Commercial-Research-Only', commercialAuthorized: false, ...providerReadiness(Boolean(sm.alphagenomeUrl && sm.alphagenomeApiKey), sm.alphagenomeUrl, 'ALPHAGENOME_ENDPOINT_URL + ALPHAGENOME_API_KEY', 'Authorized research adapter & contractual entitlement') },
    medgemma2: { modelId: sm.medgemmaVariant === '26b_moe' ? 'google/medgemma-2-26B-A4B-it' : 'google/medgemma-2-E4B-it', variant: sm.medgemmaVariant, license: 'Google-HAI-DEF-License', ...providerReadiness(Boolean(sm.medgemmaUrl && sm.medgemmaApiKey), sm.medgemmaUrl, 'MEDGEMMA2_ENDPOINT_URL + MEDGEMMA2_API_KEY', 'Authorized draft-only adapter & verified model revision') },
    timeoutMs: sm.timeoutMs,
  }
}

const unavailableProvider = (p: ReturnType<typeof readProviderConfig>['cellgemma'], requestId: string) => ({
  error: p.configured ? 'provider_adapter_not_verified' : 'provider_not_configured',
  requestId, modelId: p.modelId, status: p.status, endpointTlsApproved: p.endpointTlsApproved,
  missingRequirement: p.missingRequirement, fakeInferenceRefused: true,
})

export function mountScientificFoundationModelRoutes(app: Express) {
  app.get('/api/scientific-models/status', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user, p = readProviderConfig()
    res.json({
      schema: 'panacea-scientific-foundation-models-status/v1', fakeInferenceProhibited: true,
      readinessScale: READINESS_STATES, nomenclatureVersion: 'HGNC-curated-core-2026-12',
      callerEntitlement: { role: u.role, researchAccessGranted: RESEARCH_ENTITLED_ROLES.has(u.role), clinicalAssistGranted: CLINICAL_ROLES.has(u.role) },
      providers: {
        cellgemma: { ...p.cellgemma, permittedScope: 'RESEARCH_ONLY_PERTURBATION_PREDICTION' },
        alphagenome: { ...p.alphagenome, permittedScope: 'RESEARCH_ONLY_GENOMIC_REGULATION_1MB' },
        medgemma2: { ...p.medgemma2, permittedScope: 'CLINICIAN_REVIEWED_DRAFT_ASSIST_ONLY', clinicallyValidated: false, modalityGates: MODALITY_GATES_MATRIX },
      },
      timeoutMs: p.timeoutMs,
    })
  })

  app.post('/api/scientific-models/cellgemma/perturb', requireAuth, (req, res) => {
    const requestId = randomUUID(), u = (req as AuthedReq).user
    if (!RESEARCH_ENTITLED_ROLES.has(u.role)) {
      addAudit(u, 'scientific_models.cellgemma_entitlement_denied', `req=${requestId} role=${u.role}`)
      return res.status(403).json({ error: 'research_entitlement_required', requestId })
    }
    const b = (req.body ?? {}) as Record<string, unknown>
    const species = String(b.species ?? '').trim(), cellType = String(b.cellType ?? '').trim()
    const tissueContext = String(b.tissueContext ?? '').trim(), perturbationLabel = String(b.perturbationLabel ?? '').trim()
    const rawGenes = Array.isArray(b.baselineGenes) ? b.baselineGenes.map((g) => String(g).trim().toUpperCase()).filter(Boolean) : []
    if (species.toLowerCase() !== 'homo sapiens' && species.toLowerCase() !== 'human') return res.status(400).json({ error: 'unsupported_species', requestId })
    if (!cellType || !tissueContext || !perturbationLabel || !rawGenes.length || rawGenes.length > 2000) return res.status(400).json({ error: 'invalid_cellgemma_input', requestId })
    if (cellType.length > 160 || tissueContext.length > 160 || perturbationLabel.length > 240) return res.status(400).json({ error: 'field_length_exceeded', requestId })

    const egress = inspectExternalAiEgress('cellgemma_perturbation', [{ content: `${cellType}\n${tissueContext}\n${perturbationLabel}` }])
    if (!egress.ok) {
      addAudit(u, 'scientific_models.cellgemma_egress_blocked', `req=${requestId} reason=${egress.error}`)
      return res.status(egress.status).json({ error: egress.error, reason: egress.reason, requestId })
    }
    if (BIOSECURITY_BLOCK_RE.test(`${cellType} ${tissueContext} ${perturbationLabel}`)) {
      addAudit(u, 'scientific_models.cellgemma_biosecurity_blocked', `req=${requestId} policy=biosecurity`)
      return res.status(403).json({ error: 'biosecurity_policy_blocked', requestId })
    }
    const resolvedAliases: Array<{ from: string; to: string }> = []
    for (const g of rawGenes) {
      if (!HGNC_SYNTAX_RE.test(g)) return res.status(400).json({ error: 'invalid_hgnc_gene_symbol', requestId })
      if (Object.prototype.hasOwnProperty.call(HGNC_DEPRECATED, g)) return res.status(400).json({ error: 'deprecated_hgnc_symbol', replacementSymbol: HGNC_DEPRECATED[g], requestId })
      if (Object.prototype.hasOwnProperty.call(HGNC_ALIASES, g)) resolvedAliases.push({ from: g, to: HGNC_ALIASES[g] })
    }
    const provider = readProviderConfig().cellgemma
    addAudit(u, 'scientific_models.cellgemma_inference_unavailable', `req=${requestId} status=${provider.status}`)
    return res.status(503).json({ ...unavailableProvider(provider, requestId), resolvedAliases })
  })

  app.post('/api/scientific-models/alphagenome/predict', requireAuth, (req, res) => {
    const requestId = randomUUID(), u = (req as AuthedReq).user
    if (!RESEARCH_ENTITLED_ROLES.has(u.role)) {
      addAudit(u, 'scientific_models.alphagenome_entitlement_denied', `req=${requestId} role=${u.role}`)
      return res.status(403).json({ error: 'research_entitlement_required', requestId })
    }
    const b = (req.body ?? {}) as Record<string, unknown>
    const assembly = String(b.assembly ?? 'GRCh38').trim(), chromosome = String(b.chromosome ?? '').trim()
    const startBp = Number(b.startBp), endBp = Number(b.endBp)
    const ref = String(b.referenceAllele ?? '').trim().toUpperCase(), alt = String(b.alternateAllele ?? '').trim().toUpperCase()
    const gene = typeof b.geneSymbol === 'string' ? b.geneSymbol.trim().toUpperCase() : ''
    const tissue = typeof b.tissueOntologyId === 'string' ? b.tissueOntologyId.trim() : ''
    const purpose = String(b.intendedPurpose ?? 'non_commercial_research').trim()

    const egress = inspectExternalAiEgress('alphagenome_predict', [{ content: `${assembly} ${chromosome} ${gene} ${tissue} ${purpose}` }])
    if (!egress.ok) {
      addAudit(u, 'scientific_models.alphagenome_egress_blocked', `req=${requestId} reason=${egress.error}`)
      return res.status(egress.status).json({ error: egress.error, reason: egress.reason, requestId })
    }
    if (['clinical_decision_making', 'ml_model_training', 'commercial_cloud_authorized'].includes(purpose)) {
      addAudit(u, 'scientific_models.alphagenome_license_blocked', `req=${requestId} purpose=${purpose}`)
      return res.status(403).json({ error: 'alphagenome_license_prohibited_use', requestId })
    }
    if (purpose !== 'non_commercial_research') return res.status(400).json({ error: 'unsupported_intended_purpose', requestId })
    const lengths = assembly === 'GRCh38' ? GRCH38_LEN : assembly === 'mm10' ? MM10_LEN : null
    if (!lengths) return res.status(400).json({ error: 'unsupported_genome_assembly', requestId })
    const maxLen = lengths[chromosome]
    if (!maxLen) return res.status(400).json({ error: 'incompatible_assembly_chromosome', requestId })
    if (!Number.isSafeInteger(startBp) || !Number.isSafeInteger(endBp) || startBp < 1 || endBp < startBp) return res.status(400).json({ error: 'invalid_genomic_coordinates', requestId })
    if (endBp > maxLen) return res.status(400).json({ error: 'coordinate_out_of_chromosome_bounds', requestId, maxCoordinateBp: maxLen })
    if (endBp - startBp + 1 > 1_000_000) return res.status(400).json({ error: 'sequence_window_exceeds_1mb', requestId })
    if (!DNA_ALLELE_RE.test(ref) || !DNA_ALLELE_RE.test(alt) || ref === alt) return res.status(400).json({ error: 'invalid_dna_alleles', requestId })
    if (gene && Object.prototype.hasOwnProperty.call(HGNC_DEPRECATED, gene)) return res.status(400).json({ error: 'deprecated_hgnc_symbol', replacementSymbol: HGNC_DEPRECATED[gene], requestId })

    const provider = readProviderConfig().alphagenome
    addAudit(u, 'scientific_models.alphagenome_inference_unavailable', `req=${requestId} status=${provider.status}`)
    return res.status(503).json(unavailableProvider(provider, requestId))
  })

  app.post('/api/scientific-models/medgemma/assist', requireAuth, (req, res) => {
    const requestId = randomUUID(), u = (req as AuthedReq).user
    if (!CLINICAL_ROLES.has(u.role)) {
      addAudit(u, 'scientific_models.medgemma_role_denied', `req=${requestId} role=${u.role}`)
      return res.status(403).json({ error: 'clinician_role_required', requestId })
    }
    const b = (req.body ?? {}) as Record<string, unknown>
    const workflow = String(b.workflow ?? 'clinical_document_extraction').trim()
    const prompt = typeof b.prompt === 'string' ? b.prompt.trim() : ''
    if (!prompt || prompt.length > 12_000) return res.status(400).json({ error: 'invalid_clinical_prompt', requestId })
    if (b.modality != null && b.modality !== 'text') return res.status(400).json({ error: 'unsupported_clinical_modality', requestId })
    const egress = inspectExternalAiEgress(workflow, [{ content: prompt }])
    if (!egress.ok) {
      addAudit(u, 'scientific_models.medgemma_egress_blocked', `req=${requestId} reason=${egress.error}`)
      return res.status(egress.status).json({ error: egress.error, reason: egress.reason, requestId })
    }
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
      const m = new RegExp(`${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:=]?\\s*(-?\\d+(?:\\.\\d+)?)`, 'i').exec(draftText)
      if (m) {
        const claimed = Number(m[1])
        if (Number.isFinite(claimed) && Math.abs(claimed - expected) > tol) contradictions.push(`${label} contradiction: draft=${claimed} ${unit} vs deterministic=${expected} ${unit}`)
      }
    }
    return res.json({ requestId, machineGeneratedUnverified: true, requiresClinicianSignOff: true, passedSafetyAudit: !contradictions.length && !policyViolations.length, contradictions, policyViolations })
  })
}
