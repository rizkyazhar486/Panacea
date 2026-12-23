import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// "Connected" must describe a device that delivered data, never a server that answered a ping.
const profil = readFileSync(new URL('../../src/pages/bodyhub/HealthProfile.tsx', import.meta.url), 'utf8')
assert.ok(!/conn === 'up' \? 'Connected'/.test(profil), 'a reachable server is not shown as a connected watch')
assert.match(profil, /lastSync \? 'Receiving data' : 'Not connected yet'/, 'the watch status follows the last real delivery')
assert.ok(profil.includes("if (state === 'up') return 'Reachable'"), 'the server row says reachable, nothing more')

// The sync page names where the data goes instead of being a dead end, and does not call manual entries verified.
const kartu = readFileSync(new URL('../../src/components/sync/DeviceQuickSyncCard.tsx', import.meta.url), 'utf8')
assert.ok(!kartu.includes('Verified metrics loaded'), 'measurements on file are not called verified')
for (const tujuan of ['/health-data', '/scan', '/fitness-hub']) {
  assert.ok(kartu.includes(`to: '${tujuan}'`), `sync page links to ${tujuan}`)
}

console.log('sync-status-jujur: watch status follows real deliveries; server only reachable; sync page links onward; passed')
