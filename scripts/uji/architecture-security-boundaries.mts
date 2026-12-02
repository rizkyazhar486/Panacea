import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..', '..')
const out = execFileSync(process.execPath, ['scripts/qa/architecture-verify.mjs'], {
  cwd: ROOT,
  encoding: 'utf8',
})
process.stdout.write(out)
