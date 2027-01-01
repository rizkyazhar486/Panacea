# Hospital staging verification (security lane)

Status on 2026-12-22: **STAGING/PRODUCTION UNVERIFIED.** Everything below has been checked in the repo, in CI and on an engineer's isolated machine with synthetic data only. No hospital staging environment exists yet, so none of it has been checked there. Nothing here is a claim of clinical readiness, regulatory compliance or an independent penetration test.

## What is already evidenced (repo / CI / local, synthetic data)

| Control | Where | Evidence level |
|---|---|---|
| Care-team scoping, break-glass, orchestration/visit routes | #3323, #3329, #3342 | LOCAL PASS, on main |
| CSRF origin guard, JWT HS256 pin | #3324 | LOCAL PASS, on main |
| Hospital profile: no public AI, outbound deny-by-default, cloud DB refused | #3334 | LOCAL PASS, on main |
| Tamper-evident audit chain | #3337 | LOCAL PASS, on main |
| Encrypted backup (AES-256-GCM) with restore drill | #3344 | LOCAL PASS + main CI green |
| Data file encrypted at rest | #3352 | LOCAL PASS, on main |
| Hospital mode: clinical chat transcript kept out of browser storage, no local export | #3364 | LOCAL PASS, on main |
| Hospital mode: SOAP, vitals and other clinical state kept out of browser storage | `HOSPITAL_BROWSER_TRANSCRIPT.md` | CI browser journey, synthetic data |
| Rehearsal of steps 1 to 8 below on a CI machine with loopback network only | `scripts/qa/hospital-staging-rehearsal.ts` | Rehearsal only, **not** hospital staging |

Cross-hospital (multi-tenant) isolation is **not proven**. Passing these tests is not permission for a clinical pilot.

## Steps to run on hospital staging (owner: CTO)

Use synthetic patients only. Never copy production data, production backups or production keys into staging.

1. Deploy the exact `main` commit under review to an isolated staging host inside the hospital network. Record the SHA.
2. Set `PANACEA_DEPLOYMENT_PROFILE=hospital`. Leave `PANACEA_EGRESS_ALLOWLIST` empty unless a named internal host is needed. Build the frontend with `VITE_PANACEA_DEPLOYMENT_PROFILE=hospital` (see `HOSPITAL_BROWSER_TRANSCRIPT.md`).
3. Generate new keys on the staging host, never reused from anywhere else: `PANACEA_BACKUP_KEY` and `PANACEA_DATA_KEY`, each 32 random bytes as 64 hex characters. Store them in the hospital's secret store, not in the repo or chat.
4. Outbound check: from the staging host, confirm with the firewall log that the app makes no connection to public AI or cloud hosts during a full synthetic visit (login, SOAP, lab, AI draft request). Confirm `/api/health` shows blocked hosts with zero calls.
5. AI check: with the local model stopped, confirm a manual SOAP note saves and no request leaves the host.
6. Backup drill: run `backup`, then `verify`, then `restore` to a new path with the backup CLI. Confirm the restored file matches. Confirm `verify` and `restore` fail with a wrong key and with no key, and that no target file is written.
7. Audit check: as owner, call `GET /api/audit/verify` and confirm `ok: true`.
8. Access check: a doctor outside the care team gets 403 on a synthetic patient; break-glass works once with a reason and appears in the audit log.
9. Shared-workstation check: on a real ward browser, sign in as doctor A, save a SOAP note and vitals, sign out, sign in as doctor B. Confirm in the browser developer tools that Local Storage, Session Storage and IndexedDB hold no patient data.
10. Record date, SHA, operator, each step's result and any deviation. Keep logs free of patient data.

## Access the CTO needs

- A staging host inside the hospital network, with outbound firewall logging.
- Permission to create secrets in the hospital's secret store.
- A local model endpoint on loopback (optional; step 5 works without it).
- Read access to the repo at the SHA under test.

No Anthropic, OpenAI, OpenRouter or other cloud AI keys are needed or allowed in this environment.
