import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const syncSrc = readFileSync(resolve(process.cwd(), 'src/components/sync/DeviceQuickSyncCard.tsx'), 'utf8')
assert.match(syncSrc, /data-device-quick-sync="v2"/)
assert.match(syncSrc, /api\.getHealthWebhookToken/)
assert.match(syncSrc, /api\.syncDiagnosis/)
assert.match(syncSrc, /api\.getHealthProfile/)
assert.match(syncSrc, /api\.saveHealthProfile/)
assert.doesNotMatch(syncSrc, /rizkyazhar486/, 'Must not hardcode founder username as guest fallback')
assert.doesNotMatch(syncSrc, /PMD-000486/, 'Must not hardcode founder MRN as guest fallback')
assert.doesNotMatch(syncSrc, /markConnected\(d\)\s*\n\s*fileRef\.current\?\.click/, 'Must not mark device Connected before real file import succeeds')

const skinSrc = readFileSync(resolve(process.cwd(), 'src/pages/bodyhub/SkinLesionUncertaintyStudio.tsx'), 'utf8')
assert.match(skinSrc, /navigator\.mediaDevices\?\.getUserMedia/)
assert.match(skinSrc, /capture="environment"/)
assert.match(skinSrc, /data-skin-optics-result="v1"/)
assert.match(skinSrc, /Panacea does not classify the loaded image, estimate malignancy/)

const bcSrc = readFileSync(resolve(process.cwd(), 'src/pages/bodyhub/BodyComposition.tsx'), 'utf8')
assert.doesNotMatch(bcSrc, /absolute bottom-1 right-1 h-2\.5 w-2\.5 rounded-full bg-amber-500/)

const svSrc = readFileSync(resolve(process.cwd(), 'src/components/bodyhub/ScaleViewer.tsx'), 'utf8')
assert.match(svSrc, /hud\.selected \? \{ top: 'auto', bottom:/)

console.log('p0-founder-ux-sync-skin-composition: PASS')
