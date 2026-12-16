/**
 * Authenticated, integrity-verified backup & fail-closed restore for PanaceaMed file-backed storage.
 * Uses AES-256-GCM with canonical manifest AAD binding + SHA-256 verification and pre-restore rollback snapshots.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { tulisAtomik } from '../../simpanAman.js'

export const BACKUP_SCHEMA = 'panacea.store-backup/v1' as const
const HEX_KEY_RE = /^[0-9a-fA-F]{64}$/
const SHA256_HEX_RE = /^[0-9a-f]{64}$/
const GCM_IV_BYTES = 12
const GCM_TAG_BYTES = 16
const KEY_BYTES = 32
const PRIVATE_FILE_MODE = 0o600

export interface BackupRecordCounts {
  readonly users: number
  readonly patients: number
  readonly records: number
  readonly encounters: number
  readonly auditEntries: number
}

export interface BackupManifest {
  readonly schema: typeof BACKUP_SCHEMA
  readonly createdAt: string
  readonly alg: 'aes-256-gcm' | 'none'
  readonly payloadSha256: string
  readonly payloadBytes: number
  readonly recordCounts: BackupRecordCounts
}

interface EncryptedEnvelope extends BackupManifest {
  readonly alg: 'aes-256-gcm'
  readonly iv: string
  readonly authTag: string
  readonly ciphertext: string
}

interface PlaintextEnvelope extends BackupManifest {
  readonly alg: 'none'
  readonly payload: string
}

type BackupEnvelope = EncryptedEnvelope | PlaintextEnvelope

export interface CreateBackupInput {
  readonly sourcePath: string
  readonly backupPath: string
  readonly encryptionKey?: string
  readonly allowUnencrypted?: boolean
  readonly now?: Date
  /** Turns the on-disk source into plain store JSON (e.g. data file encrypted at rest). */
  readonly decodeSource?: (raw: string) => string
}

export interface VerifyBackupInput {
  readonly backupPath: string
  readonly encryptionKey?: string
  readonly allowUnencrypted?: boolean
}

export interface RestoreBackupInput {
  readonly backupPath: string
  readonly targetPath: string
  readonly encryptionKey?: string
  readonly allowUnencrypted?: boolean
  readonly now?: Date
  /** Encode the restored store JSON for disk (e.g. encrypt at rest) and decode it back for the post-write check. */
  readonly encodeTarget?: (payload: string) => string
  readonly decodeTarget?: (raw: string) => string
}

export interface RestoreBackupResult {
  readonly manifest: BackupManifest
  readonly preRestoreBackupPath: string | null
  readonly postRestoreVerified: true
}

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex')
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  if (!SHA256_HEX_RE.test(aHex) || !SHA256_HEX_RE.test(bHex)) return false
  return timingSafeEqual(Buffer.from(aHex, 'hex'), Buffer.from(bHex, 'hex'))
}

function countsEqual(a: BackupRecordCounts, b: BackupRecordCounts): boolean {
  return (
    a.users === b.users &&
    a.patients === b.patients &&
    a.records === b.records &&
    a.encounters === b.encounters &&
    a.auditEntries === b.auditEntries
  )
}

/** Decode a 256-bit backup encryption key (64 hex chars or 32-byte base64); fail closed on weak/short keys. */
export function parseBackupEncryptionKey(rawKey: string): Buffer {
  const trimmed = rawKey.trim()
  if (!trimmed) throw new Error('backup_key_invalid: empty key')
  if (HEX_KEY_RE.test(trimmed)) return Buffer.from(trimmed, 'hex')

  const normalizedB64 = trimmed.replace(/\s+/g, '')
  const decoded = Buffer.from(normalizedB64, 'base64')
  if (decoded.byteLength !== KEY_BYTES) {
    throw new Error('backup_key_invalid: expected 64 hex chars or 32-byte base64 key')
  }
  const canonicalB64 = decoded.toString('base64')
  const strippedInput = normalizedB64.replace(/=+$/, '')
  const strippedCanonical = canonicalB64.replace(/=+$/, '')
  if (strippedInput !== strippedCanonical) {
    throw new Error('backup_key_invalid: malformed base64 key')
  }
  return decoded
}

