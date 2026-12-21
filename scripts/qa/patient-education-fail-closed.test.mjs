import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ai = readFileSync('src/lib/ai.ts', 'utf8')
const patientEducation = readFileSync('src/pages/medstudy/PatientEducation.tsx', 'utf8')
const emr = readFileSync('src/pages/clinical/EMR.tsx', 'utf8')

test('generateEducation fails closed instead of returning generic demo medical advice', () => {
  assert.doesNotMatch(ai, /function\s+demoEducation\b/)
  assert.doesNotMatch(ai, /return\s+demoEducation\(/)
  assert.match(ai, /throw new Error\('ai_education_unavailable'\)/)
  assert.match(ai, /throw new Error\('ai_education_invalid_response'\)/)
})

test('PatientEducation surfaces failures and does not claim external email delivery', () => {
  assert.match(patientEducation, /try\s*\{\s*const vitals = state\.vitals\[pid\]/)
  assert.match(patientEducation, /No generic template was saved/)
  assert.match(patientEducation, /no external email was sent/)
  assert.doesNotMatch(patientEducation, /has been sent to this email address/)
})

test('EMR EducationCard fails closed and uses high-contrast white text on dark gradient', () => {
  assert.match(emr, /No generic template was saved/)
  assert.match(emr, /text-white\/80\">Patient Education/)
  assert.match(emr, /text-white\/95\">\{sheet\.ringkas\}/)
})
