import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verifyTrace, verifyInstructions } from './constitution-trace.mjs'

const [requirements, designs, trace] = ['REQUIREMENTS.md', 'DESIGN.md', 'REQUIREMENTS_AND_DESIGN.md'].map(name => readFileSync(name, 'utf8'))
test('every requirement has one design and one trace row', () => {
  assert.deepEqual(verifyTrace(requirements, designs, trace, () => true), [])
})
test('duplicate IDs and orphaned designs fail', () => {
  assert.ok(verifyTrace(requirements + '\n## REQ-CORE-001\n', designs + '\n## DES-CORE-999\n', trace, () => true).length >= 2)
})
test('missing source or test fails', () => {
  assert.ok(verifyTrace(requirements, designs, trace, path => !path.includes('identity')).length > 0)
})

test('invalid disposition fails', () => {
  assert.ok(verifyTrace(requirements, designs, trace.replace(' | UNKNOWN |', ' | MAYBE |'), () => true)
    .includes('Invalid disposition CORE-001'))
})
test('bad skill metadata and broken documentation link fail', () => {
  const skill = [['.claude/skills/example/SKILL.md', '---\nname: different\n---\n[Missing](../../../absent.md)']]
  assert.equal(verifyInstructions(skill, () => false).length, 2)
})
