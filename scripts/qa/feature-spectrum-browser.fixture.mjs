// Native DOM regression of the actual feature-spectrum runtime in a synthetic,
// intercepted loopback page. No production URL/API or user data is accessed.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,headless:true,args:['--no-sandbox']})
const checks=[]
const origin='http://127.0.0.1:5194'
const ctx=await browser.newContext({serviceWorkers:'block'})
try{
 await ctx.route('**/*',r=>r.request().url()===origin+'/'?r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html><head></head><body><main></main><aside></aside></body></html>'}):r.abort())
 const page=await ctx.newPage()
 await page.goto(origin+'/')
 await page.evaluate(()=>{
  const main=document.querySelector('main')
  for(let i=0;i<40;i++){
   const a=document.createElement('a');a.href='/clinical?item='+i;a.textContent='Clinical '+i;a.id='link-'+i;main.append(a)
  }
  window.__spectrumCounts={scans:0,writes:0};window.__spectrumRouteWrites=0
  const query=Document.prototype.querySelectorAll
  Document.prototype.querySelectorAll=function(s,...args){if(s==='a[href]'||s==='a[href], a[data-pmd-feature-link="true"]')window.__spectrumCounts.scans++;return query.call(this,s,...args)}
  const set=CSSStyleDeclaration.prototype.setProperty
  CSSStyleDeclaration.prototype.setProperty=function(k,...args){if(k.startsWith('--pmd-feature-'))window.__spectrumCounts.writes++;if(k.startsWith('--pmd-route-')||k.startsWith('--pmd-nav-'))window.__spectrumRouteWrites++;return set.call(this,k,...args)}
 })
 await page.addScriptTag({path:fileURLToPath(new URL('../../public/ui-iterations/panacea-feature-spectrum-v48.js',import.meta.url))})
 const flush=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
 const state=()=>page.evaluate(()=>({...window.__spectrumCounts,painted:document.querySelectorAll('[data-pmd-feature-link=true]').length}))
 await flush()
 const initial=await state();assert.deepEqual(initial,{scans:1,writes:480,painted:40});checks.push({name:'all initial links',...initial})
 for(let i=0;i<5;i++){
  await page.evaluate(i=>{const p=document.createElement('p');p.textContent='Unrelated '+i;document.querySelector('aside').append(p)},i)
  await flush()
 }
 const quiet=await state();assert.deepEqual(quiet,initial);checks.push({name:'unrelated mutations unchanged',...quiet})
 const routeWrites=await page.evaluate(()=>window.__spectrumRouteWrites);assert.equal(routeWrites,15)
 await page.evaluate(()=>{const l=document.querySelector('#link-0');l.firstChild.data=l.textContent})
 await flush();assert.deepEqual(await state(),quiet);assert.equal(await page.evaluate(()=>window.__spectrumRouteWrites),routeWrites)
 checks.push({name:'identical route and link tokens not rewritten'})
 await page.evaluate(()=>{
  const container=document.createElement('section')
  const link=document.createElement('a');link.href='/sleep';link.id='new-one';link.textContent='Sleep';container.append(link)
  document.querySelector('aside').append(container)
  const second=document.createElement('a');second.href='/training';second.id='new-two';second.textContent='Training';container.append(second)
 })
 await flush()
 const added=await state();assert.deepEqual(added,{scans:1,writes:504,painted:42})
 assert.equal(await page.locator('#new-one').getAttribute('data-pmd-feature-palette'),'glacial-chrome')
 assert.equal(await page.locator('#new-two').getAttribute('data-pmd-feature-palette'),'aurora-sky');checks.push({name:'new anchors only',...added})
 await page.evaluate(()=>{const l=document.querySelector('#link-0');l.href='/foo';l.textContent='Sleep'})
 await flush()
 assert.equal(await page.locator('#link-0').getAttribute('data-pmd-feature-palette'),'glacial-chrome')
 const changed=await state();assert.deepEqual(changed,{scans:1,writes:516,painted:42});checks.push({name:'href and children changed once',...changed})
 await page.evaluate(()=>{document.querySelector('#link-0').firstChild.data='Training'})
 await flush()
 assert.equal(await page.locator('#link-0').getAttribute('data-pmd-feature-palette'),'aurora-sky')
 const text=await state();assert.deepEqual(text,{scans:1,writes:528,painted:42});checks.push({name:'character data updates palette',...text})
 await page.evaluate(()=>{const l=document.querySelector('#link-0');l.style.setProperty('--independent','keep');l.href='https://elsewhere.test/'})
 await flush()
 const removed=await page.locator('#link-0').evaluate(l=>({marker:l.dataset.pmdFeatureLink??null,palette:l.dataset.pmdFeaturePalette??null,token:l.style.getPropertyValue('--pmd-feature-primary'),independent:l.style.getPropertyValue('--independent')}))
 assert.deepEqual(removed,{marker:null,palette:null,token:'',independent:'keep'})
 checks.push({name:'external link clears owned styling'})
 await page.evaluate(()=>{const b=document.createElement('button');b.setAttribute('aria-label','Buka menu navigasi');document.body.append(b)})
 await flush();assert.equal(await page.locator('button').getAttribute('data-pmd-assistive'),'true');checks.push({name:'assistive control still decorated'})
 await page.evaluate(()=>{history.pushState({},'', '/next');document.querySelector('#link-1').removeAttribute('href')})
 await flush();assert.equal((await state()).scans,2)
 assert.equal(await page.locator('#link-1').getAttribute('data-pmd-feature-link'),null)
 assert.equal(await page.locator('#link-1').evaluate(l=>l.style.getPropertyValue('--pmd-feature-primary')),'')
 checks.push({name:'full route scan clears href-less decorated links'})
 await page.evaluate(()=>{
  const l=document.querySelector('#link-2');l.remove();l.removeAttribute('href')
  const section=document.createElement('section');section.append(l);document.querySelector('aside').append(section)
 })
 await flush();assert.equal((await state()).scans,2)
 assert.equal(await page.locator('#link-2').getAttribute('data-pmd-feature-link'),null)
 assert.equal(await page.locator('#link-2').evaluate(l=>l.style.getPropertyValue('--pmd-feature-primary')),'')
 checks.push({name:'nested reinsertion clears href-less decorated links'})
 await page.evaluate(()=>{const l=document.querySelector('#new-one');const key='--pmd-feature-primary';l.style.setProperty(key,l.style.getPropertyValue(key),'important');l.firstChild.data=l.textContent})
 await flush();assert.equal(await page.locator('#new-one').evaluate(l=>l.style.getPropertyPriority('--pmd-feature-primary')),'')
 checks.push({name:'same-value important token reconciled'})
 console.log('feature spectrum native DOM:',checks.length,'checks passed')
}finally{
 if(process.env.QA_OUT)writeFileSync(process.env.QA_OUT,JSON.stringify({checks},null,2))
 await ctx.close();await browser.close()
}
