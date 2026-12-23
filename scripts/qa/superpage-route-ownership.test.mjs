// Blueprint P1 "Shell Lock": every page lives under exactly one superpage, and
// it must be the right one. Without an explicit owner, a route falls back to
// its product space or the nav group, which put the MD sign-off queues under
// Home or Body and Scripture under Clinical. The active tab in the Shell comes
// from superPageForRoute, so a wrong owner highlights the wrong superpage.
import test from 'node:test'
import assert from 'node:assert/strict'
import { superPageForRoute, activeSuperPageForLocation } from '../../src/lib/superPages.ts'

const OWNERS = {
  clinical: [
    // Mandatory MD gate (draft -> reviewed -> signed) and the review queues.
    '/review', '/review/task-123', '/doctor-review', '/doctor-review/lab-results', '/doctor-review/body',
    // Contributor -> verifier loop.
    '/verification', '/editor',
    // Hospital OS: visits and service orchestration.
    '/visit-os', '/service-os', '/poli',
  ],
  'for-you': ['/scripture', '/hadith', '/prayer-times', '/prophet-stories', '/harada', '/gizi', '/keuangan', '/jelajah'],
  home: ['/semua-fitur'],
}

test('each page resolves to the superpage that owns it', () => {
  for (const [owner, routes] of Object.entries(OWNERS)) {
    for (const route of routes) assert.equal(superPageForRoute(route), owner, route)
  }
})

test('an explicit owner wins over the nav group, so the active tab is right', () => {
  // Shell passes the nav entry's group; these groups used to pull the routes away.
  assert.equal(activeSuperPageForLocation('/review', '', 'Manage'), 'clinical')
  assert.equal(activeSuperPageForLocation('/scripture', '', 'Learn & Look Up'), 'for-you')
  assert.equal(activeSuperPageForLocation('/keuangan', '', 'Money'), 'for-you')
})

test('the PHI firewall holds: no MD gate or clinical queue resolves to For You', () => {
  for (const route of OWNERS.clinical) assert.notEqual(superPageForRoute(route), 'for-you', route)
})
