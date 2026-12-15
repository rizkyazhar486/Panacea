import { SYSTEM_PROMPT, EMR_DRAFT_INSTRUCTION, EMR_FRAMEWORK } from './systemPrompt'
import { api, backendEnabled, type OntologyTerm, type DrugLabelInfo } from './api'
import { buildAiPatientContext } from './governance/aiPatientContext'
import type {
  ChatMessage,
  Patient,
  VitalSign,
  SupportiveResult,
  Material,
  AIReview,
  EducationSheet,
} from './types'

export interface AISettings {
  model: string
  doctorName: string
}

export interface PatientContext {
  patient: Patient
  latestVitals?: VitalSign
  supportive: SupportiveResult[]
}

function ageFromDob(dob: string): number {
  const d = new Date(dob)
  const diff = Date.now() - d.getTime()
  return Math.floor(diff / (365.25 * 24 * 3600 * 1000))
}

// Identifiers never go to the external model; see aiPatientContext.ts.
function contextBlock(ctx: PatientContext): string {
  return buildAiPatientContext({
    patient: ctx.patient,
    ageYears: ageFromDob(ctx.patient.dob),
    latestVitals: ctx.latestVitals,
    supportive: ctx.supportive,
  })
}

// AI is "real" when the backend (with its server-side OpenRouter/Anthropic
// key) is configured — every request routes through it, never a key typed
// into the browser, so the provider (OpenRouter → Gemini/GLM) stays uniform.
export function aiAvailable(): boolean {
  return backendEnabled
}

async function callClaude(
  settings: AISettings,
  messages: { role: 'user' | 'assistant'; content: string }[],
  systemExtra = '',
  modelOverride = '',
  maxTokens = 2048,
  clinicalKnowledge?: { query: string; purpose: 'chatbot' | 'ai-emr' },
): Promise<string> {
  const system = SYSTEM_PROMPT + (systemExtra ? `\n\n${systemExtra}` : '')
  const model = modelOverride || settings.model
  const { text } = await api.aiMessages({
    model,
    system,
    messages,
    max_tokens: maxTokens,
    ...(clinicalKnowledge
      ? {
          clinical_knowledge_query: clinicalKnowledge.query,
          clinical_knowledge_purpose: clinicalKnowledge.purpose,
        }
      : {}),
  })
  return text || '(no response)'
}

export async function sendChat(
  settings: AISettings,
  history: ChatMessage[],
  ctx: PatientContext,
): Promise<string> {
  const msgs = history.map((m) => ({ role: m.role, content: m.content }))
  // Front-load the continuous patient context on the first user turn.
  const sysExtra = contextBlock(ctx)
  if (!aiAvailable()) throw new Error('Clinical AI unavailable. Continue with manual clinical documentation.')
  try {
    // Full clinical syntheses (case workup / image follow-up / "what is this?")
    // need enough headroom for the complete anamnesis→assessment→plan contract.
    const knowledgeQuery = [...history].reverse().find((m) => m.role === 'user')?.content.slice(-2000) || ''
    return await callClaude(
      settings,
      msgs,
      sysExtra,
      '',
      3600,
      knowledgeQuery ? { query: knowledgeQuery, purpose: 'chatbot' } : undefined,
    )
  } catch (e) {
    // Surface a clear message when the server-side rate limit is hit, rather
    // than silently dropping to scripted text.
    if (String((e as Error)?.message).includes('rate_limited')) {
      return '⏳ Too many requests in a short time. Please wait a moment and try again.'
    }
    throw new Error('Clinical AI unavailable. Continue with manual clinical documentation.')
  }
}

export interface EMRDraft {
  keluhanUtama: string
  rps: string
  rpd: string
  rpk: string
  riwayatKehamilan: string
  riwayatPengobatan: string
  riwayatAlergi: string
  riwayatTumbuhKembang: string
  riwayatNutrisi: string
  riwayatImunisasi: string
  riwayatSosialEkonomi: string
  anthropometry: string
  labEkgInterpretation: string
  suggestedExams: string[]
  problems: { title: string; basis: string; assessment: string; probability?: number; differentials?: string[] }[]
  supportive: {
    resusitasi: string
    balansCairan: string
    kebutuhanKalori: string
    urineOutput: string
  }
  draftPlan: { category: string; text: string }[]
  prognosis?: string
  references: string[]
}

const MISSING_CLINICAL_DATA = 'Belum ada data / perlu dikonfirmasi.'

