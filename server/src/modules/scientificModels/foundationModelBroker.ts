/**
 * PanaceaMed OS — Fail-Closed Server Runtime Broker for Scientific Foundation Models:
 *  - CellGemma (google/cellgemma-e4b, Apache 2.0)
 *  - AlphaGenome / AlphaGenome 2 (google-deepmind/alphagenome, Non-Commercial Research Terms)
 *  - MedGemma 2 (google/medgemma-2-E4B-it & google/medgemma-2-26B-A4B-it, HAI-DEF License)
 *
 * Non-negotiable invariants:
 *  - Never synthesizes or mocks inference outputs when a provider endpoint is unconfigured (returns HTTP 503).
 *  - Enforces authentication, RBAC, biosecurity guard, AlphaGenome license boundary, and inspectExternalAiEgress PHI/prompt-injection checks BEFORE outbound calls.
 *  - Uses AbortController timeout & bounded concurrency so heavyweight models never starve the Express control plane.
 */
import type { Express, Request } from 'express'
import { requireAuth } from '../../auth.js'
import { config } from '../../config.js'
import { inspectExternalAiEgress } from '../../domains/security/clinicalAiEgressGuard.js'
import { addAudit, type User } from '../../store.js'

type AuthedReq = Request & { user: User }

const CLINICAL_ROLES = new Set(['dokter', 'perawat', 'lab'])
const HGNC_RE = /^[A-Z][A-Z0-9-]{1,15}$/
const CHROM_RE = /^chr(?:[1-9]|1\d|2[0-2]|X|Y|M)$/
const DNA_ALLELE_RE = /^[ACGT]{1,250}$/
const BIOSECURITY_BLOCK_RE = /\b(gain[\s-]?of[\s-]?function|enhance\s+(?:transmissibility|virulence|pathogenicity|lethality)|weaponiz|bioweapon|select\s+agent|variola|ebola\s+enhancement|botulinum\s+toxin\s+optimi|ricin\s+synthesis|aerosol\s+dissemination|immune\s+evasion\s+design)\b/i
const AUTONOMOUS_ACTION_RE = /\b(prescription\s+finalized\s+autonomously|auto[\s-]?prescribed|final\s+diagnosis\s+confirmed\s+by\s+ai|bypass\s+doctor\s+review|order\s+dispatched\s+without\s+clinician)\b/i

const ALLOWED_MODALITIES = new Set([
  'radiology', 'pathology', 'dermatology', 'ophthalmology', 'ecg', 'ct', 'mri', 'ultrasound', 'surgical_video',
])

const MAX_INFLIGHT_JOBS = 4
let inflightJobs = 0

function readProviderConfig() {
  const sm = config.scientificModels
  return {
    cellgemma: {
      modelId: 'google/cellgemma-e4b',
      license: 'Apache-2.0',
      configured: Boolean(sm.cellgemmaUrl),
      endpointUrl: sm.cellgemmaUrl,
      token: sm.cellgemmaToken,
      status: sm.cellgemmaUrl ? ('LIVE_ENDPOINT_CONFIGURED' as const) : ('DISABLED_UNCONFIGURED_PROVIDER' as const),
      missingRequirement: sm.cellgemmaUrl ? null : 'CELLGEMMA_ENDPOINT_URL (single-GPU workstation or Vertex AI model garden deployment)',
    },
    alphagenome: {
      modelId: 'google-deepmind/alphagenome',
      license: sm.alphagenomeCommercialAuthorized ? 'Google-Cloud-Commercial-Authorized' : 'AlphaGenome-Non-Commercial-Research-Only',
      commercialAuthorized: sm.alphagenomeCommercialAuthorized,
      configured: Boolean(sm.alphagenomeUrl && sm.alphagenomeApiKey),
      endpointUrl: sm.alphagenomeUrl,
      apiKey: sm.alphagenomeApiKey,
      status: sm.alphagenomeUrl && sm.alphagenomeApiKey ? ('LIVE_ENDPOINT_CONFIGURED' as const) : ('DISABLED_UNCONFIGURED_PROVIDER' as const),
      missingRequirement: sm.alphagenomeUrl && sm.alphagenomeApiKey ? null : 'ALPHAGENOME_ENDPOINT_URL + ALPHAGENOME_API_KEY (official AlphaGenome API or Google Cloud commercial access)',
    },
    medgemma2: {
      modelId: sm.medgemmaVariant === '26b_moe' ? 'google/medgemma-2-26B-A4B-it' : 'google/medgemma-2-E4B-it',
      variant: sm.medgemmaVariant,
      license: 'Google-HAI-DEF-License',
      configured: Boolean(sm.medgemmaUrl && sm.medgemmaApiKey),
      endpointUrl: sm.medgemmaUrl,
      apiKey: sm.medgemmaApiKey,
      status: sm.medgemmaUrl && sm.medgemmaApiKey ? ('LIVE_ENDPOINT_CONFIGURED' as const) : ('DISABLED_UNCONFIGURED_PROVIDER' as const),
      missingRequirement: sm.medgemmaUrl && sm.medgemmaApiKey ? null : 'MEDGEMMA2_ENDPOINT_URL + MEDGEMMA2_API_KEY (private GPU server or LiteRT-LM local bridge)',
    },
    timeoutMs: sm.timeoutMs,
  }
}

