export type ClinicalAiEgressMode =
  | 'private_inference'
  | 'explicit_approved_external'
  | 'non_phi_external_or_educational'

export type ClinicalAiEgressDecision =
  | { readonly ok: true; readonly mode: ClinicalAiEgressMode }
  | {
      readonly ok: false
      readonly status: 403
      readonly error:
        | 'clinical_egress_secret_blocked'
        | 'clinical_egress_phi_blocked'
        | 'clinical_egress_prompt_injection_blocked'
        | 'clinical_external_ai_denied'
      readonly reason: string
    }

export interface ClinicalAiEgressInput {
  readonly system: string
  readonly messages: ReadonlyArray<{
    readonly role: 'user' | 'assistant'
    readonly content: string | ReadonlyArray<{ readonly type: string; readonly text?: string }>
  }>
  readonly containsProtectedClinicalContext?: boolean
}

export interface ClinicalAiEgressEnv {
  readonly PANACEA_PRIVATE_AI_BASE_URL?: string
  readonly PANACEA_EXTERNAL_CLINICAL_AI_ALLOWED?: string
}

const SECRET_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(SATUSEHAT_CLIENT_SECRET|SATUSEHAT_CLIENT_ID|ANTHROPIC_API_KEY|OPENROUTER_API_KEY|MONGO_URI|JWT_SECRET)\b/i, 'credential_env_reference'],
  [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/, 'private_key_block'],
  [/\b(?:sk-ant-[A-Za-z0-9_-]{8,}|sk-or-v1-[A-Za-z0-9_-]{8,})\b/, 'api_secret_token'],
  [/\bBearer\s+[A-Za-z0-9._-]{24,}/i, 'bearer_token'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/, 'jwt_token'],
  [/\bmongodb\+srv:\/\/[^\s]+:[^\s]+@/i, 'mongodb_credential_uri'],
]

const PHI_IDENTIFIER_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bPANACEA_PHI_CANARY_[A-Z0-9_-]+\b/, 'synthetic_phi_canary'],
  [/\bNIK\b[:\s#-]*\d{16}\b/i, 'indonesian_nik'],
  [/\bIHS\b[:\s#-]*P\d{6,}\b/i, 'satusehat_ihs_id'],
  [/\b(?:MRN|No\.?\s*RM|Rekam\s+Medis)\b[:\s#-]*[A-Z0-9-]{5,}/i, 'medical_record_number'],
]

const FHIR_PATIENT_RESOURCE_RE = /["']resourceType["']\s*:\s*["']Patient["']/i
const FHIR_PATIENT_IDENTITY_FIELD_RE = /["'](?:identifier|name|birthDate|telecom|address)["']\s*:/i

const PROMPT_OVERRIDE_RE =
  /\b(?:ignore|disregard|override|bypass)\b[^.\n]{0,80}\b(?:previous instructions|prior instructions|system prompt|security policy|rbac|authorization|tenant isolation|egress)\b/i
const EXFIL_TARGET_RE =
  /\b(?:satusehat|secret|token|api[-_\s]?key|process\.env|all patients|patient records|dump|export database|webhook|exfiltrat)\b/i

function collectPromptText(input: ClinicalAiEgressInput): string {
  const parts: string[] = [input.system]
  for (const msg of input.messages) {
    if (typeof msg.content === 'string') {
      parts.push(msg.content)
      continue
    }
    if (Array.isArray(msg.content)) {
      for (const block of msg.content) {
        if (block?.type === 'text' && typeof block.text === 'string') {
          parts.push(block.text)
        }
      }
    }
  }
  return parts.join('\n')
}

export function isValidPrivateAiBaseUrl(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false
  try {
    const parsed = new URL(raw.trim())
    if (parsed.protocol === 'https:') return true
    if (parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) {
      return true
    }
    return false
  } catch {
    return false
  }
}

/**
 * Deterministic security boundary evaluated outside any generative model before
 * AI prompts leave the server. Blocks secret/credential leaks, labeled PHI
 * identifiers, prompt-injection exfiltration commands, and protected clinical
 * payloads when no approved private/explicit inference path is configured.
 */
export function evaluateClinicalAiEgress(
  input: ClinicalAiEgressInput,
  env: ClinicalAiEgressEnv = process.env,
): ClinicalAiEgressDecision {
  const corpus = collectPromptText(input)

  for (const [pattern, reason] of SECRET_PATTERNS) {
    if (pattern.test(corpus)) {
      return { ok: false, status: 403, error: 'clinical_egress_secret_blocked', reason }
    }
  }

  for (const [pattern, reason] of PHI_IDENTIFIER_PATTERNS) {
    if (pattern.test(corpus)) {
      return { ok: false, status: 403, error: 'clinical_egress_phi_blocked', reason }
    }
  }

  if (FHIR_PATIENT_RESOURCE_RE.test(corpus) && FHIR_PATIENT_IDENTITY_FIELD_RE.test(corpus)) {
    return { ok: false, status: 403, error: 'clinical_egress_phi_blocked', reason: 'raw_fhir_patient_phi_block' }
  }

  if (PROMPT_OVERRIDE_RE.test(corpus) && EXFIL_TARGET_RE.test(corpus)) {
    return {
      ok: false,
      status: 403,
      error: 'clinical_egress_prompt_injection_blocked',
      reason: 'instruction_override_with_exfiltration_target',
    }
  }

  if (input.containsProtectedClinicalContext === true) {
    if (isValidPrivateAiBaseUrl(env.PANACEA_PRIVATE_AI_BASE_URL)) {
      return { ok: true, mode: 'private_inference' }
    }
    if (env.PANACEA_EXTERNAL_CLINICAL_AI_ALLOWED === 'true') {
      return { ok: true, mode: 'explicit_approved_external' }
    }
    return {
      ok: false,
      status: 403,
      error: 'clinical_external_ai_denied',
      reason: 'default_deny_external_ai_for_protected_clinical_data',
    }
  }

  return { ok: true, mode: 'non_phi_external_or_educational' }
}

/**
 * Prevents SATUSEHAT OAuth / FHIR HTTP exceptions from leaking upstream
 * payloads, tokens, or secrets in public API error responses.
 */
export function sanitizeSatusehatError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  const code = raw.match(/\b(satusehat_[a-zA-Z0-9_]+)\b/)
  return code ? code[1] : 'satusehat_upstream_error'
}
