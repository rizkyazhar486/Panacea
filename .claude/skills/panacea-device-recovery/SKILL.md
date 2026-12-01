---
name: panacea-device-recovery
description: Verify changes affecting wearable and device integration in PanaceaMed.
---

# Wearable and device integration

Activate for changes affecting wearable and device integration. Read the shared [execution contract](../../../SKILL.md), the applicable requirement family below and its design trace. Pin the source version, restrict inputs to approved test data and capture the expected result before editing.

## SK-15 Wearable and device integration

Use REQ-DEVICE and inspect [healthWebhookRepro.uji.ts](../../../server/uji/healthWebhookRepro.uji.ts). Replay a duplicate delivery, then interrupt synchronization. Compare stored sample counts and the freshness label after reconnection.

## Verification and recovery

Use the repository runner declared in the relevant package manifest and preserve the input fixture, output, SHA and failing assertion. If the observed value or role boundary differs from the contract, reproduce with the smallest fixture and rerun through the caller after correction. Accept the change only when the recorded outputs satisfy the applicable checks above. Stop the affected operation when evidence, subject permission or a required reviewer is unavailable. Keep identifiable records out of fixtures, traces and screenshots.

## Acceptance evidence

Report source device, acquisition method, sample time, receipt time and rejected payload count separately. A replay can verify parser behavior. Device compatibility additionally requires observed pairing, disconnect and resumption on the named model.
