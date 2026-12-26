# Lab result & referral API contract (Alpha B2–B9)

Backend is the source of truth. The UI must not keep clinical state in `localStorage`.
Code: `server/src/modules/labResults/` (domain → service → http). Tests: `server/uji/hasilLab.uji.ts`.
This is a **workflow control**, not a clinical judgement. Values are stored exactly as recorded and are never interpreted by the server.

## Roles (mapped from the effective server role)
| Server role | Actor | Notes |
|---|---|---|
| `dokter` with verified STR | `clinician` (authorized) | an unverified `dokter` is treated as `pasien` by `requireAuth` |
| `admin`, owner | `admin` | cannot review (`reviewed`), cannot close a referral |
| `pasien` | `patient` | reads only own/linked patient ids |
| `kontributor`, `verifikator` | none → 403 | |

## Result lifecycle
`received → pending_review → reviewed → communicated → closed` (one step forward only).
- `reviewed`: authorized clinician only. `communicated`: needs `communication {channel, note}` (`in-person|phone|portal-message|letter`).
- `closed`: person (clinician/nurse), never the system.
- Reading never changes status ("viewed ≠ done").
- Screens: `src/pages/clinical/LabResultReview.tsx` (results) and `src/domains/referrals/` (referrals, on the Patients page for clinicians and the Lab desk for nurses). `scripts/uji/clinical-referrals.mts` sends every step the referral screen offers through these server rules.
- Every transition appends a hash-chained audit entry `{seq, actorId, role, at, from, to, prevHash, hash}`; a tampered trail makes the record fail closed (`trail-corrupt`).

- A person (lab, nurse, clinician) may flag a result critical with a stated `basis`; the server never infers it from the value and the flag cannot be removed. An authorized clinician records what was done with `critical-action`, in any open status, at the moment it is done. It is stored once with the server time and never overwritten. The status does not change: the result stops blocking the close of a visit but stays open until it is reviewed, communicated and closed. Only an authorized clinician closes a critical result, and it needs an action, recorded before or sent as `criticalAction` with the close; sending a second one is refused (`not-allowed-step`).

