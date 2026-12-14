import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
const source=readFileSync(process.argv[2]?.endsWith('.tsx') ? process.argv[2] : new URL('../../src/components/bodyhub/CardioAtlas3D.tsx',import.meta.url),'utf8')
test('the established atlas connects five anatomy scales in order',()=>{
  const start=source.indexOf('Dari dinding jantung ke sarkomer')
  assert.ok(start>=0)
  const block=source.slice(start)
  const levels=['Organ · Jantung','Jaringan · Miokardium','Sel · Kardiomiosit','Struktur · Sarkomer','Protein · Aktin dan miosin']
  let cursor=-1
  for(const level of levels) {
    const next=block.indexOf(level)
    assert.ok(next>cursor,level)
    cursor=next
  }
  assert.match(block,/MedStudentNotes/)
  assert.match(block,/19-2-cardiac-muscle-and-electrical-activity/)
  assert.match(block,/bukan rekonstruksi pasien/)
})
