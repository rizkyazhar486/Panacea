import {
  orderAllergyQuestion,
  withMedicine,
  withReported,
  type AllergyStatement,
  type OrderAllergyState,
} from '../../domains/clinical/orderAllergy'

const FIELD = 'mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white'
const CHOICE = 'flex min-h-[44px] items-center gap-2 text-sm'

/** Medicine name and allergy step for a medication order. The server's answer decides which question shows. */
export function OrderAllergyPanel({ state, onChange }: { state: OrderAllergyState; onChange: (next: OrderAllergyState) => void }) {
  const question = orderAllergyQuestion(state)
  const known = state.refusal?.known ?? []
  const choose = (statement: AllergyStatement | '') => onChange({ ...state, statement })
  return (
    <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-50 p-3.5 text-amber-950 dark:bg-amber-950/50 dark:text-amber-100" role="group" aria-label="Medicine and allergy check">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-bold">
          Medicine (generic name)
          <input type="text" value={state.medicine} onChange={(e) => onChange(withMedicine(state, e.target.value))} className={FIELD} />
        </label>
        <label className="block text-xs font-bold">
          Allergies the patient told you (separate with commas)
          <input type="text" value={state.reported} onChange={(e) => onChange(withReported(state, e.target.value))} className={FIELD} />
        </label>
      </div>
      <p className="text-xs">
        The server compares names only and does not know drug classes, so a medicine from the same class as a recorded allergy is yours to judge.
      </p>
      {known.length > 0 && (
        <p className="text-sm font-bold" role="alert">Known allergies: {known.join(', ')}</p>
      )}
      {question === 'review' && (
        <label className={CHOICE}>
          <input type="checkbox" checked={state.statement === 'reviewed'} onChange={(e) => choose(e.target.checked ? 'reviewed' : '')} />
          <span>I checked these allergies and this medicine can be given</span>
        </label>
      )}
      {question === 'override' && (
        <div>
          <label className={CHOICE}>
            <input type="checkbox" checked={state.statement === 'doctor-override'} onChange={(e) => choose(e.target.checked ? 'doctor-override' : '')} />
            <span>I examined this patient, I know this allergy is on record, and I still want to give this medicine</span>
          </label>
          {state.statement === 'doctor-override' && (
            <label className="block text-xs font-bold">
              Why this patient should still have it
              <input type="text" value={state.note} onChange={(e) => onChange({ ...state, note: e.target.value })} className={FIELD} />
            </label>
          )}
        </div>
      )}
      {question === 'unknown' && (
        <fieldset>
          <legend className="text-sm font-bold">What is known about this patient’s allergies?</legend>
          <label className={CHOICE}>
            <input type="radio" name="order-allergy" checked={state.statement === 'asked-none-known'} onChange={() => choose('asked-none-known')} />
            <span>I asked, and there are no known allergies</span>
          </label>
          <label className={CHOICE}>
            <input type="radio" name="order-allergy" checked={state.statement === 'emergency-not-assessed'} onChange={() => choose('emergency-not-assessed')} />
            <span>Emergency, and the allergies could not be asked</span>
          </label>
          {state.statement === 'emergency-not-assessed' && (
            <label className="block text-xs font-bold">
              Why they could not be asked
              <input type="text" value={state.note} onChange={(e) => onChange({ ...state, note: e.target.value })} className={FIELD} />
            </label>
          )}
        </fieldset>
      )}
      {question === 'repeat' && (
        <label className={CHOICE}>
          <input type="checkbox" checked={state.repeatReviewed} onChange={(e) => onChange({ ...state, repeatReviewed: e.target.checked })} />
          <span>I know this patient already received it in this visit, and I want to order it again</span>
        </label>
      )}
    </div>
  )
}
