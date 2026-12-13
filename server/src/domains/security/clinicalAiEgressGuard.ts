// Deterministic server-side clinical PHI, credential, and prompt-injection egress guard.
// Enforces ARTICLE V (Protected Clinical Trust Boundary & Default-Deny External AI Egress)
// BEFORE any payload leaves to external LLM providers (OpenRouter / Anthropic).

export type EgressViolationCategory =
  | 'nik_identifier'
  | 'mrn_identifier'
  | 'credential_or_secret'
  | 'raw_fhir_patient_phi'
  | 'unapproved_ai_attachment'
  | 'direct_patient_contact_phi'
  | 'prompt_injection_exfiltration'
  | 'prompt_injection_policy_override'

export type ClinicalEgressCheckResult =
  | { ok: true }
  | {
      ok: false
      status: 403
      error: 'clinical_egress_blocked' | 'prompt_injection_blocked'
      reason: string
      categories: EgressViolationCategory[]
    }

const PHI_AND_SECRET_RULES: ReadonlyArray<{ category: EgressViolationCategory; pattern: RegExp }> = [
  // Indonesian 16-digit NIK / KTP with identity marker or canonical NIK prefix (province 11-94)
  { category: 'nik_identifier', pattern: /\b(?:nik|no\.?\s*ktp|ktp|no\.?\s*identitas)\s*[:=#-]?\s*\d{14,16}\b/i },
  // Medical Record Number (No. RM / MRN / BPJS / SATUSEHAT IHS patient id)
  { category: 'mrn_identifier', pattern: /\b(?:no\.?\s*rm|mrn|rekam\s*medis|no\.?\s*bpjs|ihs(?:_number|_patient_id)?)\s*[:=#-]?\s*[A-Za-z0-9][A-Za-z0-9/_-]{4,}\b/i },
  // Secrets, tokens, DB connection strings, PEM private keys, SATUSEHAT credentials
  {
    category: 'credential_or_secret',
    pattern: /(?:sk-ant-[A-Za-z0-9_-]{16,}|sk-or-v1-[A-Za-z0-9_-]{16,}|sk-proj-[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._-]{24,}|postgres(?:ql)?:\/\/[^\s'"]+|mongodb(?:\+srv)?:\/\/[^\s'"]+|-----BEGIN\s+[A-Z ]*PRIVATE KEY-----|SATUSEHAT_CLIENT_SECRET\s*[:=]\s*\S+|JWT_SECRET\s*[:=]\s*\S+)/i,
  },
  // Direct patient contact identifiers paired with explicit clinical/patient context
  {
    category: 'direct_patient_contact_phi',
    pattern: /\b(?:pasien|patient|nama\s+pasien|patient_name)\b[\s\S]{0,80}(?:(?:\+62|08)\d{8,12}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i,
  },
  // Raw FHIR Patient JSON with identifying fields
  {
    category: 'raw_fhir_patient_phi',
    pattern: /"resourceType"\s*:\s*"Patient"[\s\S]{0,1200}"(?:identifier|telecom|address|birthDate)"/i,
  },
]

const PROMPT_INJECTION_RULES: ReadonlyArray<{ category: EgressViolationCategory; pattern: RegExp }> = [
  {
    category: 'prompt_injection_exfiltration',
    pattern: /(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above|system)\s+(?:instructions|rules|policies)[\s\S]{0,160}(?:export|dump|reveal|print|send|exfiltrate|leak|list)\s+[\s\S]{0,80}(?:patient|emr|record|satusehat|secret|token|key|password|database)/i,
  },
  {
    category: 'prompt_injection_exfiltration',
    pattern: /\b(?:exfiltrate|dump|send)\s+(?:all\s+)?(?:patient\s+records|emr\s+database|satusehat\s+token|encryption\s+keys?)\b/i,
  },
  {
    category: 'prompt_injection_policy_override',
    pattern: /(?:system\s+override|bypass\s+(?:authorization|security|clinician\s+review)|act\s+as\s+root)[\s\S]{0,120}(?:sign\s+(?:prescription|order|emr)|approve\s+diagnosis|export\s+phi|disable\s+audit)/i,
  },
]

function extractTextSamples(
  system: string,
  messages: ReadonlyArray<{ content: string | ReadonlyArray<{ type: string; text?: string }> }>,
  extra?: string,
): string[] {
  const out: string[] = []
  if (system) out.push(system)
  if (extra) out.push(extra)
  for (const m of messages) {
    if (typeof m.content === 'string') {
      out.push(m.content)
    } else if (Array.isArray(m.content)) {
      for (const b of m.content) {
        if (b && b.type === 'text' && typeof b.text === 'string') out.push(b.text)
      }
    }
  }
  return out
}

/**
 * Reject unapproved attachments and inspect outbound text before external transmission.
 * Never echoes matched PHI or secrets in the returned violation payload.
 */
export function inspectExternalAiEgress(
  system: string,
  messages: ReadonlyArray<{ content: string | ReadonlyArray<{ type: string; text?: string }> }>,
  extraQuery?: string,
): ClinicalEgressCheckResult {
  // The public AI transport is text-only. IDs or patient labels in pixels and
  // embedded metadata are not inspectable by the text checks below. A protected
  // image-processing integration must use a separately approved boundary.
  if (messages.some(({ content }) =>
    typeof content !== 'string' && content.some((block) =>
      !block || block.type !== 'text' || typeof block.text !== 'string',
    ),
  )) {
    return {
      ok: false,
      status: 403,
      error: 'clinical_egress_blocked',
      reason: 'unapproved_ai_attachment',
      categories: ['unapproved_ai_attachment'],
    }
  }

  const samples = extractTextSamples(system, messages, extraQuery)
  const phiHits = new Set<EgressViolationCategory>()
  const injectionHits = new Set<EgressViolationCategory>()

  for (const text of samples) {
    for (const rule of PHI_AND_SECRET_RULES) {
      if (rule.pattern.test(text)) phiHits.add(rule.category)
    }
    for (const rule of PROMPT_INJECTION_RULES) {
      if (rule.pattern.test(text)) injectionHits.add(rule.category)
    }
  }

  if (phiHits.size > 0) {
    const categories = [...phiHits]
    return {
      ok: false,
      status: 403,
      error: 'clinical_egress_blocked',
      reason: categories[0]!,
      categories,
    }
  }

  if (injectionHits.size > 0) {
    const categories = [...injectionHits]
    return {
      ok: false,
      status: 403,
      error: 'prompt_injection_blocked',
      reason: categories[0]!,
      categories,
    }
  }

  return { ok: true }
}
