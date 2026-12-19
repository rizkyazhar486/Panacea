import assert from 'node:assert/strict'
import { runHistories, runReview, trace, timing } from '../../src/domains/personal-health/engine/workout/runReview.ts'
import type { CanonicalWorkout } from '../../src/domains/personal-health/engine/workout/canonicalWorkout.ts'
const now = Date.UTC(2026,11,19)
function session(days:number,minutes:number):CanonicalWorkout {
  const endMs = now-days*86400000
  return {
    schema:'panacea.workout/v1', sport:'run', environment:'outdoor',id:String(days),
    startMs:endMs-minutes*60000,endMs,
    source:{kind:'browser_gps',label:'Synthetic'},laps:[],splits:[],limitations:[],
    route:[0,10].map(tS=>({lat:0,lng:0,tS,accuracyM:3,segment:0})),
    metrics:{movingTime:{value:minutes*60,unit:'s',method:'test',provenance:'derived'},
      distance:{value:3000,unit:'m',method:'test',provenance:'derived'}},
    quality:{gps:'good',hr:'good',issues:[]},
    hr:Array.from({length:minutes*2},(_,i)=>({tS:i*30,bpm:140})),
  }
}
const runs = [session(2,20),session(5,30),session(7,25)]
assert.equal(runReview(runs,now,'rested').minutes,20)
assert.equal(runReview([session(2,60),session(5,50),session(7,55)],now,'rested').minutes,30)
for(const check of ['unknown','symptoms','tired'] as const) assert.equal(runReview(runs,now,check).minutes,undefined)
for(const bad of [session(-1,20),session(0,20),{...runs[0],hr:[]},{...runs[0],route:[]},
  {...runs[0],hr:runs[0].hr.slice(0,30)},{...runs[0],endMs:NaN}]) {
  assert.equal(runReview([bad,...runs.slice(1)],now,'rested').minutes,undefined)
}
assert.equal(runReview(runs,now+8*86400000,'rested').minutes,undefined)
assert.equal(trace({...runs[0],hr:[]})?.covered,0)
assert.equal(trace({...runs[0],endMs:Infinity}),null)
const series=trace({...runs[0],hr:[...runs[0].hr,{tS:1200,bpm:120},{tS:1,bpm:999}]})
assert.equal(series?.excluded,2)
assert.equal(series?.covered,20)
assert.equal(series?.bins.reduce((n,b)=>n+b.count,0),20)
const sparse = {...runs[0],hr:[{tS:60,bpm:150},{tS:61,bpm:148},{tS:240,bpm:146}]}
assert.deepEqual(trace(sparse)?.gaps,[{first:1,last:1},{first:3,last:4},{first:6,last:20}])
assert.deepEqual(series?.gaps,[])
assert.deepEqual(trace({...runs[0],hr:[]})?.gaps,[{first:1,last:20}])
assert.equal(trace({...sparse,endMs:sparse.startMs+60500})?.covered,1)
assert.equal(runReview([{...runs[0],startMs:NaN},...runs],now,'rested').minutes,undefined)
assert.equal(timing({...runs[0],startMs:runs[0].startMs-60000}).elapsed,'21 min 00 s')
assert.equal(timing(runs[0]).moving,'20 min 00 s')
assert.equal(timing({...runs[0],source:{kind:'legacy_gps_summary',label:'test'}}).elapsed,'Unknown')
const imported = timing({...runs[0],source:{kind:'apple_health_export',label:'test'},metrics:{}})
assert.equal(imported.basis,'Apple Health duration')
assert.equal(imported.moving,'Unknown')
assert.equal(imported.imported,undefined)

// Repeated or overlapping recordings must not qualify as independent exercise.
for (const extra of [runs[0], {...runs[0],id:'other'},
  {...runs[0],id:'offset',startMs:runs[0].startMs+180000,endMs:runs[0].endMs+180000},
  {...runs[2],id:runs[0].id}]) {
  const plan = runReview([runs[0],runs[1],extra],now,'rested')
  assert.equal(plan.minutes,undefined)
  assert.ok(plan.count < 3)
}
for (const hr of ['poor','none','fair'] as const) {
  const latest = {...runs[0],quality:{...runs[0].quality,hr}}
  assert.equal(runReview([latest,...runs.slice(1)],now,'rested').minutes,undefined)
}
assert.deepEqual(trace(sparse)?.observation,{atMs:sparse.startMs+240000,bpm:146,low:146,high:150})
assert.equal(trace({...sparse,hr:[]})?.observation,null)
assert.equal(series?.observation?.bpm,140)
assert.equal(runReview([runs[0],runs[0]],now,'symptoms').reason.startsWith('Stop'),true)

// Reproduce the panel path with three valid runs plus a hidden GPS conflict.
for (const extra of [runs[0], {...runs[0],id:'other',startMs:runs[0].startMs+30000},
  {...session(10,20),id:runs[0].id}]) {
  const {workouts,reviewWorkouts} = runHistories([...runs,extra],[],[])
  assert.equal(workouts.length,3)
  const result = runReview(reviewWorkouts,now,'rested')
  assert.equal(result.minutes,undefined)
  assert.match(result.reason,/duplicate or overlapping/)
  assert.ok(runReview(reviewWorkouts,now,'symptoms').reason.startsWith('Stop'))
}

// An Apple export and legacy summary are different views of the same session.
const apple = {...runs[0],id:'watch',route:[],source:{kind:'apple_health_export' as const,label:'Test'}}
const legacy = {...apple,id:'legacy',source:{kind:'legacy_gps_summary' as const,label:'Test'}}
const mixed = runHistories(runs,[apple],[legacy])
assert.equal(mixed.reviewWorkouts.length,3)
assert.equal(runReview(mixed.reviewWorkouts,now,'rested').minutes,20)
const recent = {...apple,startMs:now-3600000,endMs:now-1000}
assert.equal(runReview(runHistories(runs,[recent],[]).reviewWorkouts,now,'rested').minutes,undefined)
