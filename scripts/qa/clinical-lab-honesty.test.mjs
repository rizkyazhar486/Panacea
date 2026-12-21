import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8')

test('RecentLabClosureCard never falsely claims all labs are reviewed on fetch or parse error', () => {
  const src = read('src/components/clinical/RecentLabClosureCard.tsx')
  assert.doesNotMatch(src, /\.catch\(\(\) => \{\}\)/)
  assert.match(src, /const \[loadError, setLoadError\] = useState<string \| null>\(null\)/)
  assert.match(src, /else\s*\{\s*setLoadError\(/)
  assert.match(src, /loadError \?\s*\(\s*<div role="alert"/)
  assert.match(src, /Pending lab status unavailable/)
})

test('StudiValidasiKlinis surfaces refresh failures after blind review submission', () => {
  const src = read('src/components/clinical/StudiValidasiKlinis.tsx')
  assert.doesNotMatch(src, /validationStudies\(\)\.then\([^)]*\)\.catch\(\(\) => \{\}\)/)
  assert.match(src, /validationStudies\(\)\.then\(\(r\) => setStudi\(r\.studies\)\)\.catch\(\(e\) => setGalat/)
})

test('UbinNotifikasi surfaces load errors and reverts reminder switches when save fails', () => {
  const src = read('src/components/tiles/UbinNotifikasi.tsx')
  assert.doesNotMatch(src, /api\.getSettings\(\)\.then\([^)]*\)\.catch\(\(\) => \{\}\)/)
  assert.match(src, /setSetelan\(sebelumnya\)/)
  assert.match(src, /Could not save reminder change/)
  assert.match(src, /galat && \(\s*<p role="alert"/)
})
