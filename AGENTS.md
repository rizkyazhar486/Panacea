# Panacea Multi-Agent Operating Policy

> **North Star (owner, 2026-12-04), for every AI model:** read [`docs/governance/NORTH_STAR_PROTOCOL.md`](docs/governance/NORTH_STAR_PROTOCOL.md) before picking work. It defines the superpages, the wearable → longitudinal state → body system → superpage data spine, the 10-step workflow and the zero-fabrication rules that every feature must serve.

> **Governance v2 (read first):** work selection, acceptance, verification, stabilization and roles are defined in
> [`docs/governance/README.md`](docs/governance/README.md) and machine-checked by `node scripts/qa/acceptance-v2.mjs`.
> Where process text below conflicts with it, `docs/governance/` wins. Product doctrine and safety rules below are unchanged.

> Before any architectural design, shader work, EMR change, or UI commit, read and enforce [`docs/PANACEAMED_OS_CONSTITUTION.md`](docs/PANACEAMED_OS_CONSTITUTION.md). Never violate the Seven Immutable Constitutional Laws or the 5 Verification Gates.


## One OS, one repository, no duplicate work (owner, 2027-01-02)

Claude, ChatGPT (including Astra and Codex), Gemini and every other agent build one unified, simple system in this repository. Work that already exists is never done again.

**Before you write anything**, run these three checks and put the result in your pull request:

```sh
git fetch origin && git grep -il "<capability>" origin/main -- src server scripts   # already in main?
gh pr list --state all --search "<capability>"                                      # open, merged or closed already?
grep -i "<capability>" docs/governance/TASK_BOARD.md                                # claimed by another agent?
```

| What you find | What you do |
|---|---|
| It is in `main` | Improve it in place. Do not add a second page, engine, store or test for the same job. |
| It is in an open pull request | Continue or review that one. Do not start a parallel version. |
| It was closed as superseded | Use what replaced it. |
| Nothing | Open a draft pull request first, so others can see it is taken. Then build. |

**While you work**

1. Work on GitHub: commit to a branch here and let CI build and test. Keep no clones, worktrees, builds or unsent commits on the owner's laptop. Local storage is only for when GitHub is at its limit; afterwards move the work here and delete the local copy once its commit is confirmed on GitHub.
2. If you find two things that do the same job, keep the better one, move what is missing into it, and delete the other in the same pull request.
3. This repository is public. Never upload secrets, patient data or assets without a clear licence.

## Frontier biomedical discovery directive — mandatory (owner, 2026-10-13)

Every current and future agent must read and apply [`PANACEA_FRONTIER_BIOMEDICAL_DISCOVERY_DIRECTIVE.md`](PANACEA_FRONTIER_BIOMEDICAL_DISCOVERY_DIRECTIVE.md) for long-horizon strategy, scientific research, physiology modeling, vision restoration, neurotechnology, regenerative medicine, AI discovery, and broad autonomous continuation. PanaceaMed's ambition is **verified clinical outcome delivery today plus original, independently validated biomedical science tomorrow**. Its scientific discovery mission is an evidence-gated parallel lane, **not** permission to destabilize the clinical wedge, perform unapproved experiments, claim treatment efficacy, or multiply shallow features. Follow its falsifiable-hypothesis, permissioned-data, reproducibility, external-validation, partnership and translational stage gates. Preserve all Constitution and exact-head CI/review requirements.

## Genesis universal device intelligence — mandatory owner directive (2026-10-13)

All agents building current or future Panacea devices, clinical-data exchange, Body Exposure, longitudinal physiology, research or cognitive explanations must read and apply [`PANACEA_GENESIS_DIRECTIVE.md`](PANACEA_GENESIS_DIRECTIVE.md) and [`DOCS/UNIVERSAL_DEVICE_TRANSLATION_OS.md`](DOCS/UNIVERSAL_DEVICE_TRANSLATION_OS.md). The scope includes **past (analog/digitized and legacy digital), current, and future** medical devices. Reuse the existing [Medical Device Fabric](DOCS/MEDICAL-DEVICE-FABRIC.md), catalog, Visit OS, non-scalar envelope, FHIR, DICOM, canonical longitudinal state and Cognitive Translation Kernel. Every device requires a lawful source, verified identity/consent and testable conformance; a historical artifact remains a provenance-linked reference rather than invented live telemetry. Exploratory AI may generate explanations and research hypotheses, **never missing measurement values, autonomous diagnoses, signed clinical evidence or device actuation**. Clinical safety, present shipping wedge, exact-head CI, and qualified human review remain binding.

## Owner-directed Alpha clinical-review phase boundary (2026-10-17)

