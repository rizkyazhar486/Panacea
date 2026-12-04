---
name: panacea-outcome-evidence
description: Verify changes affecting business and operational intelligence in PanaceaMed.
---

# Business and operational intelligence

Activate for changes affecting business and operational intelligence. Read the shared [execution contract](../../../SKILL.md), the applicable requirement family below and its design trace. Pin the source version, restrict inputs to approved test data and capture the expected result before editing.

## SK-27 Business and operational intelligence

Use REQ-BIZ and inspect [ONE_OS_PILOT_METRICS.json](../../../governance/ONE_OS_PILOT_METRICS.json). Define the event, denominator and observation window. Reconcile repeated encounters and document missing follow-up before aggregation.

## Verification and recovery

Use the repository runner declared in the relevant package manifest and preserve the input fixture, output, SHA and failing assertion. If the observed value or role boundary differs from the contract, reproduce with the smallest fixture and rerun through the caller after correction. Accept the change only when the recorded outputs satisfy the applicable checks above. Stop the affected operation when evidence, subject permission or a required reviewer is unavailable. Keep identifiable records out of fixtures, traces and screenshots.

## Acceptance evidence

Publish the metric definition, attribution limits, eligible population and date window with each result. Check deduplication against a small manually counted fixture. Suppress patient-identifiable or inadequately authorized breakdowns.
