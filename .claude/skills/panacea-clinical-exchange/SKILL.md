---
name: panacea-clinical-exchange
description: Verify changes affecting healthcare interoperability, api integration in PanaceaMed.
---

# Healthcare interoperability

Activate for changes affecting healthcare interoperability, api integration. Read the shared [execution contract](../../../SKILL.md), the applicable requirement family below and its design trace. Pin the source version, restrict inputs to approved test data and capture the expected result before editing.

## SK-06 Healthcare interoperability

Use REQ-INTEROP and inspect [satusehat.uji.ts](../../../server/uji/satusehat.uji.ts). Inspect the resource profile, code system and units. Replay an accepted synthetic bundle and reject an unresolved patient reference.

## SK-19 API integration

Use REQ-INTEROP and inspect [fhir.uji.ts](../../../server/uji/fhir.uji.ts). Check the route contract with valid, missing and incompatible resources. Verify failure responses preserve the previous stored state.

## Verification and recovery

Use the repository runner declared in the relevant package manifest and preserve the input fixture, output, SHA and failing assertion. If the observed value or role boundary differs from the contract, reproduce with the smallest fixture and rerun through the caller after correction. Accept the change only when the recorded outputs satisfy the applicable checks above. Stop the affected operation when evidence, subject permission or a required reviewer is unavailable. Keep identifiable records out of fixtures, traces and screenshots.

## Acceptance evidence

Retain sanitized profile-validation output and correlation IDs. An accepted transport response may still contain a rejected resource. Inspect each resource outcome and test replay after a partial acceptance.
