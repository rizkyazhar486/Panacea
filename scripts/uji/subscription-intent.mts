import assert from 'node:assert/strict'
import test from 'node:test'
import { purchaseIntent } from '../../src/lib/payments/subscriptionIntent.ts'

test('subscription retries preserve identity, reject overlap and refresh current state', async () => {
  const map = new Map<string,string>()
  const locks = new Set<string>()
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const originalLocks = Object.getOwnPropertyDescriptor(navigator,'locks')
  Object.defineProperty(globalThis,'localStorage',{ configurable:true, value:{
    getItem:(key:string)=>map.get(key) ?? null,
    setItem:(key:string,value:string)=>map.set(key,value),
    removeItem:(key:string)=>map.delete(key),
  } })
  Object.defineProperty(navigator,'locks',{ configurable:true, value:{
    async request(key:string, _:unknown, callback:Function) {
      if (locks.has(key)) return callback(null)
      locks.add(key)
      try { return await callback({}) } finally { locks.delete(key) }
    },
  } })
  try {
    const ids:string[] = []
    const read = async () => 127
    const send = async (id:string) => {
      ids.push(id)
      if (ids.length === 1) throw new Error('lost response')
      return { ok:true, plan:'plus', purchaseId:id, balance:176 }
    }
    const buy = () => purchaseIntent('one','plus',send,read)
    await assert.rejects(buy(),/lost response/)
    await assert.rejects(purchaseIntent('one','pro',send,read),/purchase_pending/)
    const results = await Promise.allSettled([buy(),buy()])
    assert.deepEqual(results[0],{status:'fulfilled',value:127})
    assert.equal(results[1].status,'rejected')
    assert.equal(ids.length,2)
    assert.equal(ids[0],ids[1])
    await buy()
    assert.notEqual(ids[2],ids[1])
    assert.equal(map.size,0)
    // Once a receipt arrives, even a refresh error that looks like a refusal
    // must preserve the intent. A fresh id could charge a second month.
    await assert.rejects(purchaseIntent('one','plus',send,async () => {
      throw new Error('atomic_subscription_storage_required')
    }), /atomic_subscription_storage_required/)
    await buy()
    assert.equal(ids[3],ids[4])
    assert.equal(map.size,0)
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original)
    else Reflect.deleteProperty(globalThis,'localStorage')
    if (originalLocks) Object.defineProperty(navigator,'locks',originalLocks)
    else Reflect.deleteProperty(navigator,'locks')
  }
})
