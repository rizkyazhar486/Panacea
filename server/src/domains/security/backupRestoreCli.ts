/**
 * CLI wrapper for authenticated encrypted backup, verification, and fail-closed restore.
 * Reads PANACEA_BACKUP_KEY strictly from environment variables (never CLI flags) and outputs non-PHI JSON.
 */
import { createBackupArchive, restoreBackupArchive, verifyBackupArchive } from './backupRestore.js'
import { bukaTeks, kunciDataDiam, segelTeks } from './enkripsiDiam.js'

function readFlag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name)
  if (idx === -1) return undefined
  const val = args[idx + 1]
  if (!val || val.startsWith('--')) return undefined
  return val
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name)
}

function runCli(): void {
  const [, , command, ...rest] = process.argv
  const encryptionKey = process.env.PANACEA_BACKUP_KEY
  const allowUnencrypted = hasFlag(rest, '--allow-unencrypted')
  // Data file encrypted at rest (PANACEA_DATA_KEY): read it decrypted, restore it re-encrypted. Never plain on disk.
  const dataKey = kunciDataDiam(process.env)
  const decode = (raw: string) => bukaTeks(raw, dataKey, 'data').teks
  const encode = dataKey ? (payload: string) => segelTeks(payload, dataKey, 'data') : undefined

  if (command === 'backup') {
    const sourcePath = readFlag(rest, '--source')
    const backupPath = readFlag(rest, '--out')
    if (!sourcePath || !backupPath) throw new Error('usage: backup --source <path> --out <path> [--allow-unencrypted]')
    const manifest = createBackupArchive({ sourcePath, backupPath, encryptionKey, allowUnencrypted, decodeSource: decode })
    console.log(JSON.stringify({ ok: true, command, manifest }))
    return
  }

  if (command === 'verify') {
    const backupPath = readFlag(rest, '--backup')
    if (!backupPath) throw new Error('usage: verify --backup <path> [--allow-unencrypted]')
    const { manifest } = verifyBackupArchive({ backupPath, encryptionKey, allowUnencrypted })
    console.log(JSON.stringify({ ok: true, command, manifest }))
    return
  }

  if (command === 'restore') {
    const backupPath = readFlag(rest, '--backup')
    const targetPath = readFlag(rest, '--target')
    if (!backupPath || !targetPath) throw new Error('usage: restore --backup <path> --target <path> [--allow-unencrypted]')
    const result = restoreBackupArchive({ backupPath, targetPath, encryptionKey, allowUnencrypted, encodeTarget: encode, decodeTarget: encode ? decode : undefined })
    console.log(JSON.stringify({ ok: true, command, ...result }))
    return
  }

  throw new Error('usage: backupRestoreCli <backup|verify|restore> ...')
}

try {
  runCli()
} catch (err) {
  const message = err instanceof Error ? err.message : 'backup_cli_failed'
  console.error(JSON.stringify({ ok: false, error: message }))
  process.exitCode = 1
}
