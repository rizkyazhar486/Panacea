// The direct Anthropic path answers with the current Claude models (Opus 5.5
// for clinical reasoning and images, Sonnet 5.5 for the rest) and shapes each
// request the way those models need it: room for adaptive thinking, explicit
// effort, server-side fallback on a safety decline, and a refusal read as an
// error rather than an empty answer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ACCEPTED_CLAUDE_MODEL_IDS,
  CLAUDE_MODELS,
  MAX_MAX_TOKENS,
  MIN_MAX_TOKENS,
  SERVER_FALLBACK_BETA,
  buildAnthropicRequest,
  clampMaxTokens,
  readAnthropicText,
  resolveClaudeModel,
} from '../../server/src/domains/ai/anthropicModels.ts'

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('current IDs pass through and older IDs map to the current model of the same tier', () => {
  assert.deepEqual({ ...CLAUDE_MODELS }, { reasoning: 'claude-opus-5-5', standard: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' })
  for (const id of Object.values(CLAUDE_MODELS)) assert.equal(resolveClaudeModel(id), id)
  assert.equal(resolveClaudeModel('claude-opus-4-8'), 'claude-opus-5-5')
  assert.equal(resolveClaudeModel('claude-sonnet-4-6'), 'claude-sonnet-5-5')
  assert.equal(resolveClaudeModel('claude-haiku-4-5-20251001'), 'claude-haiku-5-5')
  assert.equal(resolveClaudeModel(undefined), 'claude-sonnet-5-5')
  assert.equal(resolveClaudeModel('gpt-whatever'), 'claude-sonnet-5-5')
  for (const id of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-4-8', 'claude-sonnet-4-6', 'claude-haiku-4-5-20251001']) {
    assert.ok(ACCEPTED_CLAUDE_MODEL_IDS.has(id), id)
  }
  assert.ok(!ACCEPTED_CLAUDE_MODEL_IDS.has('claude-opus-5-5-20260401'), 'date-suffixed IDs are not current IDs')
})

test('max_tokens leaves room for adaptive thinking and stays non-streaming sized', () => {
  assert.equal(clampMaxTokens(400), MIN_MAX_TOKENS)
  assert.equal(clampMaxTokens(9000), 9000)
  assert.equal(clampMaxTokens(500_000), MAX_MAX_TOKENS)
  assert.equal(clampMaxTokens(Number.NaN), MIN_MAX_TOKENS)
})

test('Opus and Sonnet requests set effort and opt into the server-side fallback', () => {
  const opus = buildAnthropicRequest({ requestedModel: 'claude-opus-4-8', system: 's', messages: [], maxTokens: 2600 })
  assert.equal(opus.body.model, 'claude-opus-5-5')
  assert.deepEqual(opus.body.output_config, { effort: 'high' })
  assert.equal(opus.body.fallbacks, 'default')
  assert.deepEqual(opus.headers, { 'anthropic-beta': SERVER_FALLBACK_BETA })
  assert.equal(SERVER_FALLBACK_BETA, 'server-side-fallback-2026-07-01')

  const sonnet = buildAnthropicRequest({ requestedModel: undefined, system: 's', messages: [], maxTokens: 500 })
  assert.equal(sonnet.body.model, 'claude-sonnet-5-5')
  assert.deepEqual(sonnet.body.output_config, { effort: 'medium' })
  assert.equal(sonnet.body.fallbacks, 'default')
})

test('Haiku requests never send fallbacks, which Haiku 5.5 does not support', () => {
  const haiku = buildAnthropicRequest({ requestedModel: 'claude-haiku-5-5', system: 's', messages: [], maxTokens: 500 })
  assert.equal(haiku.body.model, 'claude-haiku-5-5')
  assert.ok(!('fallbacks' in haiku.body))
  assert.deepEqual(haiku.headers, {})
})

test('no request field that the current models reject is sent', () => {
  const { body } = buildAnthropicRequest({ requestedModel: 'claude-opus-5-5', system: 's', messages: [], maxTokens: 1000 })
  for (const banned of ['thinking', 'temperature', 'top_p', 'top_k', 'tool_choice']) {
    assert.ok(!(banned in body), `${banned} would be rejected by Opus 5.5`)
  }
})

test('reading a response skips thinking and fallback blocks and refuses refusals', () => {
  assert.equal(readAnthropicText({
    stop_reason: 'end_turn',
    content: [{ type: 'thinking', text: '' }, { type: 'fallback' }, { type: 'text', text: 'Dipikirkan ' }, { type: 'text', text: 'pneumonia.' }],
  }), 'Dipikirkan pneumonia.')
  assert.throws(() => readAnthropicText({ stop_reason: 'refusal', content: [] }), /upstream_refusal/)
  assert.throws(() => readAnthropicText({ stop_reason: 'max_tokens', content: [{ type: 'thinking', text: '' }] }), /upstream_truncated/)
  assert.throws(() => readAnthropicText({ stop_reason: 'end_turn', content: [] }), /upstream_empty/)
})

test('the server and app name only current models, through the catalog', () => {
  const ai = read('server/src/ai.ts')
  assert.match(ai, /buildAnthropicRequest\(\{ requestedModel: model, system, messages, maxTokens \}\)/)
  assert.match(ai, /return readAnthropicText\(/)
  assert.doesNotMatch(ai, /ALLOWED_MODELS/)
  for (const file of ['server/src/ai.ts', 'server/src/aiRequestPolicy.ts', 'server/src/domains/clinical-records/codemaxDoctorSdkRuntime.ts', 'src/lib/ai.ts', 'src/lib/store.tsx', 'src/lib/evidence.ts', 'src/pages/dashboard/Dashboard.tsx']) {
    assert.doesNotMatch(read(file), /claude-(?:opus-4-8|sonnet-4-6|haiku-4-5)/, `${file} still names an older model`)
  }
  assert.match(read('server/src/aiRequestPolicy.ts'), /const ALLOWED_REQUEST_MODELS = ACCEPTED_CLAUDE_MODEL_IDS/)
})
