import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const owner = readFileSync('src/pages/admin/Owner.tsx', 'utf8')

test('SATUSEHAT status failure displays Unavailable instead of Not configured', () => {
  assert.doesNotMatch(owner, /api\.satusehatStatus\(\)\.then\(setSehat\)\.catch\(\(\) => \{\}\)/)
  assert.match(owner, /Failed to load SATUSEHAT status from the server\./)
  assert.match(owner, /sehatErr \? 'Unavailable'/)
})

test('RealtimeStats surfaces fetch failures instead of claiming live forever', () => {
  assert.doesNotMatch(owner, /api\.stats\(\)\.then\(setS\)\.catch\(\(\) => \{\}\)/)
  assert.match(owner, /Failed to load live statistics from the server\./)
  assert.match(owner, /s \? 'stale' : 'unavailable'/)
})

test('FeedbackInboxPanel does not fake read state when server persistence fails', () => {
  assert.doesNotMatch(owner, /await api\.markFeedbackRead\(id\) \} catch \{ \/\* ignore \*\/ \}/)
  assert.match(owner, /Could not mark message as read on the server/)
})
