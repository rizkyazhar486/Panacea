// Profile-backed hot-path regression: use real generated anatomy data and
// exact output semantics. Count deterministic normalizations, never flaky CPU timing.
import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root=fileURLToPath(new URL('../..',import.meta.url))
const bundled=await build({
  stdin:{contents:[
    "export * from './src/lib/anatomySourceNodeRegistry.ts'",
    "export { resolveBodySystemSourceWave, BODY_SYSTEM_SOURCE_WAVE } from './src/lib/bodySystemSourceWave.ts'",
  ].join('\n'),resolveDir:root,sourcefile:'entry.ts',loader:'ts'},
  bundle:true,write:false,format:'esm',platform:'neutral',logLevel:'silent',
})
const m=await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)

test('whole-body source wave tokenizes each indexed name at most once and each queried hint once per pass',()=>{
  const indexed=m.getEffectiveAnatomySourceNodeSnapshot()
  const uniqueNames=new Set(indexed.flatMap(b=>b.names)).size
  const queryHints=m.BODY_SYSTEM_SOURCE_WAVE.flatMap(s=>s.targets).filter(t=>!t.allSourceNodes).flatMap(t=>t.hints).length
  const normal=String.prototype.normalize
  let calls=0,first,second,firstCount,secondCount
  try{
    String.prototype.normalize=function(...args){calls++;return normal.apply(this,args)}
    first=m.resolveBodySystemSourceWave();firstCount=calls
    second=m.resolveBodySystemSourceWave();secondCount=calls-firstCount
  }finally{String.prototype.normalize=normal}
  console.log('source-wave normalizations',JSON.stringify({firstCount,secondCount,uniqueNames,queryHints}))
  assert.deepEqual(first,second)
  assert.equal(first.length,11)
  assert.ok(first.flatMap(s=>s.targets).length>0)
  assert.ok(firstCount<=uniqueNames+queryHints,`first ${firstCount} normalizations exceeds unique names + hints (${uniqueNames+queryHints})`)
  assert.ok(secondCount<=queryHints,`repeat ${secondCount} normalizations exceeds hints (${queryHints})`)
})

const normalizedTokens=s=>s.normalize('NFKD').toLocaleLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ').split(' ').filter(Boolean)
function legacyMatch(name,hint){
 const a=normalizedTokens(name),b=normalizedTokens(hint)
 if(!a.length||!b.length||b.length>a.length)return false
 return a.some((_,start)=>start+b.length<=a.length&&b.every((t,i)=>a[start+i]===t||t.length>=5&&a[start+i].startsWith(t)))
}
function legacyResolve(hints,bundles,cap,all){
 const result=[],seenByFile=new Map()
 for(const hint of hints){
  const matches=bundles.map(b=>{
   const seen=all?(seenByFile.get(b.file)??new Set()):new Set()
   if(all&&!seenByFile.has(b.file))seenByFile.set(b.file,seen)
   const names=b.names.filter(n=>!seen.has(n)&&legacyMatch(n,hint)).slice(0,cap)
   if(all)names.forEach(n=>seen.add(n))
   return {file:b.file,hint,names}
  }).filter(b=>b.names.length)
  result.push(...matches)
  if(!all&&matches.length)break
 }
 return result
}
test('bounded matching preserves exact names, order, short tokens, stems, deduplication and legacy caps',()=>{
 const names=['Hip joint','Hippocampus.r','Main bronchus.l','Gluteus medius muscle.r','Fallback alpha','Fallback alpha','Fallback alphabet','Fällback alpha','Fallback beta']
 // A sparse slot was skipped by the prior Array.filter contract.
 delete names[3]
 const bundles=[{file:'test.glb',names},{file:'other.glb',names:['Fallback alpha','Hip joint']}]
 for(const hints of [['hip'],['bronch'],['fallback alpha','fallback'],['not-present','fallback'],[''],['fallback','fallback']]){
  for(const cap of [0,1,2,8,1.5,-1,-2,Infinity,NaN]){
   assert.deepEqual(m.resolveAllAnatomySourceNodes(hints,bundles,cap),legacyResolve(hints,bundles,cap,true))
   assert.deepEqual(m.resolveAnatomySourceNodes(hints,bundles,cap),legacyResolve(hints,bundles,cap,false))
  }
 }
 assert.equal(m.anatomySourceNameMatchesHint('Hippocampus.r','hip'),false)
 assert.equal(m.anatomySourceNameMatchesHint('Gluteus medius muscle.r','glute'),true)
})
test('runtime source changes and caller arrays never receive stale matches',()=>{
 const file='synthetic-test.glb',names=['First custom node']
 const input=[{file,names}]
 const lookup=()=>m.resolveAnatomySourceNodes(['custom node'],input,8).flatMap(x=>x.names)
 assert.deepEqual(lookup(),['First custom node'])
 names[0]='Second custom node'
 assert.deepEqual(lookup(),['Second custom node'])
 try{
  m.publishAnatomySourceNodes('skeletal.glb',['Femur.l','Runtime custom node'])
  const active=m.getEffectiveAnatomySourceNodeSnapshot().find(x=>x.file==='skeletal.glb')
  assert.equal(m.anatomySourceNodeOrigin('skeletal.glb'),'runtime')
  assert.deepEqual(m.resolveAnatomySourceNodes(['custom node'],[active]).flatMap(x=>x.names),['Runtime custom node'])
  m.publishAnatomySourceNodes('skeletal.glb',['Femur.r'])
  const changed=m.getEffectiveAnatomySourceNodeSnapshot().find(x=>x.file==='skeletal.glb')
  assert.deepEqual(m.resolveAnatomySourceNodes(['custom node'],[changed]),[])
  assert.deepEqual(m.resolveAnatomySourceNodes(['femur'],[changed]).flatMap(x=>x.names),['Femur.r'])
 }finally{m.clearAllAnatomySourceNodes()}
 assert.equal(m.anatomySourceNodeOrigin('skeletal.glb'),'generated-index')
 const restored=m.getEffectiveAnatomySourceNodeSnapshot().find(x=>x.file==='skeletal.glb')
 assert.ok(restored.names.includes('Femur.l'))
 assert.ok(restored.names.includes('Femur.r'))
})
