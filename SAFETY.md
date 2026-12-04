# Safety by intended use

Before changing a feature, identify affected people, operating environment, foreseeable misuse and the consequence of an incorrect result. Record hazard, causes, controls, tests, residual risk, responsible reviewer and review date in the [risk registry](governance/RISK_REGISTRY.yaml). Its result-closure entry documents a concrete failure: inferring clinician review or a deadline from a generic chart. Only the corresponding attributed event may close that step.

| Intended use | Boundary and evidence |
|---|---|
| Educational | Show reference material, asset provenance, version, population and limitations. |
| Research | Label simulated inputs and outputs. Keep research identifiers, storage, permissions and exports outside authoritative clinical writes. |
| Wellness | Accept voluntary goals and measurements with source, consent, freshness, units and missingness. Preserve the ability to stop. |
| Administrative | Verify role and facility scope on the server. A scheduled action requires a separate completion event. |
| Clinical workflow assistance | Bind patient, encounter, author, facility and version to each write. Test stale context, rejection, retry, audit and recovery. |
| Clinical decision support | Show applicable population, source, version, uncertainty, contraindications, calibration and missing inputs. Require qualified review before action. |
| Potential medical device | Establish indication, jurisdiction, risk controls, human factors, independent validation and external authorization before activation. Keep unvalidated surgical, prosthetic and stimulation outputs virtual. |

## Controls across the clinical journey

1. Verify user, patient, tenant, role, purpose and scope before reading, exporting or writing. Obtain required consent and support withdrawal. Check again after a context switch. Use minimum necessary data, encrypted transport and storage, restricted keys and access logs. Validate actual infrastructure settings with redacted evidence.
2. Preserve observations, patient reports, clinician findings, model estimates, AI drafts and simulations as distinct records. Retain source, timestamp, units and uncertainty through exchange. Missing values remain unknown. An amendment preserves the original record and its author.
3. Treat retrieved text, uploaded records and model output as untrusted input. Validate structured outputs, enforce tool permissions on the server and obtain explicit human attestation for consequential actions. Medication changes, diagnostic decisions and clinical orders require an authorized professional.
4. Evaluate models on independent representative data with prespecified thresholds, subgroup uncertainty, calibration, abstention and drift triggers. Record limitations and clinically relevant false positives and false negatives. If a required observation is stale or out of domain, suppress the recommendation and explain the missing evidence.
5. Route urgent concerns through the institution’s approved escalation pathway. Verify local contacts, service availability, acknowledgement and fallback before claiming that escalation works. Restrict unvalidated high-acuity workflows.
6. On a suspected confidentiality breach, misattributed encounter, lost acknowledged write or unsafe recommendation, isolate the affected operation, preserve redacted event identifiers, notify the responsible security and clinical owners through established channels, assess reporting obligations and reconcile records. Resume after reviewed remediation, recovery tests and documented release authorization.

Use [retention policy](governance/RETENTION_POLICY.json), [clinical evidence registry](governance/clinical-evidence-registry.json), [calculator review registry](governance/CALCULATOR_REVIEW_REGISTRY.json) and [acceptance gates](ACCEPTANCE.md). Record post-release incidents, drift, complaints, reach and corrective actions against the same feature and model versions.

## External reference register

Reference selection depends on intended use and jurisdiction. Record applicable edition, amendments, publication date, rights and reviewer for the particular release. Link the publisher’s publication. Licensed ISO/IEC text and controlled terminology require applicable rights before redistribution. These references establish review inputs. Conformity, certification, site authorization and measured outcomes each require separate evidence.

| Authority and dated reference | Application |
|---|---|
| [Indonesia UU 27/2022 on personal data protection](https://peraturan.go.id/files/Salinan%2BUU%2BNomor%2B27%2BTahun%2B2022.pdf), [Permenkes 24/2022, 31 August 2022](https://jdih.kemkes.go.id/documents/peraturan-menteri-kesehatan-nomor-24-tahun-2022) | Obtain local review of lawful processing, electronic medical records, disclosure, retention, incident obligations and cross-border handling for the proposed institution. |
| [SATUSEHAT FHIR](https://satusehat.kemkes.go.id/platform/docs/id/fhir/), [HL7 FHIR R4](https://hl7.org/fhir/R4/), [DICOM editions](https://www.dicomstandard.org/current-edition) | Pin the implementation guide, resource profile and terminology for the use case. Test resource validation and reference integrity in the authorized sandbox. Pin DICOM edition, transfer syntax and identifying-tag handling separately. |
| [SNOMED licensing](https://www.snomed.org/licensing), [LOINC license](https://loinc.org/license/), [WHO classifications](https://www.who.int/standards/classifications) | Pin release, language, mappings and distribution terms. Validate local ICD-10 or ICD-11 use before exchanging codes. |
| [ISO 14971:2019](https://www.iso.org/standard/72704.html), [IEC 62304:2006 + AMD1:2015](https://webstore.iec.ch/en/publication/22794), [IEC 62366-1:2015 + AMD1:2020](https://webstore.iec.ch/en/publication/67220) | Device-risk management, software lifecycle and use-related risk respectively. Determine applicability to each intended use with a qualified reviewer. |
| [ISO/IEC 27001:2022](https://www.iso.org/standard/82875.html), [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html), [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) | Scope security management, product quality and application verification separately. Pin ASVS version and control IDs when selecting the verification suite. |
| [WHO AI ethics guidance, 2021](https://www.who.int/publications/i/item/9789240029200), [NIST AI RMF 1.0, 2023](https://www.nist.gov/itl/ai-risk-management-framework), [WCAG 2.2, December 2024](https://www.w3.org/TR/WCAG22/) | Assess oversight, fairness, lifecycle risk and accessible task completion. Supplement automated checks with human review appropriate to the affected users. |

For a clinical claim, record regulator or current professional guideline, applicable population, endpoint, date, evidence quality, conflicts, corrections and rights. Use systematic reviews, primary research and authoritative references appropriate to the question. A computational model supports only its validated domain. Recheck mutable references and legal applicability before institutional release.