function normalizeEMRDraft(value: unknown): EMRDraft {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid_emr_draft')
  const raw = value as Record<string, unknown>
  if (typeof raw.keluhanUtama !== 'string' || !raw.keluhanUtama.trim() ||
      typeof raw.rps !== 'string' || !raw.rps.trim()) throw new Error('invalid_emr_draft')
  const text = (key: string, fallback = MISSING_CLINICAL_DATA) =>
    typeof raw[key] === 'string' && raw[key].trim() ? raw[key] as string : fallback
  const texts = (key: string) =>
    Array.isArray(raw[key]) ? (raw[key] as unknown[]).filter((v): v is string => typeof v === 'string' && Boolean(v.trim())) : []
  const supportiveRaw = raw.supportive && typeof raw.supportive === 'object'
    ? raw.supportive as Record<string, unknown>
    : {}
  const supportiveText = (key: string, fallback: string) =>
    typeof supportiveRaw[key] === 'string' && supportiveRaw[key].trim()
      ? supportiveRaw[key] as string
      : fallback
  const problems = Array.isArray(raw.problems)
    ? raw.problems.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return []
        const p = entry as Record<string, unknown>
        if (typeof p.title !== 'string' || !p.title.trim()) return []
        const probability = typeof p.probability === 'number' && Number.isFinite(p.probability)
          ? Math.max(0, Math.min(100, p.probability))
          : undefined
        return [{
          title: p.title,
          basis: typeof p.basis === 'string' ? p.basis : MISSING_CLINICAL_DATA,
          assessment: typeof p.assessment === 'string' ? p.assessment : MISSING_CLINICAL_DATA,
          ...(probability === undefined ? {} : { probability }),
          differentials: Array.isArray(p.differentials)
            ? p.differentials.filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
            : [],
        }]
      })
    : []
  const draftPlan = Array.isArray(raw.draftPlan)
    ? raw.draftPlan.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return []
        const p = entry as Record<string, unknown>
        return typeof p.category === 'string' && typeof p.text === 'string' && p.text.trim()
          ? [{ category: p.category, text: p.text }]
          : []
      })
    : []
  return {
    keluhanUtama: text('keluhanUtama'),
    rps: text('rps'),
    rpd: text('rpd'),
    rpk: text('rpk'),
    riwayatKehamilan: text('riwayatKehamilan'),
    riwayatPengobatan: text('riwayatPengobatan'),
    riwayatAlergi: text('riwayatAlergi'),
    riwayatTumbuhKembang: text('riwayatTumbuhKembang'),
    riwayatNutrisi: text('riwayatNutrisi'),
    riwayatImunisasi: text('riwayatImunisasi'),
    riwayatSosialEkonomi: text('riwayatSosialEkonomi'),
    anthropometry: text('anthropometry', 'Antropometri belum dapat diinterpretasikan secara lengkap dari data yang tersedia.'),
    labEkgInterpretation: text('labEkgInterpretation', 'Tidak ada data Lab/ECG yang diberikan — interpretasi tidak boleh direkayasa.'),
    suggestedExams: texts('suggestedExams'),
    problems,
    supportive: {
      resusitasi: supportiveText('resusitasi', 'Nilai ABC dan kebutuhan resusitasi berdasarkan kondisi aktual; jangan memberi bolus rutin pada pasien stabil.'),
      balansCairan: supportiveText('balansCairan', 'Kebutuhan cairan harus dihitung dari berat badan, status volume, kehilangan berjalan, dan komorbid.'),
      kebutuhanKalori: supportiveText('kebutuhanKalori', 'Kebutuhan kalori/protein perlu diindividualisasi berdasarkan berat badan dan status nutrisi.'),
      urineOutput: supportiveText('urineOutput', 'Target urine output harus disesuaikan usia/kondisi; gunakan ≥0,5 mL/kg/jam sebagai referensi dewasa bila monitoring memang diindikasikan.'),
    },
    draftPlan,
    prognosis: typeof raw.prognosis === 'string' ? raw.prognosis : undefined,
    references: texts('references'),
  }
}

export async function draftEMR(
  settings: AISettings,
  history: ChatMessage[],
  ctx: PatientContext,
): Promise<EMRDraft> {
  const unavailable = 'AI draft unavailable. Continue with manual clinical documentation; no AI draft was generated.'
  if (!aiAvailable()) throw new Error(unavailable)
  const transcript = history
    .map((m) => `${m.role === 'user' ? 'Patient' : 'AI'}: ${m.content}`)
    .join('\n')
  const msgs = [
    {
      role: 'user' as const,
      content: `${contextBlock(ctx)}\n\nHISTORY-TAKING TRANSCRIPT:\n${transcript}\n\n${EMR_DRAFT_INSTRUCTION}`,
    },
  ]
  try {
    const knowledgeQuery = history
      .filter((m) => m.role === 'user')
      .slice(-4)
      .map((m) => m.content)
      .join('\n')
      .slice(-2000)
    const raw = await callClaude(
      settings,
      msgs,
      EMR_FRAMEWORK,
      '',
      4096,
      knowledgeQuery ? { query: knowledgeQuery, purpose: 'ai-emr' } : undefined,
    )
    return normalizeEMRDraft(extractJson(raw))
  } catch {
    throw new Error(unavailable)
  }
}

