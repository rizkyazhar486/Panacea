// AI answers stay instant for patients (owner decision, 2026-12-22), so the education label must always be there:
// added by code, never left to the model.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CONSULT_EDUCATION_LABEL, withConsultEducationLabel } from '../../server/src/domains/ai/consultEducationLabel.ts'
import { AI_EDUCATION_LABEL, fileAnalysisMessage } from '../../src/lib/governance/aiUploadLabel.ts'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

test('the label says it is not a diagnosis and sends the reader to a doctor', () => {
  assert.match(CONSULT_EDUCATION_LABEL, /bukan diagnosis/); assert.match(CONSULT_EDUCATION_LABEL, /ke dokter/); assert.match(CONSULT_EDUCATION_LABEL, /IGD/)
  assert.match(AI_EDUCATION_LABEL, /not a diagnosis/); assert.match(AI_EDUCATION_LABEL, /See a doctor/)
})

test('a consult report always opens with the label, once', () => {
  const once = withConsultEducationLabel('**Analisis** sintetis')
  assert.ok(once.startsWith(CONSULT_EDUCATION_LABEL)); assert.ok(once.endsWith('**Analisis** sintetis'))
  assert.equal(withConsultEducationLabel(once), once)
  assert.equal(withConsultEducationLabel(''), '')
})

test('the server labels both the new and the replayed answer', () => {
  const consult = read('server/src/ai.ts').split('export async function aiConsult(')[1].split('\nexport ')[0]
  assert.equal(consult.split('text: withConsultEducationLabel(').length - 1, 2)
  assert.doesNotMatch(consult, /res\.json\(\{ text,/)
})

test('file analysis and every AI bubble carry the label', () => {
  assert.ok(fileAnalysisMessage('sintetis').includes(AI_EDUCATION_LABEL))
  const chat = read('src/pages/clinical/Chatbot.tsx')
  assert.match(chat, /addAnswer\(scope, fileAnalysisMessage\(r\.text\)\)/)
  assert.match(chat, /data-ai-education-label="v1">\{AI_EDUCATION_LABEL\}/)
})
