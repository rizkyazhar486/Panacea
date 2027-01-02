import type { Request, Response } from 'express'
import type { User } from './store.js'
import {
  finalizeAiConsultDurable,
  getStats,
  listManualTopups,
  listDoctors,
  getAudit,
  reserveAiConsultDurable,
} from './store.js'
import { aiConsultFingerprint, parseAiConsultIdempotencyKey } from './domains/payments/aiConsultLedger.js'
import { config } from './config.js'
import { MAX_AI_SYSTEM_CHARS, toPublicAiFailure, validateAiProxyRequest } from './aiRequestPolicy.js'
import { inspectExternalAiEgress } from './domains/security/clinicalAiEgressGuard.js'
import { buildAnthropicRequest, CLAUDE_MODELS, clinicalRetryModel, modelForContent, readAnthropicText, type AnthropicResponse } from './domains/ai/anthropicModels.js'
import { buildSyntheticClinicalContext } from './domains/clinical/syntheticClinicalRag.js'
import { withConsultEducationLabel } from './domains/ai/consultEducationLabel.js'
import { callLoopbackModel, dispatchAiRuntime, resolveAiRuntime } from './domains/ai/localRuntime.js'

const aiRuntime = resolveAiRuntime(process.env)

// Server-side Claude proxy — keeps the Anthropic key on the server so AI works
// for every signed-in user without anyone pasting a key in the browser.
const API_URL = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_VERSION = '2023-06-01'

// Lightweight per-user rate limit (protects the API bill from abuse).
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 20
const hits = new Map<string, { n: number; t: number }>()
function rateLimited(userId: string): boolean {
  const now = Date.now()
  const cur = hits.get(userId)
  if (!cur || now - cur.t > WINDOW_MS) {
    hits.set(userId, { n: 1, t: now })
    return false
  }
  cur.n += 1
  return cur.n > MAX_PER_WINDOW
}

function respondWithSafeAiFailure(res: Response, error: unknown) {
  const failure = toPublicAiFailure(error)
  return res.status(failure.status).json({ error: failure.error, retryable: failure.retryable })
}

type Msg = { role: 'user' | 'assistant'; content: string | any[] }

// ── OpenRouter (https://openrouter.ai) — one key, many models. When
// OPENROUTER_API_KEY is set, all AI routes through it: the patient Chatbot uses
// a fast model (Gemini Flash) and the heavier AI-EMR/Vision uses GLM. Set the
// model ids via env so you can swap providers without code changes.
const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY || ''
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
// Defaults match the intended setup so only OPENROUTER_API_KEY is required:
// patient Chatbot → Gemini 3.5 Flash, AI-EMR/education/vision → GLM 5.2.
// Override per-deployment via AI_CHAT_MODEL / AI_EMR_MODEL if a slug changes.
const CHAT_MODEL = process.env.AI_CHAT_MODEL || 'google/gemini-3.5-flash'
const EMR_MODEL = process.env.AI_EMR_MODEL || 'z-ai/glm-5.2'

/**
 * Clinical inference runs on this hospital's own model or not at all, in every deployment profile. Cloud keys, an
 * 'external' runtime, a stopped local model or a wrong setting never open a way out: there is no fallback.
 */
export function clinicalAiConfigured(): boolean {
  return aiRuntime.mode === 'local-only'
}

/** Only for the owner's operations prompts below, which carry totals and never a person's words. */
export function aiConfigured(): boolean {
  if (aiRuntime.mode !== 'external') return aiRuntime.mode === 'local-only'
  return Boolean(process.env.ANTHROPIC_API_KEY || OPENROUTER_KEY)
}

/** Label model klinis untuk jejak: model lokal, atau mati. Penyedia luar tidak pernah menjadi model klinis. */
export function aiRuntimeModelLabel(): string {
  return aiRuntime.mode === 'local-only' ? `local/${aiRuntime.model}` : 'disabled-by-policy'
}

// Human-readable summary of the active AI provider/models (for startup logging).
export function aiStatus(): string {
  if (aiRuntime.mode === 'local-only') return 'local-only (loopback; no external fallback)'
  if (aiRuntime.mode === 'disabled') return 'disabled by server policy'
  if (OPENROUTER_KEY) return `clinical AI off (no local model); owner operations via OpenRouter — ${CHAT_MODEL}`
  if (process.env.ANTHROPIC_API_KEY) return 'clinical AI off (no local model); owner operations via Anthropic'
  return 'off (clients use own key / demo)'
}