## Referral lifecycle (separate)
`requested → accepted → scheduled → completed → result_returned → closed`, with a terminal `cancelled` exit.
- Not terminal: `declined`, `facility_unavailable`, `patient_refused`. Each goes back to `requested` (redirect or change of mind, needs `closeReason`, optional new `toFacility`; the failed attempt is kept in `attempts`) or to `closed_without_transfer`, which needs `alternativePlan` and `followUp` and is never counted as a completed referral.
- `patient_refused` needs the full `refusal` record (what was declined, information given, reasons, questions, comprehension, alternatives, recommendation, safety net, follow-up, and the examiner's four-part capacity statement). If any ability is not intact the server answers `capacity-not-established`; use `capacity_review`.
- `urgency: urgent|emergency` or `transfer: true`: `accepted` needs `acceptance {acceptedBy, channel}`; `completed` needs `handover` (SBAR and `receivedBy`); a transfer also needs `consent` of `consented` or `emergency-basis`. Referrals created without these fields behave as before.
- Create: authorized clinician. `declined`/`cancelled` need `closeReason`. Cancelling an urgent, emergency or patient-transfer referral also needs an authorized clinician plus `alternativePlan` and `followUp`, because it removes the referral from the open list.
- `result_returned`: needs `resultId` of a lab result of the same patient, or `returnNote` for non-lab referrals.
- `closed`: authorized clinician; a linked result must still match its id, patient and tenant, and its intact audit trail must end in `closed`. A `closed` label alone is insufficient; invalid linked evidence returns `linked-result-invalid` without changing the referral or audit trail.

## Endpoints (all require auth)
| Method & path | Body / query | Success |
|---|---|---|
| `POST /api/lab-results` | `{patientId, source: 'lab-intake'\|'manual-entry', item: {name, value\|valueText, unit?, referenceRange?, collectedAt}}` | 201 record |
| `GET /api/lab-results?patientId=` | | `{results}` (scoped to the caller) |
| `GET /api/lab-results/:id` | | record (404 if no access) |
| `POST /api/lab-results/:id/advance` | `{to, expectedStatus?, communication?, criticalAction?}` | record |
| `GET /api/lab-results/metrics?dueHours=` | | `{total, byStatus, closed, closureRate\|null, oldestOpenHours\|null, overdue\|null, corrupt}` (staff only) |
| `POST /api/lab-results/:id/critical` | `{basis}` | record |
| `POST /api/lab-results/:id/critical-action` | `{note}` | record |
| `POST /api/referrals` | `{patientId, kind: 'lab'\|'specialist'\|'imaging'\|'other', reason, toFacility, urgency?, transfer?, consent?}` | 201 record |
| `GET /api/referrals?patientId=`, `GET /api/referrals/:id` | | |
| `POST /api/referrals/:id/advance` | `{to, expectedStatus?, resultId?, returnNote?, closeReason?, consent?, acceptance?, handover?, refusal?, toFacility?, alternativePlan?, followUp?}` | record |

Errors: 400 `invalid-input|evidence-required|invalid-timestamp|unknown-status`, 403 `forbidden|role-not-permitted|clinician-not-authorized|system-cannot-record|tenant-mismatch`, 404 `not-found`, 409 `not-allowed-step|stale-status|time-before-last-entry`, 422 `linked-result-invalid`, 500 `trail-corrupt`.
`closureRate`, `oldestOpenHours` and `overdue` are `null` (not measured) when there is no denominator, no open result, or no `dueHours` from the caller; the server never invents a threshold.

## Safety events and closing an encounter
Code: `server/src/modules/clinicalSafety/`. Tests: `server/uji/clinicalSafety*.uji.ts`.
- **Disposition policy** `disposition-1`: escalation is required when E or R or not C or not F or U or not M. Unanswered or unknown counts as escalation (level 2 or higher). The answers give the lowest level a person may record; they can raise it, not lower it. No AI and no vital-sign threshold is involved.
- **Event lifecycle**: `open → acknowledged → acting → resolved`. Acknowledging is not acting. `resolved` needs a recorded action, a note that the patient was informed or could not be reached, and an outcome; "referred" and "transferred" need a referral with a recorded handover. `dismissed` needs rationale, evidence and a plan; from level 3 a different clinician confirms it.
- **Reporting**: a care-team clinician, or a nurse or lab staff member for an assigned patient, with no monitoring plan needed. The 201 answer carries `alerted`, the number of clinicians sent an in-app alert, not the number who read it. `0` for a report without an owner is audited as `no_clinician_to_alert`, and the staff screen then tells the reporter to call someone. Nurses cannot act on, resolve or set aside a report.
- **No invented deadlines**: `due` exists only if a person sets it with its `basis`. Missing owner, due time and patient information are listed in `missing`.
- **Closing** (`POST /api/clinical/encounter/close`): 409 `unresolved_safety_obligations` while a level 3-4 event, an urgent referral not handed over, a critical result without action or a pending capacity review is open. 409 `carry_forward_required` for other open items until `carryForward {ids, responsibleId, followUp}` names them. An `override {ids, rationale, evidence, alternativePlan}` is always possible, never clears the items, and opens a review that only a different clinician can finish.
- Writing notes, vitals, referrals, refusals and offline sync are never blocked. `CLINICAL_SAFETY_INTERLOCK=off` turns the lock into a report.

| Method & path | Body |
|---|---|
| `POST /api/safety-events` | `{patientId, findings, rationale, requiredResponse, disposition, level?, protocol?, ownerId?, due?, referralId?}` |
| `GET /api/safety-events?patientId=&open=1`, `GET /api/safety-events/:id` | |
| `POST /api/safety-events/:id/advance` | `{to, expectedStatus?, resolution?, dismissal?, reason?, referralId?}` |
| `POST /api/safety-events/:id/entries` | `{kind: action\|consultation\|patient-informed\|patient-unreachable\|note, text}` |
| `POST /api/safety-events/:id/assign` | `{ownerId?, due?, reason}` |
| `GET /api/safety-obligations?patientId=` | `{obligations, clinicians}` |

## Deterioration surveillance (on unless `CLINICAL_SURVEILLANCE=off`)
Code: `domain/surveillance.ts`, `service/surveillanceService.ts`, `http/surveillanceRoutes.ts`. Screen: `src/domains/clinical-monitoring/` (Patients page for clinicians, Lab desk for nurses). Tests: `server/uji/clinicalSurveillance*.uji.ts`, `scripts/uji/clinical-monitoring.mts`. Policy `surveillance-1`, `clinically_reviewed = false`.
- **Plan**: a care-team clinician sets the measurements, interval, its `basis` and an end time. The server supplies no default interval. One active plan per patient.
- **Score**: NEWS2 (SpO2 scale 1) only when a clinician recorded age 16 or over, not pregnant and no hypercapnic oxygen target. Anything unknown means not eligible and no score. An incomplete set gives no score, only a lower bound that may raise an alert, never reassure.
- **Alerts**: score 7 or more is level 4; 5 to 6, or one parameter at 3, is level 2; a personal limit, a rise the clinician defined, or a recorded concern also raises an event. This mapping awaits an independent clinician.
- **Missed**: a sweep at start and every 60 seconds opens an event when no complete observation arrived in the interval, and alerts the team once when an event's due time passes or a plan reaches its end. `GET` returns `on` and `watching` (false after 5 minutes without a sweep), so "off" or "stopped" cannot look like "no problem".
- **Partial readings** are stored with `sebagian: true` and left out of `GET /api/clinical`, whose screens expect complete sets. They appear in `recent` of the plan with the names of what was not measured.
- **Patients** see only `careTeamAlerted`, never a score. Notifications carry no patient data.

| Method & path | Body |
|---|---|
| `POST /api/monitoring-plans` | `{patientId, reason, basis, measurements, everyMinutes, until, eligibility, responsibleId?, limits?, reviewIfScoreRisesBy?, respondWithinMinutes?, acceptPatientReadings?}` |
| `GET /api/monitoring-plans?patientId=` | |
| `POST /api/monitoring-plans/:id/observations` | `{id, takenAt, ...measurements, diastolic?, concern?}` |
| `POST /api/monitoring-plans/:id/end` | `{reason}` |

## Not done / open
- Only patients with a monitoring plan are watched. Alerts are in-app only; nothing phones or messages anyone outside the app.
- One action per critical result. The system does not judge whether the action was enough, and later treatment belongs in the visit notes.
- Competency and facility answers are the clinician's own statement; no verified registry exists yet.
- Patient-facing delivery of the result message (B8) is recorded as evidence only (`communication`); sending is not implemented.
- Storage is the existing file/Mongo persistence of the clinical store; no new database. Clinical sign-off of the workflow rules is pending (`clinically_reviewed = false`).

## Surgical authority

- `GET /api/orchestration/authorities`: verified doctors and the owner. `POST` and `POST /:id/revoke`: owner only, never for their own account.
- A record holds `kind` (`surgeon`, `anesthesiologist`, `surgical-facility`), `organizationId`, `subjectId`, `procedures` (exact names or `all`), `documentRef`, `decidedBy`, `validFrom` and `expiresAt`. It records what an institution decided. It does not prove the document is genuine.
- `POST /api/orchestration/surgeries` ignores `surgeonPrivileged` and `anesthesiologistPrivileged`. The response and every refusal carry `authorization`: `decision`, `reasons`, `obligations`, `policyVersion`, `enforced`.
- `CLINICAL_PRIVILEGE_ENFORCEMENT=on` refuses unverified elective and urgent cases. Otherwise the case is scheduled and `authorization.enforced` is `false`.
- An emergency with something unverified needs `emergencyReason`. It is scheduled as `EMERGENCY_BREAK_GLASS` and opens a level 3 safety event that only a different doctor can finish.
- Pre-operative readiness takes WHO Sign-In from the recorded stage, not from the request.
