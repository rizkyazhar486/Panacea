// Directed F2 mobile touch regression. Loopback synthetic account only;
// no emergency link activation, device access or real patient data.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'
const APP = new URL(process.env.QA_URL || 'http://localhost:5190/')
const API = new URL(process.env.QA_API || 'http://127.0.0.1:18790/')
for (const u of [APP, API]) assert.ok(u.protocol === 'http:' && ['localhost','127.0.0.1'].includes(u.hostname) && !u.username && !u.password && !u.search && !u.hash)
const email = 'synthetic-for-you-touch@example.test'
const response = await fetch(new URL('/api/auth/dev-login', API), { method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ email,role:'pasien',name:'Synthetic QA' }) })
assert.equal(response.status,200)
const {token}=await response.json();assert.ok(token)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']})
const rows=[]
try { for (const theme of ['light','dark']) {
  const ctx=await browser.newContext({viewport:{width:390,height:844},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
  try {
    await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [APP.origin,API.origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
    await ctx.addInitScript(([email,token,theme])=>{localStorage.setItem('panacea.simpleStart.v1', '0'); localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{email,role:'pasien',name:'Synthetic QA',loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',theme)},[email,token,theme])
    const page=await ctx.newPage();const nav=await page.goto(new URL('#/?t=for-you',APP).href,{waitUntil:'domcontentloaded'});assert.ok(nav.ok())
    await page.locator('main[data-for-you-root="true"]').waitFor({state:'visible'})
    assert.equal(new URL(page.url()).hash,'#/?t=for-you')
    const targets=[
      {label:'wearables',q:page.getByRole('link',{name:'Wearables →',exact:true})},
      {label:'emergency',q:page.getByRole('link',{name:'Emergency 118/119 →',exact:true})},
      {label:'check-in',q:page.getByRole('slider',{name:'Self-rated daily check-in'})},
    ]
    for(const {label,q} of targets){
      if(label==='check-in') {
        const summary=page.locator('section[aria-label="Personal tools"] summary').filter({hasText:'Daily check-in'})
        assert.equal(await summary.count(),1)
        if(!await summary.evaluate(el=>el.parentElement.open)) await summary.click()
      }
      await q.waitFor({state:'visible'});assert.equal(await q.count(),1)
      await q.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}))
      await page.waitForTimeout(100)
      const geometry=await q.evaluate(el=>{const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {width:r.width,height:r.height,hit:!!hit&&el.contains(hit),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}})
      rows.push({theme,label,...geometry})
      console.log(theme,label,geometry)
    }
  } finally { await ctx.close() }
}} finally {await browser.close();if(process.env.QA_OUT)writeFileSync(process.env.QA_OUT,JSON.stringify(rows,null,2))}
assert.equal(rows.length,6)
for(const r of rows)assert.ok(r.width>=44&&r.height>=44&&r.hit&&r.overflow<=1,JSON.stringify(r))
console.log('For You mobile touch targets: 6/6')
