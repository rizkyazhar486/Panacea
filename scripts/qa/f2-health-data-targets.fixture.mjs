// F2 browser geometry check: real open Import Fold, no export/rotation or record action performed.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {writeFileSync} from 'node:fs'
import {openF2AuditRoute} from './f2-audit-route.mjs'
const APP=process.env.QA_URL||'http://localhost:5191/',API=process.env.QA_API||'http://127.0.0.1:18790'
assert.ok([APP,API].every(x=>['127.0.0.1','localhost'].includes(new URL(x).hostname)))
assert.ok(process.env.QA_OUT,'QA_OUT required')
const res=await fetch(API+'/api/auth/dev-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'health-data-geometry-f2@example.test',name:'Synthetic QA',role:'pasien'})});assert.equal(res.status,200);const auth=await res.json();assert.ok(auth.token)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),rows=[]
try{for(const width of [390,1024,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [new URL(APP).origin,new URL(API).origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([a,t])=>{localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...a.user,isOwner:false,isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',a.token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',t)},[auth,theme])
 const page=await ctx.newPage();await openF2AuditRoute(page,APP,'#/health-data',auth.user.email,auth.token,1000)
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 const fold=page.locator('#hd-import details').first();const summary=fold.locator('summary').first()
 if(!await fold.evaluate(e=>e.open)){await summary.click();assert.equal(await fold.evaluate(e=>e.open),true)}
 for(const [role,label] of [['button','Choose export file…'],['button','Download JSON'],['button','Download FHIR R4'],['button','Download Summary'],['button','Download history CSV'],['button','Recover logs'],['link','Device Sync Hub →']]){
 const loc=page.getByRole(role,{name:label,exact:true});assert.equal(await loc.count(),1,label);await loc.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));await page.waitForTimeout(100)
 const geometry=await loc.evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {w:r.width,h:r.height,hit:e.contains(hit),enabled:!e.disabled}})
 rows.push({width,theme,label,...geometry,overflow:await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)})
 }
 }catch(e){rows.push({width,theme,blocked:String(e.message).split('\n')[0]})}finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(rows,null,2))}
console.log(JSON.stringify(rows));assert.equal(rows.length,42);assert.equal(new Set(rows.map(r=>[r.width,r.theme,r.label].join("|"))).size,42);for(const r of rows){assert.equal(r.blocked,undefined,JSON.stringify(r));assert.ok(r.w>=44&&r.h>=44&&r.hit&&r.enabled&&r.overflow===0,JSON.stringify(r))}
