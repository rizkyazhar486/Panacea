# PanaceaMed security posture and hospital evidence pack

Status as of 2026-12-21, base commit `13779f5` on `main`. Written from the repository itself. Every row below says whether a
control is **enforced in code and tested**, **partial**, or **missing**. Nothing here is a certification, a regulatory approval
or the result of an independent penetration test. AI-assisted review (Claude / Gemini) is labelled as such and is not a substitute for a
human white-hat assessment; see [`PENTEST_SCOPE.md`](PENTEST_SCOPE.md) for the package prepared for one.

Machine-readable version: [`governance/SECURITY_CONTROL_REGISTER.json`](../../governance/SECURITY_CONTROL_REGISTER.json).

## 1. What runs where (verified roles)

| Component | Where | Holds patient data? | Notes |
|---|---|---|---|
| Web app (React SPA) | Cloudflare Workers static assets (`wrangler.toml`, `public/_headers`) | In the browser only (session token in `localStorage`) | Security headers: nosniff, referrer policy, `X-Frame-Options`, `frame-ancestors 'self'`. No full CSP yet. |
| API server (Node/Express) | Render web service `panaceamed-backend` (`render.yaml`, plan `free`) | Yes | Single process; all clinical routes in `server/src/index.ts` and `server/src/modules/*`. |
| Primary store | MongoDB when `MONGODB_URI` is set, otherwise one JSON file | Yes | No application-level field encryption. At-rest encryption depends on the database host (not verified from the repo). |
| AI providers | Anthropic API, or OpenRouter when `OPENROUTER_API_KEY` is set (`server/src/ai.ts`) | Receives clinical text | Server-side egress guard blocks NIK, MRN, secrets, contact details next to "patient", raw FHIR Patient, prompt-injection patterns. Names and free text are not detected. |
| Payments | Midtrans | No clinical data | Signed webhook. |
| Wearable intake | `POST /api/health-webhook/:token` | Yes (vitals) | Token checked before the body is parsed; 60/min limit. |
| SATUSEHAT | `POST /api/satusehat/encounter` | Yes | Sandbox unless configured. |
| CI | GitHub Actions (`.github/workflows/`) | Synthetic data only | Includes `security-baseline-*`, `dependency-audit`. |

