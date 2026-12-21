// Blueprint P1: the Clinical superpage must keep a visible door to each of its
// nested drawers (AI-EMR with the MD gate, CDSS & calculators, MedSciHub,
// MedEd/OSCE, Hospital OS), and every door must point at a real route.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const hub = readFileSync(new URL('../../src/pages/clinical/ClinicalHub.tsx', import.meta.url), 'utf8')
const main = readFileSync(new URL('../../src/main.tsx', import.meta.url), 'utf8')

const DRAWERS = {
  'AI-EMR': '/emr',
  'MD gate (doctor review)': '/doctor-review',
  'Calculators': '/clinical-calculators',
  'CDSS scores': '/clinical-scores',
  'MedSciHub': '/med-study',
  'MedEd & OSCE': '/osce-ukmppd',
  'Hospital OS': '/service-os',
}

function hasDoor(path) {
  return hub.includes(`to: '${path}', label:`) || hub.includes(`to="${path}"`)
}

test('Clinical hub shows a visible door for every blueprint drawer', () => {
  for (const [name, path] of Object.entries(DRAWERS)) {
    assert.ok(hasDoor(path), `Clinical hub lost its visible door to ${name} (${path})`)
  }
})

test('every Clinical drawer door points at a real route', () => {
  for (const [name, path] of Object.entries(DRAWERS)) {
    assert.ok(main.includes(`path="${path}"`), `${name} door points at ${path}, which has no <Route>`)
  }
})

test('door matcher ignores search-only entries', () => {
  // GROUPS entries use `name:`, not `label:`, so a search-only tool does not count as a door.
  assert.equal(`{ to: '/x', name: 'X' }`.includes(`to: '/x', label:`), false)
})