/** Validate serialized Panacea store JSON and extract non-PHI record counts. */
export function validateStorePayload(rawJson: string): BackupRecordCounts {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    throw new Error('backup_source_invalid: unreadable JSON')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('backup_source_invalid: root must be a JSON object')
  }
  const storeObj = parsed as Record<string, unknown>
  if (!Array.isArray(storeObj.users)) {
    throw new Error('backup_source_invalid: missing users array')
  }
  const clinical = storeObj.clinical
  if (!clinical || typeof clinical !== 'object' || Array.isArray(clinical)) {
    throw new Error('backup_source_invalid: missing clinical object')
  }
  const clinObj = clinical as Record<string, unknown>
  if (!Array.isArray(clinObj.patients)) {
    throw new Error('backup_source_invalid: missing clinical.patients array')
  }
  const recordsCount =
    clinObj.records && typeof clinObj.records === 'object' && !Array.isArray(clinObj.records)
      ? Object.keys(clinObj.records as Record<string, unknown>).length
      : 0
  const encountersCount =
    clinObj.encounters && typeof clinObj.encounters === 'object' && !Array.isArray(clinObj.encounters)
      ? Object.keys(clinObj.encounters as Record<string, unknown>).length
      : 0
  const auditEntries = Array.isArray(storeObj.audit) ? storeObj.audit.length : 0
  return {
    users: storeObj.users.length,
    patients: clinObj.patients.length,
    records: recordsCount,
    encounters: encountersCount,
    auditEntries,
  }
}

/** Canonical AAD buffer binding manifest metadata to ciphertext so header fields cannot be altered. */
export function buildBackupAad(manifest: BackupManifest): Buffer {
  return Buffer.from(
    JSON.stringify({
      schema: manifest.schema,
      createdAt: manifest.createdAt,
      alg: manifest.alg,
      payloadSha256: manifest.payloadSha256,
      payloadBytes: manifest.payloadBytes,
      recordCounts: {
        users: manifest.recordCounts.users,
        patients: manifest.recordCounts.patients,
        records: manifest.recordCounts.records,
        encounters: manifest.recordCounts.encounters,
        auditEntries: manifest.recordCounts.auditEntries,
      },
    }),
    'utf8',
  )
}

function parseEnvelope(rawArchive: string): BackupEnvelope {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawArchive)
  } catch {
    throw new Error('backup_archive_invalid: unreadable archive JSON')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('backup_archive_invalid: archive must be an object')
  }
  const obj = parsed as Record<string, unknown>
  if (obj.schema !== BACKUP_SCHEMA) {
    throw new Error('backup_archive_invalid: unsupported schema')
  }
  if (obj.alg !== 'aes-256-gcm' && obj.alg !== 'none') {
    throw new Error('backup_archive_invalid: unsupported algorithm')
  }
  if (typeof obj.createdAt !== 'string' || !obj.createdAt.trim()) {
    throw new Error('backup_archive_invalid: missing createdAt')
  }
  if (typeof obj.payloadSha256 !== 'string' || !SHA256_HEX_RE.test(obj.payloadSha256)) {
    throw new Error('backup_archive_invalid: invalid payloadSha256')
  }
  if (typeof obj.payloadBytes !== 'number' || !Number.isInteger(obj.payloadBytes) || obj.payloadBytes < 0) {
    throw new Error('backup_archive_invalid: invalid payloadBytes')
  }
  const counts = obj.recordCounts as Record<string, unknown> | undefined
  if (!counts || typeof counts !== 'object') {
    throw new Error('backup_archive_invalid: missing recordCounts')
  }
  for (const field of ['users', 'patients', 'records', 'encounters', 'auditEntries'] as const) {
    if (typeof counts[field] !== 'number' || !Number.isInteger(counts[field]) || (counts[field] as number) < 0) {
      throw new Error(`backup_archive_invalid: invalid recordCounts.${field}`)
    }
  }
  return obj as unknown as BackupEnvelope
}

