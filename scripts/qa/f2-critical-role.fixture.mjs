import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {ukur} from './kontras-ukur.mjs'
import {ratio} from './f2-actual-contrast.mjs'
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
const targets=[
 {auth:doctor,route:'#/doctor-review',marker:'[aria-label="Doctor review checklist items"]',role:'doctor-checklist'},
 {auth:doctor,route:'#/doctor-review/lab-results',marker:'[aria-label="Lab result review"]',role:'doctor-lab-review'},
 {auth:owner,route:'#/owner',marker:'text=Doctor STR Verification',role:'owner'},
 {auth:owner,route:'#/doctor-review/lab-results',marker:'text=Nurse and lab staff',role:'owner-staff'},
 ...staff.map(a=>({auth:a,route:'#/',marker:'role=heading[name="Lab result review"]',role:a.user.role}))
]
const axeSource=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8')
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),rows=[]
const selected=process.env.ROLE_SURFACE?targets.filter(t=>t.role===process.env.ROLE_SURFACE):targets;assert.equal(selected.length,1,'run exactly one role with fresh synthetic API')
try{for(const t of selected)for(const width of [390,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [APP.origin,API.origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([a,theme])=>{localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...a.user,isOwner:a.user.role==='owner',isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',a.token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',theme)},[t.auth,theme])
 const page=await ctx.newPage(),errors=[];page.on('pageerror',()=>errors.push('pageerror'))
 const reply=await page.goto(new URL(t.route,APP).href,{waitUntil:'domcontentloaded'});assert.ok(reply.ok())
 await page.locator(t.marker).first().waitFor({state:'visible',timeout:30000});if(['doctor-lab-review','owner-staff','perawat','lab'].includes(t.role))await page.locator('li').filter({hasText:'Synthetic glucose'}).first().waitFor({state:'visible',timeout:30000});await page.waitForTimeout(800)
 assert.equal(new URL(page.url()).hash,t.route==='#/'?'#/doctor-review/lab-results':t.route);assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 assert.equal(await page.evaluate(e=>JSON.parse(localStorage.getItem('panaceamed.session.v1')).account.email===e,t.auth.user.email),true)
 await page.evaluate(axeSource)
 const axe=await page.evaluate(async()=>{const o=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},rules:{'color-contrast':{enabled:false}}});return {violations:o.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target.join(' '))})),incomplete:o.incomplete.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target.join(' '))}))}})
 const contrast=await page.evaluate(ukur)
 const geometry=await page.evaluate(()=>{const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&e.offsetParent!==null&&s.visibility!=='hidden'};const all=[...document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=tab]')].filter(visible);const small=all.filter(e=>!e.disabled&&!(e.tagName==='A'&&getComputedStyle(e).display==='inline')&&!e.classList.contains('pmd-vf-copy')).filter(e=>{const r=e.getBoundingClientRect();return r.width<44||r.height<44}).map(e=>{const r=e.getBoundingClientRect();return {tag:e.tagName,type:e.getAttribute('type'),labelTarget:Boolean(e.closest('label')&&e.getAttribute('type')==='checkbox'&&e.closest('label').getBoundingClientRect().height>=44&&e.closest('label').getBoundingClientRect().width>=44),cls:typeof e.className==='string'?e.className.slice(0,100):'',name:(e.getAttribute('aria-label')||e.textContent||'').trim().slice(0,45),w:Math.round(r.width),h:Math.round(r.height)}});return{overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,controls:all.length,small}})

 const checks=[]
 if(t.role==='owner'){
  const badge=page.getByText('Berikutnya',{exact:true});await badge.waitFor({state:'visible'});checks.push({name:'current milestone',ratio:await ratio(badge)})
  const guidance=page.getByText('Pastikan onboarding, aktivasi fitur inti, dan alasan pengguna kembali sudah terlihat.',{exact:true});await guidance.waitFor({state:'visible'});checks.push({name:'milestone guidance',ratio:await ratio(guidance)})
  const link=page.locator('a[href="#/owner-analytics"]').filter({hasText:'Open Owner Analytics'});checks.push({name:'owner analytics',height:(await link.boundingBox()).height})
 }else if(t.role!=='doctor-checklist'){
  const row=page.locator('li').filter({hasText:'Synthetic glucose'});const badge=row.getByText('Awaiting review',{exact:true});checks.push({name:'lab pending badge',ratio:await ratio(badge)})
  const active=page.getByRole('tab',{name:/^All/});assert.equal(await active.getAttribute('aria-selected'),'true')
  checks.push({name:'active tab',ratio:await ratio(active.locator('span').first())})
  const tabs=page.getByRole('tab');assert.equal(await tabs.count(),5)
  for(const tab of await tabs.all()){const count=tab.locator('span.pmd-num');assert.equal(await count.count(),1);checks.push({name:'tab badge',ratio:await ratio(count)})}
  const action=row.getByRole('button',{name:'Mark reviewed',exact:true});if(await action.count()){checks.push({name:'review button',ratio:await ratio(action)});await action.hover();await page.waitForTimeout(200);checks.push({name:'review button hovered',ratio:await ratio(action)});await action.focus();checks.push({name:'review button focused',ratio:await ratio(action)})}
 }
 let labelTargets=[]
 if(t.role==='doctor-checklist'){
 const region=page.locator('[aria-label="Doctor review checklist items"]')
 const top=page.getByText('Doctor workspace · human review',{exact:true})
 const description=page.getByText('Review means inspect, document, and leave human notes.',{exact:false})
 for(const label of [top,description]){assert.equal(await label.count(),1);checks.push({name:'checklist text',ratio:await ratio(label)})}
 const input=page.getByPlaceholder('Doctor / reviewer ID');const notes=page.getByPlaceholder('Observations, corrections, follow-up items. Avoid unnecessary patient identifiers.')
 checks.push({name:'reviewer identifier',height:(await input.boundingBox()).height})
 for(const field of [input,notes]){await field.focus();await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');assert.equal(await field.evaluate(e=>e===document.activeElement),true);checks.push({name:'field focus',visible:await field.evaluate(e=>getComputedStyle(e).boxShadow!=='none'||getComputedStyle(e).outlineStyle!=='none')})}
 labelTargets=await region.locator('label').evaluateAll(nodes=>nodes.map(n=>({width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height})))
 const first=region.locator('label').first(),checkbox=first.locator('input[type=checkbox]')
 assert.equal(await checkbox.isChecked(),false)
 await first.locator('strong').click();assert.equal(await checkbox.isChecked(),true)
 await checkbox.focus();await page.keyboard.press('Space');assert.equal(await checkbox.isChecked(),false)
 }
 rows.push({surface:t.role,width,theme,axe,contrast,geometry,errors,labelTargets,checks});console.log(t.role,width,theme,'axe',axe.violations.length,'incomplete',axe.incomplete.length,'contrast',contrast.teksDiukur,'fail',contrast.gagal.length,'unknown',contrast.tidakDapatDiukur,'small',geometry.small.length,'overflow',geometry.overflow)
 }catch(e){rows.push({surface:t.role,width,theme,blocked:String(e.message).split('\n')[0]});console.log(t.role,width,theme,'BLOCKED')}finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT||'f2-critical-role-evidence.json',JSON.stringify(rows,null,2))}
