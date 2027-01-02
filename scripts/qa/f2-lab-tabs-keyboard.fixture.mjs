// F2 actual lab filter navigation: synthetic records, no workflow state transitions during browser checks.
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {writeFileSync} from 'node:fs'
const APP=new URL(process.env.QA_URL||'http://localhost:5191/'),API=new URL(process.env.QA_API||'http://127.0.0.1:18790/'),P='p-f2-synthetic-assigned'
assert.ok(['127.0.0.1','localhost'].includes(APP.hostname)&&['127.0.0.1','localhost'].includes(API.hostname),'synthetic loopback fixture only')
const call=async(path,body,token,status=200)=>{const r=await fetch(new URL(path,API),{method:'POST',redirect:'error',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});assert.equal(r.status,status);return r.json()}
const login=(email,role)=>call('api/auth/dev-login',{email,role,name:'Synthetic QA'})
const owner=await login('owner-f1@example.com','owner')
const ownerProbe=await fetch(new URL('api/doctors',API),{headers:{authorization:'Bearer '+owner.token},redirect:'error'})
assert.equal(ownerProbe.status,200,'configured synthetic owner authority')
owner.user={...owner.user,role:'owner',isOwner:true}
let doctor=await login('f2-review-doctor@example.test','dokter')
await call('api/doctors/'+doctor.user.id+'/verify',{status:'verified'},owner.token)
await call('api/owner/staff-assignments',{userId:doctor.user.id,patientId:P},owner.token)
doctor=await login('f2-review-doctor@example.test','dokter')
const staff=[]
for(const role of ['perawat','lab']){
 const email='f2-'+role+'@example.test';let a=await login(email,role)
 await call('api/owner/staff-role',{userId:a.user.id,role},owner.token)
 await call('api/owner/staff-assignments',{userId:a.user.id,patientId:P},owner.token)
 a=await login(email,'pasien');assert.equal(a.user.role,role);staff.push(a)
}
const record=await call('api/lab-results',{patientId:P,item:{name:'Synthetic glucose',value:5.5,unit:'mmol/L',collectedAt:'2026-10-09'},source:'lab-intake'},owner.token,201)
await call('api/lab-results/'+record.id+'/advance',{to:'pending_review'},owner.token)
const selected=[
 {auth:doctor,route:'#/doctor-review/lab-results',role:'doctor'},
 {auth:staff.find(a=>a.user.role==='lab'),route:'#/',role:'lab'}
]
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),rows=[]
assert.ok(process.env.QA_OUT)
try{for(const t of selected)for(const width of [390,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [APP.origin,API.origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([a,theme])=>{localStorage.setItem('panacea.simpleStart.v1', '0'); localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...a.user,isOwner:a.user.role==='owner',isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',a.token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',theme)},[t.auth,theme])
 const page=await ctx.newPage(),errors=[];page.on('pageerror',()=>errors.push('pageerror'))
 const reply=await page.goto(new URL(t.route,APP).href,{waitUntil:'domcontentloaded'});assert.ok(reply.ok())
 await page.locator('[aria-label="Lab result review"]').waitFor({state:'visible',timeout:30000})
 await page.locator('li').filter({hasText:'Synthetic glucose'}).first().waitFor({state:'visible',timeout:30000});await page.waitForTimeout(800)
 assert.equal(new URL(page.url()).hash,t.route==='#/'?'#/doctor-review/lab-results':t.route)
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 assert.equal(await page.evaluate(([e,token])=>JSON.parse(localStorage.getItem('panaceamed.session.v1')).account.email===e&&localStorage.getItem('pmd-token')===token,[t.auth.user.email,t.auth.token]),true)
 const tabs=page.getByRole('tablist',{name:'Filter status hasil lab'}).getByRole('tab')
 assert.equal(await tabs.count(),5)
 const all=tabs.nth(0),pending=tabs.nth(1),reviewed=tabs.nth(2),closed=tabs.nth(4)
 const selected=async el=>await el.getAttribute('aria-selected')==='true'
 const focused=async el=>await el.evaluate(e=>document.activeElement===e)
 assert.equal(await selected(all),true);await all.focus();await page.keyboard.press('ArrowRight')
 const arrowFocus=await focused(pending),manualSelection=await selected(all)
 await page.keyboard.press('Space');const pendingSelected=await selected(pending)
 const pendingRow=await page.locator('li').filter({hasText:'Synthetic glucose'}).first().isVisible()
 await pending.focus();await page.keyboard.press('End');const endFocus=await focused(closed)
 await page.keyboard.press('Enter');const closedSelected=await selected(closed),empty=await page.getByText('No results in this status filter.',{exact:true}).isVisible()
 await closed.focus();await page.keyboard.press('Home');const homeFocus=await focused(all)
 await page.keyboard.press('Enter');const restored=await selected(all)&&await page.locator('li').filter({hasText:'Synthetic glucose'}).first().isVisible()
 const tabStops=await tabs.evaluateAll(nodes=>nodes.filter(n=>n.tabIndex===0).length)
 const identities=await tabs.evaluateAll(nodes=>nodes.map(n=>({id:n.id,panel:n.getAttribute('aria-controls')})))
 const panel=page.getByRole('tabpanel');const panelId=await panel.count()===1?await panel.getAttribute('id'):null;const panelLinked=!!panelId&&await panel.getAttribute('aria-labelledby')===identities[0].id&&identities.every(x=>x.id&&x.panel===panelId)&&new Set(identities.map(x=>x.id)).size===5
 await all.focus();await page.keyboard.press('ArrowLeft');const wrapLeft=await focused(closed)&&await selected(all)
 await page.keyboard.press('ArrowRight');const wrapRight=await focused(all)&&await selected(all)
 await page.keyboard.press('ArrowRight');await page.keyboard.press('Tab')
 const focusExit=await panel.count()===1&&await focused(panel)
 const panelFocusVisible=focusExit&&await panel.evaluate(el=>{const s=getComputedStyle(el);return el.matches(':focus-visible')&&((s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0)||s.boxShadow!=='none')})
 await page.keyboard.press('Shift+Tab');const focusReturn=await focused(all)
 await reviewed.click();const pointer=await selected(reviewed)&&await page.getByText('No results in this status filter.',{exact:true}).isVisible()
 await all.click();const pointerReset=await selected(all)&&await page.locator('li').filter({hasText:'Synthetic glucose'}).first().isVisible()
 const geometry=await tabs.evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {w:r.width,h:r.height}}))
 const targets44=geometry.every(r=>r.w>=44&&r.h>=44)
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
 assert.equal(errors.length,0,'unexpected browser error');assert.equal(overflow,0,'document overflow')

 rows.push({role:t.role,width,theme,arrowFocus,manualSelection,pendingSelected,pendingRow,endFocus,closedSelected,empty,homeFocus,restored,tabStops,panelLinked,wrapLeft,wrapRight,focusExit,focusReturn,pointer,pointerReset,targets44,panelFocusVisible,overflow})
 }catch(e){rows.push({role:t.role,width,theme,blocked:String(e.message).split('\n')[0]})}finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(rows,null,2))}
console.log(JSON.stringify(rows));assert.equal(rows.length,8);assert.equal(new Set(rows.map(r=>[r.role,r.width,r.theme].join('|'))).size,8)
for(const r of rows){assert.equal(r.blocked,undefined,JSON.stringify(r));for(const k of ['arrowFocus','manualSelection','pendingSelected','pendingRow','endFocus','closedSelected','empty','homeFocus','restored','panelLinked','wrapLeft','wrapRight','focusExit','focusReturn','pointer','pointerReset','targets44','panelFocusVisible'])assert.equal(r[k],true,JSON.stringify(r));assert.equal(r.tabStops,1)}
