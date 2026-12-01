# Engineering priorities

Use this dependency order to select work from the existing board. The board owns assignments and delivery state. A failed applicable gate takes precedence over adding another feature. [Task board](docs/governance/TASK_BOARD.md) · [Delivery horizons](docs/governance/ROADMAP_RESET.md)

| Priority and objective | Existing owner or implementation | Gap and risk | Minimum next action and acceptance |
|---|---|---|---|
| P0 Protect encounter writes (REQ-EMR-001, REQ-DATA-001, REQ-SEC-001) | Clinical records and persistence adapters | Production recovery and cross-facility isolation evidence UNKNOWN | Exercise retry after interrupted acknowledgement in a synthetic tenant. Verify a single durable version, wrong-tenant denial and audit linkage before approving the path. |
| P1 Close a referral (REQ-EMR-002, REQ-HOSP-001) | Clinical operations, EMR and PR #3153 | Receipt, reviewer and authorized closure still require joint evidence | Trace the checklist through the existing encounter. Test pending, rejected and closed referrals across reload with the correct roles. |
| P2 Recover delayed wearable observations (REQ-DEVICE-001, REQ-INTEROP-001) | Health sync diagnostics and PR #3178 | A device-local calendar day can differ from UTC. Physical delivery remains unverified | Compare the current rule against midnight in Jakarta using recorded delivery times. Require negative cases and physical delivery evidence for a device claim. |
| P3 Make reference anatomy usable (REQ-BODY-001, REQ-UX-001, REQ-PERF-001) | Body Explorer, published assets and browser acceptance | Production selection and fallback evidence incomplete | Select two organs on mobile, verify changed selection and visible detail, then repeat with unavailable WebGL. Record device, frame times, errors and SHA. |
| P4 Reproduce a bounded research result (REQ-SIM-001, REQ-NEURO-001) | Physiology and neural domains | Transfer and clinical interpretation require independent evidence | Compare a versioned reference calculation against an independent fixture with units and numerical tolerance. Keep research output isolated. |
| P5 Evaluate future embodiment (REQ-ROBOT-001) | PROMETHEUS virtual models | Hardware, intended population and external approvals UNKNOWN | Demonstrate a virtual transition and prove its interface has no physical destination before considering separate hardware research. |

Each row remains open until the linked acceptance evidence covers its stated scope. Escalate clinical authorization, asset rights and site-specific deployment decisions through the existing external gates. [Trace index](REQUIREMENTS_AND_DESIGN.md) · [Acceptance](ACCEPTANCE.md)
