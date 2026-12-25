import test from 'node:test'
import assert from 'node:assert/strict'
import { CONTEXTS, PAIRS, pairPlan, summarizePairs } from './perf-paired-diagnostic-lib.mjs'
const positive = () => pairPlan().map(x=>({context:x.context.key,pair:x.pair,variant:x.variant,status:'MEASURED',metrics:{lcpMs:1000,cls:0,tbtMs:x.variant==='base'?220:190,observers:{'layout-shift':true,longtask:true}}}))
test('pre-registered six contexts, 3 cold pairs, order alternates and balances across contexts',()=>{
 const plan=pairPlan()
 assert.equal(CONTEXTS.length,6);assert.equal(PAIRS,3);assert.equal(plan.length,36)
 for(const c of CONTEXTS){
  const p=plan.filter(x=>x.context.key===c.key)
  assert.equal(p.length,6)
  assert.notEqual(p[0].variant,p[2].variant)
  assert.equal(p[0].variant,p[4].variant)
  assert.equal(c.cpu,c.width===390?4:1)
 }
 assert.equal(plan.filter((x,i)=>i%2===0&&x.variant==='base').length,9)
})
test('all planned pairs aggregate inclusive fixed budgets and paired deltas',()=>{
 const r=summarizePairs(positive());assert.equal(r.complete,true);assert.equal(r.expectedSamples,36)
 for(const s of r.summaries){assert.equal(s.validPairs,3);assert.deepEqual(s.aggregate.tbtMs,{base:220,candidate:190,medianPairedDelta:-30,candidateBelowOrEqualBudget:true,candidateBetterPairs:3})}
})
test('one invalid, missing, duplicate, unexpected or unmeasured sample cannot establish full diagnostic',()=>{
 const variants=[
  a=>a.pop(),a=>a.push(a[0]),a=>a[0]={...a[0],context:'wrong'},a=>a[0].status='BLOCKED',
  a=>a[0].metrics.tbtMs=null,a=>a[0].metrics.observers.longtask=false,
 ]
 for(const mutate of variants){const a=positive();mutate(a);const r=summarizePairs(a);assert.equal(r.complete,false);assert.ok(r.summaries.some(x=>x.aggregate===null))}
})
test('a completed diagnostic retains a budget failure rather than returning a pass',()=>{
 const a=positive();for(const s of a)if(s.variant==='candidate')s.metrics.tbtMs=201
 const r=summarizePairs(a);assert.equal(r.complete,true);assert.equal(r.summaries[0].aggregate.tbtMs.candidateBelowOrEqualBudget,false)
})
