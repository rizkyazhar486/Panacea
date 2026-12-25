// Formulir tanda vital tidak boleh membuat angka: mulai kosong, kosong bukan nol, dan setengah terisi tidak disimpan.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EMPTY_QUICK_VITAL, readQuickVital } from '../../src/domains/offline-care/model/quickVitalEntry.ts'

assert.ok(Object.values(EMPTY_QUICK_VITAL).every((x) => x === ''), 'no measurement may be filled in before the patient is measured')
const kosong = readQuickVital(EMPTY_QUICK_VITAL)
assert.ok(!kosong.ok); assert.equal(kosong.missing.length, 6)
const isi = { systolic: '88', diastolic: '50', heartRate: '131', respRate: '28', tempC: '39,4', spo2: '89', glucose: '' }
assert.deepEqual(readQuickVital(isi), { ok: true, value: { systolic: 88, diastolic: 50, heartRate: 131, respRate: 28, tempC: 39.4, spo2: 89 } }, 'critical readings are accepted, decimal comma included, glucose stays absent')
for (const k of ['systolic', 'diastolic', 'heartRate', 'respRate', 'tempC', 'spo2'] as const) {
  const r = readQuickVital({ ...isi, [k]: ' ' }); assert.ok(!r.ok, k); assert.equal(r.missing.length, 1, `${k} empty is missing, never 0`)
}
for (const [k, v] of [['tempC', '370'], ['spo2', '101'], ['heartRate', '-4'], ['respRate', 'abc'], ['diastolic', '90'], ['glucose', '0']] as const) assert.ok(!readQuickVital({ ...isi, [k]: v }).ok, `${k}=${v}`)
const layar = readFileSync(new URL('../../src/pages/dashboard/Dashboard.tsx', import.meta.url), 'utf8')
assert.ok(/useState<QuickVitalDraft>\(EMPTY_QUICK_VITAL\)/.test(layar), 'the screen starts from the empty draft')
console.log('quick-vital-entry: starts empty, empty is never zero or normal, partial or impossible sets are not saved')
