// Every server test runs somewhere: in the long "uji" script, right after it, or in a named workflow.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'

const scripts = JSON.parse(readFileSync('server/package.json', 'utf8')).scripts as Record<string, string>
assert.equal(scripts.postuji, 'node scripts/run-unlisted-uji.mjs', 'npm must start the remaining server tests after "npm run uji"')
for (const file of ['validate-pr.yml', 'stabilization-acceptance.yml']) {
  assert.match(readFileSync(`.github/workflows/${file}`, 'utf8'), /working-directory: server\s+run: npm run uji\s*$/m, `${file} runs the server tests through npm, so postuji follows`)
}

const list = spawnSync(process.execPath, ['server/scripts/run-unlisted-uji.mjs', '--list'], { encoding: 'utf8' })
assert.equal(list.status, 0, list.stderr)
const plan = new Map(list.stdout.trim().split('\n').map((line) => line.split('\t').reverse() as [string, string]))
assert.deepEqual([...plan.keys()].sort(), readdirSync('server/uji').filter((f) => /\.uji\.(ts|mjs)$/.test(f)).sort())
for (const safety of ['orderAllergyHttp', 'draftToOrderHttp', 'aiDraftApprovalHttp', 'clinicalSigningIntegrity', 'patientIdentityContinuity', 'examinationWriteHttp']) {
  assert.match(plan.get(`${safety}.uji.ts`) ?? '', /^(here|npm run uji)$/, `${safety} must run with the main server tests`)
}
console.log(`server-tests-registered OK (${plan.size} files)`)
