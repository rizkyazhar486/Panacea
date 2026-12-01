# Intended-use acceptance

Use the existing [governance process](docs/governance/README.md), [feature registry](governance/FEATURE_REGISTRY.yaml) and [alpha evidence ledger](governance/ALPHA_ACCEPTANCE_LEDGER.json). Preserve their identifiers, status vocabulary, denominator and history. The following levels describe evidence for a specific feature, population, environment and use. Record the highest supported level and any failed gates independently. Reopen acceptance after material changes to inputs, model, identity, persistence, assets or deployment.

| Level | Evidence required |
|---|---|
| L0 | Inspection establishes that implementation is absent. Incomplete discovery is UNKNOWN. |
| L1 | Versioned specification with a measurable outcome. |
| L2 | Identified source files implement part of the contract, with named gaps. |
| L3 | Reproducible execution through a normal entry point produces the stated result. |
| L4 | Integrated execution and passing automated positive, failure and regression cases at the candidate SHA. |
| L5 | Deployed artifact identity matches the tested candidate or a documented equivalent build. |
| L6 | Authorized production journey produces an observable result on the specified device and role. Persistence claims require a fresh read. |
| L7 | Independent validation in the intended population, workflow and conditions meets predefined thresholds. |
| L8 | Named authority approves the precise use, site, version and restrictions. Record expiry or reassessment trigger. |

## Gate record

Attach requirement, feature and risk IDs, assessor, timestamp, exact source/build identities, environment, role, synthetic fixture or authorized data scope, command or interaction, expected and actual results, artifact location, limitations and rollback owner. For justified equivalence, identify both SHAs and demonstrate that relevant code, dependencies, build inputs and runtime configuration match. Redact patient and credential data.

| Gate | Required decision evidence |
|---|---|
| AC-01 Scope and design | Trace the user need through actual route, owner, API, persistence and outcome. Agree the failure behavior before testing. |
| AC-02 Implementation and regression | Run relevant type checks, build, numerical/unit tests, integration and browser tests. Reproduce the original failure and include a negative control that fails if the correction is removed. |
| AC-03 Security and integrity | Exercise synthetic cross-account denial, expired access, retry, conflicting writes, network failure and restart as applicable. Reconcile acknowledged writes against durable reads and audit events. |
| AC-04 Interaction | Complete the task at representative mobile and desktop sizes, by keyboard and with the appropriate assistive fallback. Capture measured latency, frame time, assets and resource use for the affected journey against its existing budget. |
| AC-05 Release | Verify required CI at candidate SHA, deployment authorization, migration compatibility, restore evidence and rollback. Check frontend and backend identities separately. |
| AC-06 Runtime | Follow discoverable navigation on the deployed origin, interact, observe the result, reload where relevant, exercise recovery, and preserve timestamped evidence. HTTP status alone verifies transport. |
| AC-07 Device | Record actual make, firmware, connection, consent, acquisition/output, disconnect and recovery on each supported physical device. Record simulated output separately. |
| AC-08 Clinical | Obtain intended-use evidence, human-factors assessment, hazard review, independent clinical review and applicable institutional and regulatory authorization. Preserve reviewer and version references in a controlled evidence system. |

## Disposition

**GO** requires all applicable evidence, named approver and intended use. **CONDITIONAL GO** requires an enforceable narrower scope, owner, expiration and retest. A failed mandatory gate gives **NO-GO** for that scope. **BLOCKED** identifies an external prerequisite and responsible party. **UNKNOWN** records missing or stale evidence. **RESEARCH ONLY** confines use to the approved research setting. **NOT APPLICABLE** requires a stated reason per gate. Revoke release eligibility when required evidence expires, drift exceeds predeclared thresholds or a material incident opens. Engineering verification alone cannot authorize clinical use.

For the current baseline see [project state](STATE.md). For high-consequence changes apply [safety controls](SAFETY.md).
