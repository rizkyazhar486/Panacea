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
