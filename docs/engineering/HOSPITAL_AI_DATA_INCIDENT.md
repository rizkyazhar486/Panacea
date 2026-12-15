# If patient data may have left the hospital (AI or other outbound path)

Use this when there is any sign that clinical data reached a public AI provider or another outside service: an outbound call in `/api/health` (`egress.vendor[].panggilan > 0` for a non-allowlisted host), a provider invoice or usage log, a staff report, or a configuration found wrong. Treat de-identified or pseudonymised content as sensitive too.

This procedure is a working draft from engineering. The hospital's own privacy/incident policy and its privacy officer take precedence. It does not replace legal advice.

## 1. Stop the flow (minutes)

1. Keep `PANACEA_DEPLOYMENT_PROFILE=hospital`. Set `PANACEA_AI_RUNTIME=disabled` and restart the server. Do not switch to a public profile as a workaround.
2. Remove any cloud AI or integration keys from the hospital server environment (`ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `RESEND_API_KEY`, VAPID keys and any others that are not on the approved list), and empty `PANACEA_EGRESS_ALLOWLIST` unless a host on it is essential and approved.
3. Ask hospital IT to block outbound traffic from the host at the network boundary if it is not already blocked.
4. Clinicians continue with the manual SOAP workflow. AI drafts already shown are not final records.

## 2. Limit access

1. Restrict who can read the affected records to the treating team and the incident lead (owner staff assignments; revoke assignments that are not needed).
2. Do not export, copy or forward the affected records while the incident is open.

## 3. Replace exposed credentials

1. Revoke and replace every credential that may have been exposed with the data or used to send it: provider API keys, `JWT_SECRET` (this signs everyone out), database credentials, webhook and cron secrets.
2. Revocation is done by the person who owns each account. Record the time it was done, not the old value.

## 4. Keep minimum evidence, restricted

Record only: time window, which host(s), number of calls (`/api/health` egress counters), deployment profile and runtime settings, the commit SHA running, and who noticed. Do **not** copy clinical content, prompts, model replies, full logs or raw database dumps into tickets, chat, pull requests, CI artifacts or email. Store the evidence where only the incident lead and privacy officer can read it.

## 5. Escalate immediately

Notify the hospital's IT security lead and privacy officer (and Rizky as system owner) as soon as the flow is stopped. They decide on any notification to patients, regulators or the provider, and on legal hold.

## 6. Deletion at the provider

A request to delete data at an outside provider is made only by the authorised person under the hospital's incident procedure. A deletion confirmation is not proof that no copies remain (backups, logs, sub-processors). Do not contact outside parties or change production systems without that approval.

## 7. Close out

Fix the cause with a reviewed change and a regression test, re-run `server/uji/hospitalAiEgressHttp.uji.ts`, and record the outcome in the restricted incident record.