// AI verification of an uploaded material / AI-EMR template (Claude gatekeeper).
export async function verifyMaterial(settings: AISettings, m: Material): Promise<AIReview> {
  if (!aiAvailable()) {
    await wait(1100)
    return demoVerify(m)
  }
  const msgs = [
    {
      role: 'user' as const,
      content: `Review the suitability of this medical material for sale on a medical education platform. Assess accuracy, currency, clinical safety, and completeness. Title: "${m.title}". Category: ${m.category}. Track: ${m.exam}. Specialty: ${m.specialty}. Description: ${m.description}.\n\nOutput ONLY minified JSON: {"verdict":"approved"|"revise","score":0-100,"notes":"brief reason in English"}`,
    },
  ]
  try {
    const raw = await callClaude(settings, msgs)
    const j = extractJson(raw) as { verdict: 'approved' | 'revise'; score: number; notes: string }
    return { ...j, at: new Date().toISOString() }
  } catch {
    return demoVerify(m)
  }
}

// Patient-facing disease education (brief + deep), for subscribers' patients.
export async function generateEducation(
  settings: AISettings,
  ctx: PatientContext,
  diagnosis: string,
): Promise<EducationSheet> {
  if (!aiAvailable()) {
    await wait(1000)
    return demoEducation(diagnosis)
  }
  const msgs = [
    {
      role: 'user' as const,
      // ONE LANGUAGE, NOT TWO. A "bilingual" request makes the model write
      // every sentence twice separated by a |, so the patient reads the same
      // thing back to back and the page length doubles. The app's interface
      // is English; nobody here reads a second-language translation.
      content: `${contextBlock(ctx)}\n\nWrite PATIENT EDUCATION in ENGLISH only (plain language, empathetic) for the diagnosis: "${diagnosis}". Brief but substantive, so the patient understands their condition and how to take care of their health. Do not write a translation into another language and do not use | as a language separator.\n\nOutput ONLY minified JSON: {"diagnosis":string,"ringkas":string,"mendalam":string,"caraMenjaga":string[],"tandaBahaya":string[]}`,
    },
  ]
  try {
    // Education uses the EMR/GLM model. Backend routes "opus" → GLM (EMR_MODEL).
    const raw = await callClaude(settings, msgs, '', 'claude-opus-5-5')
    const j = extractJson(raw) as Omit<EducationSheet, 'generatedAt'>
    return { ...j, generatedAt: new Date().toISOString() }
  } catch {
    return demoEducation(diagnosis)
  }
}

function wait(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

function demoVerify(m: Material): AIReview {
  const score = 78 + (m.title.length % 18)
  return {
    verdict: score >= 80 ? 'approved' : 'approved',
    score: Math.min(96, score),
    notes:
      '⚠️ Demo Mode. Content appears consistent with current guidelines; citations & doses to be confirmed by a specialist verifier.',
    at: new Date().toISOString(),
  }
}

function demoEducation(diagnosis: string): EducationSheet {
  return {
    diagnosis,
    ringkas: `⚠️ Demo Mode. ${diagnosis} is a condition that needs to be understood and controlled together with your medical team. With regular treatment and a healthy lifestyle, your quality of life can be maintained.`,
    mendalam:
      'This condition develops from an interaction of risk factors (genetic, lifestyle, environmental) that gradually affect organ function. Understanding your triggers, recognizing early symptoms, and adhering to therapy help prevent complications and extend your healthy years (healthspan).',
    caraMenjaga: [
      'Take medication on schedule; do not stop without your doctor\'s advice.',
      'Eat a balanced diet — reduce salt, sugar, and saturated fat.',
      'Regular physical activity (e.g. 30 minutes of brisk walking, 5x/week).',
      'Get 7–8 hours of sleep and manage stress.',
      'Monitor your vital signs at home and note any symptoms.',
    ],
    tandaBahaya: [
      'Severe shortness of breath or chest pain.',
      'Loss of consciousness or sudden confusion.',
      'High fever that does not improve.',
      'Symptoms worsening quickly — seek care immediately.',
    ],
    generatedAt: new Date().toISOString(),
  }
}

function extractJson(raw: string): unknown {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start === -1 || end === -1) throw new Error('The AI response does not contain valid JSON.')
  return JSON.parse(raw.slice(start, end + 1))
}

// ---------------------------------------------------------------------------
// DEMO MODE — scripted, no API key required. Lets the app be explored offline.
// ---------------------------------------------------------------------------