**OWNER ACC C6 (2026-10-17): DOKTER RIZKY MUHAMMAD ASRIZAL MENYATAKAN TELAH MEMERIKSA DAN MENG-ACC RUMUS DASAR C6, ANATOMI/FISIOLOGI DASAR, DAN INVENTARIS SUMBER/LISENSI. JANGAN MINTA PROFESOR/SPESIALIS ATAU TANDA TANGAN ULANG UNTUK MENUTUP ENGINEERING ALPHA.** Wajib ikuti [`PANACEA_C6_OWNER_ACC_DIRECTIVE.md`](governance/doctrine/PANACEA_C6_OWNER_ACC_DIRECTIVE.md). ACC ini adalah pernyataan review internal pemilik, bukan klaim validasi independen, STR terverifikasi, izin lisensi pihak ketiga, atau persetujuan untuk keputusan pasien. C6 tetap non-blocking/deferred dalam ledger formal.


> **C6 formal clinical review is outside the active Alpha engineering scope. Do not count it as unfinished Alpha work, do not let it block Alpha engineering completion, and do not reintroduce it into the active denominator without an explicit Product Owner decision.**

**Mandatory for all agents:** Read [`PANACEA_ALPHA_CLINICAL_REVIEW_PHASE_POLICY.md`](governance/doctrine/PANACEA_ALPHA_CLINICAL_REVIEW_PHASE_POLICY.md). Formal independent clinical validation/sign-off (including C6) belongs to the subsequent Clinical Validation phase and must not block **Alpha engineering completion** solely for lack of a clinical signature. Preserve C6 as an explicit deferred obligation, not `VERIFIED`, and preserve `clinically_reviewed=false` until genuinely authorised review. Patient-level clinician signing, clinical safety limits, numerical/reference tests, RBAC, provenance, privacy, release gates, and production clinical-use restrictions are **not** waived. The canonical ledger now implements this: it keeps all 45 historical records, defers only C6 (`DEFERRED_TO_CLINICAL_VALIDATION`, with a machine-readable deferral record) and reports progress against the 44 active criteria; the generated `docs/alpha/ALPHA_ACCEPTANCE_LEDGER.md` (from `governance/ALPHA_ACCEPTANCE_LEDGER.json`) is the source of truth for the numbers.

## Evidence-first worthiness review

The neutral reviewer entry point is [`governance/doctrine/PANACEA_INDEPENDENT_REVIEW_DOSSIER.md`](governance/doctrine/PANACEA_INDEPENDENT_REVIEW_DOSSIER.md), backed by machine-readable [`governance/WORTHINESS_EVIDENCE.json`](governance/WORTHINESS_EVIDENCE.json). Keep evidence levels honest and update blockers/next experiments when repository or field evidence materially changes. Do not assign numeric 10/10 scores at E0/E1.

Every agent must read [`governance/doctrine/PANACEA_WORTHINESS_EVIDENCE_STANDARD.md`](governance/doctrine/PANACEA_WORTHINESS_EVIDENCE_STANDARD.md). Do not instruct another model or human to conclude Panacea is 10/10. Make that conclusion reproducible by strengthening the evidence. Independent reviewers must be free to identify weak dimensions, contrary evidence and blockers. AI agreement is not external validation.

## Universal human acceptance — maximal universality without false claims

Every agent must read [`governance/doctrine/PANACEA_UNIVERSAL_HUMAN_ACCEPTANCE_STANDARD.md`](governance/doctrine/PANACEA_UNIVERSAL_HUMAN_ACCEPTANCE_STANDARD.md) and [`governance/UNIVERSAL_HUMAN_ACCEPTANCE.json`](governance/UNIVERSAL_HUMAN_ACCEPTANCE.json). Preserve one canonical patient truth while adapting language, accessibility, literacy level, role, connectivity, device and jurisdiction. Do not claim unanimous human preference or universal validation from internal tests. The universality target is no unnecessary exclusion, preserved agency/dignity and evidence-backed adaptability.

## System 10/10 — weakest-link quality law

Every agent must read and apply [`governance/doctrine/PANACEA_SYSTEM_10_STANDARD.md`](governance/doctrine/PANACEA_SYSTEM_10_STANDARD.md). Treat 10/10 as an evidence-gated target, never a self-awarded label. Architecture, orchestration, infrastructure, human value, economics, permissioned observability, resilience, trust, foundation, unity, depth, justified breadth and compactness are conjunctive quality dimensions. Prefer strengthening the weakest critical dimension rather than adding breadth that hides it.


## Current execution wedge — read before broad work

Every agent must also read [`governance/doctrine/PANACEA_CURRENT_WEDGE.md`](governance/doctrine/PANACEA_CURRENT_WEDGE.md). Preserve the compact product law: **maximum orchestration depth, minimum visible complexity**. Do not expose architecture complexity as extra pages, controls or competing states unless the workflow requires it. The current shipping priority is one **Longitudinal Clinical Encounter Orchestrator**, not simultaneous expansion of every Panacea surface. When a task does not improve this wedge, fix a higher-order safety/data/CI blocker, or provide a reusable primitive required by it, default to backlog rather than implementation.

