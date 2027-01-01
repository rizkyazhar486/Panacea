// Manual-activation tab keyboard contract on the actual Body workspace.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import {writeFileSync} from 'node:fs'
import {openF2AuditRoute} from './f2-audit-route.mjs'
const APP=new URL(process.env.QA_URL||'http://localhost:5192/'),api=new URL('http://127.0.0.1:18790/'),email='synthetic-body-tabs-keyboard@example.test'
assert.ok(APP.protocol==='http:'&&['localhost','127.0.0.1'].includes(APP.hostname)&&APP.pathname==='/'&&!APP.hash&&!APP.search&&!APP.username&&!APP.password)
const response=await fetch(new URL('api/auth/dev-login',api),{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({email,role:'pasien',name:'Synthetic QA'})});assert.equal(response.status,200);const {token}=await response.json();assert.ok(token)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),rows=[],secondary=[]
try{for(const width of [390,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [APP.origin,api.origin].includes(u.origin)||['data:','blob:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([email,token,theme])=>{localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{email,role:'pasien',name:'Synthetic QA',loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',theme)},[email,token,theme])
 const page=await ctx.newPage();await openF2AuditRoute(page,APP.href,'#/fitness-hub',email,token,600)
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 const list=page.getByRole('tablist',{name:'Your Body workspace'});const tabs=list.getByRole('tab');assert.deepEqual(await tabs.allTextContents(),['Body','Training','League','Recovery','Nutrition','Data'])
 const body=list.getByRole('tab',{name:'Body',exact:true});await body.focus()
 const observe=async step=>{const d=await list.evaluate(el=>{const ts=[...el.querySelectorAll('[role=tab]')];return {focused:document.activeElement?.textContent?.trim(),selected:ts.find(x=>x.getAttribute('aria-selected')==='true')?.textContent?.trim(),tabStops:ts.filter(x=>x.tabIndex===0).map(x=>x.textContent.trim()),inside:el.contains(document.activeElement),panelTappable:document.getElementById('body-workspace-panel')?.tabIndex===0,association:ts.filter(x=>x.getAttribute('aria-selected')==='true').every(x=>{const p=document.getElementById(x.getAttribute('aria-controls')||'');return !!p&&p.getAttribute('aria-labelledby')===x.id&&p.getAttribute('role')==='tabpanel'})}});rows.push({width,theme,step,...d});console.log(width,theme,step,d)}
 await observe('initial')
 await page.keyboard.press('ArrowRight');await observe('right')
 await page.keyboard.press('End');await observe('end')
 await page.keyboard.press('Home');await observe('home')
 await page.keyboard.press('ArrowLeft');await observe('left-wrap')
 await page.keyboard.press('Home');await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter')
 const training=list.getByRole('tab',{name:'Training',exact:true})
 // if activation never moved focus, do not force a click; keep this a genuine negative control
 let activated=false
 try{
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="tablist"][aria-label="Your Body workspace"] [role="tab"]')).some(el=>el.textContent.trim()==='Training'&&el.getAttribute('aria-selected')==='true'),{},{timeout:5000})
   await page.getByText('Training Lab',{exact:true}).first().waitFor({state:'visible',timeout:10000})
   activated=true
 }catch{}
 await observe('activate');rows.at(-1).activated=activated
 await page.keyboard.press('End');await page.keyboard.press('Space')
 let dataActivated=false
 try{
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="tablist"][aria-label="Your Body workspace"] [role="tab"]')).some(el=>el.textContent.trim()==='Data'&&el.getAttribute('aria-selected')==='true'),{},{timeout:5000})
   await page.locator('#hp-data-source').waitFor({state:'visible',timeout:10000})
   dataActivated=true
 }catch{}
 await observe('space-data');rows.at(-1).activated=dataActivated
 await page.keyboard.press('Home');await observe('home-from-data')
 await page.keyboard.press('Tab');await observe('tab-exit')
 await page.keyboard.press('Shift+Tab');await observe('tab-return')

 await page.goto(new URL('#/fitness-hub?view=workout&t=sesi',APP).href,{waitUntil:'domcontentloaded'})
 await list.waitFor({state:'visible'})
 // Hash-only navigation may preserve keyboard focus inside the tablist. In
 // that case it is still the roving stop. Leaving the list must restore Body
 // as the entry stop when the secondary region has no selected primary tab.
 if(await list.evaluate(el=>el.contains(document.activeElement)))await page.keyboard.press('Tab')
 const secondaryState=await list.evaluate(el=>{const ts=[...el.querySelectorAll('[role=tab]')];const panel=document.getElementById('body-workspace-panel');return {inside:el.contains(document.activeElement),selected:ts.filter(x=>x.getAttribute('aria-selected')==='true').length,tabStops:ts.filter(x=>x.tabIndex===0).map(x=>x.textContent.trim()),panelRole:panel?.getAttribute('role'),panelLabel:panel?.getAttribute('aria-label')}})
 secondary.push({width,theme,...secondaryState});console.log('secondary',JSON.stringify(secondaryState))

 }finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify({rows,secondary},null,2))}
const expected=[['initial','Body','Body'],['right','Training','Body'],['end','Data','Body'],['home','Body','Body'],['left-wrap','Data','Body'],['activate','Training','Training'],['space-data','Data','Data'],['home-from-data','Body','Data'],['tab-exit',null,'Data'],['tab-return','Data','Data']]
assert.equal(rows.length,40)
for(const row of rows){const [,focus,selected]=expected.find(x=>x[0]===row.step);if(focus===null)assert.equal(row.inside,false,JSON.stringify(row));else{assert.equal(row.inside,true,JSON.stringify(row));assert.equal(row.focused,focus,JSON.stringify(row))}assert.equal(row.selected,selected,JSON.stringify(row));assert.deepEqual(row.tabStops,[focus??selected],JSON.stringify(row));assert.ok(row.association&&row.panelTappable,JSON.stringify(row));if(['activate','space-data'].includes(row.step))assert.equal(row.activated,true,JSON.stringify(row))}
assert.equal(secondary.length,4);for(const row of secondary){assert.equal(row.inside,false);assert.equal(row.selected,0);assert.deepEqual(row.tabStops,['Body']);assert.equal(row.panelRole,'region');assert.equal(row.panelLabel,'Workout')}
console.log('Body tabs: 40/40 keyboard and 4/4 secondary workspace semantics pass')
