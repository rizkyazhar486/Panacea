import assert from 'node:assert/strict'
import test from 'node:test'
import { storageVerdict } from '../qa/storage-verdict.mjs'

const good = {ok:true,penyimpanan:'mongo',penyimpananSehat:true,simpan:{gagalBeruntun:0,mendekatiBatas:false}}
test('a matching release or HTTP success alone cannot attest storage', () => {
  for (const value of [null,{}, {ok:true}, {build:{commit:'a'.repeat(40)}}, {...good,simpan:{}},
    {...good,simpan:{...good.simpan,gagalBeruntun:'0'}}, {...good,penyimpanan:'unknown'}]) {
    assert.equal(storageVerdict(value),'unknown')
  }
  assert.equal(storageVerdict(good),'healthy')
})
test('contradictory health flags fail closed', () => {
  assert.equal(storageVerdict({...good,ok:false}),'service-unhealthy')
  assert.equal(storageVerdict({...good,penyimpanan:'berkas'}),'ephemeral')
  assert.equal(storageVerdict({...good,penyimpananSehat:false}),'unhealthy')
  assert.equal(storageVerdict({...good,simpan:{...good.simpan,gagalBeruntun:1}}),'save-failures')
  assert.equal(storageVerdict({...good,simpan:{...good.simpan,mendekatiBatas:true}}),'near-limit')
})
