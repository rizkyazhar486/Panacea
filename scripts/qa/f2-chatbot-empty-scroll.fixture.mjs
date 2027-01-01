// F2: empty chat should show its introduction first; no AI call or patient data in this loopback browser fixture.
import assert from 'node:assert/strict'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
import {openF2AuditRoute} from './f2-audit-route.mjs'
import {writeFileSync} from 'node:fs'
const APP=process.env.QA_URL||'http://localhost:5191/',API=process.env.QA_API||'http://127.0.0.1:18790'
assert.ok([APP,API].every(u=>['127.0.0.1','localhost'].includes(new URL(u).hostname)))
assert.ok(process.env.QA_OUT)
const a=await(await fetch(API+'/api/auth/dev-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'chat-empty-f2@example.test',name:'Synthetic QA',role:'pasien'})})).json();assert.ok(a.token)
const b=await chromium.launch({executablePath:process.env.CHROME || undefined,headless:true,args:['--no-sandbox']}),out=[]
try{for(const width of [390,1440])for(const theme of ['light','dark']){
 const c=await b.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 const modelRequests=[],errors=[];await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===new URL(API).origin&&u.pathname.startsWith('/api/ai/')){modelRequests.push('unexpected-ai-request');return r.abort()}return [new URL(APP).origin,new URL(API).origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await c.addInitScript(([a,t])=>{const id=a.user.patientId||'self-u-'+a.user.id;localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...a.user,patientId:id,isOwner:false,isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',a.token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',t);if(!sessionStorage.getItem('f2-synthetic-chat-boot')){sessionStorage.setItem('f2-synthetic-chat-boot','1');localStorage.setItem('panaceamed.state.v3',JSON.stringify({patients:[{id,name:'Synthetic QA',sex:'L',dob:'2000-01-01',mrn:'SYNTHETIC',heightCm:0,weightKg:0,allergies:[],chronicConditions:[],riskFlags:[],avatarColor:'#94a3b8'}],activePatientId:id,chats:{}}))}},[a,theme])
 await c.addInitScript(id=>{
   window.historyReads=0
   const read=Storage.prototype.getItem
   Storage.prototype.getItem=function(key){
     if(this===localStorage && key==='ph_'+id) window.historyReads++
     return read.call(this,key)
   }
 },a.user.patientId||'self-u-'+a.user.id)
 const p=await c.newPage();p.on('pageerror',()=>errors.push('pageerror'));await openF2AuditRoute(p,APP,'#/chatbot',a.user.email,a.token,1800);assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 const h=p.getByRole('heading',{name:/^Welcome,/});assert.equal(await h.count(),1)
 const d=await h.evaluate(e=>{const sc=e.closest('div.overflow-y-auto');const para=e.parentElement.querySelector('p');const rect=sc.getBoundingClientRect();const hits=[e,para].map(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,inside:r.top>=rect.top-1&&r.bottom<=rect.bottom+1,hit:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}});return {scrollTop:sc.scrollTop,scrollHeight:sc.scrollHeight,clientHeight:sc.clientHeight,hits}})
 // Manual top as positive visibility control, does not execute any chat actions.
 await h.evaluate(e=>e.closest('div.overflow-y-auto').scrollTo({top:0,behavior:'instant'}))
 await p.waitForTimeout(100)
 const top=await h.evaluate(e=>{const sc=e.closest('div.overflow-y-auto'),para=e.parentElement.querySelector('p'),r=sc.getBoundingClientRect();return{scrollTop:sc.scrollTop,hits:[e,para].map(el=>{const x=el.getBoundingClientRect();return{inside:x.top>=r.top-1&&x.bottom<=r.bottom+1,hit:el.contains(document.elementFromPoint(x.x+x.width/2,x.y+x.height/2))}})}})
 // Empty content must remain scrollable despite ordinary React state updates.
 const manualMax=await h.evaluate(e=>{const x=e.closest('div.overflow-y-auto');return x.scrollHeight-x.clientHeight})
 const probe=Math.min(40,Math.floor(manualMax/2))
 await h.evaluate((e,v)=>e.closest('div.overflow-y-auto').scrollTo({top:v,behavior:'instant'}),probe);await p.waitForTimeout(700)
 const manualProbe=await h.evaluate(e=>e.closest('div.overflow-y-auto').scrollTop)
 await h.evaluate(e=>{const x=e.closest('div.overflow-y-auto');x.scrollTo({top:x.scrollHeight,behavior:'instant'})});await p.waitForTimeout(700)
 const lastSuggestion=p.getByRole('button',{name:'Shortness of breath during light activity',exact:true});assert.equal(await lastSuggestion.count(),1)
 const manualBottom=await lastSuggestion.evaluate(e=>{const x=e.closest('div.overflow-y-auto'),r=e.getBoundingClientRect(),v=x.getBoundingClientRect();return{gap:x.scrollHeight-x.scrollTop-x.clientHeight,visible:r.top>=v.top-1&&r.bottom<=v.bottom+1,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}})
 // Replay a strictly synthetic existing local history through the actual UI.
 // No model call, message submission, clinical data, or external export.
 const seeded=await p.evaluate(()=>{const state=JSON.parse(localStorage.getItem('panaceamed.state.v3')||'null');const id=state?.activePatientId,account=JSON.parse(localStorage.getItem('panaceamed.session.v1')||'null')?.account;if(!id||id==='none'||id!==account?.patientId||account.email!=='chat-empty-f2@example.test')return false;const at=new Date().toISOString();localStorage.setItem('ph_'+id,JSON.stringify([{id:'f2-synthetic-history',title:'Synthetic F2 scroll history',createdAt:at,messages:Array.from({length:18},(_,i)=>({id:'f2-synthetic-msg-'+i,role:'user',content:'Synthetic QA history entry '+i+' — no patient data or medical question.',at}))}]));return true});assert.equal(seeded,true,'synthetic local history must be tied to current account context')
 await p.reload({waitUntil:'domcontentloaded'});await p.getByTitle('Chat history',{exact:true}).waitFor()
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
 assert.equal(await p.evaluate(()=>window.historyReads),0,'closed panel read local chat history')
 await p.getByTitle('Chat history',{exact:true}).click()
 await p.getByText('Synthetic F2 scroll history',{exact:true}).click()
 assert.ok(await p.evaluate(()=>window.historyReads)>0,'open panel must read the archive')
 const last=p.getByText('Synthetic QA history entry 17 — no patient data or medical question.',{exact:true});await last.waitFor()
 await p.waitForFunction(()=>{const x=[...document.querySelectorAll('div.overflow-y-auto')].find(e=>e.textContent.includes('Synthetic QA history entry 17'));return !!x&&x.scrollHeight>x.clientHeight&&x.scrollHeight-x.scrollTop-x.clientHeight<=2},undefined,{timeout:10000})
 const bottom=await last.evaluate(e=>{const x=e.closest('div.overflow-y-auto');return x.scrollHeight-x.scrollTop-x.clientHeight<=2})
 await p.getByRole('button',{name:/New Chat/}).click();await h.waitFor();await p.waitForTimeout(700)
 const reset=await h.evaluate(e=>{const sc=e.closest('div.overflow-y-auto'),r=e.getBoundingClientRect(),v=sc.getBoundingClientRect();const para=e.parentElement.querySelector('p');return {scrollTop:sc.scrollTop,hits:[e,para].map(el=>{const x=el.getBoundingClientRect();return{inside:x.top>=v.top-1&&x.bottom<=v.bottom+1,hit:el.contains(document.elementFromPoint(x.x+x.width/2,x.y+x.height/2))}})}})
 // A session replacement in another tab must dismiss an open archive.
 await p.getByTitle('Chat history',{exact:true}).click()
 const archive=p.getByText('Synthetic F2 scroll history',{exact:true})
 await archive.waitFor()
 await p.evaluate(()=>{
   const key='panaceamed.session.v1'
   const session=JSON.parse(localStorage.getItem(key))
   session.account.patientId='replacement-synthetic-subject'
   const newValue=JSON.stringify(session)
   localStorage.setItem(key,newValue)
   dispatchEvent(new StorageEvent('storage',{key,newValue,storageArea:localStorage}))
 })
 await archive.waitFor({state:'hidden',timeout:3000})
 assert.equal(modelRequests.length,0);assert.equal(errors.length,0);out.push({theme,width,initial:d,top,bottom,reset,manualProbe,probe,manualBottom})
 }catch(e){out.push({theme,width,blocked:String(e.message).split('\n')[0]})}finally{await c.close()}
}}finally{await b.close();writeFileSync(process.env.QA_OUT,JSON.stringify(out,null,2))}
console.log(JSON.stringify(out));assert.equal(out.length,4);for(const r of out){assert.equal(r.blocked,undefined);assert.equal(r.initial.scrollTop,0,JSON.stringify(r));assert.ok(r.initial.hits.every(x=>x.inside&&x.hit),JSON.stringify(r));assert.equal(r.bottom,true);assert.equal(r.reset.scrollTop,0);assert.ok(r.reset.hits.every(x=>x.inside&&x.hit));assert.ok(Math.abs(r.manualProbe-r.probe)<=2,JSON.stringify(r));assert.ok(r.manualBottom.gap<=2&&r.manualBottom.visible&&r.manualBottom.hit,JSON.stringify(r))}
