import assert from 'node:assert/strict'
import test from 'node:test'
import { origins, readMarker, edgeChallenged } from '../qa/production-origins.mjs'
const commit='1'.repeat(40)
test('canonical redirect stays on approved HTTPS origins and preserves marker',async()=>{
  const seen:string[]=[]
  const result=await readMarker(origins[1],async (url:string,options:RequestInit)=>{
    seen.push(url)
    assert.equal(options.redirect,'manual')
    assert.equal(options.credentials,'omit')
    return seen.length===1 ? Response.redirect(origins[0]+'/build.json') : Response.json({commit})
  })
  assert.equal(result.commit,commit)
  assert.deepEqual(seen,[origins[1]+'/build.json',origins[0]+'/build.json'])
})
test('unsafe and looping redirects never trigger a second request',async()=>{
  for(const path of ['https://example.invalid/build.json',origins[0]+'/build.json',origins[1]+'/build.json?sensitive',origins[1]+'/different','http://panaceamed.id/build.json']){
    let count=0
    const result=await readMarker(origins[0],async()=>{count++;return Response.redirect(path)})
    assert.equal(count,1)
    assert.ok(result.galat)
    assert.ok(!JSON.stringify(result).includes('sensitive'))
  }
})
test('failures retain only bounded routing evidence',async()=>{
  for(const response of [Response.json({commit:'short'}),new Response('private'),new Response('private',{status:403,headers:{'cf-mitigated':'challenge','cf-ray':'private'}})]){
    const result=await readMarker(origins[0],async()=>response)
    assert.ok(result.galat)
    assert.ok(!JSON.stringify(result).includes('private'))
    if(response.status===403) assert.equal(result.chain[0].edge,'challenge')
  }
})

test('health evidence is tied to the requested service and excludes response details', async () => {
  const { readHealth } = await import('../qa/production-origins.mjs')
  for (const response of [
    Response.redirect('https://example.invalid/private'),
    Response.json({ok:false,build:{commit}}),
    Response.json({build:{commit}}),
    new Response('private',{status:503}),
    Response.json({ok:true,build:{commit:'private'}}),
  ]) {
    const result = await readHealth('https://example.invalid',async () => response)
    assert.ok(result.galat)
    assert.equal(result.build,undefined)
    assert.ok(!JSON.stringify(result).includes('private'))
  }
  const result = await readHealth('https://example.invalid',async (url:string, options:RequestInit) => {
    assert.equal(url,'https://example.invalid/api/health')
    assert.equal(options.redirect,'manual')
    assert.equal(options.credentials,'omit')
    return Response.json({ok:true,build:{commit},extra:'private',simpan:{extra:'private'}})
  })
  assert.equal(result.build?.commit,commit)
  assert.ok(!JSON.stringify(result).includes('private'))
  assert.ok(Number.isFinite(result.elapsedMs))
})

test('tepi yang menantang runner dibedakan dari revisi yang berbeda', async () => {
  const challenged = await readMarker('https://panaceamed.id', async () => new Response('', {
    status:403, headers:{'cf-ray':'abc','cf-mitigated':'challenge'},
  }))
  assert.equal(challenged.galat,'HTTP 403')
  assert.equal(challenged.chain.at(-1)?.edge,'challenge')
  assert.equal(edgeChallenged(challenged),true)
  const plainForbidden = await readMarker('https://panaceamed.id', async () => new Response('', {status:403}))
  assert.equal(edgeChallenged(plainForbidden),false)
  const served = await readMarker('https://panaceamed.id', async () => Response.json({commit:'a'.repeat(40)}))
  assert.equal(edgeChallenged(served),false)
  assert.equal(edgeChallenged(undefined),false)
})
