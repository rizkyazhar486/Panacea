# Hospital local-only AI transport (first implementation)

This transport protects the shared backend AI gateway, not the entire hospital deployment. It does not establish clinical, regulatory, privacy or end-to-end readiness.

- Set `PANACEA_DEPLOYMENT_PROFILE=hospital` on an isolated server. With no explicit valid local configuration, AI stays disabled. The hospital profile never selects external AI even if cloud keys or an external runtime are mistakenly configured.
- To enable text drafts, set `PANACEA_AI_RUNTIME=local-only`, `PANACEA_LOCAL_AI_MODEL` to the fixed served model name and `PANACEA_LOCAL_AI_PORT` to the same-host vLLM port (default 8000). Bind vLLM to 127.0.0.1. The backend connects directly to that address, never follows redirects, makes no external retry, and sends no provider credentials. Do not configure cloud AI keys in the hospital.
- The public second-opinion marketplace is disabled in the hospital profile, including creation, listing and completion. This does not implement an institutional referral workflow.
- The scheduled public operator briefing is disabled in hospital mode before it can call a model or send email. This does not govern other email, notification or integration paths.
- In hospital mode, this server's global incident handler emits a generic local signal only. It does not log the exception details or forward them via email or owner notifications. Arrange approved local incident monitoring before rollout; this is not a general logging or notification audit.
- If local inference is disabled or fails, use the facility's approved manual workflow. The clinical draft client throws a clear error when AI is unavailable or its response cannot be parsed; it no longer returns a synthetic draft as fallback. Do not enable the public profile as a clinical fallback. No image inference or automatic clinical signing is introduced.
- Before any live records, IT must deny internet egress at the host/network boundary, verify local auth/storage/audit settings, and remove or constrain other connectors, browser provider calls, telemetry and sync. With only synthetic data, verify the actual signed-in encounter → review → SOAP path with outbound traffic denied and again with the model stopped. This branch does not perform those deployment or acceptance checks.
- Unit/contract evidence: `cd server && npm run uji:ai-request-policy`. The local HTTP fixture is synthetic and does not run a real model. Next validate the approved model, latency, documentation fidelity, clinical workflow, independent security controls, and intended regulatory use.

For rollback in a hospital, leave the hospital profile enabled and set `PANACEA_AI_RUNTIME=disabled`; use the manual workflow. Do not switch to external inference.
