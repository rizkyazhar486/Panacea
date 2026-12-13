import type { Patient, VitalSign } from '../types'

/** The fields of a result line that the prompt shows. */
export type AiResultLine = { name: string; value: string; unit?: string; flag?: string }

/**
 * Patient context for prompts that leave Panacea for an external model.
 *
 * Only what the model needs to reason clinically goes out: sex, age, age
 * group, body size, conditions, allergies, risk flags, vitals and recent
 * results. Direct identifiers (name, medical record number, date of birth)
 * never do. UU PDP 27/2022 asks for data minimisation, and the server's
 * egress guard rejects any prompt carrying an MRN, so a context that named
 * the record number was refused outright.
 */
export type AiPatientContextInput = {
  patient: Pick<Patient, 'sex' | 'heightCm' | 'weightKg' | 'chronicConditions' | 'allergies' | 'riskFlags'>
  ageYears: number
  latestVitals?: VitalSign
  supportive: ReadonlyArray<AiResultLine>
}

export function ageGroup(age: number): string {
  if (age < 1) return 'infant (neonate/infant)'
  if (age < 5) return 'toddler'
  if (age < 12) return 'child'
  if (age < 18) return 'adolescent'
  if (age < 60) return 'adult'
  return 'elderly (geriatric)'
}

export function sexLabel(sex: Patient['sex']): 'Male' | 'Female' {
  return sex === 'L' ? 'Male' : 'Female'
}

function supportiveLine(results: ReadonlyArray<AiResultLine>): string {
  return results
    .slice(0, 8)
    .map((s) => `${s.name} ${s.value}${s.unit ?? ''}${s.flag && s.flag !== 'normal' ? ` (${s.flag})` : ''}`)
    .join('; ')
}

/** The EMR/chat context block: no name, MRN or date of birth. */
export function buildAiPatientContext({ patient: p, ageYears, latestVitals: v, supportive }: AiPatientContextInput): string {
  const lines = [
    `PATIENT CONTEXT (same patient throughout; identifiers withheld):`,
    `- ${sexLabel(p.sex)} | Age ${ageYears} yr (${ageGroup(ageYears)})`,
    `- MUST adapt the style & content of questions to this age group (e.g. a child's history is taken from a parent/guardian, with growth/development & immunization considerations; for the elderly, watch for polypharmacy, falls, cognitive function & independence). Use age-appropriate language.`,
    `- Height ${p.heightCm} cm, Weight ${p.weightKg} kg`,
    `- Chronic conditions: ${p.chronicConditions.join(', ') || '-'}`,
    `- Allergies: ${p.allergies.join(', ') || '-'}`,
    `- Risk flags: ${p.riskFlags.join(', ') || '-'}`,
  ]
  if (v) {
    lines.push(
      `- Latest vitals: BP ${v.systolic}/${v.diastolic} mmHg, HR ${v.heartRate}/min, RR ${v.respRate}/min, T ${v.tempC}°C, SpO2 ${v.spo2}%${
        v.glucose ? `, glucose ${v.glucose} mg/dL` : ''
      }`,
    )
  }
  if (supportive.length) lines.push(`- Latest supporting results: ${supportiveLine(supportive)}`)
  return lines.join('\n')
}

/** The one-paragraph context for the dashboard insight: same rule, no identifiers. */
export function buildAiInsightContext({ patient: p, ageYears, vitalsLine, supportive }: Omit<AiPatientContextInput, 'latestVitals'> & { vitalsLine: string }): string {
  const labs = supportive.length ? supportiveLine(supportive) : 'no supportive results recorded yet'
  return `Patient: ${sexLabel(p.sex).toLowerCase()}, ${ageYears} years old. Chronic conditions: ${p.chronicConditions.join(', ') || '-'}. Allergies: ${p.allergies.join(', ') || '-'}.\nLatest vital signs: ${vitalsLine}.\nLatest supportive results: ${labs}.`
}
