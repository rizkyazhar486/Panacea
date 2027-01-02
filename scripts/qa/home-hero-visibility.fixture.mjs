// Synthetic loopback only. Initial invisible reference anatomy must not mount
// or download; once opened, it keeps the same decoded asset and selected system.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'
const APP=new URL(process.env.QA_URL||'http://localhost:5191/'),API=new URL(process.env.QA_API||'http://127.0.0.1:18790/')
assert.ok([APP,API].every(u=>u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)&&!u.username&&!u.password))
const email='home-hero-visibility@example.test'
const res=await fetch(new URL('/api/auth/dev-login',API),{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({email,role:'pasien',name:'Synthetic QA'})})
assert.equal(res.status,200);const {token}=await res.json();assert.ok(token)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']})
const rows=[]
const plans=[[390,'#/'],[390,'#/?tab=tools'],[390,'#/?tab=explore'],[1440,'#/?tab=tools'],[1440,'#/?tab=explore'],[1440,'#/'],[1023,'#/'],[1024,'#/']]
try{for(const [width,route] of plans){
 const ctx=await browser.newContext({viewport:{width,height:width<1024?844:900},serviceWorkers:'block',reducedMotion:'reduce'})
 const errors=[],requests=[],catalogRequests=[];let blockAtlas=false
 let stage='initial route'
 try{
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(blockAtlas&&u.pathname.endsWith('/home/atlas-body-front.webp'))return r.abort();return [APP.origin,API.origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
  await ctx.addInitScript(([email,token])=>{localStorage.setItem('panacea.simpleStart.v1', '0'); localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{email,name:'Synthetic QA',role:'pasien',isOwner:false,isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1')},[email,token])
  const page=await ctx.newPage();page.on('pageerror',()=>errors.push('pageerror'));page.on('request',r=>{const path=new URL(r.url()).pathname;if(path.endsWith('/home/atlas-body-front.webp'))requests.push({stage,type:r.resourceType(),method:r.method()});if(/\/featureMap-[^/]+\.js$/.test(path))catalogRequests.push(stage)})
  assert.equal((await page.goto(new URL(route,APP).href,{waitUntil:'load'})).status(),200)
  await page.getByRole('navigation',{name:'Home sections'}).waitFor({state:'visible'})
  await page.getByRole('button',{name:'Menu akun dan keluar'}).waitFor({state:'visible'})
  assert.equal(new URL(page.url()).hash,route)
  assert.equal(await page.evaluate(([email,token])=>JSON.parse(localStorage.getItem('panaceamed.session.v1')).account.email===email&&localStorage.getItem('pmd-token')===token,[email,token]),true)
  await page.waitForTimeout(500)
  const hero=page.locator('[data-living-body-hero]'),img=page.locator('.lbh-body')
  const initiallyVisible=width>=1024&&route==='#/'
  stage='initial hidden or visible atlas'
  const before={mounted:await hero.count(),requests:requests.length}
  const catalogInitiallyDeferred=catalogRequests.length===0
  if(initiallyVisible){await hero.waitFor({state:'visible'});await page.waitForFunction(()=>document.querySelector('.lbh-body')?.naturalWidth===720)}
  const initialPass=initiallyVisible?before.mounted===1&&requests.length>=1:before.mounted===0&&before.requests===0
  stage='first visible atlas'
  if(route!=='#/')await page.getByRole('button',{name:'Overview',exact:true}).click()
  if(width===1023)await page.setViewportSize({width:1024,height:900})
  else if(width<1024)await page.getByRole('button',{name:'Body',exact:true}).click()
  await hero.waitFor({state:'visible'});await page.waitForFunction(()=>document.querySelector('.lbh-body')?.naturalWidth===720)
  await hero.locator('button[data-chip="urinary"]').click()
  await hero.locator('[data-detail="urinary"]').waitFor({state:'visible'})
  await img.evaluate(el=>{window.__f2DecodedAtlas=el})
  const requestsAtFirstLoad=requests.length
  stage='hide and reopen with asset unavailable after first load'
  await page.getByRole('button',{name:'Tools',exact:true}).click()
  await hero.waitFor({state:'hidden'})
  blockAtlas=true
  await page.getByRole('button',{name:'Overview',exact:true}).click()
  await hero.waitFor({state:'visible'})
  await page.waitForFunction(()=>document.querySelector('.lbh-body')===window.__f2DecodedAtlas&&window.__f2DecodedAtlas.naturalWidth===720)
  assert.equal(await hero.locator('[data-detail="urinary"]').count(),1)
  const retained=await img.evaluate(el=>el===window.__f2DecodedAtlas&&el.complete&&el.naturalWidth===720)
  const requestPass=requestsAtFirstLoad>=1&&requests.length===requestsAtFirstLoad
  const extra={}
  if(width===390&&route==='#/'){
   stage='explicit Summary and Body retention'
   await page.getByRole('button',{name:'Summary',exact:true}).click()
   await hero.waitFor({state:'hidden'})
   await page.getByRole('button',{name:'Body',exact:true}).click()
   await hero.waitFor({state:'visible'})
   extra.summaryRetention=await img.evaluate(el=>el===window.__f2DecodedAtlas&&el.complete&&el.naturalWidth===720)&&await hero.locator('[data-detail="urinary"]').count()===1&&requests.length===requestsAtFirstLoad
   await page.getByRole('button',{name:'Summary',exact:true}).click()
   blockAtlas=false
   stage='leave Home and return to a fresh mobile Summary'
   await page.evaluate(()=>{location.hash='/?t=for-you'})
   await hero.waitFor({state:'detached'})
   const beforeReturn=requests.length
   await page.evaluate(()=>{location.hash='/'})
   await page.getByRole('navigation',{name:'Home sections'}).waitFor({state:'visible'})
   await page.waitForTimeout(500)
   extra.resetOnLeave=await hero.count()===0&&requests.length===beforeReturn
  }
  if(width===1024&&route==='#/'){
   stage='desktop to mobile and back retention'
   await page.setViewportSize({width:1023,height:844})
   await hero.waitFor({state:'hidden'})
   await page.setViewportSize({width:1024,height:900})
   await hero.waitFor({state:'visible'})
   extra.breakpointRetention=await img.evaluate(el=>el===window.__f2DecodedAtlas&&el.naturalWidth===720)&&await hero.locator('[data-detail="urinary"]').count()===1&&requests.length===requestsAtFirstLoad
  }
  if(route==='#/'&&(width===390||width===1440)){
   // Active Explore keeps its existing search, without evaluating the full
   // orbit catalogue. The actual Orbit Map opens and loads that catalogue on
   // demand. This positive control makes the request assertion fail closed.
   stage='lightweight Explore then full orbit catalogue'
   await page.getByRole('button',{name:'Explore',exact:true}).click()
   const search=page.getByRole('searchbox',{name:'Search Panacea capabilities'})
   await search.waitFor({state:'visible'})
   await search.fill('Sleep')
   await page.getByRole('region',{name:'Panacea capabilities'}).getByText(/Sleep/i).first().waitFor({state:'visible'})
   extra.catalogDeferredInExplore=catalogRequests.length===0
   await page.getByRole('button',{name:'Overview',exact:true}).click()
   if(width===390&&await page.getByRole('button',{name:'Summary',exact:true}).isVisible())await page.getByRole('button',{name:'Summary',exact:true}).click()
   await page.getByRole('button',{name:'Orbit Map',exact:true}).click()
   await page.getByRole('toolbar',{name:'Interactive feature navigator'}).waitFor({state:'visible'})
   await page.getByRole('button',{name:'Toggle all feature widgets'}).click()
   await page.getByRole('list',{name:'Visual feature widgets'}).waitFor({state:'visible'})
   extra.orbitCatalogLoaded=catalogRequests.length>0
   await page.getByRole('button',{name:'Done',exact:true}).click()
  }
  const pass=initialPass&&catalogInitiallyDeferred&&retained&&requestPass&&Object.values(extra).every(Boolean)&&errors.length===0
  rows.push({width,route,initiallyVisible,before,initialPass,catalogInitiallyDeferred,catalogRequests,retained,requests:requests.length,requestsAtFirstLoad,requestEvents:requests,requestPass,extra,errors:errors.length,pass})
  console.log(width,route,'initial',initialPass,'retained',retained,'requests',requests.length)
 }catch(e){rows.push({width,route,stage,pass:false,reason:String(e.message).split('\n')[0]});console.log(width,route,'BLOCKED',stage)}finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(rows,null,2))}
assert.equal(rows.length,plans.length);assert.ok(rows.every(r=>r.pass),JSON.stringify(rows.filter(r=>!r.pass)))
