# North Star Protocol: the target every AI builds toward

> **Mandatory for every editor:** read the [Clinical Data Safety Gate](CLINICAL_DATA_SAFETY_GATE.md) before editing clinical data paths or proposing their release. No real-patient intake or sharing without verified controls and approval.

Audience: any AI model working on Panaceamed (Claude, Gemini, Kimi, ChatGPT/Codex, DeepSeek, Qwen, or any later model). Read it after [AGENT_ENTRYPOINT.md](AGENT_ENTRYPOINT.md) and before you pick a task.

Sources: the owner's master mind maps (images, 2026-12-04) and their interactive HTML version, transcribed into this file. They describe the **target**. They are not a report of what already works. Every status below is a claim until a test or a screenshot on the current `main` SHA proves it.

## 1. One sentence

**One Human · One Longitudinal State · One Digital Twin · One Intelligence Layer.** Everything a person records (wearables, vitals, labs, scans, encounters) lands in one longitudinal state per human. Every superpage reads that same state. No page owns private copies of health data.

## 2. Principles: break one and the PR is rejected

| Rule | Meaning in code |
|---|---|
| Reuse > Create | Extend an existing page, engine or component. A new page, studio or dashboard needs a removed one in the same PR. |
| Connect > Duplicate | One function lives in one module; superpages import it. |
| Real data > Implied data | Show the person's own recorded value, or an empty state. Never show a placeholder number, a "Readiness 88" or a predetermined future delta. |
| Provenance > Certainty | Every displayed number carries its source (device, lab, manual, model) and its truth class (`recorded`, `derived`, `reference`, `simulated`). |
| Depth > Dispersion | Make one flow work end to end before starting another. |
| Fail closed | Missing input gives `null` plus an empty state, never `0` and never a guess. |
| Visual > Text | The 3D body, charts and controls are the interface. Long explanatory cards are not features. |
| Human-in-the-loop | Diagnoses, prescriptions and high-risk actions need clinician verification. AI output is a draft. |

## 3. The superpages (routes verified in `src/main.tsx`)

| Superpage | Route(s) | Job | Reads from the state |
|---|---|---|---|
| A. Home | `/` | Command overview, priority tasks, universal search, emergency red-flag escape | Today's signals, open follow-ups |
| B. For You | `/for-you` | Non-clinical life domain: wearables, sport, sleep, nutrition, recovery, education | Wearable and habit streams. It stays an isolated, non-clinical domain |
| C. Body | `/tubuh` (stage), `/body-exposure` (full-screen atlas) | Digital twin: whole body → system → organ → tissue → cell → organelle → molecule, plus physiology, pathology, biomechanics and CAD/CAE | Every metric, mapped to a body system |
| D. Clinical | `/clinical`, `/clinical-hub` | AI-EMR, anamnesis → DDx/CDSS → orders → SOAP, MedSciHub 4 pillars | The same longitudinal record, clinician-verified |
| E. Operations / Admin | facility and ops modules | Scheduling, queue, beds, OR, verification, claims, quality | Aggregates, never raw personal data without a role |

Supporting routes: `/scan` (capture and twin), `/sync` (wearable and health import or export), `/med-study` (education). Note: `/body` is Body Composition, **not** the Body superpage.

Knowledge and creation superpages (target). A route is listed only where `src/main.tsx` has one today:

| Superpage | Existing route | Job |
|---|---|---|
| F. MedSciHub | inside D. Clinical and C. Body | Medical science knowledge base, 4 pillars |
| G. PaperClinis | none yet | Clinical papers and evidence appraisal |
| H. Calculator | `/calculator-hub`, `/clinical-calculators` | Clinical scores and formulas, each with its source |
| I. Soal & Assessments | none yet | Question banks, exams, competency checks |
| J. Edukasi | `/education`, `/med-study` | Learning paths for patients, students and clinicians |
| K. Innovator · L. Invent · M. Discovery | none yet | Idea → prototype → research pipeline |

**Contributor and verifier flow** (F, G, I, J, M): Contributor → Reviewer/Verifier → Scientific validation → Publication / index / knowledge base → Reputation and incentives. Unverified content is labeled as such and is never shown as clinical guidance.

## 3a. Organ systems are first-class

Every organ system, and **its physiology above all**, is equally important. Each atlas system (cardiovascular, nervous, respiratory, digestive, urinary, endocrine, reproductive, lymphatic-immune, musculoskeletal, sensory/ENT, integumentary) must map to its own physiology domain, with sourced mechanisms and coupling loops. Never leave a system as "context only". Physiology shows mechanisms and teaching relationships, not patient predictions.

## 3b. Architecture, depth and roadmap (target frame)

- **Layers:** L1 Infrastructure · L2 Integration (APIs, HL7 FHIR, SATUSEHAT) · L3 Data & Knowledge · L4 Domain services · L5 Intelligence (the engines in §6) · L6 Application (the superpages).
- **Depth of any feature:** D0 Foundation · D1 Visualization · D2 Digitalization · D3 Intelligence · D4 Simulation · D5 Execution · D6 Outcomes. Say which depth a PR reaches; do not skip a level.
- **Roadmap:** P1 Foundation (0–6 months) · P2 Expansion (6–12) · P3 Innovation (12–24) · P4 Translational (24–36) · P5 Ecosystem (>36).
- **End-to-end model:** Acquire → Understand → Analyze → Design/Simulate → Test & Validate → Deliver → Monitor & Improve.
- **Domain expansions (PLANNED):** space and extreme medicine, global collaboration, advanced therapeutics, medical engineering, neuro and BCI, Hospital OS.

## 3c. Master Architecture Blueprint (owner images, 2026-12-04): what it adds

