---
name: panacea-durable-writes
description: Verify changes affecting database integrity in PanaceaMed.
---

# Database integrity

Activate for changes affecting database integrity. Read the shared [execution contract](../../../SKILL.md), the applicable requirement family below and its design trace. Pin the source version, restrict inputs to approved test data and capture the expected result before editing.

## SK-18 Database integrity

Use REQ-DATA and inspect [simpanAman.uji.ts](../../../server/uji/simpanAman.uji.ts). Interrupt a write before acknowledgment and after acknowledgment. Restart the store, retry and compare the durable record count.

## Verification and recovery

Use the repository runner declared in the relevant package manifest and preserve the input fixture, output, SHA and failing assertion. If the observed value or role boundary differs from the contract, reproduce with the smallest fixture and rerun through the caller after correction. Accept the change only when the recorded outputs satisfy the applicable checks above. Stop the affected operation when evidence, subject permission or a required reviewer is unavailable. Keep identifiable records out of fixtures, traces and screenshots.

## Acceptance evidence

Use a disposable store with the production persistence adapter. Compare idempotency keys and versions across concurrent submissions. Inspect the acknowledged payload after a cold read. Preserve a recovery copy before changing any migration.
