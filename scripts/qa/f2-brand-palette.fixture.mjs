import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {writeFileSync} from 'node:fs'
import {ratio} from './f2-actual-contrast.mjs'
const APP=new URL(process.env.QA_URL||'http://localhost:5191/'),API=new URL(process.env.QA_API||'http://127.0.0.1:18790/')
assert.ok(['127.0.0.1','localhost'].includes(APP.hostname)&&['127.0.0.1','localhost'].includes(API.hostname))
const res=await fetch(new URL('api/auth/dev-login',API),{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Synthetic QA',email:'f2-palette@example.test',role:'pasien'})})
assert.equal(res.status,200);const auth=await res.json();assert.ok(auth.token)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),rows=[]
try{
 // A fully opaque text chip can still be altered by an outer compositor.
 // These controls must become unresolved, not silently receive a passing ratio.
 const control=await browser.newPage();try{
  await control.setContent('<div id="parent" style="opacity:1"><span id="chip" style="background:#fff;color:#000">contrast control</span></div>')
  assert.equal(await ratio(control.locator('#chip')),21)
  await control.locator('#chip').evaluate(e=>e.style.filter='brightness(0.5)')
  const dimmed=await ratio(control.locator('#chip'));assert.ok(dimmed>5&&dimmed<5.5,'known filtered white/black ratio')
  await control.locator('#chip').evaluate(e=>e.style.filter='blur(1px)')
  assert.equal(await ratio(control.locator('#chip')),null)
  await control.locator('#chip').evaluate(e=>e.style.filter='none')
  for(const style of ['opacity:0.8','filter:brightness(0.5)','mix-blend-mode:multiply']){
   await control.locator('#parent').evaluate((e,v)=>e.setAttribute('style',v),style)
   assert.equal(await ratio(control.locator('#chip')),null)
  }
 }finally{await control.close()}
 for(const width of [390,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [APP.origin,API.origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
  await ctx.addInitScript(theme=>localStorage.setItem('pmd-theme',theme),theme)
  const page=await ctx.newPage();await page.goto(APP.href,{waitUntil:'domcontentloaded'})
  const pricing=page.locator('#pricing');await pricing.waitFor({state:'attached'});await pricing.scrollIntoViewIfNeeded()
  const promo=page.getByText('Penawaran Terbatas',{exact:true});await promo.waitFor({state:'visible',timeout:30000})
  const pricingRatio=await ratio(promo)
  await page.getByRole('button',{name:'Masuk',exact:true}).first().click()
  await page.getByPlaceholder('nama@email.com').fill('f2-palette@example.test')
  await page.locator('#login-consent-checkbox').check()
  const login=page.locator('.login-submit-btn:not(:disabled)').last();await login.waitFor({state:'visible'})
  const loginRatio=await ratio(login);await login.hover();await page.waitForTimeout(200);const hoverRatio=await ratio(login)
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
  rows.push({width,theme,surface:'public',pricingRatio,loginRatio,hoverRatio})
 }catch(e){rows.push({width,theme,surface:'public',blocked:String(e.message).split('\n')[0]})}finally{await ctx.close()}
 const dm=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
  await dm.route('**/*',r=>{const u=new URL(r.request().url());return [APP.origin,API.origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
  await dm.addInitScript(([theme,a])=>{localStorage.setItem('pmd-theme',theme);localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...a.user,isOwner:false,isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',a.token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('panacea_dm_threads_v1',JSON.stringify([{id:'synthetic-only',peer:'Synthetic Friend'}]))},[theme,auth])
  const page=await dm.newPage();await page.goto(new URL('#/messages',APP).href,{waitUntil:'domcontentloaded'})
  const avatar=page.locator('span[aria-hidden="true"][style*="--accent-brand-soft"]').filter({hasText:/^SY$/});await avatar.waitFor({state:'visible',timeout:30000});const avatarRatio=await ratio(avatar)
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
  assert.equal(new URL(page.url()).hash,'#/messages');rows.push({width,theme,surface:'messages',avatarRatio})
 }catch(e){rows.push({width,theme,surface:'messages',blocked:String(e.message).split('\n')[0]})}finally{await dm.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT||'f2-brand-palette-evidence.json',JSON.stringify(rows,null,2))}
assert.equal(rows.length,8);assert.ok(rows.every(r=>!r.blocked),JSON.stringify(rows.filter(r=>r.blocked)))
for(const row of rows)for(const [k,v] of Object.entries(row))if(k.endsWith('Ratio'))assert.ok(typeof v==='number'&&v>=4.5,JSON.stringify(row))
