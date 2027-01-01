// One place for which Claude model answers, and how a Messages request to it
// is shaped. Model IDs and request rules follow Anthropic's current model table
// (Claude Opus 5.5, Sonnet 5.5, Haiku 5.5):
// - thinking is adaptive by default on all three, and thinking tokens count
//   toward max_tokens, so a small cap can end a reply before any text;
// - effort lives in output_config; Opus 5.5 and Haiku 5.5 default to "medium",
//   so it is set explicitly;
// - a safety decline is an HTTP 200 with stop_reason "refusal" and no usable
//   text; Opus 5.5 and Sonnet 5.5 can retry it server-side with
//   fallbacks: "default" (beta server-side-fallback-2026-07-01). Haiku 5.5
//   has no server-side fallback, so the field is never sent for it.
// Older IDs that clients still send (saved settings, older builds) map to the
// current model of the same tier.
//
// Clinical text calls (consults, second opinions, clinical evidence) use
// Claude Fable 5.2, the most capable model, on the owner's yes of 2026-12-13.
// Its terms differ from Opus 5.5 and are accepted, not hidden:
// - price $8 / $40 per million input / output tokens, twice Opus 5.5's $4 / $20;
// - it requires 30-day data retention; an organization on zero data retention
//   gets HTTP 400, and the call then retries once on Opus 5.5
//   (clinicalRetryModel below) so a clinician is never left without an answer;
// - thinking is always on (no `thinking` field is sent) and effort starts at
//   "high", where Anthropic recommends starting for this model;
// - single turns can run longer than on Opus;
// - images never go to it (modelForContent below): the egress guard cleans text,
//   not pictures, and a lab sheet or scan can show the patient's name.

export const CLAUDE_MODELS = Object.freeze({
  clinical: 'claude-fable-5-2',
  reasoning: 'claude-opus-5-5',
  standard: 'claude-sonnet-5-5',
  light: 'claude-haiku-5-5',
})

export type ClaudeModelId = (typeof CLAUDE_MODELS)[keyof typeof CLAUDE_MODELS]
export type ClaudeEffort = 'low' | 'medium' | 'high'

const CURRENT = new Set<string>(Object.values(CLAUDE_MODELS))

const LEGACY_TO_CURRENT: ReadonlyMap<string, ClaudeModelId> = new Map([
  ['claude-opus-4-8', CLAUDE_MODELS.reasoning],
  ['claude-sonnet-4-6', CLAUDE_MODELS.standard],
  ['claude-haiku-4-5-20251001', CLAUDE_MODELS.light],
])

/** Every model ID a client may name; anything else is refused by the request policy. */
export const ACCEPTED_CLAUDE_MODEL_IDS: ReadonlySet<string> = new Set([...CURRENT, ...LEGACY_TO_CURRENT.keys()])

/** The current model for a requested ID, or the standard model when none or an unknown one is named. */
export function resolveClaudeModel(requested: string | undefined): ClaudeModelId {
  if (requested && CURRENT.has(requested)) return requested as ClaudeModelId
  if (requested && LEGACY_TO_CURRENT.has(requested)) return LEGACY_TO_CURRENT.get(requested)!
  return CLAUDE_MODELS.standard
}

/** Clinical and reasoning calls get the deep setting; the rest stay at the balanced default. */
export function effortFor(model: ClaudeModelId): ClaudeEffort {
  return model === CLAUDE_MODELS.clinical || model === CLAUDE_MODELS.reasoning ? 'high' : 'medium'
}

function containsImage(content: unknown): boolean {
  if (Array.isArray(content)) return content.some(containsImage)
  if (!content || typeof content !== 'object') return false
  const block = content as { type?: unknown; content?: unknown }
  return block.type === 'image' || block.type === 'image_url' || containsImage(block.content)
}

/** The model a call really uses: one that carries a picture is kept off the 30-day-retention clinical model. */
export function modelForContent(model: string, messages: readonly { content: unknown }[]): string {
  return model === CLAUDE_MODELS.clinical && messages.some((m) => containsImage(m.content)) ? CLAUDE_MODELS.reasoning : model
}

/**
 * The one model to retry on after an upstream error, or null for no retry. Only a clinical
 * (Fable 5.2) call that got HTTP 400 is retried, once, on Opus 5.5: that is how the API answers
 * an organization whose data-retention setting does not allow Fable 5.2. Other statuses and
 * other models are not retried here (rate limits and outages are not fixed by switching).
 */
export function clinicalRetryModel(model: string, status: number): ClaudeModelId | null {
  return model === CLAUDE_MODELS.clinical && status === 400 ? CLAUDE_MODELS.reasoning : null
}

export const SERVER_FALLBACK_BETA = 'server-side-fallback-2026-07-01'

/** Room for adaptive thinking plus the answer; non-streaming, so kept under the SDK-sized ceiling. */
export const MIN_MAX_TOKENS = 4096
export const MAX_MAX_TOKENS = 16_000

export function clampMaxTokens(requested: number): number {
  const n = Number.isFinite(requested) ? Math.round(requested) : MIN_MAX_TOKENS
  return Math.min(Math.max(n, MIN_MAX_TOKENS), MAX_MAX_TOKENS)
}

export type AnthropicRequest = {
  headers: Record<string, string>
  body: {
    model: ClaudeModelId
    max_tokens: number
    system: string
    messages: unknown[]
    output_config: { effort: ClaudeEffort }
    fallbacks?: 'default'
  }
}

export function buildAnthropicRequest(params: {
  requestedModel: string | undefined
  system: string
  messages: unknown[]
  maxTokens: number
}): AnthropicRequest {
  const model = resolveClaudeModel(params.requestedModel)
  const serverFallback = model !== CLAUDE_MODELS.light
  return {
    headers: serverFallback ? { 'anthropic-beta': SERVER_FALLBACK_BETA } : {},
    body: {
      model,
      max_tokens: clampMaxTokens(params.maxTokens),
      system: params.system,
      messages: params.messages,
      output_config: { effort: effortFor(model) },
      ...(serverFallback ? { fallbacks: 'default' as const } : {}),
    },
  }
}

export type AnthropicResponse = {
  stop_reason?: string | null
  content?: ReadonlyArray<{ type: string; text?: string }>
}

/**
 * The answer text of a Messages response. Thinking and fallback blocks are
 * skipped; a refusal, or a reply cut off before any text, is an error rather
 * than an empty answer that would read as "the model had nothing to say".
 */
export function readAnthropicText(data: AnthropicResponse): string {
  if (data.stop_reason === 'refusal') throw new Error('upstream_refusal')
  const text = (data.content ?? [])
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text as string)
    .join('')
  if (!text.trim()) throw new Error(data.stop_reason === 'max_tokens' ? 'upstream_truncated' : 'upstream_empty')
  return text
}
