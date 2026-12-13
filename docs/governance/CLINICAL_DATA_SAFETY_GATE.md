# Clinical data safety gate for every PanaceaMed editor

Applies to every human and AI editor, including Codex, Claude, Gemini/Neon, Copilot, and future agents, regardless of tool, provider, or task. Read before changing clinical data paths or proposing their release. Clinical data safety outranks feature count, recruitment, and rollout speed.

## Development and review

- Use synthetic fixtures in development, prompts, screenshots, issue reports, CI, and demos. Do not copy production records, identifiers, credentials, or clinical attachments into unapproved environments or tools. Pseudonymized clinical records are not automatically anonymous.
- Keep identifiable clinical information out of external general-purpose AI. Establish a permitted data flow and an independently verified outbound boundary before any separately approved clinical processing. Pattern matching alone is not proof of protection. Keep clinical data out of For You, analytics, traces and ordinary application logs.
- Sharing defaults to denied. The backend must check identity, role, facility or tenant, care-team or explicit grant, and record scope for each read, write, download, and export. Do not rely on navigation or client-side hiding. Require authenticated recipients, minimum necessary records, explicit expiration and server-enforced revocation. Administrative and emergency access must be separately controlled and auditable.
- Keep encryption in transit and at rest, managed keys and secrets, access auditing, and backup restoration in scope. Audit who shared, received, opened, exported, or revoked access without copying clinical record contents into ordinary logs.

## Release decision

Real-patient intake and sharing stay **NO-GO** until:

1. Tests with synthetic identities prove the permitted care-team/recipient path and deny access for unrelated clinicians, other tenants, anonymous users, and expired or revoked grants. Include API and file/download paths; verify the audit trail and that identifiable data does not reach prohibited destinations.
2. Required CI is green on the exact candidate revision, controls are checked in the approved deployed environment, and the backend revision/configuration is evidenced. A frontend marker or passing unit tests alone are not deployment proof.
3. A reviewer independent of the implementer verifies the evidence; the accountable facility/security and clinical owners authorize the scoped use. Release-blocking findings remain open until remediated and rechecked. Do not silently reopen intake or sharing when evidence is missing.

If any gate is unknown, stop clinical rollout, keep using the authorized facility workflow, and report the blocker without posting patient data. If a suspected incident or real data exposure is discovered, use the authorized incident process; preserve audit evidence and restrict access through the responsible owner. Do not test attacks against production or use real patient records for validation.

Record the exact revision, control, synthetic test and outcome, runtime evidence, reviewer and remaining blocker in the existing [acceptance ledger](../../governance/ACCEPTANCE_V2.json) and [verification protocol](VERIFICATION_V2.md). This document defines requirements; it does not implement controls, attest readiness, or authorize access.
