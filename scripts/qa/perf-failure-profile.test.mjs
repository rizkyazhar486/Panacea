import test from 'node:test'
import assert from 'node:assert/strict'
import { selectTimingFailures, summarizeCpuProfile } from './perf-failure-profile-lib.mjs'

const row = (viewport, halaman, rute, tbtMs) => ({ viewport, halaman, rute, cpuThrottle: viewport.startsWith('mobile') ? 4 : 1, agg: { tbtMs: { median: tbtMs }, lcpMs: { median: 900 } } })
const failure = r => ({ kunci: r.viewport + '/' + r.halaman, metrik: 'tbtMs', jenis: 'melebihi', terukur: r.agg.tbtMs.median, batas: 200 })
test('selects exact failed timing contexts only; does not mutate or relax the gate', () => {
 const rows=[row('mobile-390x844','beranda-pasien','#/',300),row('desktop-1440x900','clinical-hub','#/clinical-hub',318),row('mobile-390x844','harian','#/harian',180)]
 const report={hasil:rows,gerbangWaktu:{diterapkan:true,ok:false,pelanggaran:[failure(rows[0]),failure(rows[1])]}}
 const saved=JSON.stringify(report)
 const x=selectTimingFailures(report)
 assert.deepEqual(x.selected.map(z=>z.kunci),['desktop-1440x900/clinical-hub','mobile-390x844/beranda-pasien'])
 assert.equal(x.omitted.length,0);assert.equal(JSON.stringify(report),saved)
 assert.deepEqual(selectTimingFailures({...report,gerbangWaktu:{diterapkan:true,ok:true,pelanggaran:[]}}).selected,[])
 assert.throws(()=>selectTimingFailures({...report,hasil:[{...rows[0],rute:'https://elsewhere.example'},...rows.slice(1)]}),/route or viewport/)
 assert.throws(()=>selectTimingFailures({...report,gerbangWaktu:{...report.gerbangWaktu,pelanggaran:[{...failure(rows[0]),terukur:199}]}}),/does not match/)
})
test('CPU profile exports bounded application frames without raw URL, tokens or off-origin paths', () => {
 const profile={nodes:[
 {id:1,callFrame:{url:'http://localhost:5191/assets/Home-123.js?token=private',functionName:'render',lineNumber:10,columnNumber:2}},
 {id:2,callFrame:{url:'https://other.example/secret.js?token=private',functionName:'private',lineNumber:0,columnNumber:0}},
 {id:3,callFrame:{url:'',functionName:'(idle)',lineNumber:-1,columnNumber:-1}},
 {id:4,callFrame:{url:'http://localhost:5191/ui-iterations/runtime.js#private',functionName:'bad name?',lineNumber:1,columnNumber:2}}],
 samples:[1,2,1,3,4],timeDeltas:[1000,2000,3000,4000,500]}
 const out=summarizeCpuProfile(profile,'http://localhost:5191')
 assert.equal(out.samples,5);assert.equal(out.totalSampleUs,10500);assert.equal(out.applicationSampleUs,4500)
 assert.equal(out.topApplicationFrames[0].script,'/assets/Home-123.js');assert.equal(out.topApplicationFrames[0].selfUs,4000)
 const str=JSON.stringify(out);assert.ok(!str.includes('private')&&!str.includes('other.example')&&!str.includes('token'))
 assert.equal(out.topApplicationFrames[1].functionName,'(anonymous)')
 assert.throws(()=>summarizeCpuProfile({...profile,timeDeltas:[100]},'http://localhost:5191'),/invalid/)
})

test('CI diagnoses only after the measured gate and all functional checks, retaining rc', async()=>{
 const {readFileSync}=await import('node:fs')
 const workflow=readFileSync(new URL('../../.github/workflows/ux-audit-acceptance.yml',import.meta.url),'utf8')
 const job=workflow.split('\n  perf-audit:')[1]
 const gate=job.indexOf('node scripts/qa/perf-audit.mjs || rc=1'),freeze=job.indexOf('perf_failed=$rc',gate)
 const lastSuite=job.indexOf('node scripts/qa/f2-chatbot-empty-scroll.fixture.mjs || rc=1',freeze)
 const condition=job.indexOf('if [ "$perf_failed" -ne 0 ]',lastSuite)
 const fresh=job.indexOf('start_api "$RUNNER_TEMP/f2-failure-profile-data.json"',condition)
 const diag=job.indexOf('node scripts/qa/perf-failure-profile.mjs',fresh)
 const exit=job.indexOf('exit $rc',diag)
 assert.ok(gate>=0&&freeze>gate&&lastSuite>freeze&&condition>lastSuite&&fresh>condition&&diag>fresh&&exit>diag)
 assert.match(job.slice(condition,fresh),/Previous synthetic API still responds/)
 assert.match(job.slice(fresh,diag),/if wait_api; then/)
 assert.ok(job.slice(diag,exit).includes('original performance gate remains failed'))
 assert.ok(job.includes('perf-failure-profile.json'))
})

test('diagnostic cap preserves all omitted context identities and highest violations',()=>{
 const rows=[
  row('mobile-390x844','landing-anonim','#/',210),
  row('mobile-390x844','beranda-pasien','#/',320),
  row('mobile-390x844','harian','#/harian',240),
  row('mobile-390x844','chatbot','#/chatbot',260),
  row('mobile-390x844','clinical-hub','#/clinical-hub',300),
  row('mobile-390x844','health-data','#/health-data',280),
  row('desktop-1440x900','clinical-hub','#/clinical-hub',360),
 ]
 const result=selectTimingFailures({hasil:rows,gerbangWaktu:{diterapkan:true,ok:false,pelanggaran:rows.map(failure)}})
 assert.equal(result.selected.length,6);assert.deepEqual(result.omitted,['mobile-390x844/landing-anonim'])
 assert.equal(result.selected[0].kunci,'desktop-1440x900/clinical-hub')
})
test('profile status is assigned only after valid timing and CPU summary, bounded by workflow timeout',async()=>{
 const {readFileSync}=await import('node:fs')
 const script=readFileSync(new URL('./perf-failure-profile.mjs',import.meta.url),'utf8')
 const workflow=readFileSync(new URL('../../.github/workflows/ux-audit-acceptance.yml',import.meta.url),'utf8')
 const guard=script.indexOf("throw Error('invalid diagnostic metrics')")
 const aggregate=script.indexOf('const cpu=summarizeCpuProfile(profile,APP.origin)')
 const status=script.indexOf("row.status=cpu.applicationSampleUs>0?'SAMPLED'")
 assert.ok(guard>=0&&aggregate>guard&&status>aggregate)
 assert.match(script,/catch\{row\.status='BLOCKED'/)
 assert.match(script,/NOT_PROFILED_TIME_BUDGET/)
 assert.match(script,/selectedContexts:selection.selected.map/)
 assert.match(workflow,/timeout -k 5s 150s node scripts\/qa\/perf-failure-profile.mjs/)
})
