import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ubinLab = readFileSync('src/components/tiles/UbinLab.tsx', 'utf8')
const clubHub = readFileSync('src/pages/social/ClubHub.tsx', 'utf8')

test('UbinLab surfaces clinician review load failures instead of silently falsifying loop counts', () => {
  assert.doesNotMatch(ubinLab, /api\.getLabShares\(\)\.then\(\(r\) => setTinjauan\(r\.reviews \?\? \[\]\)\)\.catch\(\(\) => \{\}\)/)
  assert.match(ubinLab, /review counts below may be incomplete/)
})

test('ClubHub surfaces meets, clubs, and deleteMeet failures honestly', () => {
  assert.doesNotMatch(clubHub, /api\.meets\(\)\.then\(setMeets\)\.catch\(\(\) => \{\}\)/)
  assert.doesNotMatch(clubHub, /api\.clubs\(\)\.then\(setClubs\)\.catch\(\(\) => \{\}\)/)
  assert.doesNotMatch(clubHub, /await api\.deleteMeet\(m\.id\)\.catch\(\(\) => \{\}\)/)
  assert.match(clubHub, /Could not cancel this meet — it is still listed/)
})
