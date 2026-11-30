import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeSessions, DIRECTIONS, directionTrials, PROTOCOL, summarizeTrials, trialResponse } from '../../src/components/foryou/sensoryExperiment.ts'

test('every session shuffles two trials for each direction', () => {
  const first = directionTrials(() => 0)
  const second = directionTrials(() => 0.99)
  assert.notDeepEqual(first, second)
  for (const order of [first, second]) {
    assert.equal(order.length, 8)
    for (const direction of DIRECTIONS) assert.equal(order.filter(d => d === direction).length, 2)
  }
})

test('only correct trials contribute to median response time and invalid timings abstain', () => {
  assert.equal(trialResponse('east', 'east', 80, 10), null)
  assert.equal(trialResponse('east', 'east', Infinity, 1), null)
  assert.equal(trialResponse('east', 'east', 0, NaN), null)
  assert.deepEqual(summarizeTrials([
    trialResponse('north', 'north', 100, 130),
    trialResponse('east', 'east', 200, 280),
    trialResponse('south', 'west', 300, 500),
  ]), { correct: 2, total: 3, medianCorrectMs: 55 })
  assert.deepEqual(summarizeTrials([]), { correct: 0, total: 0, medianCorrectMs: null })
})

test('history rejects incomplete, incompatible and nonfinite records', () => {
  const session = {
    id: 'session-1', mode: 'audio', protocol: PROTOCOL, completedAt: 1,
    trials: directionTrials(() => 0).map(direction => trialResponse(direction, direction, 50, 80)),
  }
  for (const record of [
    { ...session, trials: session.trials.slice(1) },
    { ...session, trials: session.trials.map(t => ({ ...t, target: 'north' })) },
    { ...session, completedAt: null },
    { ...session, protocol: 'direction-v2' },
    { ...session, trials: session.trials.map(t => ({ ...t, elapsedMs: -1 })) },
    { ...session, mode: 'external' },
  ]) {
    assert.deepEqual(decodeSessions(JSON.stringify([record, session])), [session])
  }
  assert.deepEqual(decodeSessions('malformed record'), [])
  assert.equal(decodeSessions(JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ ...session, id: `record-${i}` })))).length, 24)
})