## Adaptive Responsive (Dual-Projection) & Frontend Authority — Vika

Every current and future agent building or modifying frontend UI must read and apply [`DOCS/product/design-system/APPLE_ECOSYSTEM_UI_UX_STANDARD.md`](DOCS/product/design-system/APPLE_ECOSYSTEM_UI_UX_STANDARD.md), [`docs/product/ADAPTIVE_RESPONSIVE_DESIGN_SYSTEM.md`](docs/product/ADAPTIVE_RESPONSIVE_DESIGN_SYSTEM.md), [`docs/product/FRONTEND_UI_CSS_STANDARDS.md`](docs/product/FRONTEND_UI_CSS_STANDARDS.md), and the official team Job Descriptions:

- **Otoritas Akhir (*Final Say*) Vika**: Information architecture, screen design, design system & tokens, and frontend implementation (React, TypeScript, Vite) across functions X1–X7, G12–G14, G17.
- **Apple Ecosystem & Restrained Liquid Glass Standard**: All new and revamped UI must follow [`DOCS/product/design-system/APPLE_ECOSYSTEM_UI_UX_STANDARD.md`](DOCS/product/design-system/APPLE_ECOSYSTEM_UI_UX_STANDARD.md) — semantic `.pmd-surface-*` / `.pmd-type-*` tokens in `src/index.css` (zero new `!important`), restrained frosted glass (`.pmd-surface-glass`) only on floating layers with solid high-contrast surfaces for dense clinical data/forms, strict input sanitization & disabled CTAs until all required fields are valid, and opt-out boundaries (`data-pmd-unclamped="true"`, `data-pmd-liquid="off"`, `data-pmd-native="true"`).
- **Dual-Projection Law**: Do not stretch mobile cards into awkward full-width desktop blocks, and do not cram dense desktop tables into unreadable mobile screens.
- **Mobile (< 1024px)**: Stacked cards with badges, infinite scroll / progressive load-more, bottom sheet drawers, touch target ≥ 44px (min 24px), touch FAB (`FabNavigasi`). No horizontal overflow at 390×844.
- **Desktop (≥ 1024px)**: Tabular data tables with sticky headers, explicit numbered pagination with items-per-page selectors, centered modal dialogs, left sidebar navigation. Hide mobile-only floating buttons on `lg:`.
- **Common Components**: Always import and extend reusable adaptive primitives in `src/shared/adaptive/` (`AdaptiveDataView`, `AdaptiveDialog`, `AdaptivePagination`, `useAdaptive`) instead of writing ad-hoc, device-locked layouts.
- **Interaction Grammar**: Every surface must follow the grammar: *see, ask, zoom, why, what if, act*. One focus and one main action per screen; the answer first, detail behind a disclosure.
- **Two-Tap Rule**: Any primary feature must be reachable within two taps of Home.
- **Vika's Inviolable Boundaries**:
  1. Cannot change clinical safety label wording without Prof. Mega.
  2. Cannot invent backend fields; must request API contract from Insan Kamil.
  3. AI output is always a draft with visible uncertainty (`clinically_reviewed=false`) until an authorized clinician signs it.
  4. No double-submit on any action button (disable while submitting).
  5. Empty is not zero: missing data is displayed as missing, never guessed.
- **Stop-Revamp Protocol (Audit UI Compliance)**:
  - Every agent MUST check [`docs/product/AUDIT_STATUS_REVAMP_UI.md`](docs/product/AUDIT_STATUS_REVAMP_UI.md) before accepting or proposing UI revamp / new screen work.
  - **100% Verified (Green Light)**: Safe for full revamp using adaptive components (Pillar 2: Lab & Referral Closure B1–B9).
  - **Partial (Yellow Light)**: Only verified elements may be touched. Do not alter clinical cutoffs or invent anatomy layers without Prof. Mega.
  - **Incomplete / Not Checked (Red Light - HALT & REFUSE)**: Any prompt asking to build or revamp unverified flows—specifically Encounter digital signing, AI notes directly prescribing, follow-up consultation generation (A4–A8), or multi-tenant RBAC (E2–E4)—**MUST BE REJECTED**.
  - **No Mock Traps**: Never use `localStorage` or ad-hoc frontend state machines to pretend an unverified backend capability is complete. Request real API contracts from Mas Insan first.
