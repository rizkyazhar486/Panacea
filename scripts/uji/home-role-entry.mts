// Home role-aware entry (blueprint P1): pasien sees nothing extra; each work role gets doors to real routes,
// and only roles that may sign or verify get the MD gate / verification queue.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { roleEntry } from '../../src/lib/navigation/roleEntry.ts'

const main = readFileSync(new URL('../../src/main.tsx', import.meta.url), 'utf8')
const home = readFileSync(new URL('../../src/pages/HomeSocialWorkspace.tsx', import.meta.url), 'utf8')
const ROLES = ['pasien', 'dokter', 'kontributor', 'verifikator', 'perawat', 'lab', 'admin', 'owner'] as const

assert.equal(roleEntry('pasien'), null, 'patients must not get a work row on Home')
assert.equal(roleEntry(undefined), null, 'signed-out visitors must not get a work row on Home')

for (const role of ROLES) {
  const entry = roleEntry(role)
  if (!entry) continue
  assert.ok(entry.links.length > 0 && entry.links.length <= 4, `${role}: keep the row short`)
  for (const link of entry.links) {
    assert.ok(main.includes(`path="${link.to}"`), `${role}: ${link.to} has no <Route>`)
  }
}

const has = (role: (typeof ROLES)[number], to: string) => !!roleEntry(role)?.links.some((l) => l.to === to)
assert.ok(has('dokter', '/doctor-review'), 'doctors need the MD gate on Home')
assert.ok(!has('perawat', '/doctor-review'), 'nurses do not sign: no MD gate door')
assert.ok(!has('kontributor', '/verification'), 'contributors do not verify their own material')
assert.ok(has('verifikator', '/verification'), 'verifiers need their queue on Home')

assert.match(home, /<SuperPageLauncher \/>\s*<HomeRoleEntry \/>/, 'Home no longer mounts the role entry under the superpage launcher')
console.log('home-role-entry: ok')
