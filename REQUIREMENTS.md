# Product requirements

MUST and MUST NOT are mandatory. SHOULD requires a documented reason for deviation. MAY permits an optional capability. Priorities follow [ROADMAP](ROADMAP.md). Each row below defines a capability owner and a testable outcome. The trace index supplies the implementation status, dependencies, verification entry point and evidence for the same identifier. Clinical writes require [SAFETY](SAFETY.md) and [ACCEPTANCE](ACCEPTANCE.md).

## REQ-CORE-001

**Preserve patient identity** · P0 · Clinician. Two records can refer to different people with the same name.

Given authenticated subject and encounter identifier, the CORE capability MUST meet this acceptance criterion. Resolve one patient in every opened surface. Reject ambiguous linkage before displaying protected content. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-core-001)

## REQ-CORE-002

**Review longitudinal health and function** · P2 · Person and authorized care team. Fragmented history obscures trends and makes estimates look measured.

Given a dated observation, source, consent purpose, units and certainty, the CORE capability MUST preserve the canonical subject's timeline across physical activity, sleep and recovery, cardiovascular and metabolic monitoring, nutrition, cognition, mental health, functional status, rehabilitation, preventive care and chronic disease follow-up. A user can distinguish an imported observation from a self-report or an estimate and recover the same sequence after a reload. Missing or revoked observations do not produce a current result. Evidence and authorization for each health claim follow the applicable scope. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-core-002)

## REQ-EMR-001

**Sign encounter documentation** · P0 · Clinician. A draft can enter the signed chart without review.

Given patient, encounter, author, source and version of history, examination, vitals, laboratory and imaging findings, the EMR capability MUST meet this acceptance criterion. Persist SOAP, differential, plan and attestation against the selected encounter. Reject stale or unauthorized signatures and retain the prior version. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-emr-001)

## REQ-EMR-002

**Close referrals and follow-up** · P1 · Care coordinator. Sending a referral does not establish receipt or follow-up.

Given referral, receiving service, discharge summary, due date and acknowledgement, the EMR capability MUST meet this acceptance criterion. Record referral receipt, clinician review and follow-up outcome. Keep unresolved handoffs open across restart. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-emr-002)

## REQ-CDSS-001

**Review medication and calculation evidence** · P0 · Prescriber. Incomplete allergies, medications or units can conceal a hazard.

Given medication reconciliation, allergies, interaction evidence, calculator inputs, units and population, the CDSS capability MUST meet this acceptance criterion. Show source and applicability beside the suggestion. Withhold an inapplicable calculation. Record review before any management plan can become an order. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-cdss-001)

## REQ-BODY-001

**Explore reference anatomy** · P3 · Learner. Missing geometry can appear to represent missing anatomy.

Given structure identifier, licensed mesh, scale, orientation and selected layer, the BODY capability MUST meet this acceptance criterion. Keep anatomical label and selection synchronized through isolation, cross-section, histology and layer changes. Provide keyboard-accessible information during renderer failure. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-body-001)

## REQ-TWIN-001

**Maintain provenance across scale and time** · P2 · Clinician. A reference trajectory can resemble a patient measurement.

Given dated observations, provenance, registration and model version, the TWIN capability MUST meet this acceptance criterion. Retain provenance while traversing organ, cell, organelle, pathway, protein and genome. Suppress personalized projection when registration or observations are missing. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-twin-001)

## REQ-SIM-001

**Reproduce disease and physiology experiments** · P4 · Researcher. Model outputs can change with units or unrecorded parameters.

Given model ID, initial conditions, timestep, units and calibration domain, the SIM capability MUST meet this acceptance criterion. Reproduce a reference trajectory within a declared numerical tolerance and stop on divergence. Publish uncertainty and distinguish measured state from simulation. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-sim-001)

## REQ-SIM-002

**Classify disease mechanism evidence** · P4 · Researcher and learner. A plausible mechanism can be presented with unwarranted certainty.

Given a source, version, population, biological context and explicit relationship type, the SIM capability MUST keep hypotheses, associations, documented mechanisms and simulated outputs distinguishable. Apply that contract to neurovisceral regulation, immune and infectious disease, HIV, diabetes, autoimmunity, genetic disorders, molecular signaling, precision medicine and human performance. Reject an unsupported inference and preserve the evidence gaps. Keep work on infectious disease within clinical, educational and public-health purposes. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-sim-002)

## REQ-NEURO-001

**Bound neurological inference** · P4 · Researcher. A behavioral response can be mislabeled as neural activity.

Given acquisition modality, task, calibration and recorded or simulated signal, the NEURO capability MUST meet this acceptance criterion. Label neuroplasticity, decoding, sensory restoration and performance tasks by measured variable. Missing calibration must disable intentional-command inference. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-neuro-001)

