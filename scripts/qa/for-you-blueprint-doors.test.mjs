// Blueprint P1: For You keeps one-tap doors to its own lane (wearables, sports
// coach, sleep, nutrition, longevity, community) and, by Rizky's decision on
// 2026-12-17, to AI-EMR, Care Plan and Materials, because it is one integrated
// system. The PHI firewall is about data, not about removing these links.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const hub = read('src/pages/social/ForYouHub.tsx')
const deck = read('src/components/foryou/ForYouLifestyleDeck.tsx')
const main = read('src/main.tsx')

const DOORS = {
  'Wearables & Sync': '/sync',
  'Sports Coach': '/latihan?t=sportlab',
  Sleep: '/tubuh?t=alat-tidur',
  Nutrition: '/gizi?t=makan',
  Longevity: '/longevity',
  'AI-EMR': '/emr',
  'Care Plan': '/care-episode',
  Materials: '/my-materials',
}

const hasDoor = (src, to) => src.includes(`to: '${to}'`) || src.includes(`to="${to}"`)

test('For You hub shows a one-tap door for each blueprint lane and the Clinical shortcuts', () => {
  for (const [name, to] of Object.entries(DOORS)) {
    assert.ok(hasDoor(hub, to), `For You lost its door to ${name} (${to})`)
  }
  assert.ok(hasDoor(deck, '/?t=community'), 'For You lost its door to Community')
})

test('every For You door lands on a real route', () => {
  for (const [name, to] of Object.entries(DOORS)) {
    const path = to.split('?')[0]
    assert.ok(main.includes(`path="${path}"`), `${name} door points at ${path}, which has no <Route>`)
  }
})

test('door matcher needs the exact target', () => {
  assert.equal(hasDoor(`{ to: '/gizi' }`, '/gizi?t=makan'), false)
})
