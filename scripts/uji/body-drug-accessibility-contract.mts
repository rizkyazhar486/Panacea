import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const di = dirname(fileURLToPath(import.meta.url))
const sumber = readFileSync(join(di, '..', '..', 'src', 'pages', 'bodyhub', 'DrugSection.tsx'), 'utf8')

assert.match(
  sumber,
  /aria-label=["']Search drug, vaccine or serum["']/,
  'Drug search must keep an accessible name',
)
assert.match(
  sumber,
  /<button\s+type=["']button["']\s+onClick=\{\(\) => pilih\(s\.nama\)\}/,
  'Drug suggestions must remain explicit non-submit buttons',
)
assert.match(
  sumber,
  /\{loading && <p role=["']status["']/,
  'Drug lookup progress must remain exposed as status',
)
assert.match(
  sumber,
  /\{error && <p role=["']alert["']/,
  'Drug lookup failures must remain exposed as alerts',
)
assert.ok(
  !sumber.includes('api.drugPharmacology(name).catch(() => null)') &&
    !sumber.includes('api.drugInfo(name).catch(() => null)'),
  'DrugSection must not swallow pharmacology/label server errors as empty not-found results',
)
assert.ok(
  sumber.includes('Promise.allSettled') && sumber.includes('GalatApi'),
  'DrugSection must distinguish HTTP 404 not-found from server/network errors',
)

const batterySrc = readFileSync(join(di, '..', '..', 'src', 'pages', 'bodyhub', 'BodyBattery.tsx'), 'utf8')
assert.ok(
  !batterySrc.includes('api.sleepSeries().catch(() => [])') && batterySrc.includes('Promise.allSettled'),
  'BodyBattery must surface sleep-series load failures instead of pretending zero nights were recorded',
)

console.log('✓ DrugSection & BodyBattery keep deterministic accessibility and honest error-surfacing contracts')