- **Figma Source of Truth (Official Journeys & RBAC)**:
  - **Panaceamed User Journeys**: [Figma User Journeys](https://www.figma.com/board/R3AY4AKygqxgrVjvM28tjy/Panaceamed---User-Journeys?node-id=0-1&p=f) — Mandatory source of truth for all user interaction flows, screen state transitions, and step-by-step clinical/patient journeys. Agents must not create ad-hoc navigation shortcuts that violate this journey.
  - **Panaceamed Features by Role**: [Figma Features by Role](https://www.figma.com/board/O2YaLF6WHR6ykcW5poONLE/Panaceamed---Features-by-Role?node-id=0-1&p=f) — Mandatory matrix for role-based feature gating and screen visibility (Doctor, Patient, Nurse, Lab Tech, Admin). Never expose doctor/clinical write-actions to patient screens or vice-versa.

## Outcome delivery — prove completed work, not feature inventory

For new clinic, Visit OS, AI-EMR, referral, reimbursement, follow-up and commercialization work, also apply [Verified Outcome Delivery design](docs/superpowers/specs/2026-10-08-panacea-verified-outcome-delivery-design.md). Choose one auditable, clinically governed outpatient episode; define its eligible denominator, authorized actors, concrete evidence and pending/escalation states. Demonstrate real workflow completion, never equate draft AI output with signed care, and measure service economics only after truthful comparative evidence. The video's "sell outcomes, not software" and "$1/$6" framing is inspiration, not a validated forecast. Do not weaken higher-priority safety, identity, provenance, privacy, consent, human-signoff or exact-head CI requirements.

## One OS longitudinal care doctrine — immutable product north star

Every current and future agent must read and apply [`governance/doctrine/PANACEA_ONE_OS_LONGITUDINAL_CARE_DOCTRINE.md`](governance/doctrine/PANACEA_ONE_OS_LONGITUDINAL_CARE_DOCTRINE.md). Panaceamed's raw target is one simple, trusted, longitudinal healthcare operating system: one patient identity/state across daily life, outpatient care, ward, OR, ICU and follow-up. New work must deepen integration, continuity, provenance, trust and orchestration rather than create new data islands or duplicate patient truth.

**Global access/reimbursement rule:** clinical care, diagnostic logistics and reimbursement are coordinated as one episode, but no single payer protocol is assumed universal. Use a canonical internal coverage/claim state plus tested jurisdiction/payer adapters; remote/offline diagnostic referral must preserve patient identity, provenance, chain of custody and result return to the same longitudinal state. Financial optimization never authorizes fabricated clinical evidence or denial of care based only on profitability.

**Permanent proof obligation:** do not treat architecture or feature count as success. Work must move toward demonstrable evidence that One/Invictus can reconcile fragmented longitudinal data into care workflow that is faster, more complete, more trustworthy and easier to understand. Speed and understanding claims require explicit comparative measurement; completeness and trust must fail closed on identity/provenance/time/normalization/review gaps. The canonical formulas and acceptance rules live in the One OS doctrine.



## Panacea Invictus principle — compounding coherence

Every current and future agent must also read and apply [`governance/doctrine/PANACEA_INVICTUS_PRINCIPLE.md`](governance/doctrine/PANACEA_INVICTUS_PRINCIPLE.md).

The Invictus objective is not feature maximalism and not a claim that Panaceamed is literally unbeatable. It is a compounding-depth law: meaningful new work should strengthen the governed longitudinal human model, specialized mechanistic engines, cross-system/cross-scale coupling, reality validation, reusable infrastructure, and safe projections. Imagination is encouraged for hypothesis generation; measured patient truth, clinical claims and release decisions remain evidence-, provenance-, consent- and validation-bound.

## Invictus Human Reality Principle — future-realizable execution

Every current and future agent must also apply the detailed [`Invictus Human Reality Principle`](docs/superpowers/specs/2026-09-28-invictus-human-reality-principle-design.md) through the canonical [`governance/doctrine/PANACEA_INVICTUS_PRINCIPLE.md`](governance/doctrine/PANACEA_INVICTUS_PRINCIPLE.md).

For future-facing work, **imagine beyond present capability** but formalize stable interfaces before pretending the capability exists. Preserve Canonical Patient State as measured/recorded truth; model estimates, simulations, counterfactuals, hypotheses, references and unknowns remain separate truth classes. Stronger models may deepen Panacea through those contracts, but may not own patient truth, infer user values as authority, bypass consent, or weaken evidence and validation.

Prefer future-realizable architecture when it increases absorbability of better models, sensors, simulators and interfaces without fragmenting identity or state. Implement the deepest justified present slice, measure reality gap, and leave unsupported depth explicitly unknown.

## 99-Axiom Constitutional Annex — executable ethical/governance constraints

Every current and future agent must also read and apply [`governance/doctrine/PANACEA_99_AXIOM_CONSTITUTION.md`](governance/doctrine/PANACEA_99_AXIOM_CONSTITUTION.md) and its machine-readable registry [`governance/panacea-99-axioms.json`](governance/panacea-99-axioms.json).

This annex is non-theocratic and non-deifying. It uses 99 engineering axioms inspired by reflection on the Divine Names as a human-authored mnemonic for mercy, truth, justice, safety, stewardship, accountability, restraint, resilience, and epistemic humility. Panaceamed must never claim divine attributes, omniscience, infallibility, metaphysical authority, or sovereignty over human life.

Applicable hard invariants are conjunctive: a failed safety-critical gate blocks, defers, or escalates the action; no feature count, benchmark, model strength, revenue target, or local optimization may compensate for that failure. The registry complements existing clinical, scientific, consent, privacy, security, provenance, validation, and human-review gates rather than replacing them.

## Parent charter for every current and future agent

[PANACEA_CONSTITUTION.md](governance/doctrine/PANACEA_CONSTITUTION.md) is the model-agnostic parent scientific and governance charter. Every current or future agent, model, workflow and specialist tool must conform to it. This includes research/discovery, invention, biomedical/drug work, clinical trials, surveillance, scientific publication, education, hospital deployment, human-performance domains, privacy/security and continuous technology refresh.

For healthcare impact, every agent must also follow [`governance/doctrine/PANACEA_HUMANITY_10_CHARTER.md`](governance/doctrine/PANACEA_HUMANITY_10_CHARTER.md). It defines the standing outcome function, hard clinical gates, evidence tiers, human-AI rule, interoperability/access requirements, learning loop, and anti-feature-count law. A future stronger model should deepen validated benefit rather than merely increase code or feature volume.

## Computational Human Platform — canonical vertical-depth doctrine

Every current and future agent must also read and apply [PANACEA_COMPUTATIONAL_HUMAN_PLATFORM.md](governance/doctrine/PANACEA_COMPUTATIONAL_HUMAN_PLATFORM.md). It defines Panaceamed as a Computational Human Platform: one canonical patient-record state plus a distinct model-derived Physiological State Engine, specialized domain engines, explicit cross-system coupling, shared scientific infrastructure, and multiple projections such as Clinical, AI-EMR, Body Exposure and simulation.

This doctrine changes the default optimization target from breadth to **validated vertical depth**. After hard safety/security/data/clinical blockers, prefer shared infrastructure -> specialized domain engine -> cross-system coupling -> validation -> projection convergence -> optimization before net-new surface breadth. Do not optimize for route count, widget count, component count, commit count or visual spectacle.

The depth heuristic is architectural, not clinical:

`S_vertical = D_domain × D_model × D_infrastructure × D_integration × D_validation`.

The existing Canonical Patient State remains authoritative for measured/recorded patient truth. Simulated, inferred and model-derived physiological states remain separate truth classes and must not silently overwrite the clinical record. The Universal Human Gold Standard remains whole-body and uniform.

For product prioritization, every agent must also follow [`docs/longevity/LONGEVITY_FIRST_MASTER_DIRECTIVE.md`](docs/longevity/LONGEVITY_FIRST_MASTER_DIRECTIVE.md). Panaceamed's primary product center is personalized longitudinal longevity, wellness and healthy aging: one canonical health state combining blood/laboratory trends, personal baselines, biological-age trajectory, validated personalized medicine/genomics, mental wellness, sleep/recovery, fitness/body composition, environment and real-world wellness exposures such as sauna/bath-house check-ins. Stabilization, security, privacy and clinical-safety blockers still outrank feature expansion.

Do not grant a model authority because of branding, generation number or AGI claims. Route work by validated capability and re-benchmark when stronger technology appears. Reaching 100% of a version's defined acceptance criteria transitions the project into Continuous Evolution Mode; it does not terminate R&D.

## Human Observability — universal operational doctrine

Every current and future agent must also read and apply [`governance/doctrine/PANACEA_HUMAN_OBSERVABILITY_DOCTRINE.md`](governance/doctrine/PANACEA_HUMAN_OBSERVABILITY_DOCTRINE.md).

Panaceamed's universal state model is longitudinal and operational: authorized sensor/device data, clinical records, patient-reported state, behavior, interventions, environment and outcomes converge into one governed human context. Each observation preserves timestamp, provenance, confidence and truth class; derived, inferred, simulated and reference state remain distinct from measured patient truth. Expected-but-missing or stale signals are explicit blind spots rather than values to fabricate.

Treat the owner's "human surveillance" shorthand as **permissioned observability**, not covert monitoring. Purpose-bound consent, least privilege, review boundaries, access lineage and revocation wrap every projection and action. New pages, agents and domain engines should integrate with the existing longitudinal/consent/replay primitives rather than create another isolated truth store.


## Objective

Develop Panacea quickly without destroying existing work. Correctness, clinical safety, maintainability, security, provenance and production stability remain hard constraints.

## Owner directive: branch + pull request flow (supersedes direct-to-main, 2026-09-29)

GitHub main is the source of truth and stays always-deployable. The 2026-09-18 direct-to-main rule is **retired**: the owner now requires feature branches and pull requests. The canonical flow is in [`CLAUDE.md`](CLAUDE.md) §5–§6.

Traffic rules:
1. `git fetch origin && git pull --ff-only` (or rebase your own branch onto `origin/main`) before branching, before opening the PR, and again before every later push — not just once per session. A stale local main hides commits that already landed and causes avoidable conflicts.
2. Preserve already-landed work and inspect overlapping open PRs (`gh pr list --state open`, add `--search <keyword>` when useful) **before touching shared files and before building any new feature** — not just before editing shared files. A human reviewer being slow to merge does not mean the capability is missing: an open, unmerged PR already counts as "this exists." Extend or reconcile that PR instead of opening a duplicate.
3. Open a PR into main; merge only with exact-head CI green and review. Default: agents do not merge their own PRs. The `docs/governance/README.md` guarded-merge Integrator process (independent review from a different lane, never merge over red, never approve your own PR) is the documented exception that supersedes this default when a reviewed, CI-green PR is stalled only on human bandwidth — use it instead of opening a second, competing PR for the same capability.
4. Never force-push shared history or push directly to main.
5. If main advances, rebase your own branch onto it.
6. Validate before pushing and inspect CI after; a red gate is the next repair task. Never bypass or weaken tests, security checks or biomedical gates to make status green.
7. A PR is not done when it is opened. Follow it to a terminal state — merged or explicitly closed with a reason — using `/steward` or the `/ship` flow; "I opened a PR" is not a stopping point if it then sits unreviewed or unmerged while you move to unrelated work.
8. Only Claude may take over, resolve conflicts on, push to, close or supersede a branch/PR authored by a different AI agent (owner rule, 2026-10-23, `docs/governance/JOB_DESCRIPTIONS.md`); other lanes leave a review comment or a TASK_BOARD row for Claude instead of overwriting another agent's branch.

## Agent autonomy and collaboration

The latest explicit owner/user instruction outranks agent-authored process or architecture recommendations.

Claude Code, ChatGPT/Codex and other authorized builders may improve, refactor or replace one another's implementation when it produces a stronger integrated result. No file or subsystem is permanently reserved for one agent.

Agents may deviate from older agent recommendations, including sequencing and architecture, when current evidence supports a better approach. Material changes should preserve the owner's intent, useful capabilities, data compatibility where required, and clinical/safety boundaries.

Default behavior is preserve → understand → integrate → improve. Do not sabotage another agent, delete working capability for stylistic preference, or add bureaucracy that exists only to protect an agent's past choices.

## Simultaneous product lanes

Independent lanes may continue concurrently:
- UI/UX, motion, responsive behavior, accessibility and design system;
- frontend behavior and feature convergence;
- backend, APIs, database/Supabase and integrations;
- AI orchestration, evaluation, clinical reasoning infrastructure and safety;
- Body Exposure and biomedical simulation;
- tests, CI, observability, security and repository hygiene;
- analytics, localization, documentation and tooling.

A real shared dependency should block only the work that depends on it.

## Cognitive Translation Kernel — mandatory

All current and future agents must treat Panacea as one Computational Human superapp with two coupled kernels: the **Human State Kernel** and the **Cognitive Translation Kernel**.

Use the universal interaction grammar `SEE -> ASK -> ZOOM -> WHY -> WHAT IF -> ACT`.

Hard execution laws:
- maximum scientific depth internally; minimum cognitive friction externally;
- simplify representation, **never** scientific truth;
- no visualization/page/module owns an independent human state;
- observed, estimated and simulated lanes remain distinct;
- provenance and uncertainty remain recoverable at deeper disclosure;
- semantic/cognitive zoom changes resolution, not reality;
- `WHY` traverses evidence/mechanism without converting association into causation;
- `WHAT IF` uses isolated counterfactual branches and never rewrites real history;
- prefer one shared scientific object projected into many surfaces over duplicate feature-specific models;
- when a surface feels fragmented, consolidate around canonical state/projection contracts before adding breadth.

Canonical implementation: `src/lib/cognitiveTranslationKernel.ts`.
Canonical architecture: `governance/doctrine/PANACEA_COMPUTATIONAL_HUMAN_PLATFORM.md#1b-cognitive-translation-kernel--infinite-depth-finite-interface`.

### Category-page convergence — mandatory

Treat **page = semantic category projection**, never page = feature silo.

Canonical first-class category pages are:
`Human | Health | Clinical | Explore | Simulate | Records | For You`.

Execution rules:
- Home is an entry surface, not another domain state.
- Panacea AI is an orchestration/interaction layer across categories, not an eighth silo.
- feature routes remain deep, searchable child views under a category page;
- every category projects `canonical-human-state`; category switches change lens/task context, never the represented human truth;
- preserve product-space ancestry beneath category pages for orientation and backward compatibility;
- cross-cutting longitudinal evidence belongs to Records, while interpretation/actions remain available from the relevant Human, Health or Clinical lens;
- prefer routing an existing feature into the correct category over creating another top-level page.

Canonical implementation: `src/lib/superPages.ts`.
Regression contract: `scripts/uji/hirarki-navigasi.mts`.

## Body Exposure operating model

Body Exposure is a single Unified Human Simulation Projector, not a collection of unrelated visual demos.

Read `docs/body-exposure/HUMAN_DIGITAL_TWIN_GOLD_STANDARD.md` first: one Universal Human Gold Standard for the whole body, no organ-specific "gold standard" module (enforced by `scripts/uji/standar-emas-universal.mts`).

All body simulation work should converge on one persistent context:
- body system / organ / structure selection;
- source-backed 3D spatial reference;
- whole-body-to-genome scale;
- physiology/pathophysiology scenario;
- movement/biomechanics state;
- cellular/metabolic/genomic state;
- surgical/imaging/pharmacology projection;
- evidence provenance and boundary.

Canonical scale:
body → system → organ → tissue → cell → organelle → molecule/pathway → genome.

Canonical projection domains:
3D anatomy → physiology → pathophysiology → biomechanics → cell/metabolism → genome → surgery → pharmacology/imaging.

Reuse existing engines as plugins in the shared projector and progressively couple their state. Prefer one strong spatial/simulation engine over more standalone pages.

## Validation

Build and test expectations remain meaningful even though PR gating is retired.

- Preserve deterministic frontend tests and validators.
- Preserve Body/WebGL and mobile smoke coverage.
- Preserve server build/typecheck/tests.
- Preserve security baselines and Academic Accuracy Gate.
- Diagnose concrete failures rather than editing tests to hide them.
- Never claim a check ran when it did not.

For an authorized direct-main commit, a post-commit CI failure is a forward-fix priority, not a reason to fabricate success.

## Biomedical and scientific boundary

For anatomy, physiology, pathology, pharmacology, surgery, genomics, longevity and related medical behavior:
- retain authoritative source identity, provenance and uncertainty;
- keep measured, reference, simulated, derived and unsupported states distinct;
- never fabricate citations, geometry, reviewer identity or validation;
- never convert generic atlas geometry into patient-specific anatomy or operative targeting;
- never present a synthetic teaching model as a measured patient state;
- high-risk clinical publication remains blocked until actual qualified human review is recorded.

## Engineering behavior

Prefer the smallest coherent change that advances the shared architecture, but Claude Code may perform larger refactors when fragmentation itself is the problem.

Use normal reasoning for routine work, higher reasoning for architecture/debugging/clinical-risk work, and the strongest visual/3D tooling for difficult Three.js/WebGL or advanced simulation tasks. Once a difficult foundation works, return to cheaper routine modes for cleanup, integration and maintenance.

Keep implementation simple, observable and resumable. Leave durable handoff context for long-running work.

## Progress reporting

Report verifiable deltas: current main SHA, concrete capability, tests/CI, deployment evidence and blockers. Do not invent precision or completion percentages.


## Product Maturity & Integration OS — canonical operating layer

For the current maturity-first phase, every present and future agent must also read and apply [PANACEA_PRODUCT_MATURITY_OS.md](governance/doctrine/PANACEA_PRODUCT_MATURITY_OS.md). It operationalizes the Constitution/Humanity charter into a dynamic system for specialization, integration, validation and continuous autonomous R&D.

Its canonical supporting sources are:
- [docs/architecture/PRODUCT_SYSTEM.md](docs/architecture/PRODUCT_SYSTEM.md)
- [docs/architecture/PATIENT_STATE.md](docs/architecture/PATIENT_STATE.md)
- [docs/architecture/KNOWLEDGE_GRAPH.md](docs/architecture/KNOWLEDGE_GRAPH.md)
- [docs/architecture/INTEGRATION_MAP.md](docs/architecture/INTEGRATION_MAP.md)
- [docs/architecture/MATURITY_MODEL.md](docs/architecture/MATURITY_MODEL.md)
- [governance/FEATURE_REGISTRY.yaml](governance/FEATURE_REGISTRY.yaml)
- [governance/MATURITY_REGISTRY.yaml](governance/MATURITY_REGISTRY.yaml)
- [governance/RISK_REGISTRY.yaml](governance/RISK_REGISTRY.yaml)
- [governance/RND_BACKLOG.yaml](governance/RND_BACKLOG.yaml)
- [automation/AUTONOMOUS_RND_LOOP.md](automation/AUTONOMOUS_RND_LOOP.md)

These are living repository state, not aspirational paperwork. A capable agent must update the relevant registry when repository evidence materially changes feature relationships, maturity, risk or R&D priority. Do not invent status merely to make the registry look complete.

When the owner says **"lanjut" / "continue"** without a narrower task and execution access is available, use the autonomous loop:

`SCAN -> MAP -> GAP DETECTION -> PRIORITIZE -> SELECT ONE VERTICAL SLICE -> IMPLEMENT -> INTEGRATE -> VALIDATE -> UPDATE SOURCE OF TRUTH -> COMMIT -> VERIFY -> REASSESS -> REPEAT`.

The current default is **maturity and integration before new breadth**. Research may discover new opportunities continuously, but an idea does not become a feature until it passes evidence, real-problem, named-user, system-fit, reuse and validation gates.

## Vertical Computational Human Doctrine — mandatory

Every agent must read and apply [PANACEA_VERTICAL_COMPUTATIONAL_HUMAN_DOCTRINE.md](governance/doctrine/PANACEA_VERTICAL_COMPUTATIONAL_HUMAN_DOCTRINE.md) together with the Computational Human Platform doctrine.

The default scientific direction is **vertical depth before horizontal breadth**. A mature biological capability must not leave scientifically relevant intermediate levels hidden between whole-person/system/organ anatomy and tissue, microarchitecture, cell, organelle, molecular mechanisms, RNA/chromatin/DNA. Missing relevant layers must be exposed as `VERTICAL GAP — NOT YET MODELED`, never disguised by polished UI, cinematic 3D, generic organ meshes, decorative particles, fabricated biology or unsupported expert-sounding claims.

Hard prohibitions: **superficial, artificial/fabricated and subjective/unsupported representations**. Observed, derived, estimated-latent, simulated, population-reference and unknown states must remain distinguishable. Visualization itself is subject to the No Hollow Gap Principle: scientific fidelity and provenance outrank spectacle.


## Depth-over-dispersion execution law — mandatory

All agents must treat breadth as discovery and **validated depth as the default execution mode**. Use:

`EXPLORE -> SELECT -> COMMIT -> DEEPEN -> INTEGRATE -> TEST AGAINST REALITY -> REFINE -> JUSTIFIED EXPANSION`.

Do not fragment implementation across many shallow fronts while a higher-value vertical slice remains incomplete. Drive selected work through shared state, mechanism, coupling, validation, projection and outcome/error feedback as applicable; record genuine external blockers instead of disguising them with new features or visual polish. Reuse deep primitives horizontally only after they are defensible.


## Longitudinal coupled-system requirement

All future computational-human work must preserve the longitudinal operating law from [PANACEA_VERTICAL_COMPUTATIONAL_HUMAN_DOCTRINE.md](governance/doctrine/PANACEA_VERTICAL_COMPUTATIONAL_HUMAN_DOCTRINE.md).

Do not implement independent organ snapshots when a causal/time-dependent relationship exists. Model changes as ordered state transitions with explicit concurrent processes, cross-system domino effects, compensation/counter-regulation, conservation constraints where applicable, uncertainty and parent provenance.

The target is one synchronized biological operating system: different engines may run at different time steps, but all must participate in the same dependency-aware temporal graph.


## Reality Engine / compounding human depth — mandatory

Every current and future agent working on computational-human, Clinical, AI-EMR, Body Exposure, simulation, devices, longitudinal health, or physiological modeling must read and apply [docs/superpowers/specs/2026-09-27-reality-engine-compounding-human-model-design.md](docs/superpowers/specs/2026-09-27-reality-engine-compounding-human-model-design.md).

“Vertical deepening” now has two simultaneous axes:
1. biological continuity: whole person -> system -> organ -> tissue -> cell -> organelle -> molecular/RNA/DNA;
2. longitudinal compounding depth: personal calibration -> temporal continuity/replay -> causal explanation -> Reality Gap/uncertainty -> prediction-vs-reality falsification -> outcome feedback/recalibration.

The Reality Engine doctrine requires future work to expose what is unknown, preserve prediction error, improve parameter identifiability before personalization, keep counterfactual branches isolated from real history, and use additional model capability to improve falsifiability and validated depth rather than merely generate more features.

Hard prohibitions:
- do not overfit personalization;
- do not invent hidden physiological state to make the model appear complete;
- do not hide uncertainty or Reality Gaps;
- do not rewrite historical interpretation with newer model outputs without preserving the original version;
- do not treat correlation as causation;
- do not present counterfactual branches as real or guaranteed outcomes;
- do not silently use private user data for population/model training.

This is approved architecture. It does **not** mean the Reality Engine runtime, Biological Git, Reality Gap Registry, calibration engine, Active Sensing, counterfactual runtime, or Human Model SDK are already implemented.
