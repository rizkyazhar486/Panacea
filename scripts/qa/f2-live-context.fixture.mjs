// F2: a reused agenda slot must interpret the currently displayed text, not a prior task.
// Synthetic loopback only; no real records or external requests.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {writeFileSync} from 'node:fs'
import {openF2AuditRoute} from './f2-audit-route.mjs'
const APP=process.env.QA_URL||'http://localhost:5191/', API=process.env.QA_API||'http://127.0.0.1:18790'
assert.ok([APP,API].every(x=>['127.0.0.1','localhost'].includes(new URL(x).hostname)))
assert.ok(process.env.QA_OUT,'QA_OUT required')
const result=await fetch(API+'/api/auth/dev-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'f2-live-context@example.test',role:'pasien',name:'Synthetic QA'})});assert.equal(result.status,200);const auth=await result.json();assert.ok(auth.token)
const first='Synthetic first agenda item: review the fictional training plan and notes.'
const second='Synthetic second agenda item: organize the fictional study checklist and materials.'
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}), rows=[]
try{for(const width of [390,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [new URL(APP).origin,new URL(API).origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([a,t])=>{localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...a.user,isOwner:false,isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',a.token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',t)},[auth,theme])
 const page=await ctx.newPage();page.setDefaultTimeout(12000);await openF2AuditRoute(page,APP,'#/harian',auth.user.email,auth.token,1000)
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 const input=page.getByRole('textbox',{name:'Agenda item',exact:true}),add=page.getByRole('button',{name:'Add',exact:true})
 await input.fill(first);await add.click();await input.fill(second);await add.click()
 const group=page.getByRole('group',{name:'Daily focus sequence'})
 const old=group.locator('p').filter({hasText:first});assert.equal(await old.count(),1);await old.waitFor();await page.waitForFunction(t=>[...document.querySelectorAll('[aria-label="Daily focus sequence"] p')].some(p=>p.textContent===t&&p.dataset.pmdHasContext==='true'),first)
 await old.evaluate(e=>e.dataset.f2Reuse='yes');await old.click()
 const dialog=page.getByRole('dialog',{name:'Interpretation'});await dialog.waitFor();assert.equal(await dialog.locator('.pmd-context-copy').textContent(),first)
 await dialog.getByRole('button',{name:'Close interpretation'}).click();assert.equal(await dialog.isVisible(),false)
 await page.getByRole('button',{name:'Complete '+first,exact:true}).click()
 const current=group.locator('p[data-f2-reuse="yes"]');await current.waitFor();assert.equal(await current.textContent(),second,'actual reused agenda slot updated')
 await current.focus();await page.keyboard.press('Enter');await dialog.waitFor();const shown=await dialog.locator('.pmd-context-copy').textContent()
 await dialog.getByRole('button',{name:'Close interpretation'}).click();assert.equal(await dialog.isVisible(),false)
 await page.getByRole('button',{name:'Reopen '+first,exact:true}).click()
 assert.equal(await current.textContent(),first,'same slot returns to first current item')
 await current.click();await dialog.waitFor();const reopened=await dialog.locator('.pmd-context-copy').textContent()
 rows.push({width,theme,slotReused:true,initialCorrect:true,currentCorrect:shown===second,staleShown:shown===first,reopenedCorrect:reopened===first})
 }catch(e){rows.push({width,theme,blocked:String(e.message).split('\n')[0]})}finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(rows,null,2))}
console.log(JSON.stringify(rows));assert.equal(rows.length,4);for(const r of rows){assert.equal(r.blocked,undefined,JSON.stringify(r));assert.equal(r.currentCorrect,true,JSON.stringify(r));assert.equal(r.staleShown,false,JSON.stringify(r));assert.equal(r.reopenedCorrect,true, JSON.stringify(r))}
