# Design contracts

The following contracts govern the existing implementation boundaries. They describe required behavior. Implementation and runtime status are tracked separately. Follow the [patient state design](docs/architecture/PATIENT_STATE.md), [integration map](docs/architecture/INTEGRATION_MAP.md) and [clinical knowledge graph](docs/architecture/KNOWLEDGE_GRAPH.md).

## DES-CORE-001

**Preserve patient identity.** The responsible boundary is [server/src/domains/identity](server/src/domains/identity). Input contract — Authenticated subject and encounter identifier. Output and failure contract — Resolve one patient in every opened surface. Reject ambiguous linkage before displaying protected content. [Requirement](REQUIREMENTS.md#req-core-001)

## DES-CORE-002

**Review longitudinal health and function.** Use the [personal-health boundary](src/domains/personal-health) and canonical account and subject scope. Normalize observation code, value, units, observation time, source, quality, consent purpose and freshness before projection. Keep the original measurement or self-report attributable. Restrict clinical projections to authorized context, and invalidate the view on a subject switch or withdrawn permission. Verify reload, out-of-order delivery, missing data and wrong-subject rejection. [Requirement](REQUIREMENTS.md#req-core-002)

## DES-EMR-001

**Sign encounter documentation.** The responsible boundary is [server/src/domains/clinical-records](server/src/domains/clinical-records). Input contract — Patient, encounter, author, source and version of history, examination, vitals, laboratory and imaging findings. Output and failure contract — Persist SOAP, differential, plan and attestation against the selected encounter. Reject stale or unauthorized signatures and retain the prior version. [Requirement](REQUIREMENTS.md#req-emr-001)

## DES-EMR-002

**Close referrals and follow-up.** The responsible boundary is [src/domains/clinical-operations](src/domains/clinical-operations). Input contract — Referral, receiving service, discharge summary, due date and acknowledgement. Output and failure contract — Record referral receipt, clinician review and follow-up outcome. Keep unresolved handoffs open across restart. [Requirement](REQUIREMENTS.md#req-emr-002)

## DES-CDSS-001

**Review medication and calculation evidence.** The responsible boundary is [src/domains/clinical-calculators](src/domains/clinical-calculators). Input contract — Medication reconciliation, allergies, interaction evidence, calculator inputs, units and population. Output and failure contract — Show source and applicability beside the suggestion. Withhold an inapplicable calculation. Record review before any management plan can become an order. [Requirement](REQUIREMENTS.md#req-cdss-001)

## DES-BODY-001

**Explore reference anatomy.** The responsible boundary is [src/domains/body-exposure](src/domains/body-exposure). Input contract — Structure identifier, licensed mesh, scale, orientation and selected layer. Output and failure contract — Keep anatomical label and selection synchronized through isolation, cross-section, histology and layer changes. Provide keyboard-accessible information during renderer failure. [Requirement](REQUIREMENTS.md#req-body-001)

## DES-TWIN-001

**Maintain provenance across scale and time.** The responsible boundary is [src/domains/physiology](src/domains/physiology). Input contract — Dated observations, provenance, registration and model version. Output and failure contract — Retain provenance while traversing organ, cell, organelle, pathway, protein and genome. Suppress personalized projection when registration or observations are missing. [Requirement](REQUIREMENTS.md#req-twin-001)

## DES-SIM-001

**Reproduce disease and physiology experiments.** The responsible boundary is [src/domains/physiology](src/domains/physiology). Input contract — Model ID, initial conditions, timestep, units and calibration domain. Output and failure contract — Reproduce a reference trajectory within a declared numerical tolerance and stop on divergence. Publish uncertainty and distinguish measured state from simulation. [Requirement](REQUIREMENTS.md#req-sim-001)

## DES-SIM-002

**Classify disease mechanism evidence.** The related boundary is [OMNICAUSALIS](src/domains/omnicausalis). An evidence record carries mechanism, context, provenance, applicability and truth class. A scenario carries a version, inputs and visible limits. Verify that research labels survive projection and no simulation is stored as an observation. Available OMNICAUSALIS coverage is a starting point. Disease-specific coverage remains to be established. [Requirement](REQUIREMENTS.md#req-sim-002)

## DES-NEURO-001

**Bound neurological inference.** The responsible boundary is [src/domains/neuro](src/domains/neuro). Input contract — Acquisition modality, task, calibration and recorded or simulated signal. Output and failure contract — Label neuroplasticity, decoding, sensory restoration and performance tasks by measured variable. Missing calibration must disable intentional-command inference. [Requirement](REQUIREMENTS.md#req-neuro-001)

## DES-ROBOT-001

**Isolate simulated actuation.** The responsible boundary is [src/domains/prometheus](src/domains/prometheus). Input contract — Virtual joint state, constraints and simulated command. Output and failure contract — Permit only simulated endpoints for neural interfaces, robotic biomechanics, neuroprosthetics and procedural simulation. Reject physical destinations before dispatch. [Requirement](REQUIREMENTS.md#req-robot-001)

## DES-DEVICE-001

**Detect stale observations.** The responsible boundary is [src/domains/devices](src/domains/devices). Input contract — Authorized device, measurement units, acquisition and receipt times. Output and failure contract — Display freshness for sleep, recovery, exercise and cardiovascular observations. Mark interrupted synchronization and preserve the last real timestamp. [Requirement](REQUIREMENTS.md#req-device-001)

## DES-INTEROP-001

**Exchange patient-scoped records.** The responsible boundary is [server/src/domains/clinical-records](server/src/domains/clinical-records). Input contract — Validated patient reference, coded result, target profile and consent. Output and failure contract — Validate FHIR payloads against the selected hospital or SATUSEHAT profile. Preserve external identifiers on retry and report rejection without marking delivery complete. [Requirement](REQUIREMENTS.md#req-interop-001)

## DES-HOSP-001

**Restrict operational actions.** The responsible boundary is [src/domains/facility-architect](src/domains/facility-architect). Input contract — Facility, assignment, encounter, role and workflow status. Output and failure contract — Limit clinical-to-claim preparation and scheduling to authorized records. Require confirmation of consequential transitions and log attributable outcomes. [Requirement](REQUIREMENTS.md#req-hosp-001)

## DES-UX-001

**Maintain accessible task navigation.** The responsible boundary is [src/domains/simple-mode](src/domains/simple-mode). Input contract — Supported viewport, keyboard input and active role. Output and failure contract — Reach the task through contextual navigation, expose a visible focus indicator and complete it without a pointer. Preserve entered values after a recoverable error. [Requirement](REQUIREMENTS.md#req-ux-001)

## DES-PERF-001

**Keep interaction usable under rendering load.** The responsible boundary is [src/domains/body-exposure](src/domains/body-exposure). Input contract — Device profile, representative interaction, timing samples and active renderer. Output and failure contract — Report P95 frame time and input latency against a declared device budget. Keep the accessible fallback interactive when the budget is exceeded. [Requirement](REQUIREMENTS.md#req-perf-001)

## DES-SEC-001

**Enforce tenant and role boundaries.** The responsible boundary is [server/src/domains/identity](server/src/domains/identity). Input contract — Verified identity, tenant, role, subject and requested operation. Output and failure contract — Deny unauthorized access before reading or modifying a record. Verify denial and absence of mutation with two synthetic tenants. [Requirement](REQUIREMENTS.md#req-sec-001)

## DES-PRIV-001

**Withdraw access to sensitive observations.** The responsible boundary is [src/domains/privacy](src/domains/privacy). Input contract — Purpose-specific authorization, expiry, retention class and subject. Output and failure contract — Deny expired sharing, minimize logged fields and record withdrawal. Verify revocation after reload with an independent account. [Requirement](REQUIREMENTS.md#req-priv-001)

## DES-DATA-001

**Recover acknowledged encounters.** The responsible boundary is [server/src/domains/clinical-records](server/src/domains/clinical-records). Input contract — Idempotency key, expected version, patient and encounter document. Output and failure contract — Recover every acknowledged revision after restart. Replaying the same request must preserve a single attributable transition. [Requirement](REQUIREMENTS.md#req-data-001)

## DES-AI-001

**Separate generated and observed findings.** The responsible boundary is [src/domains/human-review](src/domains/human-review). Input contract — Authorized encounter context, source references, model version and clinician review. Output and failure contract — Keep generated findings in a draft. Require independent attestation before transfer and abstain when evidence or subject context is insufficient. [Requirement](REQUIREMENTS.md#req-ai-001)

## DES-BIZ-001

**Measure a hospital pilot outcome.** The responsible boundary is [governance/ONE_OS_PILOT_METRICS.json](governance/ONE_OS_PILOT_METRICS.json). Input contract — Defined eligible cohort, outcome, baseline, denominator and follow-up period. Output and failure contract — Report referral closure coverage with outstanding, excluded and missing cases visible. Require institutional review before attributing change to the platform. [Requirement](REQUIREMENTS.md#req-biz-001)

## DES-OPS-001

**Verify deployed frontend and backend identity.** The responsible boundary is [.github/workflows/cloudflare-pages.yml](.github/workflows/cloudflare-pages.yml). Input contract — Candidate SHA, independent build markers, release checks and browser actions. Output and failure contract — Match both artifacts to their release record and complete an authorized critical journey. Hold promotion or restore the last verified compatible artifacts on failure. [Requirement](REQUIREMENTS.md#req-ops-001)


## Record ownership and recovery

The React application hands a patient and encounter selection to the relevant domain adapter. The backend resolves identity and facility authorization for each request. Authoritative writes carry a version or idempotency identity and an attributable actor. Keep acknowledgement, audit append and durable storage consistent across retries. Verify both a rejected cross-tenant write and recovery of the previously acknowledged revision after process restart. Bind local read caches to the authenticated subject, reset them on identity changes, and expose stale reads. Inspect the persistence test workflow and release topology before a store change. [Mongo persistence tests](.github/workflows/mongo-persistence.yml) · [Render configuration](render.yaml)

## Clinical reasoning and model operations

Record terminology system, version, units, acquisition time and evidence source. Separate patient reports, measured findings, clinician interpretations and generated drafts in reads and exports. Require explicit review of allergies, contraindications, applicability and uncertain evidence before signing. Route an unresolved hazard to the responsible clinician. Preserve the original signed record and document corrections separately.

For a retrieval-assisted feature, bind source access to the active tenant and purpose before retrieval. Treat source text as untrusted data. Validate structured model output against the requested schema and authorize every tool action independently. On budget exhaustion, provider failure or inadequate evidence, return the saved draft with its provenance and permit manual completion. Evaluate model changes on held-out cases including abstention, unsupported claims and subgroup performance. Record version, latency and cost without logging patient prompts.

## Scientific and visual interaction

Declare equations, inputs, dimensions, calibration population, solver and stable timestep range before implementing a trajectory. Verify a reference solution, boundary conditions and sensitivity to uncertain parameters. Compare patient-specific predictions only within a validated context. Educators can navigate disease mechanisms for diabetes, HIV, autoimmune and genetic disorders with cited reference biology. Clinical interpretation requires a separate authorization. [Research registry](governance/FRONTIER_BIOMEDICAL_RESEARCH_REGISTRY.json)

Maintain one primary projection. Preserve selection while switching anatomy, pathology, procedural simulation and observations. Distinguish provenance using labels and shapes as well as color. Ensure keyboard access, scalable text and reduced motion. Load geometry progressively and release GPU resources on route exit. Clinical entry must remain usable after renderer failure. For sleep, nutrition, rehabilitation, chronic disease, mental wellbeing and prevention, expose the observation interval and user-defined goal before interpreting change.

The main frontend standard specifies adaptive components and visual tokens. Use the shared components for new surfaces and test layout, focus and state transitions through the owning journey. [Design standard](DOCS/product/design-system/APPLE_ECOSYSTEM_UI_UX_STANDARD.md) · [CSS contracts](docs/product/FRONTEND_UI_CSS_STANDARDS.md)
