import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const emrSrc = readFileSync(new URL('../../src/pages/clinical/EMR.tsx', import.meta.url), 'utf8')
assert.ok(emrSrc.includes('CodeMaxDoctorSdkConsole'), 'EMR.tsx must lazy-mount CodeMaxDoctorSdkConsole')
assert.ok(emrSrc.includes('data-emr-codemax-toggle'), 'EMR.tsx must expose on-demand CodeMax SDK console toggle')

const consoleSrc = readFileSync(new URL('../../src/components/clinical/CodeMaxDoctorSdkConsole.tsx', import.meta.url), 'utf8')
const apiSrc = readFileSync(new URL('../../src/lib/api.ts', import.meta.url), 'utf8')
assert.ok(consoleSrc.includes('createCodeMaxDoctorSdk'), 'CodeMaxDoctorSdkConsole must instantiate canonical CodeMax Doctor SDK')
assert.ok(consoleSrc.includes('api.codemaxDoctorEmr'), 'CodeMaxDoctorSdkConsole must route through api.codemaxDoctorEmr so API_BASE and Bearer auth apply')
assert.ok(!consoleSrc.includes("fetch('/api/"), 'CodeMaxDoctorSdkConsole must not bypass api.ts with a bare relative /api/ fetch')
assert.ok(apiSrc.includes('/api/ai/codemax/doctor-emr'), 'api.ts must bind codemaxDoctorEmr to clinician-gated CodeMax server endpoint')
assert.ok(consoleSrc.includes('className="dark space-y-3'), 'CodeMaxDoctorSdkConsole must declare explicit dark surface marker')

console.log('codemax-doctor-emr-console: lazy /emr integration, CodeMax SDK transport & dark surface contract PASS')