assert.equal(rows.length,4);assert.ok(rows.every(r=>!r.blocked),JSON.stringify(rows.filter(r=>r.blocked)))
for(const row of rows){
 assert.equal(row.errors.length,0)
 assert.equal(row.geometry.overflow,0)
 assert.equal(row.axe.violations.length,0)
 assert.equal(row.axe.incomplete.length,0)
 assert.equal(row.contrast.gagal.length,0)
 if(row.surface==='doctor-checklist'){
  assert.equal(row.labelTargets.length,8)
  assert.ok(row.labelTargets.every(t=>t.height>=44&&t.width>=44))
  assert.equal(row.checks.length,5)
 }else if(row.surface==='owner')assert.equal(row.checks.length,3)
 else assert.equal(row.checks.length,['doctor-lab-review','owner-staff'].includes(row.surface)?10:7)
 if(row.width===390)assert.ok(row.geometry.small.every(c=>row.surface==='doctor-checklist'&&c.tag==='INPUT'&&c.type==='checkbox'&&c.labelTarget),JSON.stringify(row.geometry.small))
 for(const c of row.checks){
  if('ratio'in c)assert.ok(typeof c.ratio==='number'&&c.ratio>=4.5,JSON.stringify(c))
  if('height'in c)assert.ok(c.height>=44,JSON.stringify(c))
  if('visible'in c)assert.equal(c.visible,true,JSON.stringify(c))
 }
}
console.log('Critical role acceptance: 4/4 synthetic role surfaces, directed contrast, geometry and keyboard checks')