function extractManifest(env: BackupEnvelope): BackupManifest {
  return {
    schema: env.schema,
    createdAt: env.createdAt,
    alg: env.alg,
    payloadSha256: env.payloadSha256,
    payloadBytes: env.payloadBytes,
    recordCounts: {
      users: env.recordCounts.users,
      patients: env.recordCounts.patients,
      records: env.recordCounts.records,
      encounters: env.recordCounts.encounters,
      auditEntries: env.recordCounts.auditEntries,
    },
  }
}

/** Create an integrity-verified (and encrypted unless allowUnencrypted=true) archive from sourcePath. */
export function createBackupArchive(input: CreateBackupInput): BackupManifest {
  if (resolve(input.sourcePath) === resolve(input.backupPath)) {
    throw new Error('backup_path_conflict: sourcePath and backupPath must differ')
  }
  const hasKey = Boolean(input.encryptionKey?.trim())
  if (!hasKey && input.allowUnencrypted !== true) {
    throw new Error('backup_encryption_key_required: provide PANACEA_BACKUP_KEY or allowUnencrypted=true')
  }
  const key = hasKey ? parseBackupEncryptionKey(input.encryptionKey!) : null
  const rawSource = readFileSync(input.sourcePath, 'utf8')
  const rawPayload = input.decodeSource ? input.decodeSource(rawSource) : rawSource
  const recordCounts = validateStorePayload(rawPayload)
  const payloadBuf = Buffer.from(rawPayload, 'utf8')
  const manifest: BackupManifest = {
    schema: BACKUP_SCHEMA,
    createdAt: (input.now ?? new Date()).toISOString(),
    alg: key ? 'aes-256-gcm' : 'none',
    payloadSha256: sha256Hex(payloadBuf),
    payloadBytes: payloadBuf.byteLength,
    recordCounts,
  }

  let envelope: BackupEnvelope
  if (key) {
    const iv = randomBytes(GCM_IV_BYTES)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(buildBackupAad(manifest))
    const encrypted = Buffer.concat([cipher.update(payloadBuf), cipher.final()])
    const authTag = cipher.getAuthTag()
    envelope = {
      ...manifest,
      alg: 'aes-256-gcm',
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64'),
      ciphertext: encrypted.toString('base64'),
    }
  } else {
    envelope = {
      ...manifest,
      alg: 'none',
      payload: rawPayload,
    }
  }

  tulisAtomik(input.backupPath, JSON.stringify(envelope, null, 2) + '\n', PRIVATE_FILE_MODE)
  return manifest
}