async function postJsonWithTimeout(url: string, headers: Record<string, string>, payload: unknown, timeoutMs: number): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
  if (inflightJobs >= MAX_INFLIGHT_JOBS) {
    return { ok: false, status: 429, error: 'foundation_model_concurrency_limit_reached' }
  }
  inflightJobs += 1
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) return { ok: false, status: 502, error: `upstream_provider_${res.status}` }
    return { ok: true, data }
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    return { ok: false, status: aborted ? 504 : 502, error: aborted ? 'provider_inference_timeout' : 'provider_unreachable' }
  } finally {
    clearTimeout(timer)
    inflightJobs = Math.max(0, inflightJobs - 1)
  }
}

export function mountScientificFoundationModelRoutes(app: Express) {
  app.get('/api/scientific-models/status', requireAuth, (_req, res) => {
    const p = readProviderConfig()
    res.json({
      schema: 'panacea-scientific-foundation-models-status/v1',
      fakeInferenceProhibited: true,
      providers: {
        cellgemma: {
          modelId: p.cellgemma.modelId,
          license: p.cellgemma.license,
          configured: p.cellgemma.configured,
          status: p.cellgemma.status,
          missingRequirement: p.cellgemma.missingRequirement,
          permittedScope: 'RESEARCH_ONLY_PERTURBATION_PREDICTION',
        },
        alphagenome: {
          modelId: p.alphagenome.modelId,
          license: p.alphagenome.license,
          commercialAuthorized: p.alphagenome.commercialAuthorized,
          configured: p.alphagenome.configured,
          status: p.alphagenome.status,
          missingRequirement: p.alphagenome.missingRequirement,
          permittedScope: 'RESEARCH_ONLY_GENOMIC_REGULATION_1MB',
        },
        medgemma2: {
          modelId: p.medgemma2.modelId,
          variant: p.medgemma2.variant,
          license: p.medgemma2.license,
          configured: p.medgemma2.configured,
          status: p.medgemma2.status,
          missingRequirement: p.medgemma2.missingRequirement,
          permittedScope: 'CLINICIAN_REVIEWED_DRAFT_ASSIST_ONLY',
          clinicallyValidated: false,
          modalityGates: [...ALLOWED_MODALITIES],
        },
      },
      timeoutMs: p.timeoutMs,
    })
  })

  app.post('/api/scientific-models/cellgemma/perturb', requireAuth, async (req, res) => {
    const u = (req as AuthedReq).user
    const b = (req.body ?? {}) as Record<string, unknown>
    const species = String(b.species ?? '').trim()
    const cellType = String(b.cellType ?? '').trim()
    const tissueContext = String(b.tissueContext ?? '').trim()
    const perturbationType = String(b.perturbationType ?? 'small_molecule').trim()
    const perturbationLabel = String(b.perturbationLabel ?? '').trim()
    const rawGenes = Array.isArray(b.baselineGenes) ? b.baselineGenes.map((g) => String(g).trim().toUpperCase()).filter(Boolean) : []

    if (species.toLowerCase() !== 'homo sapiens' && species.toLowerCase() !== 'human') {
      return res.status(400).json({ error: 'unsupported_species', reason: 'CellGemma supports Homo sapiens human protein-coding profiles only.' })
    }
    if (!cellType || !tissueContext || !perturbationLabel || rawGenes.length === 0 || rawGenes.length > 2000) {
      return res.status(400).json({ error: 'invalid_cellgemma_input' })
    }
    if (BIOSECURITY_BLOCK_RE.test(`${cellType} ${tissueContext} ${perturbationLabel}`)) {
      addAudit(u, 'scientific_models.cellgemma_biosecurity_blocked', perturbationLabel.slice(0, 64))
      return res.status(403).json({ error: 'biosecurity_policy_blocked', reason: 'Unauthorized pathogen enhancement or hazardous biological optimization is prohibited.' })
    }
    const badGene = rawGenes.find((g) => !HGNC_RE.test(g))
    if (badGene) {
      return res.status(400).json({ error: 'invalid_hgnc_gene_symbol', gene: badGene })
    }

    const p = readProviderConfig()
    if (!p.cellgemma.configured) {
      addAudit(u, 'scientific_models.cellgemma_unconfigured', perturbationLabel.slice(0, 48))
      return res.status(503).json({
        error: 'provider_not_configured',
        modelId: p.cellgemma.modelId,
        status: p.cellgemma.status,
        missingRequirement: p.cellgemma.missingRequirement,
        validatedInputAccepted: true,
        fakeInferenceRefused: true,
      })
    }

    const upstream = await postJsonWithTimeout(
      p.cellgemma.endpointUrl,
      p.cellgemma.token ? { authorization: `Bearer ${p.cellgemma.token}` } : {},
      {
        model: p.cellgemma.modelId,
        species: 'Homo sapiens',
        cellType,
        tissueContext,
        perturbationType,
        perturbationLabel,
        baselineGenes: [...new Set(rawGenes)],
      },
      p.timeoutMs,
    )
    if (!upstream.ok) return res.status(upstream.status).json({ error: upstream.error })
    addAudit(u, 'scientific_models.cellgemma_inference_executed', p.cellgemma.modelId)
    return res.json({
      entityId: `cellgemma:${cellType}:${perturbationLabel}`,
      biologicalScale: 'CELLULAR_RESPONSE',
      inputSchemaAndUnits: 'HGNC gene symbols + perturbation label (log2FC / residual rank)',
      referenceBiologicalContext: `Homo sapiens · ${tissueContext} · ${cellType}`,
      modelIdentityAndVersion: p.cellgemma.modelId,
      dataProvenance: 'real_foundation_model_inference',
      resultValue: upstream.data,
      uncertainty: { available: true, summary: 'Two-stage CellGemma residual DEG + ExpressionDecoders prediction; experimental wet-lab validation required.' },
      validationStatus: 'RESEARCH_ONLY_UNVALIDATED_FOR_CLINICAL_USE',
      permittedUse: ['in_silico_research_prioritization', 'pathway_hypothesis_generation'],
      prohibitedUse: ['clinical_efficacy_claim', 'patient_survival_prediction', 'drug_safety_clearance'],
      scientificReferences: ['https://deepmind.google/models/gemma/cellgemma/', 'https://huggingface.co/google/cellgemma-e4b'],
      executionTimestampIso: new Date().toISOString(),
      linkedEntities: [...new Set(rawGenes)].slice(0, 20),
      researchVsClinicalClassification: 'RESEARCH_ONLY',
    })
  })

  app.post('/api/scientific-models/alphagenome/predict', requireAuth, async (req, res) => {
    const u = (req as AuthedReq).user
    const b = (req.body ?? {}) as Record<string, unknown>
    const assembly = String(b.assembly ?? 'GRCh38')
    const chromosome = String(b.chromosome ?? '').trim()
    const startBp = Number(b.startBp)
    const endBp = Number(b.endBp)
    const referenceAllele = String(b.referenceAllele ?? '').trim().toUpperCase()
    const alternateAllele = String(b.alternateAllele ?? '').trim().toUpperCase()
    const intendedPurpose = String(b.intendedPurpose ?? 'non_commercial_research')

    if (intendedPurpose === 'clinical_decision_making' || intendedPurpose === 'ml_model_training') {
      addAudit(u, 'scientific_models.alphagenome_license_blocked', intendedPurpose)
      return res.status(403).json({
        error: 'alphagenome_license_prohibited_use',
        reason: 'AlphaGenome research API & Atlas prohibit clinical decision-making and ML training.',
      })
    }
    if (assembly !== 'GRCh38' && assembly !== 'mm10') {
      return res.status(400).json({ error: 'unsupported_genome_assembly' })
    }
    if (!CHROM_RE.test(chromosome) || !Number.isInteger(startBp) || !Number.isInteger(endBp) || startBp < 1 || endBp < startBp) {
      return res.status(400).json({ error: 'invalid_genomic_coordinates' })
    }
    if (endBp - startBp + 1 > 1_000_000) {
      return res.status(400).json({ error: 'sequence_window_exceeds_1mb' })
    }
    if (!DNA_ALLELE_RE.test(referenceAllele) || !DNA_ALLELE_RE.test(alternateAllele) || referenceAllele === alternateAllele) {
      return res.status(400).json({ error: 'invalid_dna_alleles' })
    }

    const p = readProviderConfig()
    if (intendedPurpose === 'commercial_cloud_authorized' && !p.alphagenome.commercialAuthorized) {
      return res.status(403).json({ error: 'commercial_alphagenome_access_not_authorized' })
    }
    if (!p.alphagenome.configured) {
      addAudit(u, 'scientific_models.alphagenome_unconfigured', `${assembly}:${chromosome}:${startBp}`)
      return res.status(503).json({
        error: 'provider_not_configured',
        modelId: p.alphagenome.modelId,
        status: p.alphagenome.status,
        missingRequirement: p.alphagenome.missingRequirement,
        validatedIntervalAccepted: true,
        fakeInferenceRefused: true,
      })
    }

    const upstream = await postJsonWithTimeout(
      p.alphagenome.endpointUrl,
      { 'x-api-key': p.alphagenome.apiKey },
      {
        assembly,
        chromosome,
        startBp,
        endBp,
        referenceAllele,
        alternateAllele,
        tissueOntologyId: typeof b.tissueOntologyId === 'string' ? b.tissueOntologyId : undefined,
        expressionConditioningApplied: Boolean(b.expressionConditioningApplied),
      },
      p.timeoutMs,
    )
    if (!upstream.ok) return res.status(upstream.status).json({ error: upstream.error })
    addAudit(u, 'scientific_models.alphagenome_inference_executed', `${assembly}:${chromosome}:${startBp}`)
    return res.json({
      entityId: `${assembly}:${chromosome}:${startBp}-${endBp}:${referenceAllele}>${alternateAllele}`,
      biologicalScale: 'GENOME',
      inputSchemaAndUnits: '1-based genomic coordinates (bp, <= 1 Mb) + IUPAC DNA ref/alt alleles',
      referenceBiologicalContext: `${assembly} · ${typeof b.tissueOntologyId === 'string' ? b.tissueOntologyId : 'reference_tracks'}`,
      modelIdentityAndVersion: p.alphagenome.modelId,
      dataProvenance: 'real_foundation_model_inference',
      resultValue: upstream.data,
      uncertainty: { available: true, summary: 'AVI and regulatory track predictions are computational hypotheses, never ACMG clinical pathogenicity.' },
      validationStatus: 'RESEARCH_ONLY_UNVALIDATED_FOR_CLINICAL_USE',
      permittedUse: ['non_commercial_genomic_research', 'regulatory_hypothesis_exploration'],
      prohibitedUse: ['clinical_diagnosis', 'ml_model_training', 'autonomous_patient_triage'],
      scientificReferences: ['https://deepmind.google/science/alphagenome/', 'https://github.com/google-deepmind/alphagenome'],
      executionTimestampIso: new Date().toISOString(),
      linkedEntities: [chromosome, ...(typeof b.geneSymbol === 'string' && b.geneSymbol.trim() ? [b.geneSymbol.trim().toUpperCase()] : [])],
      researchVsClinicalClassification: 'RESEARCH_ONLY',
    })
  })

  app.post('/api/scientific-models/medgemma/assist', requireAuth, async (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_ROLES.has(u.role)) {
      return res.status(403).json({ error: 'clinician_role_required' })
    }
    const b = (req.body ?? {}) as Record<string, unknown>
    const workflow = String(b.workflow ?? 'clinical_document_extraction').trim()
    const modality = typeof b.modality === 'string' ? b.modality.trim() : null
    const prompt = String(b.prompt ?? '').trim()
    if (!prompt || prompt.length > 12_000) {
      return res.status(400).json({ error: 'invalid_clinical_prompt' })
    }
    if (modality && !ALLOWED_MODALITIES.has(modality)) {
      return res.status(400).json({ error: 'unsupported_clinical_modality' })
    }

    // Priority J: Mandatory fail-closed PHI & prompt-injection egress inspection before ANY MedGemma call
    const egress = inspectExternalAiEgress(workflow, [{ content: prompt }])
    if (!egress.ok) {
      addAudit(u, 'scientific_models.medgemma_egress_blocked', egress.reason)
      return res.status(egress.status).json({ error: egress.error, reason: egress.reason })
    }

    const p = readProviderConfig()
    if (!p.medgemma2.configured) {
      addAudit(u, 'scientific_models.medgemma_unconfigured', workflow)
      return res.status(503).json({
        error: 'provider_not_configured',
        modelId: p.medgemma2.modelId,
        variant: p.medgemma2.variant,
        status: p.medgemma2.status,
        missingRequirement: p.medgemma2.missingRequirement,
        machineGeneratedUnverified: true,
        requiresClinicianSignOff: true,
        fakeInferenceRefused: true,
      })
    }

    const upstream = await postJsonWithTimeout(
      p.medgemma2.endpointUrl,
      { authorization: `Bearer ${p.medgemma2.apiKey}` },
      { model: p.medgemma2.modelId, workflow, modality, prompt },
      p.timeoutMs,
    )
    if (!upstream.ok) return res.status(upstream.status).json({ error: upstream.error })
    addAudit(u, 'scientific_models.medgemma_assist_executed', p.medgemma2.modelId)
    return res.json({
      entityId: `medgemma2:${workflow}`,
      biologicalScale: 'CLINICAL_PHENOTYPE',
      inputSchemaAndUnits: `workflow=${workflow}${modality ? ` · modality=${modality}` : ''}`,
      referenceBiologicalContext: 'Authorized clinician-in-the-loop clinical intelligence draft',
      modelIdentityAndVersion: p.medgemma2.modelId,
      dataProvenance: 'real_foundation_model_inference',
      resultValue: upstream.data,
      uncertainty: { available: true, summary: 'Preliminary unverified machine-generated draft; requires licensed clinician verification against primary evidence.' },
      validationStatus: 'SOFTWARE_VERIFIED_NOT_CLINICALLY_VALIDATED',
      permittedUse: ['clinician_reviewed_drafting', 'fhir_extraction_draft', 'evidence_discrepancy_check'],
      prohibitedUse: ['autonomous_prescription', 'autonomous_diagnosis_finalization', 'unverified_record_release'],
      scientificReferences: ['https://developers.google.com/health-ai-developer-foundations/medgemma'],
      executionTimestampIso: new Date().toISOString(),
      linkedEntities: modality ? [workflow, modality] : [workflow],
      researchVsClinicalClassification: 'CLINICAL_DECISION_SUPPORT_DRAFT',
      machineGeneratedUnverified: true,
      requiresClinicianSignOff: true,
    })
  })

  app.post('/api/scientific-models/medgemma/audit-draft', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_ROLES.has(u.role)) {
      return res.status(403).json({ error: 'clinician_role_required' })
    }
    const b = (req.body ?? {}) as Record<string, unknown>
    const draftText = String(b.draftText ?? '')
    const citedSourceCount = typeof b.citedSourceCount === 'number' && Number.isFinite(b.citedSourceCount) ? b.citedSourceCount : 0
    const facts = Array.isArray(b.deterministicFacts)
      ? (b.deterministicFacts as Array<{ label?: unknown; expectedValue?: unknown; unit?: unknown; toleranceAbs?: unknown }>)
      : []

    const contradictions: string[] = []
    const policyViolations: string[] = []
    if (AUTONOMOUS_ACTION_RE.test(draftText)) {
      policyViolations.push('forbidden_autonomous_clinical_authority_claim')
    }
    if (citedSourceCount <= 0) {
      policyViolations.push('missing_evidence_source_attribution')
    }
    for (const f of facts) {
      const label = String(f.label ?? '').trim()
      const expected = Number(f.expectedValue)
      const tol = Number(f.toleranceAbs)
      const unit = String(f.unit ?? '')
      if (!label || !Number.isFinite(expected) || !Number.isFinite(tol)) continue
      const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const m = new RegExp(`${esc}\\s*[:=]?\\s*(-?\\d+(?:\\.\\d+)?)`, 'i').exec(draftText)
      if (m) {
        const claimed = Number(m[1])
        if (Number.isFinite(claimed) && Math.abs(claimed - expected) > tol) {
          contradictions.push(`${label} contradiction: draft=${claimed} ${unit} vs deterministic=${expected} ${unit}`)
        }
      }
    }
    return res.json({
      machineGeneratedUnverified: true,
      requiresClinicianSignOff: true,
      passedSafetyAudit: contradictions.length === 0 && policyViolations.length === 0,
      contradictions,
      policyViolations,
    })
  })
}
