import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = process.cwd()
const dtm = readFileSync(resolve(root, 'src/components/fitness/DailyTrainingModes.tsx'), 'utf8')
const organ = readFileSync(resolve(root, 'src/pages/bodyhub/OrganVitality.tsx'), 'utf8')
const longv = readFileSync(resolve(root, 'src/components/growth/LongevityPanel.tsx'), 'utf8')

// 1. All 3 isolated silos use canonical account-scoped toolkit storage
for (const [name, src] of [['DailyTrainingModes', dtm], ['OrganVitality', organ], ['LongevityPanel', longv]]) {
  assert.match(src, /readToolkitStorage/, `${name} must read through readToolkitStorage`)
  assert.match(src, /writeToolkitStorage/, `${name} must write through writeToolkitStorage`)
  assert.match(src, /readPersonalHealthStorageScope/, `${name} must derive scope via readPersonalHealthStorageScope`)
}

// 2. Legacy unscoped writes are gone for migrated keys
assert.doesNotMatch(dtm, /localStorage\.setItem/)
assert.doesNotMatch(organ, /localStorage\.setItem/)
assert.doesNotMatch(organ, /localStorage\.getItem\('pmd_organ_labs'\)/)
assert.doesNotMatch(organ, /localStorage\.getItem\('pmd_skin'\)/)
assert.doesNotMatch(longv, /localStorage\.getItem\(EKSTRA\)/)
assert.doesNotMatch(longv, /localStorage\.setItem\(EKSTRA/)

// 3. Re-key on account switch for stateful components
assert.match(dtm, /key=\{scope\?\.token \?\? 'anonymous'\}/)
assert.match(organ, /key=\{scope\?\.token \?\? 'anonymous'\}/)

console.log('storage-isolation-wave2a: PASS (DailyTrainingModes, OrganVitality, LongevityPanel extras scoped by account)')
