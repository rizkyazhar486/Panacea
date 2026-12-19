# Manual institutional reconciliation

For the authorized finance operator of a coronary education pilot. This offline tool reuses the Knowledge Bridge text draft. It checks arithmetic, records invoice terms and matches one independently verified IDR credit to one invoice. It cannot query a bank, confirm authority, deliver a licence or issue a tax document.

## Deployment boundary

The CTO owns workstation access, backups, restore tests and release. Run Node 24 on an approved encrypted Linux volume outside the checkout. Use one authoritative ledger under a dedicated finance account. The database is plain SQLite protected by filesystem access. Anyone with write access can alter it. Keep raw bank statements, account numbers, patient information and contact details out of the ledger. Use stable opaque references from the controlled finance register. Keep the mapping and supporting evidence separately.

The example uses synthetic inputs. Run from the repository root. Set PANACEA_FINANCE_DIR to a fresh 0700 directory owned by the current user for this exercise. Initialize once. A missing ledger on an existing deployment requires recovery from backup, never a fresh initialization.

```sh
export PANACEA_FINANCE_DIR="$(mktemp -d)"
node scripts/finance/institutional.mjs init
```

1. In Knowledge Bridge open the coronary consultation and download the institution draft. For the example use five seats, three months and 10000 IDR per seat per month.
2. Check contract, service scope, institution, authorized signatory, dates, tax and official payment instructions independently. The approval reference must identify that decision. Supply the tax amount explicitly, including zero where approved. The tool uses WIB calendar dates. Total IDR = seats × months × monthly IDR + approved tax IDR.
3. Issue once. Reprint by invoice reference after any interruption. Finance must review, complete any required issuer details and release documents through its approved channel. No automatic sending occurs.

```sh
node scripts/finance/institutional.mjs issue /path/to/draft.txt <<'JSON'
{"invoice":"INV-A","institution":"DEMO","contract":"TEST-A","start":"2027-01-01","due":"2027-01-31","tax":0,"approval":"DOC-A"}
JSON
echo '{"invoice":"INV-A"}' | node scripts/finance/institutional.mjs print
```

4. A second reviewer checks an actual posted bank credit and payer against the approved invoice. Use the stable bank transaction reference and review record. Replace the example booking day with the actual day. References must use 3–48 uppercase ASCII letters, digits, underscores or hyphens and start with a letter or digit. Never invent a replacement reference to clear a conflict.

```sh
node scripts/finance/institutional.mjs match <<'JSON'
{"invoice":"INV-A","institution":"DEMO","bankRef":"BANK-A","booked":"2026-12-19","amount":150000,"review":"CHECK-A"}
JSON
node scripts/finance/institutional.mjs report
```

5. Compare matched and outstanding totals to the finance register. Values are decimal strings. Matched amounts include applicable tax. They do not measure recognized revenue or MRR. Duplicate attempts with identical credit details are harmless. Resolve partial payments, withholding, reversals, refunds and corrections outside this pilot before proceeding. There is no automatic provisioning. Retain an independent authorization step for any future access grant.

Acceptance requires a retained invoice, accurate reprint, exactly one matched credit across retries and restart, and no access mutation. Run `node --test scripts/uji/institutional-finance.mts`. No new package or hosted service is required. Budget for operator time, controlled storage and backups. To roll back, stop using the tool and retain the ledger under the finance retention policy.

## Commercial seat register

After credit matching, obtain separate provisioning approval and verify institution membership against the institution roster. The ledger checks references only. Use a pseudonymous member code scoped to the institution. Never use an email, name, national ID or patient number. Each new action requires a unique approval record.

```sh
echo '{"invoice":"INV-A","institution":"DEMO","member":"MEM-A","authorization":"GRANT-A"}' | node scripts/finance/institutional.mjs allocate
echo '{"invoice":"INV-A","institution":"DEMO","member":"MEM-A"}' | node scripts/finance/institutional.mjs seat
echo '{"invoice":"INV-A","institution":"DEMO","member":"MEM-A","authorization":"STOP-A"}' | node scripts/finance/institutional.mjs revoke
```

Seats are available from the service start through the day before the calendar-month anniversary in WIB, clamped to the last day of a shorter month. Confirm this convention in the contract before use. Out-of-term grants fail. Retrying an old approval returns current status without repeating the action. Revoke individual seats when authorization ends. This operator register has no connection to login, clinical permissions or the application server. It cannot authenticate the operator or independently verify approvals.

## Dedicated Visual Consultation pilot

Use only on an isolated instance for one contracted institution. The operator and CTO must approve the single-tenant deployment, covered session scope and roster mapping. This controls all session creation and approval in the pilot, including any other organ content exposed by its session API. It does not restrict the free public lesson, follow-up or revocation. Requires the Visual Consultation routes from #3383. The clinician screen currently requires the production origin.

1. Verify clinician identity and membership independently. Set PANACEA_VISUAL_INSTITUTION on both hosts to the same contracted reference. On the finance host, pipe a JSON object containing the verified immutable server userId through stdin to node scripts/finance/roster.mjs member. Use its output as member for allocate and revoke. Existing arbitrary seat codes require reviewed reassignment. Protect even pseudonymous roster data.
2. Use a separate private directory PANACEA_ROSTER_DIR on the finance host. Run node scripts/finance/roster.mjs publish every minute and immediately after revocation. Use one publisher. Provide only the resulting institution JSON via an integrity-protected, read-only mount to the server at PANACEA_VISUAL_ROSTER (absolute path, regular 0600 file owned by root or service UID). Keep the ledger inaccessible to the server. Require synchronized clocks.
3. The CTO must verify both variables before enabling traffic. With both absent the shared service retains existing behavior. Either variable alone denies writes. Require a negative unlicensed test and positive licensed test on the isolated instance. Monitor publish failures. The snapshot expires after five minutes or at WIB midnight, whichever comes first. Revoke, republish and verify denial before declaring access withdrawn. Stop pilot traffic on configuration loss or rollback.

No new vendor service. Operating costs include protected storage, roster supervision, publishing and review. Acceptance requires independent approval records and a real reconciled credit. A seat is not evidence of usage, collected revenue or clinical authorization.
