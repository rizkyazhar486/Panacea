import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SKDI_DISEASE_LIST } from '../../src/lib/skdiDiseaseList.ts'
import {
  SKDI_ALL_SYSTEMS,
  SKDI_TOTAL_DISEASE_COUNT,
  searchSkdiDiseases,
  simulateSkdiDisease,
} from '../../src/domains/body-exposure/engine/skdiUniversalDiseaseSimulator.ts'
import {
  clearBodyToEmrHandoff,
  extractEmrPatientToBodyTwin,
  formatBodyHandoffForEmrDraft,
  publishBodyToEmrHandoff,
  readBodyToEmrHandoff,
} from '../../src/domains/body-exposure/engine/bodyDigitalTwinEmrBus.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))

// 1. All 732 official SKDI diseases indexed and deterministically simulatable with finite physiology & CAD/CAE telemetry
assert.ok(SKDI_TOTAL_DISEASE_COUNT >= 700, `Expected >= 700 SKDI diseases, got ${SKDI_TOTAL_DISEASE_COUNT}`)
assert.equal(SKDI_ALL_SYSTEMS.length, 13)
for (const entry of SKDI_DISEASE_LIST) {
  const sim = simulateSkdiDisease({ disease: entry, severity01: 0.65 })
  assert.ok(Number.isFinite(sim.simOutput.cardiacOutput) && sim.simOutput.cardiacOutput > 0, `Invalid CO for ${entry.disease}`)
  assert.ok(Number.isFinite(sim.simOutput.sao2) && sim.simOutput.sao2 > 0, `Invalid SaO2 for ${entry.disease}`)
  assert.ok(sim.cascade.molecule.length > 5 && sim.cascade.ecosystemDriver.length > 5)
  assert.ok(sim.cadCae.lumbarL4L5CompressionN > 0)
}

// 2. Search across diverse clinical conditions works instantly
assert.ok(searchSkdiDiseases('asma').length >= 1)
assert.ok(searchSkdiDiseases('dengue').length >= 1)
assert.ok(searchSkdiDiseases('infark').length >= 1)
assert.ok(searchSkdiDiseases('malaria').length >= 1)
assert.ok(searchSkdiDiseases('stroke').length >= 1)

// 3. Severity scaling & user override precedence
const asthma = searchSkdiDiseases('asma')[0]!
const mild = simulateSkdiDisease({ disease: asthma, severity01: 0.1 })
const severe = simulateSkdiDisease({ disease: asthma, severity01: 0.9 })
assert.ok(severe.simInput.deadSpaceFraction > mild.simInput.deadSpaceFraction)
const overridden = simulateSkdiDisease({ disease: asthma, severity01: 0.9, overrides: { heartRate: 138 } })
assert.equal(overridden.simInput.heartRate, 138, 'User editable vital override must always win')

// 4. Bidirectional Body <-> Digital Twin <-> CAD/CAE <-> AI EMR bus (zero localStorage, strict unverified draft boundary)
const extracted = extractEmrPatientToBodyTwin(
  {
    id: 'p1', name: 'Pasien Uji', sex: 'L', dob: '1988-05-10', mrn: 'MRN-1',
    heightCm: 172, weightKg: 78, allergies: [], chronicConditions: ['Hipertensi'], riskFlags: [], avatarColor: '#00bf63',
  },
  [{ id: 'v1', takenAt: '2026-11-28T09:00:00Z', systolic: 152, diastolic: 94, heartRate: 96, respRate: 20, tempC: 37.2, spo2: 92 }],
  undefined,
)
assert.equal(extracted.weightKg, 78)
assert.equal(extracted.suggestedSimPatch.heartRate, 96)
assert.equal(extracted.suggestedSimPatch.respRate, 20)
assert.ok((extracted.suggestedSimPatch.svr ?? 1) > 1.1, 'Hypertensive BP must pull elevated SVR into Body Twin')

publishBodyToEmrHandoff({
  id: 'h1',
  createdAt: '2026-11-28T14:00:00Z',
  origin: 'body-twin-sandbox',
  clinicallyReviewed: false,
  requiresClinicianVerification: true,
  selectedSystem: asthma.system,
  selectedDiseaseName: asthma.disease,
  skdiCompetencyLevel: asthma.level,
  severityPct: 80,
  multiscaleSummary: `${severe.cascade.molecule} -> ${severe.cascade.organ}`,
  simInput: severe.simInput,
  simOutput: severe.simOutput,
  cadCae: severe.cadCae,
  environment: { altitudeM: 0, ambientTempC: 24, pm25UgM3: 120 },
})
const received = readBodyToEmrHandoff()
assert.ok(received && received.clinicallyReviewed === false && received.requiresClinicianVerification === true)
const draftText = formatBodyHandoffForEmrDraft(received)
assert.ok(draftText.vitalsNote.includes('clinician verification required'))
assert.ok(draftText.perSystem.includes('CAD/CAE Telemetry'))
clearBodyToEmrHandoff()
assert.equal(readBodyToEmrHandoff(), null)

// 5. Privacy & safety boundary checks on bus and EMR receiver
const busSrc = readFileSync(join(root, 'src/domains/body-exposure/engine/bodyDigitalTwinEmrBus.ts'), 'utf8')
const emrSrc = readFileSync(join(root, 'src/pages/clinical/EMR.tsx'), 'utf8')
assert.ok(!/localStorage|sessionStorage|indexedDB/i.test(busSrc), 'Body-EMR bus must stay in-memory without raw browser storage')
assert.ok(emrSrc.includes('data-emr-body-twin-handoff="v1"'), 'AI EMR must mount Body Twin & CAD/CAE handoff receiver')

console.log(`body-skdi-732-and-emr-twin-bridge: PASS (${SKDI_TOTAL_DISEASE_COUNT} diseases + bidirectional Body/Twin/CAD-CAE/EMR bus)`)
