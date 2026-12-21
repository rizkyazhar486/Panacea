import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diagnose, type SyncVerdict } from '../../src/lib/syncDiagnostics.ts'

function group(name: string, data: unknown[]) {
  return JSON.stringify({ data: { metrics: [{ name, data }] } })
}

const cases: [string, string, SyncVerdict][] = [
  ['JSON', group('step_count', [{ qty: 0 }]), 'ok'],
  ['CSV', 'Heart Rate,Steps\n0,', 'ok'],
  ['XML', '<HealthData><Record type="HKQuantityTypeIdentifierStepCount" value="0"/></HealthData>', 'ok'],
  ['empty', group('step_count', []), 'empty-samples'],
  ['unknown', group('unmapped', [{ qty: 1 }]), 'name-mismatch'],
  ['absent', '{}', 'no-payload'],
  ['truncated', '{', 'not-json'],
  ['unreadable', '', 'not-json'],
]
for (const [label, input, expected] of cases) {
  test(label + ' limits the conclusion to local file evidence', () => {
    const result = diagnose(input)
    assert.equal(result.verdict, expected)
    assert.equal(result.matchedCount, expected === 'ok' ? 1 : 0)
    assert.match(result.explanation, /local file check/i)
    assert.match(result.explanation, /cannot confirm delivery or storage/i)
    assert.doesNotMatch([result.headline, result.explanation, ...result.actions].join(' '),
      /sync works|will be saved|phone (reached|sent)|nothing needs fixing|send it to us/i)
  })
}
for (const [name, field] of [['body_mass_index', 'bmi'], ['lean_body_mass', 'leanMassKg'], ['body_mass', 'weightKg']]) {
  test(name + ' maps to its own field', () => {
    assert.equal(diagnose(group(name, [{ qty: 1 }])).metrics[0].mappedTo, field)
  })
}
