# Human Causal Observatory: what is built, what is next, what is vision

Status as of 2026-12-15. The Human Causal Observatory is the north star for Body: connect a
person's own recorded observations over time with mechanistic knowledge, and explain them
honestly. This page keeps the vision apart from what exists, so nothing is claimed before it is
built and verified.

Levels follow the capability ledger (`docs/governance/CAPABILITY_EVIDENCE_LEDGER.md`):
L0 concept only, L1 code exists, L2 tests pass locally, L3 tests pass in CI, L4 production
verified, L5 independently validated, L6 clinical and regulatory readiness.

## Built now (present-day slice)

| Piece | Where | Truth class | Level today |
| --- | --- | --- | --- |
| Longitudinal event store with point-in-time snapshots (`metricSnapshotAt`), provenance, consent and clinician review envelopes | `src/lib/panaceaLongitudinalState.ts` | measured / patient-recorded | already on main |
| Body Timeline: time slider over the person's own recorded numbers per organ system; value at t is the last reading at or before t, never interpolated; lab ranges only from `JENIS_LAB` with their source; "up/down" compares two real readings and is labelled a trend, not a cause or prediction | `src/domains/body-exposure/engine/bodyTimeline.ts`, `ui/BodyTimeline.tsx` | measured | not yet in the ledger (unclassified); tests pass locally |
| What-if simulator using the published Framingham general CVD equation (D'Agostino 2008), inputs limited to its derivation range (age 30 to 74) | `src/pages/bodyhub/HealthSimulator.tsx`, `src/lib/riskModels.ts` | educational model | already on main; labelled "not a clinically validated Panacea decision" |

Rules for every slice: no autonomous diagnosis, no treatment changes, no personalised
prediction presented as clinical. What-if output stays labelled "edukasi, bukan prediksi
klinis" unless a validation study and clinical approval exist.

## Next, buildable with present data and tools

1. Show the population, variables and limits of each published calculator next to its result
   (Framingham: derivation cohort, age range, what it leaves out). Evidence needed: the
   original paper's methods section, cited by DOI.
2. "Drift" visual language for the timeline: a recorded value moving across a recorded range
   boundary, drawn as a trend line, never as a cause. Evidence needed: none beyond the
   recorded readings and the stated range source.
3. Uncertainty on what-if results: show how the risk moves when an input changes within its
   measurement error. Evidence needed: published analytical variability for each input.

## Vision only (L0, not built, not claimed)

| Idea | Why it is not buildable now | Evidence and approvals it would need |
| --- | --- | --- |
| Counterfactual "clone" of one person from physics-informed neural networks, claiming individual (N=1) accuracy | No validated individual-level physiological model; no ground truth to test an N=1 counterfactual against | Prospective validation against measured outcomes, published model, clinical and regulatory review |
| Reverse "bifurcation point" diagnosis (finding the moment a person tipped toward disease) | Causal attribution from one person's observational data is not identifiable without strong assumptions | Causal-inference methodology review, external validation cohorts, clinician oversight |
| In-silico trials on 100 million shadow twins | Requires validated population-scale simulators and massive compute; also touches the P0 rule that patient data does not leave the device or hospital | Validated simulators, synthetic-data governance, ethics review, paid infrastructure approved by the owner |
| Detecting an immune response 48 hours before symptoms | Needs continuous sensor data plus labelled infection outcomes; no such validated model in the app | Prospective study with sensors and confirmed infections, sensitivity and specificity reported, regulatory clearance for a diagnostic claim |
| Planetary aggregation of physiological signals | Conflicts with the P0 rule: patient data stays on device or in the hospital | Consent design, de-identification proven against re-identification, data-protection approval, legal basis per country |
| Inherited family physiology models | Needs consented family-linked records and genetics; none exist in the app | Family consent design, genetic counselling pathway, validated heritability models |

Each vision row stays at L0 until code exists and the ledger computes a higher level from
evidence. The capability ledger only classifies code paths, so these rows live here rather
than in `governance/CAPABILITY_EVIDENCE_SEED.json`, where a capability with no modules would
compute as L1 and overstate them.
