import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import {writeFileSync} from 'node:fs'
import {openF2AuditRoute} from './f2-audit-route.mjs'
// Synthetic loopback only. This also runs against the production-build preview.
const APP_URL=new URL(process.env.QA_URL||'http://localhost:5190/'),API_URL=new URL(process.env.QA_API||'http://127.0.0.1:18790/')
for(const u of [APP_URL,API_URL])assert.ok(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/','loopback fixture only')
const APP=APP_URL.href,API=API_URL.origin,email='synthetic-workspace-tabs@example.test'
const response=await fetch(API+'/api/auth/dev-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,role:'pasien',name:'Synthetic QA'})});assert.equal(response.status,200,'synthetic login must succeed');const {token}=await response.json();assert.equal(typeof token,'string');assert.ok(token)
const routes=[['#/','nav[aria-label="Home sections"] button',['Overview','Tools','Explore']],['#/fitness-hub','[role="tablist"][aria-label="Your Body workspace"] button[role="tab"]',['Body','Training','League','Recovery','Nutrition','Data']]]
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const rows=[],journeys=[]
try{
for(const width of [390,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [new URL(APP).origin,API].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([email,token,theme])=>{localStorage.setItem('panacea.simpleStart.v1', '0'); localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{email,role:'pasien',name:'Synthetic QA',loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',theme)},[email,token,theme])
 const page=await ctx.newPage()
 for(const [route,selector,expected] of routes){
  await openF2AuditRoute(page,APP,route,email,token,800)
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark','actual document theme must match')
  const list=page.locator(selector),n=await list.count();assert.equal(n,expected.length,'complete primary tab list');assert.deepEqual(await list.allTextContents(),expected)
  for(let i=0;i<n;i++){
    const q=list.nth(i);await q.waitFor({state:'visible'});await q.evaluate(el=>el.scrollIntoView({block:'center',inline:'center',behavior:'instant'}));await page.waitForTimeout(100)
    const g=await q.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {name:el.innerText.trim(),w:r.width,h:r.height,hit:!!hit&&el.contains(hit),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}})
    rows.push({width,theme,route,...g});console.log(width,theme,route,g)
  }
  if(route==='#/'){
   const tools=page.locator(selector).filter({hasText:'Tools'});await tools.click();await page.locator('section[aria-label="Recovery tools"]').waitFor({state:'visible'});assert.equal(await tools.getAttribute('aria-current'),'page');assert.equal(new URL(page.url()).hash,'#/?tab=tools');journeys.push([width,theme,route,'Tools'])
  }else{
   const training=page.locator(selector).filter({hasText:'Training'});await training.click();await page.getByText('Training Lab',{exact:true}).first().waitFor({state:'visible'});assert.equal(await training.getAttribute('aria-selected'),'true');const params=new URLSearchParams(new URL(page.url()).hash.split('?')[1]);assert.equal(params.get('view'),'training');assert.equal(params.get('t'),'rencana');journeys.push([width,theme,route,'Training'])
  }

 }
 }finally{await ctx.close()}
}
}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify({rows,journeys},null,2))}
assert.equal(journeys.length,8);assert.equal(rows.length,36);assert.equal(new Set(rows.map(r=>[r.width,r.theme,r.route,r.name].join('|'))).size,36)
assert.equal(new Set(rows.map(r=>[r.width,r.theme,r.route].join('|'))).size,8)
for(const r of rows)assert.ok(r.w>=44&&r.h>=44&&r.hit&&r.overflow<=1,JSON.stringify(r))
console.log('Workspace tabs: '+rows.length+'/'+rows.length+' touch targets pass')
