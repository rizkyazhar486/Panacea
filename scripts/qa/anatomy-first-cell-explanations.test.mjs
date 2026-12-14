import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
const src=readFileSync(process.argv[2] && process.argv[2].endsWith('.tsx') ? process.argv[2] : new URL('../../src/components/digital-twin/AnatomyFirstCellAtlas.tsx',import.meta.url),'utf8')
test('all cell labels have original educational details',()=>{
  const ids=[...src.matchAll(/\{ id: '([^']+)', label:/g)].map(m=>m[1])
  const details=[...src.matchAll(/^  "([^"]+)": "([^"]+)",$/gm)]
  assert.equal(ids.length,17)
  assert.deepEqual(details.map(m=>m[1]).sort(),ids.sort())
  assert.ok(details.every(m=>m[2].length>60))
})
test('the 3D selection and keyboard-accessible buttons update explanations',()=>{
  assert.match(src,/setExplained\(structureId\)/)
  assert.match(src,/onClick=\{\(\) => \{ setFocus\(item.id\); setExplained\(item.id\)/)
  assert.match(src,/aria-live="polite"[\s\S]*STRUCTURE_EXPLANATIONS\[explained\]/)
})
