import assert from 'node:assert/strict'
import { formatEditorDraft, EDITOR_DRAFT_FILENAME } from '../../src/domains/marketplace/engine/editorDraft.ts'

const body = '  Synthetic educational fixture.\n' + 'α β γ. '.repeat(40) + '\nLast line must remain.\n'
const result = formatEditorDraft({ title: ' Example ', specialty: '', category: 'Notes', exam: 'General', body })
assert.equal(EDITOR_DRAFT_FILENAME, 'panaceamed-education-draft.txt')
assert.match(result, /^PANACEAMED — UNPUBLISHED EDUCATIONAL DRAFT/)
assert.match(result, /Not submitted, reviewed, or published/)
assert.match(result, /Title: Example\nSpecialty: General/)
assert.ok(result.endsWith(body), 'exact full draft text must not be truncated or rewritten')
assert.ok(result.length > body.length)
assert.doesNotMatch(result, /approved|published on marketplace|\.docx/i)
console.log('editor-draft: full text, truthful status, fixed file name; PASS')

// Session binding compares private state only; never returns it to the UI.
const { editorSessionScope } = await import('../../src/domains/marketplace/engine/editorDraft.ts')
const now = 1000000
const account = { id: 'synthetic-author', email: 'synthetic-author@example.test', role: 'kontributor', loggedAt: 'test-login' }
const remembered = JSON.stringify({ account, loginAt: now })
const storage = (session: string | null, token: string | null) => (key: string) => key === 'panaceamed.session.v1' ? session : token
const original = editorSessionScope(storage(remembered, 'synthetic-token'), account, true, now)
assert.ok(original)
assert.notEqual(editorSessionScope(storage(remembered, 'rotated-token'), account, true, now), original)
assert.equal(editorSessionScope(storage(null, null), account, true, now), null)
assert.equal(editorSessionScope(storage(remembered, null), account, true, now), null)
assert.equal(editorSessionScope(storage(remembered, null), account, false, now)?.startsWith('['), true)
for (const changed of [{ ...account, id: 'other' }, { ...account, email: 'other@example.test' }, { ...account, role: 'verifikator' }, { ...account, loggedAt: 'other-login' }]) {
  assert.equal(editorSessionScope(storage(JSON.stringify({ account: changed, loginAt: now }), 'synthetic-token'), account, true, now), null)
}
assert.equal(editorSessionScope(storage(remembered, 'synthetic-token'), account, true, now + 7 * 86400000 + 1), null)
assert.equal(editorSessionScope(() => { throw Error('unavailable') }, account, true, now), null)
console.log('editor-draft session: token rotation, account/role/session mismatch, expiry, storage failure; PASS')
