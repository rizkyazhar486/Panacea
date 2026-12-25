import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const APP=new URL(process.env.QA_URL||'http://localhost:5191/'),API=new URL(process.env.QA_API||'http://127.0.0.1:18790/'),email='synthetic-f2-doctor-coverage@example.test'
assert.ok(['127.0.0.1','localhost'].includes(APP.hostname)&&['127.0.0.1','localhost'].includes(API.hostname),'synthetic loopback fixture only')
const call=async (path,body,token)=>{const r=await fetch(new URL(path,API),{method:'POST',redirect:'error',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});assert.equal(r.status,200);return r.json()}
const owner=await call('api/auth/dev-login',{email:'owner-f1@example.com',role:'owner',name:'Synthetic Owner'})
const doc=await call('api/auth/dev-login',{email,role:'dokter',name:'Synthetic QA'})
await call('api/doctors/'+doc.user.id+'/verify',{status:'verified'},owner.token)
const auth=await call('api/auth/dev-login',{email,role:'dokter',name:'Synthetic QA'})
const {token}=auth; assert.ok(token); assert.equal(auth.user.role,'dokter')
const axeSource=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8')
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),rows=[]
try {for (const width of [390,1440]) for(const theme of ['light','dark']) for(const surface of ['visual-consult','emr-empty']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [APP.origin,API.origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([email,token,theme,user])=>{localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...user,email,role:'dokter',name:'Synthetic QA',loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',theme)},[email,token,theme,auth.user])
 const page=await ctx.newPage();const errors=[];page.on('pageerror',()=>errors.push('pageerror'))
 const hash=surface==='visual-consult'?'#/clinical-hub':'#/emr'
 const reply=await page.goto(new URL(hash,APP).href,{waitUntil:'domcontentloaded'});assert.ok(reply.ok())
 if(surface==='visual-consult'){
  const summary=page.locator('summary').filter({hasText:'Visual Consultation'});await summary.waitFor({state:'visible',timeout:30000});await summary.click()
  await page.getByTestId('visual-consult-workbench').waitFor({state:'visible',timeout:30000})
 }else await page.getByRole('heading',{name:'No medical record yet'}).waitFor({state:'visible',timeout:30000})
 await page.waitForTimeout(1000)
 assert.equal(new URL(page.url()).hash,hash);assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 assert.equal(await page.evaluate(e=>JSON.parse(localStorage.getItem('panaceamed.session.v1')).account.email===e,email),true)
 assert.equal(errors.length,0)
 await page.evaluate(axeSource)
 const accessibility=await page.evaluate(async()=>{const o=await window.axe.run(document.querySelector(location.hash==='#/emr'?'main.pmd-page-stage':'[data-testid=visual-consult-workbench]'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},rules:{'color-contrast':{enabled:false}}});return {violations:o.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target.join(' '))})),incomplete:o.incomplete.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target.join(' '))}))}})
 const targets=await page.evaluate((surface)=>{
   const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const cx=canvas.getContext('2d',{willReadFrequently:true})
   const color=(v)=>{cx.clearRect(0,0,1,1);cx.fillStyle=v;cx.fillRect(0,0,1,1);return Array.from(cx.getImageData(0,0,1,1).data)}
   const lum=c=>c.slice(0,3).map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0)
   const ratio=e=>{
     if(!e||!e.getBoundingClientRect().width||!e.getBoundingClientRect().height)return null
     const fg=color(getComputedStyle(e).color); if(fg[3]!==255)return null
     let bg=null
     for(let p=e;p;p=p.parentElement){const s=getComputedStyle(p);if(s.backgroundImage!=='none'||Number(s.opacity)!==1)return null;const c=color(s.backgroundColor);if(c[3]===255){bg=c;break}if(c[3]!==0)return null}
     if(!bg)return null
     const a=lum(fg),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
   }
   if(surface==='emr-empty'){const e=document.querySelector('[title="Active patient"] > span');return {ratios:[ratio(e)],fields:[]}}
   const links=['#/doctor-review','#/doctor-review/lab-results','#/doctor-review/body'].map(h=>document.querySelector('a[href="'+h+'"] > span'))
   const fields=[...document.querySelectorAll('[data-testid=visual-consult-workbench] form select,[data-testid=visual-consult-workbench] form input,[data-testid=visual-consult-workbench] form textarea')].map(e=>({h:e.getBoundingClientRect().height,w:e.getBoundingClientRect().width}))
   return {ratios:links.map(ratio),fields}
 },surface)
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
 rows.push({width,theme,surface,accessibility,targets,overflow})
 }finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT||'f2-doctor-presentation-evidence.json',JSON.stringify(rows,null,2))}
assert.equal(rows.length,8)
for(const row of rows){
 assert.equal(row.overflow,0)
 assert.equal(row.accessibility.violations.length,0)
 assert.equal(row.accessibility.incomplete.length,0)
 assert.equal(row.targets.ratios.length,row.surface==='emr-empty'?1:3)
 assert.ok(row.targets.ratios.every(n=>typeof n==='number'&&n>=4.5),JSON.stringify(row.targets))
 if(row.surface==='visual-consult'){assert.equal(row.targets.fields.length,5);assert.ok(row.targets.fields.every(x=>x.h>=44&&x.w>=44),JSON.stringify(row.targets))}
}
console.log('Doctor surfaces: 16/16 measured labels, 20/20 form field targets, 8/8 scoped axe and overflow')