// Convert our message content (string or Anthropic-style image blocks) to the
// OpenAI/OpenRouter shape (image blocks → image_url data URLs).
function toOpenAIContent(content: string | any[]): any {
  if (typeof content === 'string') return content
  return content.map((b) =>
    b?.type === 'image' && b.source?.data
      ? { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } }
      : b,
  )
}

async function callOpenRouter(model: string, system: string, messages: Msg[], maxTokens: number, json = false): Promise<string> {
  if (aiRuntime.mode !== 'external') throw new Error('ai_runtime_disabled')
  // Defense-in-depth: enforce fail-closed egress inspection on OpenRouter transport directly
  const egress = inspectExternalAiEgress(system, messages)
  if (!egress.ok) {
    throw new Error(`${egress.error}:${egress.reason}`)
  }
  const oaMessages = [
    { role: 'system', content: system },
    ...messages.map((m) => ({ role: m.role, content: toOpenAIContent(m.content) })),
  ]
  const r = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${OPENROUTER_KEY}`,
      'HTTP-Referer': 'https://panaceamed.id',
      'X-Title': 'Panaceamed.id',
    },
    body: JSON.stringify({
      model,
      messages: oaMessages,
      max_tokens: Math.min(Math.max(maxTokens, 256), 8192),
      // Callers that parse the reply as JSON say so explicitly. Without this the
      // provider is free to wrap the object in prose or a code fence, and the
      // caller's parse fails for a reason the user cannot possibly fix by
      // rephrasing the question.
      ...(json ? { response_format: { type: 'json_object' } } : {}),
    }),
  })
  if (!r.ok) {
    throw new Error(`openrouter_${r.status}`)
  }
  const data = (await r.json()) as { choices?: { message?: { content?: string } }[] }
  return data.choices?.[0]?.message?.content ?? ''
}

/** Everything a user wrote, said, photographed or that describes a patient goes through here, and only here. */
async function callClinicalModel(system: string, messages: Msg[], maxTokens: number, json = false): Promise<string> {
  if (aiRuntime.mode !== 'local-only') throw new Error('ai_runtime_disabled')
  return callLoopbackModel(aiRuntime, system, messages, maxTokens, json)
}

/** The only caller of an external provider. `context` is built by this server from totals, never from user text. */
async function callOperationsModel(system: string, context: string, maxTokens: number): Promise<string> {
  const messages: Msg[] = [{ role: 'user', content: context }]
  return dispatchAiRuntime(aiRuntime,
    (local) => callLoopbackModel(local, system, messages, maxTokens, false),
    () => callExternalAi(CLAUDE_MODELS.standard, system, messages, maxTokens, false),
  )
}

async function callExternalAi(requested: string, system: string, messages: Msg[], maxTokens: number, json: boolean): Promise<string> {
  if (aiRuntime.mode !== 'external') throw new Error('ai_runtime_disabled')
  const egress = inspectExternalAiEgress(system, messages)
  if (!egress.ok) {
    throw new Error(`${egress.error}:${egress.reason}`)
  }
  const model = modelForContent(requested, messages)
  if (OPENROUTER_KEY) {
    /*
     * Model routing used to be a substring test on the requested model name
     * ("does it contain 'opus'"), which quietly sent every other request to the
     * fast chat model. Clinical Evidence asks for strict structured JSON and
     * named a model that matched nothing, so it was answered by the chat model
     * and its reply never parsed — the page reported "unexpected format" for
     * every question ever asked. Routing now follows what the caller NEEDS: a
     * reply that must be machine-parsed goes to the reasoning model.
     */
    // Clinical (Fable) and reasoning (Opus) calls both need the reasoning model here too.
    const orModel = json || model.includes('opus') || model === CLAUDE_MODELS.clinical ? EMR_MODEL : CHAT_MODEL
    return callOpenRouter(orModel, system, messages, maxTokens, json)
  }
  const key = process.env.ANTHROPIC_API_KEY as string
  const kirim = (requestedModel: string) => {
    const request = buildAnthropicRequest({ requestedModel, system, messages, maxTokens })
    return fetch(API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION, ...request.headers },
      body: JSON.stringify(request.body),
    })
  }
  let r = await kirim(model)
  const retryModel = r.ok ? null : clinicalRetryModel(model, r.status)
  if (retryModel) {
    // Status only: the request body holds clinical text and never goes to the log.
    console.warn(`[ai] ${model} answered ${r.status}; retrying once on ${retryModel}`)
    r = await kirim(retryModel)
  }
  if (!r.ok) {
    throw new Error(`upstream_${r.status}`)
  }
  return readAnthropicText((await r.json()) as AnthropicResponse)
}

/**
 * Panggilan model untuk modul lain (penerjemah, CodeMax). Teksnya bisa berisi data
 * pasien, jadi hanya model lokal; tanpa model lokal panggilan ini gagal.
 */
export async function panggilModel(system: string, prompt: string, maxTokens: number, json = true): Promise<string> {
  return callClinicalModel(system, [{ role: 'user', content: prompt }], maxTokens, json)
}

// Vision: supports both bedside clinical photographs (skin/eye/wound, etc.)
// and formal supportive studies (EKG, CT, MRI, X-ray, USG, lab photos).
// Visible facts stay separate from inferred diagnosis and unobserved examination.
const VISION_SYSTEM = `Anda adalah AI co-physician Panaceamed untuk CITRA KLINIS dan PEMERIKSAAN PENUNJANG: foto kulit/luka/mata yang relevan secara medis, EKG, CT-scan, MRI, X-ray/Rontgen, USG, foto hasil lab, dan citra medis lain.

Jawab dalam bahasa pengguna bila dapat ditentukan dari prompt; bila tidak, gunakan Bahasa Indonesia. Strukturkan dengan markdown:
**Jenis Citra/Modalitas**
**Temuan Objektif yang Benar-Benar Terlihat** — deskripsikan morfologi/lokasi/pola secara sistematis. Jangan mengarang palpasi, suhu lokal, fluktuasi, nyeri tekan, KGB, visus, tanda vital, laboratorium, atau temuan yang tidak terlihat.
**Interpretasi & Diagnosis Banding** — berikan diagnosis kerja/sindrom yang mungkin dan pembeda utamanya; jelaskan ketidakpastian.
**Data yang Masih Dibutuhkan** — anamnesis SOCRATES, pemeriksaan fisik fokus, Lab/ECG/imaging yang benar-benar relevan.
**Tanda Bahaya & Urgensi**
**Pengkajian** — bila berbahasa Indonesia, paragraf per diagnosis harus diawali "Dipikirkan ...", menghubungkan fakta gambar + data klinis yang diberikan dengan etiologi, patofisiologi, faktor risiko, dan pembeda diagnosis banding.
**Sumber** — hanya sumber yang diketahui dengan yakin; jangan mengarang DOI/PMID/detail bibliografi.

Jika sebuah diagnosis tidak mempunyai satu gold standard, katakan demikian dan jelaskan cara diagnosis ditegakkan serta pemeriksaan konfirmasi yang paling berguna. Bedakan dengan tegas fakta dari citra vs inferensi. Semua kesimpulan klinis tetap draf untuk diverifikasi dokter/radiolog/kardiolog/klinisi terkait.`

export async function aiVision(req: Request, res: Response) {
  if (!clinicalAiConfigured()) return res.status(503).json({ error: 'ai_not_configured' })
  const user = (req as Request & { user: User }).user
  if (rateLimited(user.id)) return res.status(429).json({ error: 'rate_limited' })
  const { image, prompt } = req.body as { image?: string; prompt?: string }
  const m = typeof image === 'string' && image.match(/^data:(image\/(?:png|jpe?g|webp|gif));base64,(.+)$/)
  if (!m) return res.status(400).json({ error: 'bad_image' })
  const mediaType = m[1] === 'image/jpg' ? 'image/jpeg' : m[1]
  const checked = validateAiProxyRequest({
    system: VISION_SYSTEM,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: prompt?.trim() || 'Analisis citra pemeriksaan penunjang ini untuk rekam medis.' },
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: m[2] } },
      ],
    }],
    max_tokens: 2600,
  })
  if (!checked.ok) {
    return res.status(checked.status).json({ error: checked.error, reason: checked.reason })
  }
  try {
    const text = await callClinicalModel(
      checked.value.system,
      checked.value.messages as Msg[],
      checked.value.maxTokens,
    )
    res.json({ text })
  } catch (e) {
    respondWithSafeAiFailure(res, e)
  }
}

export async function aiMessages(req: Request, res: Response) {
  if (!clinicalAiConfigured()) return res.status(503).json({ error: 'ai_not_configured' })
  const user = (req as Request & { user: User }).user
  if (rateLimited(user.id)) return res.status(429).json({ error: 'rate_limited' })

  const checked = validateAiProxyRequest(req.body)
  if (!checked.ok) {
    return res.status(checked.status).json({ error: checked.error, reason: checked.reason })
  }
  const body = checked.value
  try {
    let system = body.system
    let knowledge: Record<string, unknown> | undefined

    if (body.clinicalKnowledgeQuery && body.clinicalKnowledgePurpose) {
      try {
        const remaining = MAX_AI_SYSTEM_CHARS - system.length - 2
        if (remaining >= 512) {
          const grounding = await buildSyntheticClinicalContext(
            body.clinicalKnowledgeQuery,
            body.clinicalKnowledgePurpose,
            undefined,
            remaining,
          )
          if (grounding) {
            system += `\n\n${grounding.context}`
            knowledge = {
              sourceId: grounding.sourceId,
              revision: grounding.revision,
              truthClass: grounding.truthClass,
              purpose: grounding.purpose,
              hitCount: grounding.hitCount,
              hits: grounding.hits,
            }
          }
        }
      } catch (error) {
        // Synthetic RAG is supplemental. A missing/corrupt third-party artifact
        // must never make the core Chatbot or AI-EMR unavailable.
        console.warn('[clinical-rag] supplemental retrieval unavailable:', error instanceof Error ? error.message : 'unknown_error')
      }
    }

    const text = await callClinicalModel(
      system,
      body.messages as Msg[],
      body.maxTokens,
      body.json,
    )
    res.json({ text, ...(knowledge ? { knowledge } : {}) })
  } catch (e) {
    respondWithSafeAiFailure(res, e)
  }
}

// Premium "Deep AI Consultation" — charges PNC, then returns a structured
// clinical-longevity report. Basic chat stays free; this is opt-in.
const CONSULT_SYSTEM = `Anda adalah AI co-physician longevity Panaceamed. Berdasarkan percakapan anamnesis pasien, susun LAPORAN KONSULTASI MENDALAM berbahasa Indonesia yang terstruktur dan empatik. WAJIB diawali disclaimer singkat bahwa ini edukatif & tidak menggantikan dokter. Gunakan judul tebal (markdown) untuk bagian:
**Ringkasan Keluhan**, **Analisis & Kemungkinan (diferensial)**, **Pemeriksaan Penunjang yang Disarankan**, **Rencana Gaya Hidup & Longevity**, **Tanda Bahaya (segera ke dokter/IGD)**. Akurat, ringkas, dan tidak memberi diagnosis final atau resep obat.`

export async function aiConsult(req: Request, res: Response) {
  if (!clinicalAiConfigured()) return res.status(503).json({ error: 'ai_not_configured' })
  const user = (req as Request & { user: User }).user
  const price = config.aiConsultPnc
  const body = (req.body ?? {}) as { messages?: unknown; idempotencyKey?: unknown }
  const checked = validateAiProxyRequest({
    system: CONSULT_SYSTEM,
    messages: body.messages,
    max_tokens: 3000,
  })
  if (!checked.ok) {
    return res.status(checked.status).json({ error: checked.error, reason: checked.reason })
  }
  const parsedKey = parseAiConsultIdempotencyKey(req.header('Idempotency-Key') ?? body.idempotencyKey)
  if (!parsedKey.ok) return res.status(400).json({ error: parsedKey.error })

  const fingerprint = aiConsultFingerprint(checked.value.system, checked.value.messages, checked.value.maxTokens, price)
  // Phase 1: Durably debit and record `reserved` hold BEFORE invoking paid AI generation.
  const reserved = await reserveAiConsultDurable({
    userId: user.id,
    pricePnc: price,
    fingerprint,
    idempotencyKey: parsedKey.key,
  })
  if (reserved.kind === 'error') {
    return res.status(reserved.status).json({
      error: reserved.error,
      ...(reserved.status === 402 ? { price, balance: reserved.balance } : {}),
      ...(reserved.consultId ? { consultId: reserved.consultId } : {}),
    })
  }
  if (reserved.kind === 'replay') {
    return res.json({
      text: withConsultEducationLabel(reserved.record.resultText ?? ''),
      charged: reserved.record.pricePnc,
      balance: reserved.balance,
      consultId: reserved.record.id,
      replayed: true,
    })
  }

  const consultId = reserved.record.id
  try {
    const text = await callClinicalModel(
      checked.value.system,
      checked.value.messages as Msg[],
      checked.value.maxTokens,
    )
    const settled = await finalizeAiConsultDurable({
      consultId,
      targetStatus: 'settled',
      resultText: text,
    })
    const outBal = settled.kind === 'ok' || settled.kind === 'conflict' ? settled.balance : reserved.balance
    res.json({ text: withConsultEducationLabel(text), charged: price, balance: outBal, consultId })
  } catch (e) {
    await finalizeAiConsultDurable({
      consultId,
      targetStatus: 'refunded',
      reason: 'upstream_ai_error',
    }).catch(() => {})
    respondWithSafeAiFailure(res, e)
  }
}

// AI-Agent review of a professional onboarding application (credentials).
export async function reviewApplicationText(info: string): Promise<string> {
  if (!clinicalAiConfigured()) return 'AI nonaktif — mohon tinjau manual.'
  const sys = `Anda AI verifikator kredensial Panaceamed. Tinjau data pendaftaran tenaga kesehatan/penulis/verifikator (STR, gelar, keahlian, universitas, tahun lulus, spesialis/subspesialis, dokumen). Beri penilaian SINGKAT (2–3 kalimat) berbahasa Indonesia: kelengkapan & kewajaran data, lalu rekomendasi diakhiri salah satu label: [LAYAK DITINJAU] atau [PERLU DOKUMEN TAMBAHAN]. Ini bukan keputusan final.`
  try {
    return await callClinicalModel(sys, [{ role: 'user', content: info }], 400)
  } catch {
    return 'Gagal meninjau otomatis — mohon tinjau manual.'
  }
}

// Second Opinion — drafts a structured analysis from a patient's submitted
// case (their existing diagnosis, treatment, symptoms, history). This is
// explicitly a DRAFT for a licensed doctor to review, edit, and approve
// before the patient ever sees it — the same human-in-the-loop pattern
// already used for AI-EMR (AI drafts, doctor signs off).
export async function draftSecondOpinion(caseInfo: string): Promise<string> {
  if (!clinicalAiConfigured()) return 'AI belum aktif — dokter akan meninjau kasus ini secara manual sepenuhnya.'
  const sys = `Anda AI co-physician yang membantu menyusun DRAF pendapat kedua (second opinion) untuk seorang dokter berlisensi meninjau — pasien TIDAK melihat draf ini secara langsung. Berdasarkan ringkasan kasus dari pasien (diagnosis/pengobatan saat ini, gejala, riwayat), susun draf berbahasa Indonesia dengan judul tebal markdown:
**Ringkasan Kasus** (parafrase singkat apa yang disampaikan pasien), **Poin yang Sejalan dengan Diagnosis Saat Ini**, **Poin yang Perlu Diklarifikasi atau Dipertimbangkan Ulang** (pertanyaan/red flag yang layak dokter tinjau, bukan tuduhan bahwa diagnosis salah), **Saran Pemeriksaan Tambahan (jika relevan)**, **Catatan untuk Dokter Peninjau** (ringkas, poin-poin yang perlu diverifikasi/diedit).
WAJIB: ini draf mentah untuk dokter, tegaskan bahwa keputusan akhir sepenuhnya di tangan dokter peninjau, dan jangan menyusun kalimat final yang ditujukan langsung ke pasien.`
  try {
    return await callClinicalModel(sys, [{ role: 'user', content: caseInfo }], 900)
  } catch {
    return 'Draf AI gagal dibuat — dokter akan meninjau kasus ini secara manual sepenuhnya.'
  }
}

// ── AI Operator (owner) — an "AI COO" that reads live platform data and returns
// a business briefing, or drafts engaging health content for the feed. Read-only
// for money; sensitive actions stay behind the owner's explicit approval.
const OPERATOR_SYSTEM = `Anda adalah AI Chief Operating Officer untuk Panaceamed.id — super-app kesehatan & longevity di Indonesia. Berdasarkan DATA OPERASIONAL yang diberikan, susun BRIEFING BISNIS ringkas, tajam, dan praktis berbahasa Indonesia. Gunakan judul tebal markdown:
**Ringkasan Hari Ini**, **Pertumbuhan & Pendapatan**, **Perlu Tindakan Sekarang** (sebut angka antrean persetujuan & item tertunda), **Rekomendasi Pertumbuhan** (3–5 langkah konkret; dahulukan yang gratis/murah), **Risiko & Kepatuhan**. Pakai angka konkret dari data, jujur bila data masih kecil, dan beri prioritas yang jelas. Hindari janji berlebihan.`

const CONTENT_SYSTEM = `Anda adalah AI editor konten Panaceamed.id. Tulis SATU artikel-mikro hidup sehat/longevity berbahasa Indonesia yang akurat, hangat, dan memikat untuk feed sosial. Format keluaran:
Baris pertama = JUDUL menarik (maks 60 karakter, tanpa tanda kutip).
Lalu 2 paragraf singkat + 3 poin tips praktis (pakai "• ").
Akhiri dengan 1 kalimat pengingat bahwa ini edukatif & konsultasikan ke dokter bila perlu. Hindari klaim medis berlebihan atau menakut-nakuti.`

// ── 5-department AI marketing team ──────────────────────────────────────
// CMO = the existing business-briefing mode above (oversees all departments).
// Each department below is a distinct system prompt/output shape reusing the
// same shared AI call — a lightweight "team" rather than separate services.
const SOCIAL_SYSTEM = `Anda adalah Social Media Manager AI untuk Panaceamed.id (super-app kesehatan & longevity Indonesia). Berdasarkan DATA OPERASIONAL yang diberikan, susun KALENDER KONTEN 7 HARI untuk Instagram/TikTok/X berbahasa Indonesia. Untuk tiap hari, format:
**Hari N — [tema]**: [ide konten singkat 1 kalimat] · Format: [Reels/Carousel/Story/Live] · Hook: "[kalimat pembuka yang menarik perhatian 3 detik pertama]"
Variasikan tema (edukasi, testimoni, di balik layar, tips cepat, tanya-jawab, longevity myth-busting, ajakan unduh app). Akhiri dengan 2 ide kolaborasi (nano-influencer kesehatan lokal, dokter mitra) yang murah/gratis.`

const SEO_SYSTEM = `Anda adalah Local SEO Specialist AI untuk Panaceamed.id, super-app kesehatan berbasis Indonesia. Berdasarkan DATA OPERASIONAL, susun REKOMENDASI SEO LOKAL berbahasa Indonesia dengan judul markdown:
**Google Business Profile** (langkah optimasi listing, kategori, foto, jam), **Kata Kunci Prioritas** (5-8 keyword lokal "kesehatan [kota]"/"konsultasi dokter online" dengan estimasi intent), **Konten Landing Page Lokal** (2-3 ide halaman kota/klinik mitra), **Backlink & Sitasi Lokal** (direktori kesehatan Indonesia relevan, gratis/murah), **Quick Wins Minggu Ini** (3 tindakan tercepat). Prioritaskan taktik gratis/berbiaya rendah untuk tahap awal.`

const ADS_SYSTEM = `Anda adalah Performance Ads Specialist AI untuk Panaceamed.id. Berdasarkan DATA OPERASIONAL, buat 3 VARIAN COPY IKLAN berbahasa Indonesia untuk Meta/Google Ads, format tiap varian:
**Varian N — [angle/sudut pandang]**
Headline: [maks 40 karakter]
Body: [maks 125 karakter, jelas & jujur, tanpa klaim medis berlebihan]
CTA: [tombol ajakan bertindak]
Target audiens: [demografi/minat singkat]
Akhiri dengan estimasi budget harian awal yang wajar (Rp) untuk uji A/B murah, dan 1 peringatan kepatuhan iklan kesehatan (hindari klaim menyembuhkan/testimoni medis tanpa bukti).`

const OPS_SYSTEM = `Anda adalah Marketing Operations AI untuk Panaceamed.id. Berdasarkan DATA OPERASIONAL (termasuk antrean tertunda), susun DRAF TINDAK LANJUT (follow-up) berbahasa Indonesia untuk tim operasional, format:
**Follow-up Top-up Tertunda** (draf pesan singkat & ramah untuk pengguna dengan top-up manual menunggu, ingatkan tanpa mendesak), **Follow-up Verifikasi Dokter/Kontributor** (draf pesan status untuk yang menunggu verifikasi STR), **Reaktivasi Pengguna Tidak Aktif** (1 ide kampanye email/push singkat untuk mendorong pengguna kembali). Setiap draf harus siap-kirim (copy-paste), sopan, dan singkat (maks 3 kalimat per draf).`

// Shared operational-data context string, reused by every department so each
// AI "role" reasons from the same live numbers instead of duplicating queries.
function buildOperatorContext(): { context: string; pending: { topups: number; topupIdr: number; doctors: number } } {
  const s = getStats()
  const pendingTopups = listManualTopups('pending')
  const topupIdr = pendingTopups.reduce((a, t) => a + t.amountIdr, 0)
  const pendingDoctors = listDoctors().filter((d) => d.strStatus === 'pending')
  const recentActions = getAudit(25).map((a) => `${a.at.slice(0, 16)} ${a.action}`).join('; ')
  const context = `DATA OPERASIONAL PANACEAMED (real-time):
- Total pengguna: ${s.totalUsers} (dokter ${s.doctors}, pasien ${s.patients})
- Pendaftaran 7 hari: ${s.signups7d.map((d) => d.count).join(', ')}
- Pendapatan total (terbayar): Rp${s.revenueIdr.toLocaleString('id-ID')} dari ${s.paidOrders} order
- Pendapatan 7 hari (Rp): ${s.revenue7d.map((d) => d.idr).join(', ')}
- Postingan feed: ${s.posts} · Pelanggan push: ${s.pushSubscribers}
- Antrean Top-up manual menunggu: ${pendingTopups.length} permintaan (total Rp${topupIdr.toLocaleString('id-ID')})
- Dokter/kontributor menunggu verifikasi STR: ${pendingDoctors.length}
- Aktivitas audit terbaru: ${recentActions || 'belum ada'}`
  return { context, pending: { topups: pendingTopups.length, topupIdr, doctors: pendingDoctors.length } }
}

// Generate the business briefing from live data (reused by the panel & the
// daily-email cron). Returns the markdown text + pending counts.
export async function generateOperatorBriefing(): Promise<{ text: string; pending: { topups: number; topupIdr: number; doctors: number } }> {
  const { context, pending } = buildOperatorContext()
  const text = await callOperationsModel(OPERATOR_SYSTEM, context, 1600)
  return { text, pending }
}

const DEPARTMENT_SYSTEM: Record<string, string> = {
  social: SOCIAL_SYSTEM,
  seo: SEO_SYSTEM,
  ads: ADS_SYSTEM,
  ops: OPS_SYSTEM,
}

export async function aiOperator(req: Request, res: Response) {
  if (!aiConfigured()) return res.status(503).json({ error: 'ai_not_configured' })
  const mode = (req.body as { mode?: string }).mode || 'briefing'

  if (mode === 'content') {
    try {
      const text = await callOperationsModel(CONTENT_SYSTEM, 'Buat satu artikel hidup sehat untuk feed hari ini.', 800)
      return res.json({ text, mode })
    } catch (e) {
      return respondWithSafeAiFailure(res, e)
    }
  }
  if (typeof mode === 'string' && Object.hasOwn(DEPARTMENT_SYSTEM, mode)) {
    try {
      const { context } = buildOperatorContext()
      const text = await callOperationsModel(DEPARTMENT_SYSTEM[mode], context, 1600)
      return res.json({ text, mode })
    } catch (e) {
      return respondWithSafeAiFailure(res, e)
    }
  }
  try {
    const r = await generateOperatorBriefing()
    res.json({ text: r.text, mode: 'briefing', pending: r.pending })
  } catch (e) {
    respondWithSafeAiFailure(res, e)
  }
}
