import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
const src=readFileSync(process.argv[2]?.endsWith('.tsx') ? process.argv[2] : new URL('../../src/components/digital-twin/AnatomyFirstCellAtlas.tsx', import.meta.url),'utf8')
test('cell atlas switches to a two-membrane schematic cutaway for mitochondria',()=>{
  assert.match(src,/for \(const inner of \[false, true\]\)/)
  assert.match(src,/LatheGeometry\(contour\(inner\), 32, Math.PI \/ 2, Math.PI\)/)
  assert.match(src,/child\.visible = child\.userData\.mitoView === \(mitoDetail \? 'detail' : 'overview'\)/)
  assert.match(src,/Potongan skematik, bukan ukuran nyata/)
})
