// Actual desktop atlas module controls; no activation of clinical links.
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {openF2AuditRoute} from './f2-audit-route.mjs'
const APP=new URL(process.env.QA_URL||'http://localhost:5191/'),API=new URL('http://127.0.0.1:18790/'),email='synthetic-atlas-module-targets@example.test'
assert.ok(APP.protocol==='http:'&&['localhost','127.0.0.1'].includes(APP.hostname)&&APP.pathname==='/'&&!APP.hash&&!APP.search&&!APP.username&&!APP.password)
const response=await fetch(new URL('api/auth/dev-login',API),{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({email,role:'pasien',name:'Synthetic QA'})});assert.equal(response.status,200);const {token}=await response.json();assert.ok(token)
const axeSource=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8')
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),rows=[]
try {for(const width of [1024,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [APP.origin,API.origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([email,token,theme])=>{localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{email,role:'pasien',name:'Synthetic QA',loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',theme)},[email,token,theme])
 const page=await ctx.newPage();await openF2AuditRoute(page,APP.href,'#/fitness-hub',email,token,600)
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 const nav=page.getByRole('navigation',{name:'Atlas modules'});await nav.waitFor({state:'visible',timeout:30000})
 const targets=nav.locator('a,button');assert.deepEqual((await targets.allTextContents()).map(x=>x.trim()),['3D','Fetal','MPR','Life3D','Twin','Clinical','EMR','Hub'])
 const geometry=[]
 for(const target of await targets.all()){
 await target.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}))
 geometry.push(await target.evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {name:e.textContent.trim(),width:r.width,height:r.height,hit:!!hit&&e.contains(hit),href:e.getAttribute('href')}}))
 }
 await page.evaluate(axeSource)
 const violations=await nav.evaluate(async el=>{const result=await window.axe.run(el,{runOnly:{type:'rule',values:['target-size']}});return result.violations.flatMap(v=>v.nodes.map(n=>n.target.join(' ')))})
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
 rows.push({width,theme,geometry,violations,overflow});console.log(width,theme,JSON.stringify(rows.at(-1)))
 }finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(rows,null,2))}
assert.equal(rows.length,4)
for(const row of rows){assert.equal(row.geometry.length,8);assert.ok(row.overflow<=1,JSON.stringify(row));assert.deepEqual(row.violations,[],JSON.stringify(row));for(const r of row.geometry)assert.ok(r.width>=44&&r.height>=44&&r.hit,JSON.stringify(r))}
console.log('Atlas modules: 32/32 actual target geometry/hit, 4/4 axe target-size and overflow')
