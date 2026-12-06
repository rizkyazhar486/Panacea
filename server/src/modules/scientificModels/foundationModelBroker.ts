/**
 * PanaceaMed OS — Fail-Closed Server Runtime Broker for Scientific Foundation Models:
 *  - CellGemma (google/cellgemma-e4b, Apache 2.0)
 *  - AlphaGenome / AlphaGenome 2 (google-deepmind/alphagenome, Non-Commercial Research Terms)
 *  - MedGemma 2 (google/medgemma-2-E4B-it & google/medgemma-2-26B-A4B-it, HAI-DEF License)
 *
 * Non-negotiable invariants:
 * Endpoint configuration alone does not establish an authorized, validated adapter.
 * Keep external inference unavailable until each adapter verifies its contract and access policy.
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

function providerReadiness(configured: boolean, missingConfiguration: string, missingAdapter: string) {
  return {
    configured,
    status: configured ? 'CONFIGURED_NOT_VERIFIED' : 'UNCONFIGURED',
    missingRequirement: configured ? missingAdapter : missingConfiguration,
  } as const
}

function readProviderConfig() {
  const sm = config.scientificModels
  return {
    cellgemma: {
      modelId: 'google/cellgemma-e4b',
      license: 'Apache-2.0',
      ...providerReadiness(Boolean(sm.cellgemmaUrl), 'CELLGEMMA_ENDPOINT_URL',
        'Authorized research adapter, versioned vocabulary and validated response contract'),
    },
    alphagenome: {
      modelId: 'google-deepmind/alphagenome',
      license: 'AlphaGenome-Non-Commercial-Research-Only',
      commercialAuthorized: false,
      ...providerReadiness(Boolean(sm.alphagenomeUrl && sm.alphagenomeApiKey),
        'ALPHAGENOME_ENDPOINT_URL + ALPHAGENOME_API_KEY',
        'Authorized research adapter, contractual entitlement and versioned reference validation'),
    },
    medgemma2: {
      modelId: sm.medgemmaVariant === '26b_moe' ? 'google/medgemma-2-26B-A4B-it' : 'google/medgemma-2-E4B-it',
      variant: sm.medgemmaVariant,
      license: 'Google-HAI-DEF-License',
      ...providerReadiness(Boolean(sm.medgemmaUrl && sm.medgemmaApiKey),
        'MEDGEMMA2_ENDPOINT_URL + MEDGEMMA2_API_KEY',
        'Authorized draft-only adapter with verified model revision, response contract and data policy'),
    },
    timeoutMs: sm.timeoutMs,
  }
}

function unavailableProvider(provider: ReturnType<typeof readProviderConfig>['cellgemma']) {
  return {
    error: provider.configured ? 'provider_adapter_not_verified' : 'provider_not_configured',
    modelId: provider.modelId,
    status: provider.status,
    missingRequirement: provider.missingRequirement,
    fakeInferenceRefused: true,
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
          acceptedInputModalities: [],
          evaluatedModalities: [],
          authorizedModalities: [],
        },
      },
      timeoutMs: p.timeoutMs,
    })
  })

  app.post('/api/scientific-models/cellgemma/perturb', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const b = (req.body ?? {}) as Record<string, unknown>
    const species = String(b.species ?? '').trim()
    const cellType = String(b.cellType ?? '').trim()
    const tissueContext = String(b.tissueContext ?? '').trim()
    const perturbationLabel = String(b.perturbationLabel ?? '').trim()
    const rawGenes = Array.isArray(b.baselineGenes) ? b.baselineGenes.map((g) => String(g).trim().toUpperCase()).filter(Boolean) : []

    if (species.toLowerCase() !== 'homo sapiens' && species.toLowerCase() !== 'human') {
      return res.status(400).json({ error: 'unsupported_species', reason: 'CellGemma supports Homo sapiens human protein-coding profiles only.' })
    }
    if (!cellType || !tissueContext || !perturbationLabel || rawGenes.length === 0 || rawGenes.length > 2000) {
      return res.status(400).json({ error: 'invalid_cellgemma_input' })
    }
    if (BIOSECURITY_BLOCK_RE.test(`${cellType} ${tissueContext} ${perturbationLabel}`)) {
      addAudit(u, 'scientific_models.cellgemma_biosecurity_blocked', 'research_request_denied')
      return res.status(403).json({ error: 'biosecurity_policy_blocked', reason: 'Unauthorized pathogen enhancement or hazardous biological optimization is prohibited.' })
    }
    const badGene = rawGenes.find((g) => !HGNC_RE.test(g))
    if (badGene) {
      return res.status(400).json({ error: 'invalid_gene_symbol_format' })
    }

    const provider = readProviderConfig().cellgemma
    addAudit(u, 'scientific_models.cellgemma_inference_unavailable', provider.status)
    return res.status(503).json(unavailableProvider(provider))
  })

  app.post('/api/scientific-models/alphagenome/predict', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    const b = (req.body ?? {}) as Record<string, unknown>
    const assembly = String(b.assembly ?? 'GRCh38')
    const chromosome = String(b.chromosome ?? '').trim()
    const startBp = typeof b.startBp === 'number' ? b.startBp : NaN
    const endBp = typeof b.endBp === 'number' ? b.endBp : NaN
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
    if (intendedPurpose !== 'non_commercial_research' && intendedPurpose !== 'commercial_cloud_authorized') {
      return res.status(400).json({ error: 'invalid_research_purpose' })
    }
    if (intendedPurpose === 'commercial_cloud_authorized') {
      return res.status(403).json({ error: 'commercial_alphagenome_access_not_authorized' })
    }
    if (assembly !== 'GRCh38' && assembly !== 'mm10') {
      return res.status(400).json({ error: 'unsupported_genome_assembly' })
    }
    if (!CHROM_RE.test(chromosome) || !Number.isSafeInteger(startBp) || !Number.isSafeInteger(endBp) || startBp < 1 || endBp < startBp) {
      return res.status(400).json({ error: 'invalid_genomic_coordinates' })
    }
    if (endBp - startBp + 1 > 1_000_000) {
      return res.status(400).json({ error: 'sequence_window_exceeds_1mb' })
    }
    if (!DNA_ALLELE_RE.test(referenceAllele) || !DNA_ALLELE_RE.test(alternateAllele) || referenceAllele === alternateAllele) {
      return res.status(400).json({ error: 'invalid_dna_alleles' })
    }

    const provider = readProviderConfig().alphagenome
    addAudit(u, 'scientific_models.alphagenome_inference_unavailable', provider.status)
    return res.status(503).json(unavailableProvider(provider))
  })

  app.post('/api/scientific-models/medgemma/assist', requireAuth, (req, res) => {
    const u = (req as AuthedReq).user
    if (!CLINICAL_ROLES.has(u.role)) {
      return res.status(403).json({ error: 'clinician_role_required' })
    }
    const b = (req.body ?? {}) as Record<string, unknown>
    const workflow = String(b.workflow ?? 'clinical_document_extraction').trim()
    const prompt = typeof b.prompt === 'string' ? b.prompt.trim() : ''
    if (!prompt || prompt.length > 12_000) {
      return res.status(400).json({ error: 'invalid_clinical_prompt' })
    }
    if (b.modality != null && b.modality !== 'text') {
      return res.status(400).json({ error: 'unsupported_clinical_modality' })
    }

    // Priority J: Mandatory fail-closed PHI & prompt-injection egress inspection before ANY MedGemma call
    const egress = inspectExternalAiEgress(workflow, [{ content: prompt }])
    if (!egress.ok) {
      addAudit(u, 'scientific_models.medgemma_egress_blocked', egress.reason)
      return res.status(egress.status).json({ error: egress.error, reason: egress.reason })
    }

    const provider = readProviderConfig().medgemma2
    addAudit(u, 'scientific_models.medgemma_inference_unavailable', provider.status)
    return res.status(503).json({
      ...unavailableProvider(provider),
      variant: provider.variant,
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
