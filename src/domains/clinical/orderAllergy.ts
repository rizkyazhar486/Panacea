/** Pure logic of the allergy step on the medication order form. The server decides; this only words it. */

export type AllergyStatement = 'reviewed' | 'asked-none-known' | 'emergency-not-assessed' | 'doctor-override'

export interface OrderAllergyState {
  readonly medicine: string
  /** What the doctor just heard from the patient, comma separated. Added to the record's list for this order. */
  readonly reported: string
  readonly statement: AllergyStatement | ''
  readonly note: string
  readonly repeatReviewed: boolean
  /** The server's last refusal code and the allergies it knows, or null before the first try. */
  readonly refusal: { readonly code: string; readonly known: readonly string[] } | null
}

/** Nothing is preselected: an untouched form states nothing about the patient's allergies. */
export const EMPTY_ORDER_ALLERGY: OrderAllergyState = {
  medicine: '', reported: '', statement: '', note: '', repeatReviewed: false, refusal: null,
}

/** A statement belongs to one patient and one medicine. Changing either drops it. */
export function withMedicine(state: OrderAllergyState, medicine: string): OrderAllergyState {
  return { ...EMPTY_ORDER_ALLERGY, medicine, reported: state.reported }
}

/** Newly reported allergies change what the doctor has to look at, so the statement is dropped too. */
export function withReported(state: OrderAllergyState, reported: string): OrderAllergyState {
  return { ...state, reported, statement: '', refusal: null }
}

export function withRefusal(state: OrderAllergyState, code: string, known: readonly string[]): OrderAllergyState {
  const listChanged = known.join('|') !== (state.refusal?.known ?? []).join('|')
  return { ...state, refusal: { code, known }, statement: listChanged ? '' : state.statement }
}

export function orderAllergyFields(state: OrderAllergyState): Record<string, unknown> {
  return {
    medicationGeneric: state.medicine.trim(),
    patientAllergies: state.reported.split(',').map((a) => a.trim()).filter(Boolean),
    allergyStatement: state.statement || undefined,
    allergyNote: state.note.trim() || undefined,
    repeatReviewed: state.repeatReviewed,
  }
}

/** Which question the form shows, from what the server answered. */
export function orderAllergyQuestion(state: OrderAllergyState): 'none' | 'review' | 'unknown' | 'repeat' | 'override' {
  switch (state.refusal?.code) {
    case 'allergy_review_required': return 'review'
    case 'allergy_status_unknown':
    case 'emergency_reason_required': return 'unknown'
    case 'repeat_medication_review_required': return 'repeat'
    case 'medication_allergy_contraindication':
    case 'override_reason_required': return 'override'
    default: return 'none'
  }
}

export function orderRefusalText(code: string): string {
  switch (code) {
    case 'medication_name_required': return 'Order not sent. Enter the generic name of the medicine.'
    case 'allergy_review_required': return 'Order not sent yet. This patient has allergies on record. Check them below.'
    case 'allergy_status_unknown': return 'Order not sent yet. No allergy information is on record for this patient. Answer the question below.'
    case 'emergency_reason_required': return 'Order not sent yet. Write why the allergies could not be asked.'
    case 'medication_allergy_contraindication': return 'Order not sent. This medicine is on the patient’s allergy list. The treating doctor decides below.'
    case 'override_reason_required': return 'Order not sent yet. Write why this patient should still have it.'
    case 'therapeutic_duplication_blocked': return 'Order refused. The same medicine is already waiting for this patient in this visit.'
    case 'repeat_medication_review_required': return 'Order not sent yet. This patient already received this medicine in this visit.'
    default: return `Order blocked: ${code}`
  }
}
