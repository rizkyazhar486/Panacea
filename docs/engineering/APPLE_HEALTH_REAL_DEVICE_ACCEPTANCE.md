# Apple Health — real-device acceptance procedure

Status of real iPhone synchronization: **UNVERIFIED — HARDWARE REQUIRED.**
No agent has run this on a physical iPhone. The cloud environment has no Apple hardware, so this file tells a human exactly what to do and what to record. Do not mark any row PASS from a synthetic test.

## What is already proven by synthetic tests (not a device result)

Server tests post synthetic JSON to the real HTTP application with a random session secret and a temporary data file:

| Behaviour | Test |
|---|---|
| Private link peek, lb → kg normalization, SHA-256 deduplication, `DELETE` revocation, restart persistence, audit | `server/uji/appleHealthPrivateLinkHttp.uji.ts` |
| Stale boundary (24 h), local-time-zone "today", paired rule cases | `server/uji/syncDiagnosis.uji.ts` |

These show the server handles a well-formed Health Auto Export payload. They do **not** show that an iPhone produces such a payload, that iOS lets the app run in the background, or that real HealthKit values arrive correctly.

## Preconditions

- An iPhone (and optionally a paired Apple Watch) belonging to the tester, with real HealthKit data.
- A test account on the production or staging app. Use an account that holds no clinical records.
- The "Health Auto Export" app, following the in-app guide `src/pages/bodyhub/HealthSyncTutorial.tsx` (Health Data → Auto-Sync card → Private Sync Link).
- Do not paste the Private Sync Link into chat, issues, screenshots or logs. It is a credential. Revoke it after the test.

## Procedure and what to record

For each step record the date, app/iOS version, observed result, and PASS / FAIL / NOT RUN. Write what you saw, not what is expected.

| # | Step | Evidence to record |
|---|---|---|
| 1 | Copy the Private Sync Link, create the REST API automation, paste the link once into the URL field, choose JSON | Screenshot of the automation settings with the token masked |
| 2 | Run a manual export covering the last 24 h | HTTP status shown by the app; the in-app Health Data card shows the data and a "last synced" time |
| 3 | Compare 3 values against the Health app on the phone (for example steps, resting heart rate, body mass) | Value and unit on the phone vs value and unit in Panaceamed; any difference, including unit or rounding |
| 4 | Time zone: note the phone's time zone, and whether today's date and the last sample time match local time | Observed date/time on both sides |
| 5 | Re-send the same export | Counts do not double (deduplication); record before and after totals |
| 6 | Wait more than 24 h without syncing (or turn the automation off) | The app reports a stopped sync instead of showing stale data as current |
| 7 | Background sync: leave the automation on its schedule for one day with the phone locked | Number of automatic syncs that arrived vs scheduled; list gaps. iOS may suspend background runs; report that as observed |
| 8 | Revoke the link in the app (consent revocation) and send again | The send is rejected; no new data appears |
| 9 | Sign in as a second test account and check it | It shows none of the first account's data |
| 10 | Confirm For You shows only non-clinical wearable projections and no clinical records | Observed screens |

## Acceptance wording

- If steps 1–10 are all PASS on one real device: record "real-device sync verified on <device>, <iOS>, <date>, by <named tester>". That is evidence category E6 for that device only.
- Any FAIL or NOT RUN keeps the status UNVERIFIED. Report the failure as observed.
- This procedure does not validate clinical accuracy of wearable values, and it does not make wearable data a signed medical record.

## Do not

- Do not edit the ledger or capability matrix to VERIFIED from this file alone; attach the filled table.
- Do not use someone else's health data or a patient account.
- Do not commit tokens, screenshots with tokens, or raw health exports.
