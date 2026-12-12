# Antibiotic renal dosing (#3302) — evidence package and pharmacist sign-off

Feature id: `CDS-ABX-RENAL-DOSING`
Engine: `src/domains/clinical-operations/model/antimicrobialStewardshipRenalCds.ts` (merged in #3302, `dcd478e16`)
Only entry point: `src/domains/clinical-operations/model/antimicrobialRenalReleaseGate.ts` → `requestAntimicrobialRenalDosing`
Evidence version: SHA-256 over the engine source and this file (`ANTIMICROBIAL_RENAL_EVIDENCE_SHA256`); reviewers sign its first 40 hex characters (`ANTIMICROBIAL_RENAL_EVIDENCE_VERSION`).
Prepared 2026-12-12 by an AI engineering session. This package is evidence for a human reviewer. It is not an approval.

## Status

| Item | Status |
|---|---|
| Five-drug rules implemented | IMPLEMENTED — VERIFICATION PENDING |
| Rule tables compared with the cited DailyMed labels | VERIFIED (machine-read label text, see method; not a pharmacist check) |
| BPOM-approved Indonesian product information | BLOCKED — NOT CHECKED (no BPOM source read) |
| Pharmacist / clinician sign-off | BLOCKED — CLINICAL SIGN-OFF REQUIRED |
| Lifecycle | `EVIDENCE_PREPARED` (next: `UNDER_REVIEW` when a reviewer starts) |
| Actionable output on any path | NONE — the release gate withholds every call; the raw evaluator is not exported from the domain |
| `clinically_reviewed` | `false` (unchanged) |

## Method and its limits

- Each label was read on 2026-12-12 through DailyMed `drugInfo.cfm?setid=…` pages (the fetch tool served stored copies captured between 2026-10-20 and 2026-12-07). Direct download of the SPL XML was blocked in this session.
- Quotes below are the label text as returned. The cefepime table was returned as a reconstructed grid, not verbatim cells; the reviewer must re-read Table 2 on the label.
- These are US FDA labels for specific manufacturers. They are not Indonesian (BPOM) product information and they may differ from the product a hospital stocks.

## Per-drug comparison

| Drug | Label (setid, manufacturer, revision) | Label text | Code | Result |
|---|---|---|---|---|
| Meropenem IV | `12714f80-d6e5-4453-b66c-62f57c16ddfc`, Fresenius Kabi, rev. 8/2020 | Sect. 2.1: "1 gram given every 8 hours for intra-abdominal infections". Table 1: >50 recommended dose q8h; 26–50 recommended dose q12h; 10–25 one-half q12h; <10 one-half q24h. CrCl by Cockcroft–Gault "may be used"; hemodialysis: "inadequate information". | Intra-abdominal only: 1 g q8h / 1 g q12h / 500 mg q12h / 500 mg q24h; 25<CrCl<26 refused; HD and PD refused | MATCHES |
| Cefepime IV | `f64c181e-28c5-48ab-aa67-5ca0e3fd079c`, Hikma, rev. 6/2025 | Table 2 columns by usual dose 500 mg q12h / 1 g q12h / 2 g q12h / 2 g q8h. 30–60: 500 q24, 1 g q24, 2 g q24, 2 g q12. 11–29: 500 q24, 500 q24, 1 g q24, 2 g q24. <11: 250 q24, 250 q24, 500 q24, 1 g q24. CAPD and hemodialysis rows exist. Sect. 5.2: encephalopathy "Most cases occurred in patients with renal impairment who did not receive appropriate dosage adjustment." | Same four columns and bands; order not matching a column → `ORDER_REVIEW_REQUIRED`, no dose; 29<CrCl<30 refused; CAPD and HD refused | MATCHES (re-read Table 2 cells) |
| Piperacillin-tazobactam IV | `8ab9d90d-2f7f-4599-a44f-3d0a8f8ab623`, Zosyn Galaxy (Wyeth/Pfizer), rev. 12/2022 | Table 1, all indications except nosocomial pneumonia / nosocomial pneumonia: >40: 3.375 q6h / 4.5 q6h; 20–40: 2.25 q6h / 3.375 q6h; <20: 2.25 q8h / 2.25 q6h; hemodialysis: 2.25 q12h / 2.25 q8h; CAPD: 2.25 q12h / 2.25 q8h. Footnote: 0.75 g "following each hemodialysis session on hemodialysis days". Sect. 5.6: with vancomycin "may be associated with an increased incidence of acute kidney injury". The label does not state how CrCl is estimated. | Same table and HD row with the 0.75 g note; CAPD refused | MATCHES (CAPD row exists on the label but is not implemented) |
| Vancomycin IV | `8eccafe8-40c9-495a-872d-7f45a98ee759`, Novus / Hikma, rev. 8/2025 | Sect. 2.4: no CrCl table. "The initial dose should be no less than 15 mg/kg, in adult patients with any degree of renal impairment." "Measure trough vancomycin serum concentrations to guide therapy". Anephric: 15 mg/kg then "1.9 mg/kg/24 hr". | No band; order echoed with `ORDER_REVIEW_REQUIRED` and TDM required; HD refused | MATCHES (withholding is consistent with the label) |
| Ciprofloxacin IV (in dextrose) | `cbbbf939-3219-4515-a48e-ca264daa4d07`, Hospira, rev. 9/2024 | Table 4: >30 "See Usual Dosage"; 5 to 29 "200 to 400 mg every 18 to 24 hours". Highlights: "Adults with creatinine clearance 5 to 29 mL/min 250 to 500 mg q 18 h". No dialysis statement in sect. 2.3. | No single dose printed; 29<CrCl≤30 and <5 refused | MATCHES (label contradiction confirmed) |

## What the reviewer must decide

1. **CrCl method and weight basis.** Meropenem, cefepime and ciprofloxacin labels give Cockcroft–Gault with "Weight (kg)" and do not say actual, ideal or adjusted weight. The engine uses actual body weight (×0.85 female). Zosyn and vancomycin labels give no method. Decide the weight policy for underweight and obese adults. The engine estimates CrCl; it is not measured GFR or eGFR.
2. **Steady state.** Cefepime and ciprofloxacin labels require serum creatinine that represents a steady state. The engine cannot know this; decide whether an AKI flag must block the calculation.
3. **Scope refusals.** Meropenem other indications, cefepime CAPD/HD, pip-tazo CAPD, vancomycin anephric dosing, oral ciprofloxacin, age <18, pregnancy and CNS infection are refused. Confirm or ask for them.
4. **`renalFunctionCategory`** (15/30/60/90) and **coverage concordance** messages (ESBL, *S. pneumoniae*) have no label source. Approve as informational, cite a source, or remove.
5. **Ciprofloxacin** label disagreement: which statement the institution follows.
6. **Indonesia.** Compare with the BPOM-approved product information for the products actually stocked.
7. **Hepatic dosing, interactions, contraindications** were not part of this comparison.

## Access paths checked

| Path | Before this change | After |
|---|---|---|
| Domain barrel `src/domains/clinical-operations/index.ts` | exported the raw `evaluateAntimicrobialStewardship` | exports only the gate |
| Pages / components / server routes / AI tools | no consumer of the engine | no consumer; the gate withholds if one is added |
| Pantheon console (Visit OS route, live UI) | printed "Cefepime 1g q12h (renally adjusted) or … Linezolid 600mg q12h" for a CrCl 28 preset — Table 2 gives 500 mg q24h for the 1 g column at CrCl 11–29 | prints no antibiotic dose; asks for pharmacist review |
| Direct API | no endpoint exists | still none |

A static guard that fails when any page or server file imports the engine is proposed separately in PR #3306.

## How a release would happen (none has)

1. Reviewer reads this package and the label pages, and runs `node --test scripts/qa/antimicrobial-renal-release-gate.test.mjs scripts/qa/frontier-upr-telomere-abx.test.mjs`.
2. Reviewer signs the attestation (PR #3308, `POST /api/clinical-attestations`) for feature `CDS-ABX-RENAL-DOSING` and version `ANTIMICROBIAL_RENAL_EVIDENCE_VERSION`, with credential, checklist and written rationale. An AI-marked request is refused. The signer may not be an engine contributor or administrator.
3. A human records the regulatory determination (medical-device classification, institutional approval). Approval does not establish regulatory compliance.
4. The owner moves the lifecycle to `AUTHORIZED_FOR_CLINICAL_USE` in a reviewed PR.
5. At use, the server supplies the user's STR/SIP access decision and the responsible clinician's authorization for that patient.

Any edit to the engine or to this file changes the evidence hash; the test forces the pin to be updated, which makes the earlier signature stale and the gate withholds again (`REVALIDATION_REQUIRED`).

## Reviewer sign-off (leave blank until a real review)

| Drug | Reviewer | Credential (verifiable) | Date | PASS / FAIL / NEEDS CHANGE | Rationale |
|---|---|---|---|---|---|
| Meropenem | | | | | |
| Cefepime | | | | | |
| Piperacillin-tazobactam | | | | | |
| Vancomycin | | | | | |
| Ciprofloxacin | | | | | |

Do not set `clinically_reviewed = true`, change the lifecycle, or connect the gate to a screen before every row is filled by a qualified, identifiable reviewer.
