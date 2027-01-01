import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { waitForF1RouteReady } from './f1-route-readiness.mjs'

test('positive control preserves evaluation failure vs actual timeout without raw error payload', async () => {
  for (const [error, code] of [[new Error('Execution context was destroyed synthetic-private-marker'), 'execution-context-lost'],
    [Object.assign(new Error('synthetic-private-marker'), {name:'TimeoutError'}), 'timeout'],
    [new Error('synthetic-private-marker'), 'evaluation-failed']]) {
    await assert.rejects(waitForF1RouteReady({waitForFunction:async()=>{throw error}}, '#/health-data', 120000), e => {
      assert.match(e.message, new RegExp('readiness '+code+' after \\d+ms \\(budget 120000ms\\)'))
      assert.doesNotMatch(e.message, /synthetic-private-marker/)
      return true
    })
  }
})

test('actual browser predicate rejects wrong route, session or shell-only success, accepts all named visible route markers', async () => {
  const routes=['#/harian','#/health-data','#/clinical-hub']
  for (const route of routes) {
    for (const invalid of [false,'route','session','marker','hidden','error','text']) {
      const page = {waitForFunction: async (fn, arg, opts) => {
        assert.equal(opts.timeout,120000)
        const node = {getClientRects:()=>[{}],getAttribute:()=>null,hidden:invalid==='hidden',parentElement:null}
        const ready=runInNewContext('('+fn.toString()+')(arg)', {
          arg,location:{hash:invalid==='route'?'#/':route},
          document:{body:{innerText:'x'.repeat(invalid==='text'?61:201)},querySelector:s=>s==='[data-route-error]'?(invalid==='error'?node:null):(invalid==='marker'?null:node)},
          localStorage:{getItem:k=>k==='pmd-token'?'synthetic-token':JSON.stringify({account:{email:invalid==='session'?'other@example.test':'pasien-f1@example.com',role:'pasien'}})},
          getComputedStyle:()=>({display:'block',visibility:'visible'}),
        })
        assert.equal(ready,!invalid)
        if(!ready)throw Object.assign(new Error('synthetic failure'),{name:'TimeoutError'})
      }}
      if(invalid) await assert.rejects(waitForF1RouteReady(page,route,120000),/readiness timeout/)
      else await waitForF1RouteReady(page,route,120000)
    }
  }
})

test('the no-disturbance journey uses the bounded readiness predicate without swallowing it',()=>{
  const source=readFileSync(new URL('./user-journey-e2e.mjs',import.meta.url),'utf8')
  const positive=source.split('// (0) kontrol positif')[1].split('// (a) loading lambat')[0]
  assert.match(positive,/await waitForF1RouteReady\(page, rute, 120000\)/)
  assert.doesNotMatch(positive,/\.catch\(\(\) => \{\}\)/)
})
