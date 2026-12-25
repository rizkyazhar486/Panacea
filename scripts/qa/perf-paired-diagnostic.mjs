// One matched runner, two exact builds, three pre-registered interleaved cold
// pairs per historical failure. Profiles are separate samples after timing.
// Synthetic local fixtures only; this never replaces the official perf-audit.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { cpus, loadavg, availableParallelism } from 'node:os'
import { collectPerfPageSample } from './perf-page-sample.mjs'
import { cumulativeLayoutShift, totalBlockingTime } from './perf-stats.mjs'
import { perfSampleProblem } from './perf-sample-coverage.mjs'
import { summarizeCpuProfile } from './perf-failure-profile-lib.mjs'
import { BASE_SHA, CONTEXTS, pairPlan, summarizePairs } from './perf-paired-diagnostic-lib.mjs'

const apps = {base: new URL(process.env.QA_BASE_URL),candidate: new URL(process.env.QA_URL)}
const api = new URL(process.env.QA_API || 'http://127.0.0.1:18790/')
for(const u of [...Object.values(apps),api]){
  assert.ok(u.protocol==='http:' && ['localhost','127.0.0.1'].includes(u.hostname) && !u.username && !u.password && u.pathname==='/' && !u.search && !u.hash,'synthetic loopback root only')
}
assert.equal(new Set([...Object.values(apps).map(u=>u.origin),api.origin]).size,3)
assert.equal(process.env.QA_BASE_SHA,BASE_SHA)
assert.match(process.env.QA_CANDIDATE_SHA||'',/^[a-f0-9]{40}$/)
assert.notEqual(process.env.QA_CANDIDATE_SHA,BASE_SHA)
assert.ok(process.env.QA_OUT)
const result={status:'DIAGNOSTIC_ONLY_NOT_ACCEPTANCE',baseSha:BASE_SHA,candidateSha:process.env.QA_CANDIDATE_SHA,
 method:'six historical TBT failures fixed from f0720e7; 3 interleaved cold pairs, 4x mobile CPU, 1x desktop, 2500ms settle, same runner and synthetic API; external/model requests blocked equally; profiles sampled separately (not timing evidence)',
 host:{cpuModel:cpus()[0]?.model??'unknown',logicalCpus:cpus().length,availableParallelism:availableParallelism(),loadAtStart:loadavg()[0]},samples:[],profiles:[],summary:null}
function save(){result.summary=summarizePairs(result.samples);writeFileSync(process.env.QA_OUT,JSON.stringify(result,null,2))}
save()
const identities={}
for(const variant of ['base','candidate']){
 const email='paired-'+variant+'@example.test'
 const rsp=await fetch(new URL('/api/auth/dev-login',api),{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({email,role:'pasien',name:'Synthetic paired performance'})})
 assert.equal(rsp.status,200,'synthetic paired login')
 const {token,user}=await rsp.json();assert.ok(token&&user?.email===email)
 identities[variant]={email,token}
}
const pw=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const browser=await (pw.chromium??pw.default.chromium).launch({executablePath:process.env.CHROME||undefined,headless:true,args:['--no-sandbox']})
const collector=`(() => { const p=window.__perf={lcp:null,shifts:[],longTasks:[],observers:{}};
 const supported=typeof PerformanceObserver==='function'?PerformanceObserver.supportedEntryTypes:[];
 const obs=(type,fn)=>{p.observers[type]=false;if(!supported?.includes(type))return;try{const o=new PerformanceObserver(l=>l.getEntries().forEach(fn));o.observe({type,buffered:true});p.observers[type]=true}catch{}};
 obs('largest-contentful-paint',e=>{p.lcp=e.startTime});obs('layout-shift',e=>{p.shifts.push({value:e.value,hadRecentInput:e.hadRecentInput})});obs('longtask',e=>{p.longTasks.push({startTime:e.startTime,duration:e.duration})}); })()`
