import assert from 'node:assert/strict'
import test from 'node:test'
import { origins, readMarker } from '../qa/production-origins.mjs'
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
