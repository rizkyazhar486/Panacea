# PanaceaMed product and system architecture

A person can bring a longitudinal record into an encounter, a clinician can review its provenance, and a care team can follow the resulting action through completion. The same environment supports individual learning, reference anatomy and daily health. The principal product outcome is continuity across these transitions. Source ownership, authorization and visible uncertainty travel with the data. [Product system](docs/architecture/PRODUCT_SYSTEM.md) · [Patient state](docs/architecture/PATIENT_STATE.md)

## Where a task belongs

| Entry | Primary user and task | Handoff |
|---|---|---|
| Home | A returning user resumes a goal, appointment or follow-up | Navigate with role and patient context to its owning workspace |
| For You | A person learns, exercises or reviews a voluntary activity | Save eligible records under the consenting subject and purpose |
| Body | A learner or clinician selects a structure, reference layer, observed signal or simulation | Carry structure, time, units and truth class into detail and back |
| Clinical and AI-EMR | An authorized clinician selects a patient and encounter, documents findings, reviews a draft and attests | Preserve author, encounter version, review and audit references |
| Hospital operations | Staff manage a facility task, referral, claim or schedule | Confirm permitted facility, assignment and outcome before closure |
| Assistant, devices and notifications | The assistant drafts within the current context. Device adapters ingest authorized observations. Notifications surface permitted follow-up | Keep prompts, incoming observations and acknowledgements attributable to their source |

## Engineering boundaries

The React client and server have separate builds. The server registers authenticated AI endpoints and owns persistence behind domain-specific operations. The store supports file-backed state and optional MongoDB. Verify which mode an installation uses before promising durability. The frontend Cloudflare Pages build and Render configuration have distinct release identities. Other provider configurations require independent deployment evidence. [Client manifest](package.json) · [API composition](server/src/index.ts) · [Persistence](server/src/store.ts) · [Frontend delivery](.github/workflows/cloudflare-pages.yml) · [Backend configuration](render.yaml)

```mermaid
flowchart LR
  U[Browser user] --> UI[React application]
  UI -->|authorized requests| API[Server API]
  API --> STORE[Record and domain stores]
  STORE --> FILE[File persistence]
  STORE -->|configured installations| MONGO[MongoDB]
  UI --> BODY[Reference anatomy and simulation]
```

This container view describes repository code. Deployment inventory, recovery objectives, third-party connectivity and the active database require environment evidence. Ownership and event contracts for a change belong in the design trace. [Integration map](docs/architecture/INTEGRATION_MAP.md) · [Design](DESIGN.md)

## Capability domains and biological scale

GENESIS owns anatomical and biological representation. NEUROGENESIS covers measured neural observations and educational neuroscience. OMNIVITA covers everyday function. OMNICAUSALIS relates mechanisms and conditional model outputs. OMNIVERSAL connects identity, exchange and orchestration. PROMETHEUS covers simulated embodiment and restoration research. AUREUM CENTURY frames longer-term health and capability research. These names assign responsibilities within the existing application. Shipping and clinical status are recorded per intended use. [Feature registry](governance/FEATURE_REGISTRY.yaml) · [Knowledge graph direction](docs/architecture/KNOWLEDGE_GRAPH.md)

Whole human → organ system → organ → tissue → cell → organelle → molecular pathway → protein → RNA/DNA and genome is the intended navigation range. Anatomy, pathology, biomechanics, pharmacology, immune, endocrine, neural and microbial mechanisms can share structure identifiers. Each transition needs a sourced relationship, spatial registration where applicable and compatible temporal context. A patient overlay needs a matching observation. Missing measurements stay unknown. [Scientific design](DESIGN.md) · [Risk controls](SAFETY.md)

## Adoption and economic evidence

Begin institutional evaluation with an authorized sandbox encounter, demonstrate referral closure and recovery after interruption, then compare chart-preparation time, interactions, context switches and completed follow-ups against the same site's baseline. Permit a supervised pilot only for named roles, sites and uses. The repository holds a pilot protocol and metric definitions. Measured hospital benefit, commercial pricing, contracts and validated unit economics remain UNKNOWN. Institutional workflow support and individual digital services are candidate value propositions. Record period, denominator, costs, accessibility and oversight before making a business claim. [Pilot protocol](docs/pilots/ONE_OS_RURAL_FIELD_PILOT.md) · [Metric definitions](governance/ONE_OS_PILOT_METRICS.json)