async function measure(context,variant,profile=false,deadline){
 const app=apps[variant],identity=identities[variant],row={context:context.key,variant,status:'BLOCKED',loadBefore:loadavg()[0]}
 let ctx, stage='context'
 try{
  if(deadline-Date.now()<8000)return {...row,status:'NOT_MEASURED_TIME_BUDGET'}
  ctx=await browser.newContext({viewport:{width:context.width,height:context.height},reducedMotion:'no-preference',serviceWorkers:'block'})
  let modelRequests=0,pageErrors=0
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===api.origin&&u.pathname.startsWith('/api/ai/')){modelRequests++;return r.abort()}return [app.origin,api.origin].includes(u.origin)||['data:','blob:'].includes(u.protocol)?r.continue():r.abort()})
  await ctx.addInitScript({content:collector})
  if(context.signedIn)await ctx.addInitScript(({email,token})=>{
   localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{email,name:'Synthetic paired performance',role:'pasien',isOwner:false,isSubscriber:false,loggedAt:new Date().toISOString()}}))
   localStorage.setItem('pmd-token',token)
   localStorage.setItem('panacea_onboarded_v1','1')
   localStorage.setItem('panacea_assessment_prompt_v1','1')
  },identity)
  stage='page'
  const page=await ctx.newPage();page.on('pageerror',()=>pageErrors++)
  const cdp=await ctx.newCDPSession(page)
  if(context.cpu>1)await cdp.send('Emulation.setCPUThrottlingRate',{rate:context.cpu})
  stage='profile-start'
  if(profile){await cdp.send('Profiler.enable');await cdp.send('Profiler.start')}
  stage='navigation'
  const url=new URL(context.route,app).href
  const response=await page.goto(url,{waitUntil:'load',timeout:Math.max(1000,Math.min(20000,deadline-Date.now()-5000))})
  assert.equal(response?.status(),200)
  await page.waitForTimeout(2500)
  stage='metrics'
  const m=await page.evaluate(collectPerfPageSample,{url,name:context.page,signedIn:context.signedIn,email:identity.email,token:context.signedIn?identity.token:null})
  let cpu
  stage='profile-aggregate'
  if(profile){const p=await cdp.send('Profiler.stop');cpu=summarizeCpuProfile(p.profile,app.origin)}
  stage='validation'
  const metrics={lcpMs:m.perf?.lcp??null,tbtMs:totalBlockingTime(m.perf?.longTasks,m.fcp),cls:cumulativeLayoutShift(m.perf?.shifts),observers:m.perf?.observers??null,
    bytesJs:m.bytesJs,bytesTotal:m.bytesTotal,requests:m.requests}
  if(m.galat||pageErrors||modelRequests||m.perf?.observers?.['largest-contentful-paint']!==true||perfSampleProblem(metrics)!==null||
    [metrics.bytesJs,metrics.bytesTotal,metrics.requests].some(x=>!Number.isFinite(x)||x<0)){
    row.reason='route, observers, resources, errors or model boundary not verified'
    return row
  }
  return {...row,status:profile?(cpu.applicationSampleUs>0?'SAMPLED':'SAMPLED_NO_APP_FRAMES'):'MEASURED',metrics,...(profile?{cpu}:{})}
 }catch{return {...row,reason:'diagnostic stage did not complete: '+stage}}finally{if(ctx)await ctx.close().catch(()=>{})}
}
try{
 const deadline=Date.now()+300000
 for(const step of pairPlan()){
  const row={...await measure(step.context,step.variant,false,deadline),pair:step.pair}
  result.samples.push(row);console.log(row.context,row.variant,row.pair,row.status);save()
 }
 // These six contexts were selected before this run. Profile candidate even if
 // all matched samples pass. Profiler overhead cannot affect timed pairs.
 const profileDeadline=Date.now()+120000
 for(const context of CONTEXTS){
  const row=await measure(context,'candidate',true,profileDeadline)
  result.profiles.push(row);console.log('profile',row.context,row.status);save()
 }
}finally{await browser.close();save()}
console.log('paired diagnostic:',JSON.stringify(result.summary))
console.log('profiles sampled:',result.profiles.filter(x=>x.status==='SAMPLED').length,'/',CONTEXTS.length)
if(!result.summary.complete||result.profiles.filter(x=>x.status==='SAMPLED').length!==CONTEXTS.length)process.exitCode=1
