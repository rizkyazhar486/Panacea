// Prompts that go to the external model carry clinical context, never the
// patient's direct identifiers (name, MRN, date of birth). The server's egress
// guard refuses any prompt with an MRN, so the old context (which named the
// MRN) was refused on every AI-EMR chat, draft and education call, and a
// context without the MRN would have sent the full name out instead.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { buildAiInsightContext, buildAiPatientContext } from '../../src/lib/governance/aiPatientContext.ts'
import { inspectExternalAiEgress } from '../../server/src/domains/security/clinicalAiEgressGuard.ts'

const ROOT = new URL('../../', import.meta.url).pathname

const patient = {
  id: 'p-1',
  name: 'Budi Santoso Wirawan',
  sex: 'L',
  dob: '1981-04-17',
  mrn: 'PMD-000486',
  heightCm: 170,
  weightKg: 68,
  chronicConditions: ['Hypertension'],
  allergies: ['Penicillin'],
  riskFlags: ['Smoker'],
}
const vitals = { id: 'v', takenAt: '2026-12-01T00:00:00Z', systolic: 150, diastolic: 95, heartRate: 88, respRate: 18, tempC: 36.8, spo2: 97 }
const supportive = [{ name: 'Creatinine', value: '1.4', unit: ' mg/dL', flag: 'high' }]

function assertNoIdentifiers(text) {
  for (const id of [patient.name, 'Budi', 'Santoso', patient.mrn, '000486', patient.dob, '1981']) {
    assert.ok(!text.includes(id), `identifier left in the prompt: ${id}`)
  }
  assert.doesNotMatch(text, /\bMRN\b|\bName:/)
}

test('EMR/chat context keeps clinical facts and drops name, MRN and date of birth', () => {
  const text = buildAiPatientContext({ patient, ageYears: 45, latestVitals: vitals, supportive })
  assertNoIdentifiers(text)
  for (const fact of ['Male', 'Age 45 yr (adult)', 'Height 170 cm, Weight 68 kg', 'Hypertension', 'Penicillin', 'Smoker', 'BP 150/95 mmHg', 'Creatinine 1.4 mg/dL (high)']) {
    assert.ok(text.includes(fact), `clinical fact missing: ${fact}`)
  }
})

test('dashboard insight context drops identifiers too', () => {
  const text = buildAiInsightContext({ patient, ageYears: 45, vitalsLine: 'BP 150/95 mmHg', supportive: [] })
  assertNoIdentifiers(text)
  assert.match(text, /^Patient: male, 45 years old\./)
  assert.match(text, /Latest supportive results: no supportive results recorded yet\./)
})

test('the new context passes the server egress guard', () => {
  const system = buildAiPatientContext({ patient, ageYears: 45, latestVitals: vitals, supportive })
  assert.deepEqual(inspectExternalAiEgress(system, [{ content: 'Chief complaint: headache' }]), { ok: true })
})

test('the old context, which named the MRN, is refused by the same guard', () => {
  const old = `PATIENT CONTEXT (continuous identity):\n- Name: ${patient.name} | Male | Age 45 yr (adult) | MRN ${patient.mrn}`
  const result = inspectExternalAiEgress(old, [{ content: 'hi' }])
  assert.equal(result.ok, false)
  assert.equal(result.error, 'clinical_egress_blocked')
  assert.deepEqual(result.categories, ['mrn_identifier'])
})

test('the AI prompt builders use the minimised context', () => {
  const ai = readFileSync(join(ROOT, 'src/lib/ai.ts'), 'utf8')
  const dashboard = readFileSync(join(ROOT, 'src/pages/dashboard/Dashboard.tsx'), 'utf8')
  assert.match(ai, /return buildAiPatientContext\(\{/)
  assert.match(dashboard, /const context = buildAiInsightContext\(\{/)
})

// Any file that sends to the AI endpoints must not template a patient's name,
// MRN or date of birth into a string.
function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) ? [path] : []
  })
}

const IDENTIFIER_IN_TEMPLATE = /\$\{\s*(?:p|patient|pasien|ctx\.patient|activePatient)\.(?:name|nama|mrn|dob)\b/

test('no AI caller templates a patient identifier into a string', () => {
  const callers = sourceFiles(join(ROOT, 'src')).filter((file) =>
    /api\.(?:aiMessages|aiConsult|aiVision)\(|buildAiPatientContext\(|buildAiInsightContext\(/.test(readFileSync(file, 'utf8')))
  assert.ok(callers.length >= 5, `expected the AI callers, found ${callers.length}`)
  const offenders = callers.flatMap((file) =>
    readFileSync(file, 'utf8').split('\n').flatMap((line, i) => {
      const rel = file.slice(ROOT.length)
      if (!IDENTIFIER_IN_TEMPLATE.test(line)) return []
      if ((LOCAL_ONLY[rel] ?? []).some((pattern) => pattern.test(line))) return []
      return [`${rel}:${i + 1}`]
    }))
  assert.deepEqual(offenders, [])
})

// Lines that name the patient in text that never leaves the device.
const LOCAL_ONLY = {
  // The anamnesis transcript download: built for simpanTeks, saved locally.
  'src/pages/clinical/Chatbot.tsx': [/let text = `Anamnesis Chat — \$\{activePatient\.name\}/, /void simpanTeks\(text, `chat-\$\{activePatient\.name\}/],
}

test('the local-only exemptions stay local', () => {
  const chatbot = readFileSync(join(ROOT, 'src/pages/clinical/Chatbot.tsx'), 'utf8')
  const start = chatbot.indexOf('let text = `Anamnesis Chat')
  const block = chatbot.slice(start, chatbot.indexOf('void simpanTeks(text', start) + 200)
  assert.ok(start > 0, 'transcript export moved; recheck the exemption')
  assert.doesNotMatch(block, /api\.ai|aiMessages|aiConsult|sendChat\(/, 'the named transcript must not reach the model')
})

test('the caller check catches a templated identifier', () => {
  assert.match('`Patient: ${patient.name}, male`', IDENTIFIER_IN_TEMPLATE)
  assert.match('`- Name: ${p.name} | MRN ${p.mrn}`', IDENTIFIER_IN_TEMPLATE)
  assert.doesNotMatch('`${s.name} ${s.value}`', IDENTIFIER_IN_TEMPLATE)
})
