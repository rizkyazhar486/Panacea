---
name: panacea-model-verification
description: Verify changes affecting multiscale digital twins, scientific simulation, neuroscience and neuroengineering, biomechanics and robotics research, physiology and molecular modeling in PanaceaMed.
---

# Multiscale digital twins

Activate for changes affecting multiscale digital twins, scientific simulation, neuroscience and neuroengineering, biomechanics and robotics research, physiology and molecular modeling. Read the shared [execution contract](../../../SKILL.md), the applicable requirement family below and its design trace. Pin the source version, restrict inputs to approved test data and capture the expected result before editing.

## SK-10 Multiscale digital twins

Use REQ-TWIN and inspect [PATIENT_STATE.md](../../../docs/architecture/PATIENT_STATE.md). Switch from organ to model detail and back. Verify patient scope, coordinate registration, time and source class survive both transitions.

## SK-11 Scientific simulation

Use REQ-SIM and inspect [physiology](../../../src/domains/physiology). Freeze inputs and version. Compare outputs at two time steps with an analytical case and report residuals in the original units.

## SK-12 Neuroscience and neuroengineering

Use REQ-NEURO and inspect [neuro](../../../src/domains/neuro). Remove the measured channel. Verify the recording label, missing-state handling and absence of inferred activation.

## SK-13 Biomechanics and robotics research

Use REQ-ROBOT and inspect [prometheus](../../../src/domains/prometheus). Replay a virtual input at the joint limit. Compare computed pose with the display and inspect destinations for any actuator path.

## SK-14 Physiology and molecular modeling

Use REQ-SIM and inspect [personalizationGate.ts](../../../src/domains/physiology/engine/personalizationGate.ts). Vary one parameter within its validated domain. Reject incompatible units and verify that population defaults remain labeled as reference.

## Verification and recovery

Use the repository runner declared in the relevant package manifest and preserve the input fixture, output, SHA and failing assertion. If the observed value or role boundary differs from the contract, reproduce with the smallest fixture and rerun through the caller after correction. Accept the change only when the recorded outputs satisfy the applicable checks above. Stop the affected operation when evidence, subject permission or a required reviewer is unavailable. Keep identifiable records out of fixtures, traces and screenshots.

## Acceptance evidence

Attach the parameter file, units, time step, solver version and initialization. Record error against an independent reference and disclose the tested domain. Exclude patient prediction and physical actuation unless a separate authorization covers those endpoints.
