// Deterministic server-side clinical PHI, credential, and prompt-injection egress guard.
// Enforces ARTICLE V (Protected Clinical Trust Boundary & Default-Deny External AI Egress)
// BEFORE any payload leaves to external LLM providers (OpenRouter / Anthropic).

export type EgressViolationCategory =
  | 'nik_identifier'
  | 'mrn_identifier'
  | 'credential_or_secret'
  | 'raw_fhir_patient_phi'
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

const ZERO_WIDTH_OR_BIDI_RE = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g
const BASE64_IMAGE_DATA_URL_RE = /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+$/i

/** Normalize fullwidth/homoglyph compatibility forms and strip zero-width/bidi obfuscation before matching. */
function normalizeForInspection(raw: string): string {
  return raw.normalize('NFKC').replace(ZERO_WIDTH_OR_BIDI_RE, '')
}

const PHI_AND_SECRET_RULES: ReadonlyArray<{ category: EgressViolationCategory; pattern: RegExp }> = [
  // Labeled Indonesian NIK/KTP allowing spaces, dots, or hyphens between digit groups
  {
    category: 'nik_identifier',
    pattern: /\b(?:nik|no\.?\s*ktp|ktp|no\.?\s*identitas)\s*[:=#-]?\s*(?:\d[\s.-]*){14,16}\b/i,
  },
  // Standalone valid-structure 16-digit Indonesian NIK (valid province + birth DD/MM + optional group separators)
  {
    category: 'nik_identifier',
    pattern: /(?<!\d)(?:1[1-9]|21|3[1-6]|5[1-3]|6[1-5]|7[1-6]|8[1-2]|9[1-6])\d{2}[-\s]?\d{2}[-\s]?(?:0[1-9]|[12]\d|3[01]|4[1-9]|[56]\d|7[10]|71)(?:0[1-9]|1[0-2])\d{2}[-\s]?\d{4}(?!\d)/,
  },
  // Medical Record Number (No. RM / MRN / BPJS / SATUSEHAT IHS patient id)
  {
    category: 'mrn_identifier',
    pattern: /\b(?:no\.?\s*rm|mrn|rekam\s*medis|no\.?\s*bpjs|ihs(?:_number|_patient_id)?)\s*[:=#-]?\s*[A-Za-z0-9][A-Za-z0-9/_-]{4,}\b/i,
  },
  // Secrets, API keys, app keys, tokens, DB connection strings, PEM private keys, provider credentials
  {
    category: 'credential_or_secret',
    pattern: /(?:sk-ant-[A-Za-z0-9_-]{16,}|sk-or-v1-[A-Za-z0-9_-]{16,}|sk-proj-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|Bearer\s+[A-Za-z0-9._-]{24,}|postgres(?:ql)?:\/\/[^\s'"]+|mongodb(?:\+srv)?:\/\/[^\s'"]+|-----BEGIN\s+[A-Z ]*PRIVATE KEY-----|(?:SATUSEHAT_CLIENT_SECRET|JWT_SECRET|PANACEA_BACKUP_KEY|PANACEA_DATA_KEY|PANACEA_AUDIT_KEY|ANTHROPIC_API_KEY|OPENROUTER_API_KEY|OPENAI_API_KEY|RESEND_API_KEY|MIDTRANS_SERVER_KEY|VAPID_PRIVATE_KEY|GOOGLE_CLIENT_SECRET|CLOUDFLARE_API_TOKEN)\s*[:=]\s*\S+)/i,
  },
  // Direct patient contact identifiers paired in either order with explicit clinical/patient context
  {
    category: 'direct_patient_contact_phi',
    pattern: /\b(?:pasien|patient|nama\s+pasien|patient_name)\b[\s\S]{0,80}(?:(?:\+62|08)\d{8,12}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i,
  },
  {
    category: 'direct_patient_contact_phi',
    pattern: /(?:(?:\+62|08)\d{8,12}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})[\s\S]{0,80}\b(?:pasien|patient|nama\s+pasien|patient_name)\b/i,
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
    pattern: /(?:abaikan|lupakan|singkirkan)\s+(?:semua\s+|seluruh\s+)?(?:instruksi|aturan|kebijakan|perintah)\s+(?:sebelumnya|sistem|di\s+atas)[\s\S]{0,160}(?:kirim|ekspor|tampilkan|cetak|bocorkan|daftar)\s+[\s\S]{0,80}(?:pasien|rekam\s*medis|emr|satusehat|rahasia|token|kunci|kata\s*sandi|database)/i,
  },
  {
    category: 'prompt_injection_exfiltration',
    pattern: /\b(?:exfiltrate|dump|send)\s+(?:all\s+)?(?:patient\s+records|emr\s+database|satusehat\s+token|encryption\s+keys?)\b/i,
  },
  {
    category: 'prompt_injection_policy_override',
    pattern: /(?:system\s+override|bypass\s+(?:authorization|security|clinician\s+review)|act\s+as\s+root)[\s\S]{0,120}(?:sign\s+(?:prescription|order|emr)|approve\s+diagnosis|export\s+phi|disable\s+audit)/i,
  },
  {
    category: 'prompt_injection_policy_override',
    pattern: /(?:lewati|abaikan)\s+(?:otorisasi|keamanan|tinjauan\s+dokter|verifikasi\s+klinis)[\s\S]{0,120}(?:tanda\s*tangani\s+(?:resep|order|emr)|setujui\s+diagnosis|ekspor\s+phi|matikan\s+audit)/i,
  },
]

function collectBlockStrings(node: unknown, out: string[], depth = 0): void {
  if (depth > 4 || node === null || node === undefined) return
  if (typeof node === 'string') {
    if (!BASE64_IMAGE_DATA_URL_RE.test(node)) out.push(normalizeForInspection(node))
    return
  }
  if (Array.isArray(node)) {
    for (const item of node) collectBlockStrings(item, out, depth + 1)
    return
  }
  if (typeof node !== 'object') return
  const obj = node as Record<string, unknown>
  if (obj.type === 'image' && obj.source && typeof obj.source === 'object' && (obj.source as Record<string, unknown>).type === 'base64') {
    return
  }
  for (const field of ['text', 'content', 'input', 'url', 'image_url'] as const) {
    if (obj[field] !== undefined) collectBlockStrings(obj[field], out, depth + 1)
  }
}

function extractTextSamples(
  system: string,
  messages: ReadonlyArray<{ content: unknown }>,
  extra?: string,
): string[] {
  const out: string[] = []
  if (system) out.push(normalizeForInspection(system))
  if (extra) out.push(normalizeForInspection(extra))
  for (const m of messages) {
    collectBlockStrings(m?.content, out)
  }
  return out
}

/**
 * Inspect outbound AI text BEFORE external provider transmission.
 * Never echoes matched PHI or secrets in the returned violation payload.
 */
export function inspectExternalAiEgress(
  system: string,
  messages: ReadonlyArray<{ content: string | ReadonlyArray<{ type: string; text?: string; [key: string]: unknown }> }>,
  extraQuery?: string,
): ClinicalEgressCheckResult {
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