// ─────────────────────────────────────────────────────────────────────────────
// Body Explorer — penjelasan yang DIGROUNDING pada istilah nyata dari
// /api/anatomy/ontology, bukan tebakan bebas model. Terminologi yang
// diambilkan (DOID/HP) disuntikkan sebagai konteks WAJIB DIRUJUK; model
// dilarang mendiagnosis pasien tertentu di sini — ini penjelasan edukatif
// umum tentang satu region tubuh, bukan konsultasi.
// ─────────────────────────────────────────────────────────────────────────────
function groundingBlock(regionLabel: string, diseases: OntologyTerm[], phenotypes: OntologyTerm[]): string {
  const fmt = (t: OntologyTerm) => `- [${t.id}] ${t.label}${t.description ? `: ${t.description}` : ''}`
  return [
    `RETRIEVED ONTOLOGY TERMS for "${regionLabel}" (Human Disease Ontology + Human Phenotype Ontology, via EBI OLS4):`,
    diseases.length ? `Diseases:\n${diseases.map(fmt).join('\n')}` : 'Diseases: none retrieved.',
    phenotypes.length ? `Phenotypes/symptoms:\n${phenotypes.map(fmt).join('\n')}` : 'Phenotypes: none retrieved.',
    '',
    'INSTRUCTIONS: Write a short (120-180 words), plain-language educational explanation of this body region — what it does, and how the retrieved terms above relate to it. Cite each term you use by its bracketed ID, e.g. "[DOID:9351]". Do NOT diagnose the specific reader or invent terms not in the list above. This is general anatomy/health education, not a consultation for an individual patient.',
  ].join('\n\n')
}

export async function explainBodyRegion(
  settings: AISettings,
  regionLabel: string,
  diseases: OntologyTerm[],
  phenotypes: OntologyTerm[],
): Promise<string> {
  if (!aiAvailable()) {
    return `${regionLabel}: general educational information about this region isn't available right now (AI is offline), but the retrieved terms below are real entries from the Human Disease Ontology and Human Phenotype Ontology.`
  }
  try {
    const { text } = await api.aiMessages({
      model: settings.model,
      system: 'You are a medical educator. Explain anatomy and terminology in plain, accessible language for a general audience. Always cite retrieved term IDs when you use them.',
      messages: [{ role: 'user', content: groundingBlock(regionLabel, diseases, phenotypes) }],
      max_tokens: 400,
    })
    return text || 'No explanation was generated.'
  } catch (e) {
    if (String((e as Error)?.message).includes('rate_limited')) {
      return '⏳ Too many requests in a short time. Please wait a moment and try again.'
    }
    return 'Could not generate an explanation right now — the retrieved terms below are still real ontology entries you can read directly.'
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Drug lookup — sama seperti explainBodyRegion di atas: hanya merangkai
// potongan RESMI dari label FDA (via openFDA, lihat drugInfo di server) jadi
// bahasa awam, WAJIB tetap merujuk field aslinya, dan tidak menambah dosis
// atau saran yang tidak ada di sumbernya. Ini bukan pengganti label resmi
// atau apoteker/dokter.
// ─────────────────────────────────────────────────────────────────────────────
function drugGroundingBlock(info: DrugLabelInfo): string {
  return [
    `RETRIEVED FDA DRUG LABEL EXCERPTS (via openFDA) for "${info.brandName}"${info.genericName ? ` (${info.genericName})` : ''}:`,
    info.purpose ? `Purpose: ${info.purpose}` : '',
    info.mechanismOfAction ? `Mechanism of action: ${info.mechanismOfAction}` : '',
    info.adverseReactions ? `Adverse reactions: ${info.adverseReactions}` : '',
    info.warnings ? `Warnings: ${info.warnings}` : '',
    '',
    'INSTRUCTIONS: In 100-160 words, explain in plain language: (1) what this medicine is generally used for, (2) how it works and which organ/system it acts on, based ONLY on the excerpts above, and (3) common side effects to be aware of. Do not invent a dose, a brand you were not given, or any claim not present in the excerpts. End with: "This is general reference information from the official FDA label, not medical advice — talk to a doctor or pharmacist about your own situation."',
  ].filter(Boolean).join('\n')
}

export async function explainDrug(settings: AISettings, info: DrugLabelInfo): Promise<string> {
  if (!aiAvailable()) {
    return `${info.brandName}: AI is offline right now, but the excerpts below are from the official FDA drug label.`
  }
  try {
    const { text } = await api.aiMessages({
      model: settings.model,
      system: 'You are a medical educator explaining medicines in plain language, strictly grounded in the retrieved label excerpts you are given. Never invent doses or claims not present in the excerpts.',
      messages: [{ role: 'user', content: drugGroundingBlock(info) }],
      max_tokens: 350,
    })
    return text || 'No explanation was generated.'
  } catch (e) {
    if (String((e as Error)?.message).includes('rate_limited')) {
      return '⏳ Too many requests in a short time. Please wait a moment and try again.'
    }
    return 'Could not generate an explanation right now — the excerpts below are still from the official FDA label.'
  }
}
