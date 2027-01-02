// The order screen must send the medicine and what the doctor stated, preselect nothing,
// and drop a statement as soon as the patient, the medicine or the allergy list changes.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  EMPTY_ORDER_ALLERGY, orderAllergyFields, orderAllergyQuestion, orderRefusalText, withMedicine, withRefusal, withReported,
} from '../../src/domains/clinical/orderAllergy.ts'

assert.equal(orderAllergyFields(EMPTY_ORDER_ALLERGY).allergyStatement, undefined, 'an untouched form states nothing')
assert.equal(orderAllergyQuestion(EMPTY_ORDER_ALLERGY), 'none')

let s = withMedicine(EMPTY_ORDER_ALLERGY, ' cefadroxil ')
s = withRefusal(s, 'allergy_review_required', ['Amoxicillin'])
assert.equal(orderAllergyQuestion(s), 'review')
s = { ...s, statement: 'reviewed' }
assert.deepEqual(orderAllergyFields(s), {
  medicationGeneric: 'cefadroxil', patientAllergies: [], allergyStatement: 'reviewed', allergyNote: undefined, repeatReviewed: false,
})
assert.equal(withRefusal(s, 'repeat_medication_review_required', ['Amoxicillin']).statement, 'reviewed', 'same list keeps the statement')
assert.equal(withRefusal(s, 'allergy_review_required', ['Amoxicillin', 'Aspirin']).statement, '', 'a longer list has to be read again')
assert.equal(withMedicine(s, 'ceftriaxone').statement, '', 'another medicine drops the statement')
assert.equal(withReported(s, 'latex').statement, '', 'a newly reported allergy drops the statement')
assert.deepEqual(orderAllergyFields(withReported(s, ' latex, , aspirin ')).patientAllergies, ['latex', 'aspirin'])
const matched = withRefusal(s, 'medication_allergy_contraindication', ['x'])
assert.equal(orderAllergyQuestion(matched), 'override', 'the treating doctor can decide')
assert.equal(matched.statement, '', 'the override is never preselected')
assert.equal(withMedicine({ ...matched, statement: 'doctor-override', note: 'why' }, 'ibuprofen').note, '', 'a reason never follows to another medicine')
assert.match(orderRefusalText('allergy_status_unknown'), /No allergy information is on record/)

const hub = readFileSync('src/pages/clinical/ServiceOrchestrationHub.tsx', 'utf8')
assert.ok(hub.includes("orderType === 'pharmacy' ? orderAllergyFields(orderAllergy)"), 'the medicine must be in the request')
assert.match(hub, /setOrderPatientId\(e\.target\.value\); setOrderAllergy\(EMPTY_ORDER_ALLERGY\)/, 'another patient starts from nothing')
assert.ok(!hub.includes('allergen conflicts are rejected'), 'the page must not promise more than the check does')

console.log('order-allergy-screen OK')
