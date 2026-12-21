import assert from 'node:assert/strict'
import { pairRuns } from '../../src/domains/personal-health/engine/workout/pairRun.ts'
import { effortPoints } from '../../src/domains/personal-health/engine/workout/paceGoal.ts'
import { dedupeWorkouts, type CanonicalWorkout } from '../../src/domains/personal-health/engine/workout/canonicalWorkout.ts'

const gps: CanonicalWorkout = {
  schema:'panacea.workout/v1', sport:'run', environment:'outdoor', id:'test',startMs:10000,endMs:610000,
  source:{kind:'browser_gps',label:'GPS'}, hr:[],splits:[],laps:[],limitations:[],
  route:[{tS:0,lat:0,lng:0,accuracyM:3,segment:0}],
  metrics:{distance:{value:2000,unit:'m',method:'test',provenance:'derived'},avgPace:{value:300,unit:'s/km',method:'test',provenance:'derived'}},
  quality:{gps:'good',hr:'none',issues:[]},
}
const apple:CanonicalWorkout = {...gps,id:'other',startMs:0,endMs:600000,route:[],
  source:{kind:'apple_health_export',label:'Apple'},hr:Array.from({length:120},(_,i)=>({tS:i*5,bpm:150}))}
const joined = pairRuns([gps],[apple])
assert.equal(joined[0].hr.length,118)
assert.equal(joined[0].hr[0].tS,0)
assert.equal(gps.hr.length,0)
assert.equal(effortPoints(dedupeWorkouts([joined,[apple]])).length,1)
assert.equal(joined[0].metrics.avgHr?.provenance,'derived')
assert.equal(pairRuns([gps],[apple,apple])[0],gps)
assert.equal(pairRuns([gps,gps],[apple])[0],gps)
for (const change of [{environment:'unknown' as const},{startMs:41000},{endMs:800000},{hr:apple.hr.slice(0,24)},{metrics:{}}]) {
  assert.equal(pairRuns([gps],[{...apple,...change}])[0],gps)
}
assert.equal(pairRuns(joined,[apple])[0],joined[0])
const recovery = pairRuns([gps],[{...apple,metrics:{...apple.metrics,hrr1:{value:12,unit:'bpm',method:'test',provenance:'derived'}}}])
assert.equal(recovery[0].metrics.hrr1?.value,12)
assert.equal(joined[0].metrics.hrr1,undefined)
