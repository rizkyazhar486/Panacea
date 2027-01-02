import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {writeFileSync} from 'node:fs'
const APP=new URL(process.env.QA_URL||'http://localhost:5191/'),API=new URL(process.env.QA_API||'http://127.0.0.1:18790/'),email='synthetic-f2-for-you-mode@example.test'
assert.ok(['127.0.0.1','localhost'].includes(APP.hostname)&&['127.0.0.1','localhost'].includes(API.hostname),'synthetic loopback fixture only')
const response=await fetch(new URL('api/auth/dev-login',API),{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({email,role:'pasien',name:'Synthetic QA'})})
assert.equal(response.status,200);const {token}=await response.json();assert.ok(token)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),rows=[]
try {for (const width of [390,1440]) for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [APP.origin,API.origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([email,token,theme])=>{localStorage.setItem('panacea.simpleStart.v1', '0'); localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{email,role:'pasien',name:'Synthetic QA',loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',theme)},[email,token,theme])
 const page=await ctx.newPage();const reply=await page.goto(new URL('#/?t=for-you',APP).href,{waitUntil:'domcontentloaded'});assert.ok(reply.ok())
 await page.locator('main[data-for-you-root="true"]').waitFor({state:'visible'});await page.waitForTimeout(1000)
 assert.equal(new URL(page.url()).hash,'#/?t=for-you');assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 assert.equal(await page.evaluate(e=>JSON.parse(localStorage.getItem('panaceamed.session.v1')).account.email===e,email),true)
 const nav=page.getByRole('navigation',{name:'For You feed modes'}),feed=page.getByRole('region',{name:'All-in-one For You feed'})
 const tabs=nav.getByRole('button');assert.deepEqual(await tabs.allTextContents(),['For You','Following','Fitness','Work','People'])
 const targets=[['For You','For You daily stack'],['Following',null],['Fitness','Mind rhythm and gratitude'],['Work','People groups work and opportunities'],['People','For You social pulse'],['For You','For You daily stack']]
 for(const [name,marker] of targets){
 const chosen=nav.getByRole('button',{name,exact:true})
 await chosen.focus();if(rows.length%2===0)await page.keyboard.press('Enter');else await page.keyboard.press('Space')
 if(marker)await feed.getByRole('region',{name:marker,exact:true}).waitFor({state:'visible',timeout:10000})
 else await feed.getByText('Your real social feed is still empty.',{exact:true}).waitFor({state:'visible',timeout:10000})
 if(name==='Following')assert.equal(await feed.getByRole('region',{name:'For You daily stack',exact:true}).count(),0)
 const data=await nav.evaluate(e=>{const buttons=[...e.querySelectorAll('button')];return{pressed:buttons.filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.textContent.trim()),explicit:buttons.every(b=>['true','false'].includes(b.getAttribute('aria-pressed'))),sizes:buttons.map(b=>({w:b.getBoundingClientRect().width,h:b.getBoundingClientRect().height})),focus:document.activeElement?.textContent.trim()}})
 rows.push({width,theme,name,...data})
 }
 }finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT||'f2-for-you-mode-evidence.json',JSON.stringify(rows,null,2))}
assert.equal(rows.length,24);for(const r of rows){assert.deepEqual(r.pressed,[r.name],JSON.stringify(r));assert.ok(r.explicit&&r.focus===r.name&&r.sizes.every(s=>s.w>=44&&s.h>=44),JSON.stringify(r))}
console.log('For You feed modes: 24/24 selected state, focus, size and content')
