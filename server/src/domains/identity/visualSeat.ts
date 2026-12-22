import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'

// One dedicated pilot per server. Use the authenticated immutable ID, never a
// client-supplied institution or member field. The code is pseudonymous.
export function memberCode(institution: string, id: string) {
  if (!/^[A-Z0-9][A-Z0-9_-]{2,47}$/.test(institution) || !id || typeof id !== 'string') throw new Error('Invalid roster input')
  return createHash('sha256').update(JSON.stringify(['coronary-education',institution,id])).digest('hex').slice(0,40).toUpperCase()
}

export function allowsVisualWrite(method: string, route: unknown, id: string, role: string,
  env: NodeJS.ProcessEnv, now: number): boolean {
  if (method !== 'POST' || (route !== '/api/visual-consult/sessions' &&
    route !== '/api/visual-consult/sessions/:id/approve')) return true
  const institution = env.PANACEA_VISUAL_INSTITUTION
  const path = env.PANACEA_VISUAL_ROSTER
  // The shared public service retains its existing clinician workflow.
  if (institution === undefined && path === undefined) return true
  if (!institution || !path || !isAbsolute(path) || role !== 'dokter' || !Number.isSafeInteger(now)) return false
  try {
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const stat = fstatSync(fd)
      if (!stat.isFile() || stat.nlink !== 1 || stat.mode & 0o077 || stat.size > 1024 * 1024 ||
          (stat.uid !== process.getuid?.() && stat.uid !== 0)) return false
      const roster = JSON.parse(readFileSync(fd,'utf8'))
      const today = new Date(now + 7 * 3600000).toISOString().slice(0,10)
      return roster?.product === 'coronary-education' && roster.institution === institution &&
        Number.isSafeInteger(roster.at) && roster.at <= now && now - roster.at < 300000 &&
        new Date(roster.at + 7 * 3600000).toISOString().slice(0,10) === today &&
        Array.isArray(roster.members) && roster.members.includes(memberCode(institution,id))
    } finally { closeSync(fd) }
  } catch { return false }
}
