// Bounded synthetic loopback diagnosis after the real timing gate. This separate
// CPU-profile run is never a replacement for any measured acceptance sample.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { collectPerfPageSample } from './perf-page-sample.mjs'
import { totalBlockingTime } from './perf-stats.mjs'
import { selectTimingFailures, summarizeCpuProfile } from './perf-failure-profile-lib.mjs'

const APP=new URL(process.env.QA_URL||'http://localhost:5191/'),API=new URL(process.env.QA_API||'http://127.0.0.1:18790/')
for(const u of [APP,API])assert.ok(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)&&!u.username&&!u.password&&!u.search&&!u.hash,'synthetic loopback only')
assert.ok(process.env.PERF_EVIDENCE&&process.env.QA_OUT,'explicit diagnostic input and output required')
const selection=selectTimingFailures(JSON.parse(readFileSync(process.env.PERF_EVIDENCE,'utf8')))
const result={status:'DIAGNOSTIC_ONLY_NOT_ACCEPTANCE',method:'one cold synthetic sample per selected prior measured failure; same viewport/CPU and 2500ms settle, profiler and external-request blocking add overhead; source maps unavailable, aggregate application frames only',selectedContexts:selection.selected.map(c=>({context:c.kunci,priorFailures:c.failures})),omitted:selection.omitted,contexts:[]}
writeFileSync(process.env.QA_OUT,JSON.stringify(result,null,2))
if(selection.selected.length===0){console.log('No measured timing violations to profile')}else{
 const email='perf-profile@example.test'
 const res=await fetch(new URL('/api/auth/dev-login',API),{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({email,role:'pasien',name:'Synthetic performance diagnosis'})})
 assert.equal(res.status,200,'synthetic profile login')
 const {token,user}=await res.json();assert.ok(token&&user?.email===email)
 const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,headless:true,args:['--no-sandbox']})
 const collector=`(() => { const p=window.__perf={lcp:null,shifts:[],longTasks:[],observers:{}};
  const supported=typeof PerformanceObserver==='function'?PerformanceObserver.supportedEntryTypes:[];
  const obs=(type,fn)=>{p.observers[type]=false;if(!supported?.includes(type))return;try{const o=new PerformanceObserver(l=>l.getEntries().forEach(fn));o.observe({type,buffered:true});p.observers[type]=true}catch{}};
  obs('largest-contentful-paint',e=>{p.lcp=e.startTime});obs('layout-shift',e=>{p.shifts.push({value:e.value,hadRecentInput:e.hadRecentInput})});obs('longtask',e=>{p.longTasks.push({startTime:e.startTime,duration:e.duration})}); })()`
 const deadline=Date.now()+120000
 try{
  for(const c of selection.selected){
   const row={context:c.kunci,priorFailures:c.failures,status:'BLOCKED'}
   let context
   try{
    if(deadline-Date.now()<8000){row.status='NOT_PROFILED_TIME_BUDGET';row.reason='bounded diagnostic time exhausted';continue}
    context=await browser.newContext({viewport:{width:c.width,height:c.height},reducedMotion:'no-preference',serviceWorkers:'block'})
    let modelRequests=0,pageErrors=0
    await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===API.origin&&u.pathname.startsWith('/api/ai/')){modelRequests++;return r.abort()}return [APP.origin,API.origin].includes(u.origin)||['data:','blob:'].includes(u.protocol)?r.continue():r.abort()})
    await context.addInitScript({content:collector})
    if(c.signedIn)await context.addInitScript(([user,token])=>{localStorage.setItem('panacea.simpleStart.v1', '0'); localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...user,isOwner:false,isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1')},[user,token])
    const page=await context.newPage();page.on('pageerror',()=>pageErrors++)
    const cdp=await context.newCDPSession(page)
    if(c.cpu>1)await cdp.send('Emulation.setCPUThrottlingRate',{rate:c.cpu})
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.start')
    const url=new URL(c.route,APP).href
    const nav=await page.goto(url,{waitUntil:'load',timeout:Math.max(1000,Math.min(20000,deadline-Date.now()-5000))})
    assert.equal(nav?.status(),200)
    await page.waitForTimeout(2500)
    const m=await page.evaluate(collectPerfPageSample,{url,name:c.page,signedIn:c.signedIn,email,token:c.signedIn?token:null})
    const {profile}=await cdp.send('Profiler.stop')
    if(m.galat||pageErrors||modelRequests||!m.perf?.observers?.longtask||m.fcp===null){row.reason='diagnostic route, observer or session not verified'}
    else {
     const tbt=totalBlockingTime(m.perf.longTasks,m.fcp),lcp=m.perf.lcp
     if(typeof tbt!=='number'||!Number.isFinite(tbt)||tbt<0||typeof lcp!=='number'||!Number.isFinite(lcp)||lcp<0||!m.perf.observers['largest-contentful-paint'])throw Error('invalid diagnostic metrics')
     const cpu=summarizeCpuProfile(profile,APP.origin)
     row.observedTbtMs=tbt;row.observedLcpMs=lcp;row.cpu=cpu
     row.status=cpu.applicationSampleUs>0?'SAMPLED':'SAMPLED_NO_APP_FRAMES'
    }
   }catch{row.status='BLOCKED';row.reason='diagnostic browser, metrics or CPU aggregation did not complete'}finally{
    if(context)await context.close().catch(()=>{})
    result.contexts.push(row)
    console.log(c.kunci,row.status)
    writeFileSync(process.env.QA_OUT,JSON.stringify(result,null,2))
   }
  }
 }finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(result,null,2))}
}
