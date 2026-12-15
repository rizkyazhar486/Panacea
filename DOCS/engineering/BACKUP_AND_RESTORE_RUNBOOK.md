# Backup & Tested Restore Runbook (`SEC-DATA-02`)

Operational procedure for integrity-verified, application-encrypted backup and fail-closed restore of the file-backed PanaceaMed store (`PANACEA_DATA_FILE`).

## 1. Key Generation & Storage

Generate a 256-bit key (`64` hex characters or `32`-byte base64) and store it in your secrets manager **outside** this repository and **never** in git-tracked files or CLI arguments:

```bash
openssl rand -hex 32
```

Pass the key strictly via the `PANACEA_BACKUP_KEY` environment variable (do not paste keys into logs, issues, or chat).

## 2. Create an Encrypted Backup

```bash
PANACEA_BACKUP_KEY="<64-hex-or-32-byte-base64>" \
  npx --prefix server tsx src/domains/security/backupRestoreCli.ts backup \
  --source /var/lib/panacea/data.json \
  --out /var/backups/panacea/data-$(date -u +%Y%m%dT%H%M%SZ).enc.json
```

Outputs a non-PHI JSON manifest (`schema: panacea.store-backup/v1`, `alg: aes-256-gcm`, `payloadSha256`, `payloadBytes`, `recordCounts`) and writes the archive with `0o600` permissions.

## 3. Verify a Backup Without Mutating Target Storage

```bash
PANACEA_BACKUP_KEY="<64-hex-or-32-byte-base64>" \
  npx --prefix server tsx src/domains/security/backupRestoreCli.ts verify \
  --backup /var/backups/panacea/data-<timestamp>.enc.json
```

Fails closed on missing/wrong keys, same-path source/target collisions (`backup_path_conflict`), truncated/corrupt JSON, ciphertext tampering, AAD/manifest modification, downgrade (`alg: none` when a key is supplied), or SHA-256 mismatch.

## 4. Restore & Rollback Procedure

Stop the API server cleanly before replacing the store file:

```bash
PANACEA_BACKUP_KEY="<64-hex-or-32-byte-base64>" \
  npx --prefix server tsx src/domains/security/backupRestoreCli.ts restore \
  --backup /var/backups/panacea/data-<timestamp>.enc.json \
  --target /var/lib/panacea/data.json
```

Before writing, `restoreBackupArchive` verifies the archive, rejects `backupPath === targetPath` (`backup_path_conflict`), preserves any existing file at `--target` as `${target}.pre-restore-<timestamp>` using exclusive `0o600` creation (auto-suffixing `-1`, `-2`, … on same-millisecond restores so prior snapshots are never overwritten), writes the verified payload atomically, and re-hashes `--target` from disk. To roll back a mistaken restore, stop the process and restore the `.pre-restore-*` file atomically.

## 5. Boundaries (What This Does and Does Not Prove)

- **Proven (`LOCAL PASS` / synthetic disaster drill):** `server/uji/simpanAman.uji.ts` proves AES-256-GCM encryption + AAD binding, tamper/wrong-key/downgrade/truncation/path-conflict rejection, UTF-8 Indonesian clinical round-trip, exclusive `0o600` pre-restore snapshot creation (over corrupted and same-ms targets), restore onto deleted targets, CLI secret/PHI redaction, and full restore + `.pre-restore-*` rollback across real `startIsolatedServer` restarts.
- **Still owned by infrastructure operations:** Managed MongoDB cluster snapshots/PITR (`mongodump` / Atlas backup), off-site immutable backup replication, KMS/HSM key rotation, and periodic scheduled production restore drills are not executed by this CI test (`clinically_reviewed=false`).