Services named in the directive but **not** found as active data stores in this repo: Supabase, PostgreSQL (open PRs #3097/#3098 propose Neon), object storage buckets, backup systems. They are out of scope until they exist.

## 2. Data flows and trust boundaries

1. Browser → API: HTTPS, `Authorization: Bearer` (JWT, 7 days, revocable) plus an `httpOnly` cookie. CORS allow-list from `CORS_ORIGINS`.
2. API → store: whole-state document (or per-record collections for lab and daily check-ins).
3. API → AI provider: clinical prompts after the egress guard and `aiPatientContext` (no name or MRN in the context block, PR #3314).
4. Wearable / Apple Health → API: per-user secret URL token.
5. Clinician ↔ patient: patient link codes (hash only stored, single use, 7 days), lab-share consent per doctor e-mail, care-team assignment (PR #3323).
6. Owner (platform operator) → everything, audited. This is the largest remaining trust concentration (see §5).

## 3. Threat model summary

| Actor | Main path | Control today | Status |
|---|---|---|---|
| Anonymous internet user | Clinical routes without a session | `requireAuth` on every clinical route; `routeAccessDecisions` test checks all 182 routes against a real server | Enforced |
| Malicious registered patient | Read another patient's record by id (IDOR/BOLA) | `bolehAksesPasien`, reserved-id refusal, paired own/foreign tests | Enforced |
| Doctor account | Browse every patient on the platform | **Was open until PR #3323**: any verified doctor read and wrote every patient. Now care team only | Fixed in PR #3323 (merged 2026-12-15, `bc83074`) |
| Compromised clinician session | Bulk read | Care-team scope limits blast radius; audit log of reads | Partial (no anomaly alerting) |
| Malicious website | Cross-site request riding the cookie (CSRF) | **Open until PR #3324**: cookie is `SameSite=None`. Now Origin check on cookie-authenticated writes | Fixed in PR #3324 (merged 2026-12-15, `40be9df`) |
| Token forgery | JWT with another algorithm | **Open until PR #3324**: HS512 token with the server key was accepted. Now HS256 only | Fixed in PR #3324 (merged 2026-12-15, `40be9df`) |
| Weak deployment config | Default JWT key | Server refuses to start in production without `JWT_SECRET` | Enforced |
| Prompt injection / AI disclosure | Exfiltration instructions in clinical text | Regex egress guard, fail closed (403) | Partial (pattern-based) |
| Supply chain | Malicious dependency | `dependency-audit.yml`, lockfiles | Partial (no SBOM, no signed builds) |
| Insider with owner access | Read all PHI | Audit log (`/api/audit`, owner-only) | Partial: operator and clinical data are not separated |
| Ransomware / outage | Data loss | Atomic file writes, corrupt-file quarantine, Mongo size alarms | Partial: no verified backup/restore drill in repo |

## 4. Control register (short form)

| Control | Status | Evidence |
|---|---|---|
| Authentication (Google OIDC, e-mail OTP, revocable sessions) | Enforced | `server/src/auth.ts`, `uji/authSessionHttp.uji.ts` |
| Role-based access, deny by default for unknown roles | Enforced | `uji/rbacKlinis.uji.ts`, `uji/routeAccessDecisions.uji.ts` |
| Clinician care-team scoping (least privilege) | Enforced (#3323, #3342) | `uji/clinicianTenantReadHttp.uji.ts`, `uji/orchestrationPersistenceAndSecurity.uji.ts` |
| CSRF protection for cookie sessions | Enforced (#3324) | `uji/csrfOrigin.uji.ts` |
| JWT algorithm pinning | Enforced (#3324) | `uji/jwtAlgPin.uji.ts` (fails on old code) |
| Audit trail of clinical reads/writes with server time, session actor, and keyed HMAC chain | Enforced (#3337) | `uji/auditTrailHttp.uji.ts`, `uji/auditChainHttp.uji.ts` |
| PHI kept out of logs | Enforced (tested paths) | `uji/logPrivacyHttp.uji.ts`, `governance/PHI_SCAN_ALLOWLIST.json` |
| AI egress guard & hospital default-deny local AI | Partial (#3334 + NFKC/NIK/secret/multimodal hardening) | `server/src/domains/security/clinicalAiEgressGuard.ts`, `uji/aiRequestPolicy.uji.ts`, `uji/hospitalAiEgressHttp.uji.ts` (free-text names remain outside pattern rules) |
| Rate limiting (global, auth, webhook) | Enforced | `server/src/index.ts` |
| Security headers (API: helmet; web: `_headers`) | Partial | No full CSP on the web app; no HSTS set in repo |
| Encryption in transit | Enforced by hosts (HTTPS) | Not configurable in repo |
| Encryption at rest | Partial (#3352) | Data file and file archive encrypted, required in the hospital profile (`uji/enkripsiDiamHttp.uji.ts`); MongoDB depends on the host |
| Hospital profile: outbound traffic denied by default | Enforced in app | Server allowlist checked on every redirect hop (`uji/hospitalAiEgressHttp.uji.ts`); browser `connect-src` policy (`scripts/uji/keluar-peramban-rs.mts`, `scripts/qa/hospital-browser-storage-journey.mjs`). Network-level blocking stays with hospital IT |
| Audit entries survive a failed archive write | Enforced | `uji/arsipKlinis.uji.ts`. Removal of the newest entries is still undetectable without an external anchor |
| Backup and tested restore | Partial (#3344) | `uji/simpanAman.uji.ts` verifies synthetic file-store recovery; MongoDB PITR & scheduled ops drills remain infra scope |
| Break-glass emergency access (incl. orchestration & visits) | Enforced (#3329 + this PR) | `uji/breakGlassHttp.uji.ts`, `uji/orchestrationPersistenceAndSecurity.uji.ts`, `DOCS/governance/decisions/EXT_F1_A_RBAC_DECISION.md` |
| Separation of platform operator from clinical data | Missing | Owner sees all, audited |
| Hospital boundary between staff and patients | Partial | `uji/batasRumahSakitHttp.uji.ts`: read, write, assignment, emergency access, queues and orders refused across hospitals. One shared database remains |
| Retention policy | Partial | `governance/RETENTION_POLICY.json`, `server/src/modules/retention` |
| Independent penetration test | Not done | [`PENTEST_SCOPE.md`](PENTEST_SCOPE.md) |

## 5. Known residual risks (owner and accountable person: platform owner)

1. **Operator super-access.** The owner account reads all clinical data. A hospital tenant will expect its data to be invisible to the vendor except under a logged, approved support procedure.
2. **AI provider data processing.** Clinical text goes to Anthropic or, when configured, to OpenRouter (which routes to other model hosts). A data processing agreement and a decision on data residency are needed before hospital PHI flows through it.
3. **No field-level encryption of identifiers**; MongoDB at-rest encryption depends on the host (file mode is encrypted, #3352).
4. **Partial backup/restore drill:** synthetic file-store AES-256-GCM backup/restore is tested (`#3344`), but managed MongoDB snapshots/PITR and scheduled production restore drills remain unverified.
5. **Second-opinion queue** shows every pending request to every verified doctor in public profile (disabled in hospital profile via `#3334`).
6. **Orchestration orders** (`/api/orchestration/*`) now enforce care-team scoping (`#3342`) and audited break-glass continuity, but cross-hospital `organizationId` tenant isolation (`SEC-AC-05`) and multi-writer persistence remain open.
7. **Web app without a full Content-Security-Policy**, while the session token sits in `localStorage`: one XSS would expose sessions.
8. **Free hosting plan** for the API (cold starts; no SLA).

## 6. Regulation: what this does and does not claim

Indonesian law relevant to a hospital deal includes UU 27/2022 (Pelindungan Data Pribadi) and Permenkes 24/2022 (Rekam Medis Elektronik). This repository implements technical controls that support those obligations (consent, audit trail, access control, retention). It does **not** make PanaceaMed compliant by itself: compliance also needs a data processing agreement with each hospital, a designated data protection officer, an incident-notification procedure, and for some features an assessment by the regulator. None of those are claimed here.

## 7. Next engineering steps (in priority order)

1. Done 2026-12-15: #3323 and #3324 merged to main. Break-glass (#3329) merged too. Cross-hospital isolation is still unproven.
2. Break-glass access with reason code, expiry and audit (spec already in the EXT-F1-A decision record).
3. Content-Security-Policy in report-only mode on the web app, then enforced; move the session token out of `localStorage`.
4. Hospital tenant boundary: an `organizationId` on patients and staff, so one hospital's staff never see another hospital's patients even with owner-made assignments.
5. Field-level encryption for direct identifiers (name, NIK, contact) with keys outside the database.
6. Backup and restore drill with a recorded recovery time.
7. External penetration test against staging using [`PENTEST_SCOPE.md`](PENTEST_SCOPE.md).
