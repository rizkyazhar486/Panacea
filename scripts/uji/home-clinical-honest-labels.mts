/**
 * Labels on Home and Clinical must match what the linked page does.
 *
 * Found on main: Home printed "LIVE" and "Recorded" on signals that had no
 * record at all, Clinical promised "Live triage routing" on a link that opens
 * the emergency card (which says it does not replace triage) and "Review &
 * sign" on a checklist that has no signature, and Claim Shield opened on an
 * invented ICU patient without saying so.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const railProblems = (source: string) => [
  /['"]LIVE['"]|live instruments/i.test(source) && 'a stored reading is called live',
  !/value == null \? 'No data yet' : 'Recorded'/.test(source) && 'an empty signal is called recorded',
].filter(Boolean)

const clinicalProblems = (source: string) => [
  /Live triage routing/i.test(source) && 'the emergency card is sold as triage routing',
  /Review &amp; sign|Review & sign/.test(source) && 'the review checklist is sold as a signature',
  !/Planned: triage routing and low-bandwidth sync/.test(source) && 'unbuilt parts are not marked Planned',
].filter(Boolean)

const claimProblems = (source: string) => [
  !/isExampleCase && \(\s*<p data-claim-example/.test(source) && 'the example case is not labelled',
].filter(Boolean)

assert.deepEqual(railProblems(read('src/components/dashboard/HomeLiveWidgetRail.tsx')), [])
assert.deepEqual(clinicalProblems(read('src/pages/clinical/ClinicalHub.tsx')), [])
assert.deepEqual(claimProblems(read('src/components/clinical/ClinicalToClaimShieldWorkbench.tsx')), [])

// Why the wording may not drift back: the linked pages say it themselves.
assert.match(read('src/pages/clinical/EmergencyCard.tsx'), /Does not replace[^.]*institutional triage/)
assert.match(read('src/pages/clinical/DoctorReviewChecklist.tsx'), /There is no approve\/reject control on this page/)

// Negative controls: the old wording must fail.
assert.equal(railProblems(`{history.delta || 'LIVE'}<span>Recorded</span>`).length, 2)
assert.equal(clinicalProblems('Live triage routing &amp; escalation Review &amp; sign draft notes').length, 3)
assert.equal(claimProblems('<textarea value={note} />').length, 1)

console.log('home-clinical-honest-labels: PASS')
