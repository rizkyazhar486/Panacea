---
name: panacea-calculator-validation
description: Verify changes affecting clinical calculator verification in PanaceaMed.
---

# Clinical calculator verification

Activate for changes affecting clinical calculator verification. Read the shared [execution contract](../../../SKILL.md), the applicable requirement family below and its design trace. Pin the source version, restrict inputs to approved test data and capture the expected result before editing.

## SK-05 Clinical calculator verification

Use REQ-CDSS and inspect [CALCULATOR_REVIEW_REGISTRY.json](../../../governance/CALCULATOR_REVIEW_REGISTRY.json). Recompute one published example independently in the declared units. Exercise missing inputs, boundary values and excluded populations.

## Verification and recovery

Use the repository runner declared in the relevant package manifest and preserve the input fixture, output, SHA and failing assertion. If the observed value or role boundary differs from the contract, reproduce with the smallest fixture and rerun through the caller after correction. Accept the change only when the recorded outputs satisfy the applicable checks above. Stop the affected operation when evidence, subject permission or a required reviewer is unavailable. Keep identifiable records out of fixtures, traces and screenshots.

## Acceptance evidence

Record formula version, exclusions, unit conversions and the acceptable numerical error before the test. If the independent result disagrees, inspect reference population, input unit and rounding in that order. Clinical release also requires the named review record.
