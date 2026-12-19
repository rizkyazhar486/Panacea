import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { run } from '../finance/institutional.mjs'

const today = '2026-12-19'
const draft = [
  'PanaceaMed | DRAF TAGIHAN INSTITUSI | BUKAN BUKTI PEMBAYARAN',
  'Layanan: Edukasi visual jantung koroner', '', '',
  '5 lisensi × 3 bulan × Rp10000 per lisensi per bulan',
  'Subtotal sebelum pajak: Rp150.000',
].join('\n')
const invoice = { invoice:'INV-A', institution:'DEMO', contract:'TEST', approval:'DOC-A', start:'2027-01-01', due:'2027-01-30', tax:100 }
const payment = { invoice:'INV-A', institution:'DEMO', bankRef:'BANK-A', review:'CHECK-A', amount:150100, booked:today }
test('invalid inputs and duplicate approvals never add another invoice', () => {
  const db = new DatabaseSync(':memory:')
  try {
    const issue = (values = {}, text = draft) => run(db,'issue',{...invoice,...values},text,today)
    for (const bad of [{tax:-1},{tax:1.1},{tax:Number.MAX_SAFE_INTEGER},{due:'2026-12-18'},{start:'2027-02-29'},{invoice:'A\nB'},{extra:'rejected'}]) {
      assert.throws(() => issue(bad))
    }
    assert.throws(() => issue({}, draft.replace('150.000','150.001')))
    assert.match(issue(), /Total: Rp150\.100/)
    assert.throws(() => issue({invoice:'INV-B', contract:'OTHER'}))
    assert.throws(() => issue({invoice:'INV-C', approval:'OTHER'}))
    assert.equal(JSON.parse(run(db,'report',{},'',today)).outstandingIdr,'150100')
  } finally { db.close() }
})
test('a single reviewed credit covers exactly one matching order', () => {
  const db = new DatabaseSync(':memory:')
  try {
    run(db,'issue',invoice,draft,today)
    run(db,'issue',{...invoice,invoice:'INV-B',contract:'SECOND',approval:'DOC-B'},draft,today)
    const match = (values = {}) => run(db,'match',{...payment,...values},'',today)
    for (const bad of [{invoice:'OTHER'},{institution:'OTHER'},{amount:150099},{amount:150101},{booked:'2026-12-20'},{booked:'2026-12-18'}]) {
      assert.throws(() => match(bad))
    }
    assert.match(match(),/No access granted/)
    assert.equal(match(),'Already matched')
    assert.throws(() => match({invoice:'INV-B',review:'OTHER'}))
    assert.throws(() => match({bankRef:'BANK-B',review:'OTHER'}))
    assert.deepEqual(JSON.parse(run(db,'report',{},'',today)),{issued:'2',matched:'1',matchedIdr:'150100',outstandingIdr:'150100'})
  } finally { db.close() }
})
test('private CLI persists invoice and credit across restarts', () => {
  const folder = mkdtempSync(join(tmpdir(),'institution-'))
  try {
    const script = fileURLToPath(new URL('../finance/institutional.mjs',import.meta.url))
    const file = join(folder,'draft.txt')
    writeFileSync(file,draft)
    const call = (op: string, data = {}) => spawnSync(process.execPath,[script,op,file], {
      input:JSON.stringify(data),encoding:'utf8',env:{...process.env,PANACEA_FINANCE_DIR:folder},
    })
    assert.equal(call('report').status,1)
    assert.equal(call('init').status,0)
    assert.equal(call('init').status,1)
    const issued = call('issue',{...invoice,due:'2099-01-01'})
    assert.equal(issued.status,0)
    assert.equal(call('print',{invoice:invoice.invoice}).stdout,issued.stdout)
    const booked = new Date(Date.now()+7*3600000).toISOString().slice(0,10)
    assert.equal(call('match',{...payment,booked}).status,0)
    assert.equal(JSON.parse(call('report').stdout).matchedIdr,'150100')
  } finally { rmSync(folder,{recursive:true,force:true}) }
})

