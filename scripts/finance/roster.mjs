import { serviceEnd } from './institutional.mjs'
// Run on the finance host. Publish only the short-lived membership projection.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, realpathSync, lstatSync, writeFileSync, renameSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { memberCode } from '../../server/src/domains/identity/visualSeat.ts'

export function project(db, institution, at) {
  memberCode(institution,'validate')
  const today = new Date(at + 7 * 3600000).toISOString().slice(0,10)
  const rows = db.prepare(`SELECT e.member, i.start, i.line FROM seat_events e
    JOIN invoices i ON e.invoice=i.invoice AND e.institution=i.institution
    JOIN credits c ON i.invoice=c.invoice AND c.amount=i.total
    WHERE e.institution=? AND e.action='allocate' AND c.booked<=? AND i.start<=?
    AND NOT EXISTS (SELECT 1 FROM seat_events n WHERE n.invoice=e.invoice
      AND n.institution=e.institution AND n.member=e.member AND n.seq>e.seq)`).all(institution,today,today)
  const members = new Set()
  for (const row of rows) {
    const match = /^(\d+) lisensi × (\d+) bulan × Rp(\d+) per lisensi per bulan$/.exec(row.line)
    if (!match) throw new Error('Invalid terms')
    if (/^[0-9A-F]{40}$/.test(row.member) && today < serviceEnd(row.start,Number(match[2]))) members.add(row.member)
  }
  return { product:'coronary-education', institution, at, members:[...members] }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const institution = process.env.PANACEA_VISUAL_INSTITUTION
    if (process.argv[2] === 'member') {
      console.log(memberCode(institution,JSON.parse(readFileSync(0,'utf8')).userId))
    } else if (process.argv[2] === 'publish') {
      const folder = realpathSync(process.env.PANACEA_FINANCE_DIR)
      const target = realpathSync(process.env.PANACEA_ROSTER_DIR)
      const file = join(folder,'institutions.sqlite')
      if (target === folder) throw new Error()
      for (const name of [folder,target,file]) {
        const s = lstatSync(name)
        if (s.uid !== process.getuid() || s.mode & 0o077 ||
          (name === file ? !s.isFile() || s.nlink !== 1 : !s.isDirectory())) throw new Error()
      }
      const db = new DatabaseSync(file,{readOnly:true})
      try {
        const roster = project(db,institution,Date.now())
        const temp = join(target,randomUUID())
        writeFileSync(temp,JSON.stringify(roster),{flag:'wx',mode:0o600})
        renameSync(temp,join(target,institution+'.json'))
      } finally { db.close() }
    } else throw new Error()
  } catch {
    console.error('Roster unavailable. Check operator configuration.')
    process.exitCode = 1
  }
}