The blueprint locks the shell to **four superpages only**: HOME (command centre), BODY (3D/4D spatial human), CLINICAL (unified medical OS, all knowledge and creation modules above nest here as split panes and drawers) and FOR YOU (isolated personal space). Everything in §3 that is not one of the four lives beneath one of them; nothing else is a top-level destination.

| Rule | Meaning in code |
|---|---|
| Cross-cutting floating OS layer | Eden AI chat, universal search, notifications and auth/RBAC overlay all four superpages. **No separate `/chat` route**: a standalone chat or search page is a gap to close, not a destination to add to. |
| Hard PHI firewall | No AI-EMR data, diagnosis or PHI reaches FOR YOU, its community or its coaching. Records, EMR and clinical tools always resolve to CLINICAL. |
| Hybrid AI and PHI redaction gateway | Frontier LLMs and a serverless MedGemma sit behind one gateway that redacts PHI first. No raw PHI leaves it. |
| Twin provenance | Every twin value is labelled Reference, Measured or Simulated, and is never presented as another class. |
| UI/UX law | Dominant canvas (75–90 %), collapsible inspector drawer, one AssistiveTouch dock. Reuse > Create, zero card soup, zero dead buttons. |
| Mandatory MD gate | Draft → Reviewed → Signed. Nothing clinical is auto-signed. |
| Contributor–verifier loop | Contributor → expert verifier → audited publish (MedSciHub, PaperClinis, MedEd). |
| Closed-loop dataflow | Ingest → canonical state → AI reason and simulate → MD gate → deliver and FHIR sync → 4D twin and learning. |

Blueprint roadmap, in build order: **P1** shell lock and UX cleanup · **P2** 3D/8K body and atlases · **P3** AI-EMR and MedSciHub · **P4** MedEd and MD wedge · **P5** Hospital OS, Facility Architect and SATUSEHAT · **P6** frontier R&D (4D twin, BCI, robotic surgery sim, drug discovery, SEA expansion). Work on a later phase does not start while an earlier one has open gaps that block it.

## 4. Wearable data flow (the spine every feature hangs on)

```
Wearables / phone / lab / EMR / uploads
  → /sync adapters (Apple Health, Google Fit, Garmin, Oura, Whoop, Strava, FHIR/HL7, SATUSEHAT: target)
  → canonical longitudinal state         src/lib/panaceaLongitudinalState.ts
  → metric → body system mapping         src/lib/sinyalPribadiSistem.ts (sistemUntukMetrik)
  → superpages:
      Body      : the system lights up on the 3D body (/tubuh?system=<id>), trend per system
      For You   : daily view, coaching context (non-clinical)
      Clinical  : the same values inside the AI-EMR, with source + timestamp
      Home      : what changed, what needs action
```

Rules for this spine:
- A metric with no honest organ mapping stays unmapped (see the hematology note in `sinyalPribadiSistem.ts`). Never force one.
- A device value is `recorded`. A computed value (HRV score, VO₂max estimate) is `derived` and names its formula.
- Camera or phone estimates never claim diagnostic accuracy. Images stay local. Face photos are never persisted.
- If no device is paired, every superpage shows its empty state and the single action that fills it (usually "Open /sync").

## 5. End-to-end workflow (10 steps, any feature)

Discover/onboard → Capture data → Understand context → Analyze & model → Simulate/predict → Recommend/decide (clinician for clinical) → Execute/document → Monitor outcome → Learn longitudinally → Improve continuously.

When you build a feature, state which steps it implements and which existing module feeds the step before it.

## 6. Intelligence engines (internal names, one OS)

Aesculapius (clinical intelligence) · Genesis (anatomy and biology) · Neurogenesis (neuroscience) · AI Synthesis (cross-domain reasoning) · Omnivita (daily living) · Omnicausalis (causal physiology, `src/domains/omnicausalis`) · Omniversal (orchestration and interoperability) · Prometheus (robotic embodiment and restoration, `src/domains/prometheus`) · Aureum Century (long-term capability growth).

All engines sit behind one OS. **No engine gets its own page.** An engine surfaces inside the superpage where its output is used.

## 7. Maturity: tell the truth about it

The mind map labels nodes ACTIVE, PARTIAL or PLANNED. Treat those labels as the author's estimate:
- Only call something ACTIVE when a test in `scripts/uji` covers it and a screenshot at 390 px and at desktop width shows it working on the current SHA.
- PLANNED items (FHIR/SATUSEHAT adapters, Omnicausalis propagation, 4D twin timeline, facility CAD, BCI, robotics, genomics) must not appear in the UI as working features. Show them as unavailable, or leave them out.
- Business figures (pricing, market size, five-year revenue) in the mind map are planning targets. Never render them as achieved metrics.

## 8. Safety and governance (non-negotiable)

UU PDP / HIPAA-like / GDPR-like data handling · RBAC · encryption · audit trail · consent · clinical provenance · human-in-the-loop for high-risk actions · no autonomous real-patient intervention · simulated surgical control is isolated from patient-connected instruments · no stable identifiers in shareable tokens. The hard rules in [AGENT_ENTRYPOINT.md](AGENT_ENTRYPOINT.md) §4 and in `AGENTS.md` win over anything here.

## 9. Checklist before you open a PR

1. Which superpage does this change, and did you extend it rather than add a page?
2. Which state fields does it read? Are they real, with provenance, and empty-safe?
3. Which of the 10 workflow steps does it serve?
4. Does every displayed number trace to a recorded or derived source? (No fabricated metrics.)
5. Are there screenshots at 390 px and at desktop width, plus a test that fails before the change and passes after?
