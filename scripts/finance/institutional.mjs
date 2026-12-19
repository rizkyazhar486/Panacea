// Operator-only offline companion to InstitutionalQuote. No web route or clinical access writes.
import { DatabaseSync } from 'node:sqlite'
import { closeSync, openSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { draftTotal } from '../../src/domains/clinical/visualConsultation.ts'

function requireValue(ok, message) {
  if (!ok) throw new Error(message)
}
function ref(value) {
  requireValue(typeof value === 'string' && /^[A-Z0-9][A-Z0-9_-]{2,47}$/.test(value), 'Invalid reference')
  return value
}
function day(value) {
  requireValue(typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value, 'Invalid day')
  return value
}
function fields(input, names) {
  requireValue(input && Object.keys(input).sort().join(' ') === names.split(' ').sort().join(' '), 'Unexpected or missing fields')
}
function terms(draft) {
  const lines = draft.replace(/\r\n/g, '\n').trimEnd().split('\n')
  const m = /^(\d+) lisensi × (\d+) bulan × Rp(\d+) per lisensi per bulan$/.exec(lines[4])
  const subtotal = m && draftTotal(m[1], m[2], m[3])
  requireValue(lines[0] === 'PanaceaMed | DRAF TAGIHAN INSTITUSI | BUKAN BUKTI PEMBAYARAN' &&
    lines[1] === 'Layanan: Edukasi visual jantung koroner' && subtotal &&
    lines[5] === 'Subtotal sebelum pajak: Rp' + subtotal.toLocaleString('id-ID'), 'Draft mismatch')
  return { subtotal, line: lines[4], months: Number(m[2]) }
}
const money = n => 'Rp' + n.toLocaleString('id-ID')
function printInvoice(row) {
  return [
    'PanaceaMed | TAGIHAN KOMERSIAL | ' + row.invoice,
    'Bukan faktur pajak atau bukti pembayaran.',
    'Institusi: ' + row.institution + ' | Kontrak: ' + row.contract,
    'Tanggal terbit: ' + row.issued + ' | Jatuh tempo: ' + row.due,
    'Edukasi visual jantung koroner | Mulai layanan: ' + row.start,
    row.line, 'Subtotal: ' + money(row.total - row.tax),
    'Pajak sesuai persetujuan: ' + money(row.tax), 'Total: ' + money(row.total),
    'Gunakan rekening resmi sesuai kontrak dan cantumkan nomor tagihan.',
  ].join('\n')
}

export function serviceEnd(start, months) {
  const date = new Date(day(start))
  const original = date.getUTCDate()
  requireValue(Number.isSafeInteger(months) && months > 0 && months < 1200, 'Invalid term')
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + months)
  const last = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()
  date.setUTCDate(Math.min(original,last))
  return day(date.toISOString().slice(0,10))
}