test('seat allocations enforce tenant, credit, term, capacity and idempotent revocation', () => {
  const db = new DatabaseSync(':memory:')
  try {
    const start = '2027-01-31'
    run(db,'issue',{...invoice,start},draft,today)
    const member = { invoice: invoice.invoice, institution: invoice.institution, member:'MEM-A' }
    const grant = { ...member, authorization:'GRANT-A' }
    const op = (action:string,input:object,at=start) => JSON.parse(run(db,action,input,'',at))
    assert.throws(() => op('allocate',grant))
    run(db,'match',payment,'',today)
    assert.throws(() => op('allocate',grant,today))
    assert.throws(() => op('allocate',{...grant,institution:'OTHER'}))
    assert.throws(() => op('allocate',{...grant,authorization:payment.review}))
    assert.equal(op('allocate',grant).untilExclusive,'2027-04-30')
    assert.equal(op('allocate',grant).allocated,true)
    for (const id of ['B','C','D','E']) op('allocate',{...grant,member:'MEM-'+id,authorization:'GRANT-'+id})
    const next = {...grant,member:'MEM-F',authorization:'GRANT-F'}
    assert.throws(() => op('allocate',next))
    assert.throws(() => op('revoke',{...grant,authorization:'GRANT-B'}))
    assert.equal(op('revoke',{...grant,authorization:'REVOKE-A'}).allocated,false)
    assert.equal(op('allocate',grant).allocated,false)
    assert.equal(op('allocate',next).allocated,true)
    assert.equal(op('seat',{...member,member:'MEM-F'},'2027-04-30').allocated,false)
    assert.equal(db.prepare('SELECT count(*) n FROM seat_events').get()?.n,7)
  } finally { db.close() }
})

test('dedicated roster checks verified account, tenant, freshness, expiry and revocation', async () => {
  const { project } = await import('../finance/roster.mjs')
  const { memberCode, allowsVisualWrite } = await import('../../server/src/domains/identity/visualSeat.ts')
  const db = new DatabaseSync(':memory:')
  const dir = mkdtempSync(join(tmpdir(),'pilot-'))
  const path = join(dir,'test.json')
  const env = { PANACEA_VISUAL_INSTITUTION:'DEMO', PANACEA_VISUAL_ROSTER:path }
  const now = Date.parse('2027-01-02T00:00:00Z')
  const approve = '/api/visual-consult/sessions/:id/approve'
  const check = (id='synthetic',time=now,role='dokter',route=approve) =>
    allowsVisualWrite('POST',route,id,role,env,time)
  const publish = () => writeFileSync(path,JSON.stringify(project(db,'DEMO',now)),{mode:0o600})
  try {
    assert.equal(check(),false)
    run(db,'issue',invoice,draft,today)
    run(db,'match',payment,'',today)
    publish()
    assert.equal(check(),false)
    const key = {invoice:'INV-A', institution:'DEMO', member:memberCode('DEMO','synthetic')}
    run(db,'allocate',{...key,authorization:'GRANT'},'','2027-01-01')
    publish()
    assert.equal(check(),true)
    assert.equal(check('synthetic',now,'dokter','/api/visual-consult/sessions'),true)
    assert.equal(check('other'),false)
    assert.equal(check('synthetic',now,'pasien'),false)
    assert.equal(check('synthetic',now+300000),false)
    assert.equal(check('synthetic',now-1),false)
    assert.deepEqual(project(db,'DEMO',Date.parse('2027-03-31T17:00:00Z')).members,[])
    env.PANACEA_VISUAL_INSTITUTION='OTHER'
    assert.equal(check(),false)
    env.PANACEA_VISUAL_INSTITUTION='DEMO'
    run(db,'revoke',{...key,authorization:'STOP'},'','2027-01-02')
    publish()
    assert.equal(check(),false)
    assert.equal(check('synthetic',now,'dokter','/api/visual-consult/sessions/:id/revoke'),true)
    writeFileSync(path,'{')
    assert.equal(check(),false)
  } finally { db.close(); rmSync(dir,{recursive:true,force:true}) }
})
