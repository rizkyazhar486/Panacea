---
name: panacea-encounter-review
description: Verify changes affecting clinical ai-emr, clinical reasoning and decision support, hospital workflow integration in PanaceaMed.
---

# Clinical AI-EMR

Activate for changes affecting clinical ai-emr, clinical reasoning and decision support, hospital workflow integration. Read the shared [execution contract](../../../SKILL.md), the applicable requirement family below and its design trace. Pin the source version, restrict inputs to approved test data and capture the expected result before editing.

## SK-03 Clinical AI-EMR

Use REQ-EMR and inspect [rekamEncounter.uji.ts](../../../server/uji/rekamEncounter.uji.ts). Create a synthetic encounter, save the draft, reload it and compare author, patient and visit. Attempt to attest a stale revision.

## SK-04 Clinical reasoning and decision support

Use REQ-CDSS and inspect [carePlanApproval.uji.ts](../../../server/uji/clinical/carePlanApproval.uji.ts). Remove one required observation and verify abstention. Follow a suggested plan through explicit clinician approval.

## SK-07 Hospital workflow integration

Use REQ-HOSP and inspect [clinicalSigningIntegrity.uji.ts](../../../server/uji/clinicalSigningIntegrity.uji.ts). Trace a handoff between two authorized roles. Revoke the receiving role and verify that it cannot sign or close the case.

## Verification and recovery

Use the repository runner declared in the relevant package manifest and preserve the input fixture, output, SHA and failing assertion. If the observed value or role boundary differs from the contract, reproduce with the smallest fixture and rerun through the caller after correction. Accept the change only when the recorded outputs satisfy the applicable checks above. Stop the affected operation when evidence, subject permission or a required reviewer is unavailable. Keep identifiable records out of fixtures, traces and screenshots.

## Acceptance evidence

Trace an observation through draft, attestation and amendment. If a draft survives a patient switch under the new identity, stop the affected write path. Verify both patients against the server record and audit event before accepting a fix.