## REQ-ROBOT-001

**Isolate simulated actuation** · P4 · Researcher. Virtual motor output can escape its research environment.

Given virtual joint state, constraints and simulated command, the ROBOT capability MUST meet this acceptance criterion. Permit only simulated endpoints for neural interfaces, robotic biomechanics, neuroprosthetics and procedural simulation. Reject physical destinations before dispatch. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-robot-001)

## REQ-DEVICE-001

**Detect stale observations** · P2 · Participant. Missing wearable deliveries can imply current health.

Given authorized device, measurement units, acquisition and receipt times, the DEVICE capability MUST meet this acceptance criterion. Display freshness for sleep, recovery, exercise and cardiovascular observations. Mark interrupted synchronization and preserve the last real timestamp. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-device-001)

## REQ-INTEROP-001

**Exchange patient-scoped records** · P1 · Integration engineer. A vocabulary or identity mismatch can corrupt an external record.

Given validated patient reference, coded result, target profile and consent, the INTEROP capability MUST meet this acceptance criterion. Validate FHIR payloads against the selected hospital or SATUSEHAT profile. Preserve external identifiers on retry and report rejection without marking delivery complete. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-interop-001)

## REQ-HOSP-001

**Restrict operational actions** · P1 · Hospital coordinator. Staff and claims workflows span multiple facilities.

Given facility, assignment, encounter, role and workflow status, the HOSP capability MUST meet this acceptance criterion. Limit clinical-to-claim preparation and scheduling to authorized records. Require confirmation of consequential transitions and log attributable outcomes. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-hosp-001)

## REQ-UX-001

**Maintain accessible task navigation** · P2 · Participant. Visual or input limitations can block a core task.

Given supported viewport, keyboard input and active role, the UX capability MUST meet this acceptance criterion. Reach the task through contextual navigation, expose a visible focus indicator and complete it without a pointer. Preserve entered values after a recoverable error. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-ux-001)

## REQ-PERF-001

**Keep interaction usable under rendering load** · P2 · Learner. A rendering stall can block controls.

Given device profile, representative interaction, timing samples and active renderer, the PERF capability MUST meet this acceptance criterion. Report P95 frame time and input latency against a declared device budget. Keep the accessible fallback interactive when the budget is exceeded. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-perf-001)

## REQ-SEC-001

**Enforce tenant and role boundaries** · P0 · Facility administrator. An authenticated account can request another facility’s data.

Given verified identity, tenant, role, subject and requested operation, the SEC capability MUST meet this acceptance criterion. Deny unauthorized access before reading or modifying a record. Verify denial and absence of mutation with two synthetic tenants. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-sec-001)

## REQ-PRIV-001

**Withdraw access to sensitive observations** · P0 · Patient. Expired permissions can continue exposing private observations.

Given purpose-specific authorization, expiry, retention class and subject, the PRIV capability MUST meet this acceptance criterion. Deny expired sharing, minimize logged fields and record withdrawal. Verify revocation after reload with an independent account. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-priv-001)

## REQ-DATA-001

**Recover acknowledged encounters** · P0 · Clinician. A success response can precede durable persistence.

Given idempotency key, expected version, patient and encounter document, the DATA capability MUST meet this acceptance criterion. Recover every acknowledged revision after restart. Replaying the same request must preserve a single attributable transition. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-data-001)

## REQ-AI-001

**Separate generated and observed findings** · P0 · Clinician. Generated text can masquerade as clinical evidence.

Given authorized encounter context, source references, model version and clinician review, the AI capability MUST meet this acceptance criterion. Keep generated findings in a draft. Require independent attestation before transfer and abstain when evidence or subject context is insufficient. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-ai-001)

## REQ-BIZ-001

**Measure a hospital pilot outcome** · P1 · Hospital sponsor. Utilization alone cannot establish patient or operational benefit.

Given defined eligible cohort, outcome, baseline, denominator and follow-up period, the BIZ capability MUST meet this acceptance criterion. Report referral closure coverage with outstanding, excluded and missing cases visible. Require institutional review before attributing change to the platform. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-biz-001)

## REQ-OPS-001

**Verify deployed frontend and backend identity** · P0 · Release engineer. A ready deployment may serve stale frontend or backend code.

Given candidate SHA, independent build markers, release checks and browser actions, the OPS capability MUST meet this acceptance criterion. Match both artifacts to their release record and complete an authorized critical journey. Hold promotion or restore the last verified compatible artifacts on failure. [Design and verification](REQUIREMENTS_AND_DESIGN.md#req-ops-001)

