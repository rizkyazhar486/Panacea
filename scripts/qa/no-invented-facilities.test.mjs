import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('a person looking for care never sees an example facility or its phone number', () => {
  for (const page of ['src/pages/clinical/Hospitals.tsx', 'src/pages/bodyhub/SexualHealth.tsx']) {
    const source = read(page)
    assert.doesNotMatch(source, /\bHOSPITALS\b|\bDEMO\b|sample (list|facilities)/, page)
    assert.match(source, /live \?\? \[\]/, page)
  }
  const page = read('src/pages/clinical/Hospitals.tsx')
  assert.match(page, /href="tel:119"/)
  assert.match(page, /\('directory'\)/, 'the list opens first, not the building designer')
})