/** Verify cryptographic tag/SHA-256 digest and store structure without mutating any restore target. */
export function verifyBackupArchive(input: VerifyBackupInput): { manifest: BackupManifest; payload: string } {
  const rawArchive = readFileSync(input.backupPath, 'utf8')
  const envelope = parseEnvelope(rawArchive)
  const manifest = extractManifest(envelope)
  const hasKey = Boolean(input.encryptionKey?.trim())

  let payload: string
  if (envelope.alg === 'aes-256-gcm') {
    if (!hasKey) throw new Error('backup_key_required: encrypted archive requires decryption key')
    if (typeof envelope.iv !== 'string' || typeof envelope.authTag !== 'string' || typeof envelope.ciphertext !== 'string') {
      throw new Error('backup_archive_invalid: missing GCM fields')
    }
    const key = parseBackupEncryptionKey(input.encryptionKey!)
    const iv = Buffer.from(envelope.iv, 'base64')
    const authTag = Buffer.from(envelope.authTag, 'base64')
    const ciphertext = Buffer.from(envelope.ciphertext, 'base64')
    if (iv.byteLength !== GCM_IV_BYTES || authTag.byteLength !== GCM_TAG_BYTES) {
      throw new Error('backup_archive_invalid: malformed IV or authentication tag')
    }
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAAD(buildBackupAad(manifest))
    decipher.setAuthTag(authTag)
    let decrypted: Buffer
    try {
      decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()])
    } catch {
      throw new Error('backup_integrity_failed: decryption authentication failed')
    }
    payload = decrypted.toString('utf8')
  } else {
    if (hasKey) {
      throw new Error('backup_downgrade_refused: expected encrypted archive when key is supplied')
    }
    if (input.allowUnencrypted !== true) {
      throw new Error('backup_unencrypted_refused: explicit allowUnencrypted=true required for alg=none')
    }
    if (typeof envelope.payload !== 'string') {
      throw new Error('backup_archive_invalid: missing plaintext payload')
    }
    payload = envelope.payload
  }

  const payloadBuf = Buffer.from(payload, 'utf8')
  if (payloadBuf.byteLength !== manifest.payloadBytes) {
    throw new Error('backup_integrity_failed: payload byte length mismatch')
  }
  const actualSha = sha256Hex(payloadBuf)
  if (!timingSafeHexEqual(actualSha, manifest.payloadSha256)) {
    throw new Error('backup_integrity_failed: payload SHA-256 mismatch')
  }
  const actualCounts = validateStorePayload(payload)
  if (!countsEqual(actualCounts, manifest.recordCounts)) {
    throw new Error('backup_integrity_failed: store record counts mismatch')
  }
  return { manifest, payload }
}

/** Create a mode-0o600 exclusive pre-restore snapshot without overwriting prior same-millisecond snapshots. */
function createPreRestoreSnapshot(targetPath: string, stamp: string): string {
  const existingBytes = readFileSync(targetPath)
  const basePath = `${targetPath}.pre-restore-${stamp}`
  for (let suffix = 0; suffix <= 100; suffix++) {
    const candidate = suffix === 0 ? basePath : `${basePath}-${suffix}`
    try {
      writeFileSync(candidate, existingBytes, { mode: PRIVATE_FILE_MODE, flag: 'wx' })
      chmodSync(candidate, PRIVATE_FILE_MODE)
      return candidate
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') continue
      throw err
    }
  }
  throw new Error('backup_snapshot_collision: exhausted pre-restore snapshot attempts')
}

/** Verify backup before writing, preserve pre-restore target snapshot if present, restore atomically, and re-verify disk hash. */
export function restoreBackupArchive(input: RestoreBackupInput): RestoreBackupResult {
  if (resolve(input.backupPath) === resolve(input.targetPath)) {
    throw new Error('backup_path_conflict: backupPath and targetPath must differ')
  }
  const { manifest, payload } = verifyBackupArchive({
    backupPath: input.backupPath,
    encryptionKey: input.encryptionKey,
    allowUnencrypted: input.allowUnencrypted,
  })

  let preRestoreBackupPath: string | null = null
  if (existsSync(input.targetPath)) {
    const stamp = (input.now ?? new Date()).toISOString().replace(/[:.]/g, '-')
    preRestoreBackupPath = createPreRestoreSnapshot(input.targetPath, stamp)
  }

  tulisAtomik(input.targetPath, input.encodeTarget ? input.encodeTarget(payload) : payload, PRIVATE_FILE_MODE)

  const diskRaw = readFileSync(input.targetPath)
  const diskBuf = input.decodeTarget ? Buffer.from(input.decodeTarget(diskRaw.toString('utf8')), 'utf8') : diskRaw
  const diskSha = sha256Hex(diskBuf)
  if (!timingSafeHexEqual(diskSha, manifest.payloadSha256)) {
    throw new Error('backup_restore_verification_failed: target SHA-256 mismatch after write')
  }

  return { manifest, preRestoreBackupPath, postRestoreVerified: true }
}
