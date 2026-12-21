import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { coronaryLesson, draftId, approvedUntil, confirmedRevocation } from '../../src/domains/clinical/coronaryApproval.ts'

const draft = { ...coronaryLesson, language:'id', id:'demo', clinicianId:'owner', status:'draft' }
const approved = { ...draft, status:'approved', approvedAt:'2026-12-19T00:00:00Z', expiresAt:'2027-01-18T00:00:00Z' }
const now = Date.parse(approved.approvedAt)
test('the submitted paragraphs match the public handout', () => {
  const page = readFileSync(new URL('../../public/edukasi/koroner/index.html', import.meta.url),'utf8')
  for (const text of [draft.summary,draft.medications[0].mechanism,...draft.procedures]) assert.ok(page.includes('<p>'+text+'</p>'))
  assert.deepEqual(Object.keys(coronaryLesson).sort(), ['condition','medications','organKey','procedures','summary'])
})
test('draft requires a server response for this exact account and lesson', () => {
  assert.equal(draftId({ok:true,session:draft},'owner'),'demo')
  for (const change of [{id:'../other'}, {clinicianId:'other'}, {status:'approved'}, {medications:[]}, {summary:'different'}]) {
    assert.throws(() => draftId({ok:true,session:{...draft,...change}},'owner'))
  }
})
test('approval rejects mismatches, local flags, revoked and expired results', () => {
  const check = (value: unknown) => approvedUntil(value,'owner','demo',now)
  assert.equal(check({ok:true,session:{...approved,shareToken:'unused'}}),Date.parse(approved.expiresAt))
  for (const value of [true, null, {}, {ok:false,session:approved}]) assert.throws(() => check(value))
  for (const change of [{status:'draft'}, {status:'revoked'}, {id:'other'}, {clinicianId:'other'}, {language:'en'},
    {organKey:'lungs'}, {procedures:[]}, {approvedAt:'invalid'}, {expiresAt:approved.approvedAt}]) {
    assert.throws(() => check({ok:true,session:{...approved,...change}}))
  }
})
test('revocation requires the approved lesson, owner, session and plausible server time', () => {
  const revoked = {...approved,status:'revoked',revokedAt:approved.approvedAt}
  const check = (session: unknown) => confirmedRevocation({ok:true,session},'owner','demo',now)
  assert.equal(check(revoked),true)
  for (const change of [{id:'other'},{clinicianId:'other'},{summary:'edited'},{status:'approved'},
    {revokedAt:'invalid'},{revokedAt:approved.expiresAt},{revokedAt:'2020-01-01'},{approvedAt:undefined}]) {
    assert.equal(check({...revoked,...change}),false)
  }
  assert.equal(confirmedRevocation({ok:false,session:revoked},'owner','demo',now),false)
  assert.equal(check(null),false)
})

test('lost approval reply permits explicit cancellation of the known draft only', () => {
  const session = {...draft,status:'revoked',createdAt:'2026-12-18T00:00:00Z',revokedAt:approved.approvedAt}
  const check = (change:object) => confirmedRevocation({ok:true,session:{...session,...change}},'owner','demo',now,true)
  assert.equal(check({}),true)
  assert.equal(confirmedRevocation({ok:true,session},'owner','demo',now),false)
  for (const change of [{status:'draft'},{id:'other'},{clinicianId:'other'},{createdAt:undefined},
    {createdAt:'2027-01-01'},{approvedAt:'invalid'},{expiresAt:approved.expiresAt},{shareToken:'unexpected'}]) {
    assert.equal(check(change),false)
  }
})