// A recorded commercial allocation never grants a clinical role.
function seat(db, command, input, today) {
  fields(input, command === 'seat' ? 'invoice institution member' : 'invoice institution member authorization')
  const { invoice, institution, member } = input
  const key = [ref(invoice),ref(institution),ref(member)]
  db.exec('BEGIN IMMEDIATE')
  try {
    const row = db.prepare(`SELECT i.*,c.booked,c.review FROM invoices i
      JOIN credits c ON c.invoice=i.invoice AND c.amount=i.total
      WHERE i.invoice=? AND i.institution=?`).get(...key.slice(0,2))
    requireValue(row && row.booked <= today, 'Unmatched invoice')
    const parts = /^(\d+) lisensi × (\d+) bulan × Rp(\d+) per lisensi per bulan$/.exec(row.line)
    requireValue(parts && draftTotal(...parts.slice(1)) === row.total-row.tax, 'Invalid terms')
    const limit = Number(parts[1])
    const until = serviceEnd(row.start,Number(parts[2]))
    const current = today >= row.start && today < until
    const latest = () => db.prepare(`SELECT action FROM seat_events WHERE invoice=? AND institution=? AND member=?
      ORDER BY seq DESC LIMIT 1`).get(...key)?.action
    if (command !== 'seat') {
      const auth = ref(input.authorization)
      requireValue(auth !== row.approval && auth !== row.review, 'Separate authorization required')
      const prior = db.prepare('SELECT * FROM seat_events WHERE authorization=?').get(auth)
      if (prior) {
        requireValue(prior.invoice === invoice && prior.institution === institution &&
          prior.member === member && prior.action === command,'Authorization reused')
      } else {
        if (command === 'allocate') {
          requireValue(current && latest() !== 'allocate','Inactive term or already allocated')
          const count = db.prepare(`SELECT COALESCE(SUM(CASE action WHEN 'allocate' THEN 1 ELSE -1 END),0) used
            FROM seat_events WHERE invoice=?`).get(invoice).used
          requireValue(count < limit,'No seats left')
        } else {
          requireValue(latest() === 'allocate','No seat to revoke')
        }
        db.prepare('INSERT INTO seat_events(invoice,institution,member,action,authorization) VALUES(?,?,?,?,?)')
          .run(...key,command,auth)
      }
    }
    const allocated = current && latest() === 'allocate'
    db.exec('COMMIT')
    return JSON.stringify({product:'coronary-education',allocated,untilExclusive:until})
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function run(db, command, input, draft, today) {
  day(today)
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS seat_events (
      seq INTEGER PRIMARY KEY, invoice TEXT NOT NULL REFERENCES invoices(invoice),
      institution TEXT NOT NULL, member TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('allocate','revoke')),
      authorization TEXT UNIQUE NOT NULL, recorded TEXT DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE TABLE IF NOT EXISTS invoices (
      invoice TEXT PRIMARY KEY, institution TEXT NOT NULL, contract TEXT NOT NULL,
      issued TEXT NOT NULL, due TEXT NOT NULL, start TEXT NOT NULL,
      line TEXT NOT NULL, tax INTEGER NOT NULL, total INTEGER NOT NULL,
      approval TEXT UNIQUE NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(institution,contract,start)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS credits (
      bank_ref TEXT PRIMARY KEY, invoice TEXT UNIQUE NOT NULL REFERENCES invoices(invoice),
      amount INTEGER NOT NULL, booked TEXT NOT NULL, review TEXT NOT NULL UNIQUE,
      recorded TEXT DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
  `)
  if (['allocate','revoke','seat'].includes(command)) return seat(db,command,input,today)
  const get = invoice => db.prepare('SELECT * FROM invoices WHERE invoice=?').get(ref(invoice))
  if (command === 'issue') {
    fields(input, 'invoice institution contract due start tax approval')
    const { subtotal, line, months } = terms(draft)
    serviceEnd(input.start, months)
    const total = subtotal + input.tax
    requireValue(Number.isSafeInteger(input.tax) && input.tax >= 0 && Number.isSafeInteger(total), 'Invalid agreed tax or total')
    requireValue(day(input.due) >= today, 'Due date precedes issue')
    db.prepare('INSERT INTO invoices(invoice,institution,contract,issued,due,start,line,tax,total,approval) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(ref(input.invoice),ref(input.institution),ref(input.contract),today,input.due,day(input.start),line,input.tax,total,ref(input.approval))
    return printInvoice(get(input.invoice))
  }
  if (command === 'print') {
    fields(input, 'invoice')
    const row = get(input.invoice)
    requireValue(row, 'Unknown invoice')
    return printInvoice(row)
  }
  if (command === 'match') {
    fields(input, 'invoice institution bankRef booked amount review')
    const row = get(input.invoice)
    requireValue(row && row.institution === ref(input.institution) && row.total === input.amount, 'Invoice, institution or amount mismatch')
    requireValue(day(input.booked) >= row.issued && input.booked <= today, 'Invalid booking date')
    const key = ref(input.bankRef)
    const review = ref(input.review)
    const saved = db.prepare('INSERT INTO credits(bank_ref,invoice,amount,booked,review) VALUES(?,?,?,?,?) ON CONFLICT(bank_ref) DO NOTHING')
      .run(key,row.invoice,row.total,input.booked,review)
    if (!saved.changes) {
      const existing = db.prepare('SELECT * FROM credits WHERE bank_ref=?').get(key)
      requireValue(existing.invoice === row.invoice && existing.booked === input.booked && existing.review === review, 'Conflicting credit')
      return 'Already matched'
    }
    return 'Manual match recorded. No access granted.'
  }
  requireValue(command === 'report', 'Unknown command')
  fields(input, '')
  const result = db.prepare(`SELECT COUNT(*) issued, COUNT(c.invoice) matched,
    COALESCE(SUM(c.amount),0) matchedIdr,
    COALESCE(SUM(CASE WHEN c.invoice IS NULL THEN i.total ELSE 0 END),0) outstandingIdr
    FROM invoices i LEFT JOIN credits c ON i.invoice=c.invoice`)
  result.setReadBigInts(true)
  return JSON.stringify(result.get(), (_, v) => typeof v === 'bigint' ? v.toString() : v)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.umask(0o077)
  let db
  try {
    const folder = realpathSync(process.env.PANACEA_FINANCE_DIR || '')
    const repo = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
    const stat = statSync(folder)
    requireValue(process.env.PANACEA_FINANCE_DIR && folder !== repo && !folder.startsWith(repo + sep) &&
      stat.isDirectory() && stat.uid === process.getuid() && !(stat.mode & 0o077), 'Use a private directory outside the repository')
    const command = process.argv[2]
    const file = join(folder,'institutions.sqlite')
    if (command === 'init') {
      closeSync(openSync(file, 'wx', 0o600))
    }
    const meta = lstatSync(file)
    requireValue(meta.isFile() && meta.nlink === 1 && meta.uid === process.getuid() && !(meta.mode & 0o077), 'Invalid ledger')
    const input = ['init','report'].includes(command) ? {} : JSON.parse(readFileSync(0,'utf8'))
    const draft = command === 'issue' ? readFileSync(process.argv[3],'utf8') : ''
    const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0,10)
    db = new DatabaseSync(file)
    console.log(run(db,command === 'init' ? 'report' : command,input,draft,today))
  } catch {
    console.error('No confirmation. Check the input, duplicate references and private ledger. Reprint before retrying.')
    process.exitCode = 1
  } finally { db?.close() }
}
