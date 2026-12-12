# Antimicrobial renal CDS — clinical sign-off package

Engine: `src/domains/clinical-operations/model/antimicrobialStewardshipRenalCds.ts`
Guard: `scripts/qa/antimicrobial-renal-signoff-guard.test.mjs`
Merged in: #3302 (`dcd478e1`). Prepared 2026-12-12.

## Status

| Item | Status |
|---|---|
| Rules implemented in code (5 drugs) | IMPLEMENTED — VERIFICATION PENDING |
| Independent check against the labels by the preparer | BLOCKED — EXTERNAL DEPENDENCY (`dailymed.nlm.nih.gov` is outside the preparer's network allow-list; nothing below was re-read from the label) |
| Clinician / pharmacist sign-off | BLOCKED — CLINICAL SIGN-OFF REQUIRED |
| Reachable from any page, component or server route | NO (enforced by the guard test) |
| `clinically_reviewed` | `false` (unchanged) |
| Audit attestation | `NOT_ATTESTED`, digest `null` |

The label citations in the code and the "read 2026-12-12" notes were recorded by the engineer who wrote #3302. They are that engineer's reading, not an independent verification. Do not treat them as approved.

## What the engine does and does not do

- Adults only (age 18–105), weight 30–220 kg. Pediatrics, pregnancy and CNS-infection dosing are out of scope and refused.
- Creatinine clearance comes from the shared Cockcroft–Gault calculator using **actual body weight** (x 0.85 for female). It estimates CrCl, not measured or estimated GFR.
- Unknown hemodialysis or peritoneal-dialysis status is refused, not defaulted.
- Output is a proxy: `truthClass = clinical_decision_support_guideline_proxy`, `requiresClinicianAcknowledgment = true`.

## Per-drug rule, source, and what the reviewer must check

Source URLs are `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=<setid>`.

| Drug | Rule in code | setid (as cited) | Reviewer must confirm |
|---|---|---|---|
| Meropenem | Adult intra-abdominal indication, 1 g reference regimen only. CrCl >50: 1 g q8h; 26–50: 1 g q12h; 10–25: 500 mg q12h; <10: 500 mg q24h. 25<CrCl<26 refused. Peritoneal dialysis refused. | `12714f80-d6e5-4453-b66c-62f57c16ddfc` (sect. 2.1–2.2, Table 1) | Band edges and the "one-half dose" reading; whether 1 g is the correct recommended dose for this indication; whether the label defines the CrCl method and weight basis |
| Cefepime | Table 2 columns keyed by the ordered usual dose (>60 / 30–60 / 11–29 / <11). Order not matching a usual-dose column: `ORDER_REVIEW_REQUIRED`, no dose computed. HD and PD refused. | `f64c181e-28c5-48ab-aa67-5ca0e3fd079c` (sect. 2.3, Table 2) | Column values; that refusing HD/CAPD is acceptable; neurotoxicity warning wording |
| Piperacillin-tazobactam | Table 1 by CrCl (>40 / 20–40 / <20) with a separate nosocomial-pneumonia column; hemodialysis row 2.25 g q12h (q8h pneumonia) plus 0.75 g after each session. PD refused. | `8ab9d90d-2f7f-4599-a44f-3d0a8f8ab623` (sect. 2.4, Table 1) | Column values; HD row and footnote; vancomycin + pip-tazo nephrotoxicity warning |
| Vancomycin | No fixed CrCl bands (the label has no such table). The ordered dose is echoed with `ORDER_REVIEW_REQUIRED` and `therapeuticDrugMonitoringRequired = true`. | `8eccafe8-40c9-495a-872d-7f45a98ee759` (sect. 2.4) | That withholding bands is the right behaviour; whether a TDM/AUC protocol is to be added by a pharmacist |
| Ciprofloxacin (IV, in dextrose) | No single adjusted dose is printed: label Table 4 gives "200 to 400 mg every 18 to 24 hours" for CrCl 5–29 and the label Highlights give "250 to 500 mg q 18 h". 29<CrCl<=30 and CrCl<5 refused. Oral formulation not covered. | `cbbbf939-3219-4515-a48e-ca264daa4d07` (sect. 2.3, Table 4) | That the two statements in the label really disagree; which one the institution follows |

## Open concerns found while preparing this package

1. **CrCl weight basis.** The engine uses actual body weight. Confirm whether each label states a weight basis, and whether actual weight is acceptable for underweight and obese patients. Out-of-range weights are refused, but the range itself (30–220 kg) is an implementation limit, not a clinical one.
2. **`renalFunctionCategory`** (thresholds 15/30/60/90 mL/min) is a generic staging aid and does **not** come from the drug labels. It must not drive a dose. Confirm it is acceptable as an informational field or remove it.
3. **Meropenem indication scope.** The label's recommended dose differs by indication. The engine accepts only adult intra-abdominal infection. Confirm that is the intended product scope.
4. **Coverage concordance** (`OPTIMAL_TARGETED`, `MISMATCH_INSUFFICIENT_SPECTRUM`, `OVERLY_BROAD_DE_ESCALATE`) and the ESBL and *S. pneumoniae* messages are rule-based and cite no source in the code. They need a source or removal before any surface shows them.
5. **Indonesian context.** No BPOM-approved product information has been checked. Dosing here follows US FDA labels only.

## Safety controls in place

- The engine is not imported by any file in `src/` or `server/src` outside its own domain. `antimicrobial-renal-signoff-guard.test.mjs` fails if that changes, naming the file.
- Pantheon withholds renal dosing for free-text orders (`antimicrobialStewardshipStatus: null`).
- Unsupported dialysis, indication, age, weight and boundary cases throw before any dosing result exists.

## Reproduce locally

```
node --test scripts/qa/antimicrobial-renal-signoff-guard.test.mjs
node --test scripts/qa/frontier-upr-telomere-abx.test.mjs
```

## Reviewer sign-off (leave blank until a real review)

| Drug | Reviewer | Credential (as verifiable) | Date | PASS / FAIL / NEEDS CHANGE |
|---|---|---|---|---|
| Meropenem | | | | |
| Cefepime | | | | |
| Piperacillin-tazobactam | | | | |
| Vancomycin | | | | |
| Ciprofloxacin | | | | |

Do not set `clinically_reviewed = true` or connect this engine to a screen before every row above is filled by a qualified, identifiable reviewer.
